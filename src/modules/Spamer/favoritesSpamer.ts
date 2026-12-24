import { useBiliStore } from '@/stores/useBiliStore'
import type { NotifyResolver } from '@/modules/sendWithFeedback'
import { clampTextInterval } from '@/utils/danmaku'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import {
    SpamScheduler,
    formatTime,
    resolveIntervalDelay,
    type SendCoordinatorLike
} from './spamScheduler'
import { globalSendCoordinator } from './sendCoordinator'
import { sendTextDanmaku, splitAndSliceDanmaku, type TextDanmakuApi } from './textDanmakuHelper'

interface PanelWithMsgs {
    msgs: string[]
    timeinterval: number
    timeintervalMax: number
    randomize: boolean
}

export interface FavoritesSpamerDeps extends BaseModuleDeps {
    api?: TextDanmakuApi
    notify?: NotifyResolver
    getRoomId?: () => number | undefined
    getMaxDanmakuLength?: () => number | undefined
    coordinator?: SendCoordinatorLike | null
}

class FavoritesSpamer extends BaseModule {
    private favoritesConfig = this.moduleStore.moduleConfig.Favorites
    private textConfig = this.moduleStore.moduleConfig.TextSpam
    private scheduler = new SpamScheduler()
    private api?: TextDanmakuApi
    private notify?: NotifyResolver
    private getRoomId: () => number | undefined
    private getMaxDanmakuLength: () => number | undefined
    private coordinator: SendCoordinatorLike | null

    constructor(moduleName: string, deps: FavoritesSpamerDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api
        this.notify = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.getMaxDanmakuLength =
            deps.getMaxDanmakuLength ?? (() => useBiliStore().infoByuser?.property.danmu.length)
        this.coordinator = deps.coordinator === undefined ? globalSendCoordinator : deps.coordinator
    }

    private getEnabledPanelsInOrder(textinterval: number): PanelWithMsgs[] {
        const panels = this.favoritesConfig.favoritesTabPanels
        const order = this.favoritesConfig.enabledOrder
        return order
            .map((key) => panels.find((p) => p.key === key && p.enabled && p.msg))
            .filter((p): p is NonNullable<typeof p> => !!p)
            .map((p) => ({
                msgs: splitAndSliceDanmaku(p.msg, textinterval),
                timeinterval: p.timeinterval,
                timeintervalMax: p.timeintervalMax,
                randomize: p.randomize
            }))
            .filter((p) => p.msgs.length > 0)
    }

    public start(): void {
        this.scheduler.stop()
        const roomid = this.getRoomId()
        if (!roomid) {
            this.moduleStore.runningState.Favorites = false
            return
        }

        const maxDanmakuLength = this.getMaxDanmakuLength()
        const effectiveTextInterval = clampTextInterval(
            this.textConfig.textinterval,
            maxDanmakuLength
        )
        if (effectiveTextInterval < this.textConfig.textinterval) {
            this.logger.warn(
                `当前房间弹幕上限为 ${maxDanmakuLength} 字，数量间隔已由 ${this.textConfig.textinterval} 自动限制为 ${effectiveTextInterval}`
            )
        }

        const enabledPanels = this.getEnabledPanelsInOrder(effectiveTextInterval)
        if (enabledPanels.length === 0) {
            this.moduleStore.runningState.Favorites = false
            this.logger.warn('收藏夹独轮车发送内容为空，已跳过启动')
            return
        }

        this.moduleStore.runningState.Favorites = true
        const { timelimit } = this.favoritesConfig
        const msgIndices = new Array(enabledPanels.length).fill(0)
        let panelIndex = 0
        const getPanelDelay = (panel: PanelWithMsgs) =>
            resolveIntervalDelay(panel.timeinterval, panel.timeintervalMax, panel.randomize)

        this.scheduler.start({
            isActive: () => this.moduleStore.runningState.Favorites,
            task: async () => {
                const panel = enabledPanels[panelIndex]
                if (panel.msgs.length > 0) {
                    const msgIndex = msgIndices[panelIndex]
                    await sendTextDanmaku(
                        panel.msgs[msgIndex],
                        roomid,
                        this.moduleStore.moduleConfig.setting.danmakuDetail.enable,
                        this.logger,
                        { api: this.api, notify: this.notify }
                    )
                    msgIndices[panelIndex] = (msgIndex + 1) % panel.msgs.length
                }
                panelIndex = (panelIndex + 1) % enabledPanels.length
            },
            getDelayMs: () => getPanelDelay(enabledPanels[panelIndex]),
            timeLimitMs: formatTime(timelimit),
            coordinator: this.coordinator,
            onTimeLimit: () => {
                this.stop()
                this.moduleStore.updateSaveSpamerStatusList(roomid, 'Favorites', false)
            }
        })
    }

    public stop(): void {
        this.scheduler.stop()
        this.moduleStore.runningState.Favorites = false
        this.logger.log('收藏夹独轮车已停止')
    }

    public async run(): Promise<void> {
        this.scheduler.stop()
        this.moduleStore.runningState.Favorites = false
    }
}

export default FavoritesSpamer
