import { watch, type WatchStopHandle } from 'vue'
import type { NotificationApi } from 'naive-ui'
import { biliApi } from '@/modules/biliApi'
import {
    AUTO_STOP_NOTIFICATION_TITLE,
    fetchRoomLiveStatus,
    getOfflineStatusLabel,
    isRoomLive,
    isRoomOffline,
    type LiveStatus
} from '@/modules/liveStatus'
import { useBiliStore } from '@/stores/useBiliStore'
import { SPAMER_MODES } from '@/stores/useModuleStore'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'

export interface SaveSpamerStatusDeps extends BaseModuleDeps {
    getRoomId?: () => number | undefined
    getUname?: () => string | undefined
    notify?: () => Pick<NotificationApi, 'create' | 'info'>
    shouldCheckOfflineBeforeRestore?: () => boolean
    checkRoomLiveStatus?: (roomId: number) => Promise<LiveStatus | null>
    onRestoreLiveConfirmed?: (roomId: number, observedAt: number) => void
    now?: () => number
}

class SaveSpamerStatus extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.saveSpamerStatus
    private getRoomId: () => number | undefined
    private getUname: () => string | undefined
    private notify: () => Pick<NotificationApi, 'create' | 'info'>
    private shouldCheckOfflineBeforeRestore: () => boolean
    private checkRoomLiveStatus: (roomId: number) => Promise<LiveStatus | null>
    private onRestoreLiveConfirmed?: (roomId: number, observedAt: number) => void
    private now: () => number
    private stopRunningStateWatcher: WatchStopHandle | null = null
    private stopEnableWatcher: WatchStopHandle | null = null
    private runGeneration = 0

    constructor(moduleName: string, deps: SaveSpamerStatusDeps = {}) {
        super(moduleName, deps)
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.getUname = deps.getUname ?? (() => useBiliStore().masterInfo?.info?.uname)
        this.notify = deps.notify ?? (() => useDiscreteAPI(['notification']).notification)
        this.shouldCheckOfflineBeforeRestore =
            deps.shouldCheckOfflineBeforeRestore ??
            (() => this.moduleStore.moduleConfig.setting.autoStopOnOffline.enable)
        this.checkRoomLiveStatus =
            deps.checkRoomLiveStatus ??
            ((roomId) => fetchRoomLiveStatus(biliApi, roomId, this.logger))
        this.onRestoreLiveConfirmed = deps.onRestoreLiveConfirmed
        this.now = deps.now ?? (() => Date.now())
    }

    private bindLifecycleWatchers(): void {
        this.stopRunningStateWatcher = watch(
            () => SPAMER_MODES.map((m) => this.moduleStore.runningState[m.key]),
            (nextStates, prevStates) => {
                const currentRoomId = this.getRoomId()
                if (!currentRoomId) return
                const uname = this.getUname()
                for (let i = 0; i < SPAMER_MODES.length; i++) {
                    const isRunning = nextStates[i]
                    const wasRunning = prevStates[i]
                    if (isRunning === wasRunning) continue
                    this.moduleStore.updateSaveSpamerStatusList(
                        currentRoomId,
                        SPAMER_MODES[i].key,
                        isRunning,
                        uname
                    )
                }
            },
            { flush: 'sync' }
        )

        this.stopEnableWatcher = watch(
            () => this.config.enable,
            (enabled, prevEnabled) => {
                if (enabled === prevEnabled) return
                if (!enabled) {
                    this.moduleStore.clearSaveSpamerStatusList()
                    return
                }
                const currentRoomId = this.getRoomId()
                if (!currentRoomId) return
                const uname = this.getUname()
                for (const mode of this.moduleStore.runningModes) {
                    this.moduleStore.updateSaveSpamerStatusList(currentRoomId, mode, true, uname)
                }
            },
            { flush: 'sync' }
        )
    }

    public dispose(): void {
        this.runGeneration += 1
        if (this.stopRunningStateWatcher) {
            this.stopRunningStateWatcher()
            this.stopRunningStateWatcher = null
        }
        if (this.stopEnableWatcher) {
            this.stopEnableWatcher()
            this.stopEnableWatcher = null
        }
    }

    public async run() {
        this.dispose()
        const currentRun = ++this.runGeneration

        if (!this.config.enable) {
            this.moduleStore.clearSaveSpamerStatusList()
            this.moduleStore.resetRunningStates()
            this.bindLifecycleWatchers()
            return
        }

        const currentRoomId = this.getRoomId()
        this.moduleStore.resetRunningStates()
        this.bindLifecycleWatchers()

        if (!currentRoomId) {
            this.logger.log('未检测到房间ID，跳过恢复')
            return
        }

        const initialSavedEntry = this.config.saveSpamerStatusList.find(
            (item) => item.roomid === currentRoomId
        )
        const initialModules = initialSavedEntry ? [...initialSavedEntry.modules] : []

        if (initialModules.length === 0) {
            this.logger.log(`房间 ${currentRoomId} 无待恢复的独轮车状态`)
            return
        }

        let observedLiveAt: number | null = null
        if (this.shouldCheckOfflineBeforeRestore()) {
            const liveStatus = await this.checkRoomLiveStatus(currentRoomId)
            if (currentRun !== this.runGeneration || !this.config.enable) return

            if (this.shouldCheckOfflineBeforeRestore()) {
                if (liveStatus !== null && isRoomOffline(liveStatus)) {
                    const uname = this.getUname() ?? initialSavedEntry?.uname ?? '未知用户'
                    const statusLabel = getOfflineStatusLabel(liveStatus)
                    for (const mode of initialModules) {
                        if (!this.moduleStore.runningState[mode]) {
                            this.moduleStore.updateSaveSpamerStatusList(
                                currentRoomId,
                                mode,
                                false,
                                uname
                            )
                        }
                    }
                    this.logger.log(
                        `房间 ${currentRoomId} 当前为${statusLabel}，已取消恢复独轮车状态并清理保持记录`
                    )
                    this.notify().info({
                        title: AUTO_STOP_NOTIFICATION_TITLE,
                        content: `检测到「${uname}」直播间当前${statusLabel}，已取消恢复独轮车状态`,
                        closable: true,
                        duration: 6e3
                    })
                    return
                }

                if (liveStatus === null) {
                    this.logger.warn(`房间 ${currentRoomId} 直播状态检测失败，将继续恢复独轮车状态`)
                } else if (isRoomLive(liveStatus)) {
                    observedLiveAt = this.now()
                }
            }
        }

        const savedEntry = this.config.saveSpamerStatusList.find(
            (item) => item.roomid === currentRoomId
        )
        const modulesToRestore = (savedEntry?.modules ?? []).filter(
            (mode) => !this.moduleStore.runningState[mode]
        )

        if (modulesToRestore.length === 0) {
            this.logger.log(`房间 ${currentRoomId} 无待恢复的独轮车状态`)
            return
        }

        this.logger.log(`将在房间 ${currentRoomId} 恢复独轮车状态: ${modulesToRestore.join(', ')}`)

        const uname = savedEntry?.uname ?? '未知用户'

        const startedModes = modulesToRestore.filter((module) => {
            this.moduleStore.startSpamer(module)
            return this.moduleStore.runningState[module]
        })

        if (observedLiveAt !== null && startedModes.length > 0) {
            this.onRestoreLiveConfirmed?.(currentRoomId, observedLiveAt)
        }

        const notification = this.notify()
        notification.create({
            content: `将在「${uname}」的直播间恢复独轮车状态，如需关闭请到控制面板关闭并刷新网页`,
            closable: false,
            duration: 6e3
        })
    }
}

export default SaveSpamerStatus
