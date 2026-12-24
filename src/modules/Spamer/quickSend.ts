import type { MessageApi } from 'naive-ui'
import { biliApi } from '@/modules/biliApi'
import { sendWithFeedback, type NotifyResolver } from '@/modules/sendWithFeedback'
import { useBiliStore } from '@/stores/useBiliStore'
import { useModuleStore } from '@/stores/useModuleStore'
import type { BiliAPIMethods, BiliAPIResponse } from '@/types'
import { clampTextInterval } from '@/utils/danmaku'
import { buildAvailableEmotionMap } from '@/utils/emotion'
import Logger from '@/utils/logger'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import type { BaseModuleDeps, ModuleStore } from '../BaseModule'
import type { SendCoordinatorLike } from './spamScheduler'
import { sendTextDanmaku, splitAndSliceDanmaku } from './textDanmakuHelper'

const DEFAULT_FALLBACK_CHUNK_DELAY_MS = 1500

export type QuickSendApi = Pick<BiliAPIMethods, 'sendMsg' | 'sendEmotion'>

export interface QuickSendMessageClient {
    success: Pick<MessageApi, 'success'>['success']
    warning: Pick<MessageApi, 'warning'>['warning']
    error: Pick<MessageApi, 'error'>['error']
}

export interface QuickSenderDeps extends BaseModuleDeps {
    api?: QuickSendApi
    notify?: NotifyResolver
    messageClient?: () => QuickSendMessageClient
    getRoomId?: () => number | undefined
    getMaxDanmakuLength?: () => number | undefined
    getEmotionData?: () => BiliAPIResponse.GetEmoticons.EmoticonPackage[]
    coordinator?: SendCoordinatorLike | null
    fallbackChunkDelayMs?: number
    sleep?: (ms: number) => Promise<void>
}

class QuickSender {
    public moduleName: string
    private logger: Logger
    private moduleStore: ModuleStore
    private api: QuickSendApi
    private notify?: NotifyResolver
    private getMessageClient: () => QuickSendMessageClient
    private getRoomId: () => number | undefined
    private getMaxDanmakuLength: () => number | undefined
    private getEmotionData: () => BiliAPIResponse.GetEmoticons.EmoticonPackage[]
    private coordinator: SendCoordinatorLike | null
    private fallbackChunkDelayMs: number
    private sleep: (ms: number) => Promise<void>

    constructor(moduleName: string, deps: QuickSenderDeps = {}) {
        this.moduleName = moduleName
        this.logger = deps.logger ?? new Logger(this.moduleName)
        this.moduleStore = deps.store ?? useModuleStore()
        this.api = deps.api ?? biliApi
        this.notify = deps.notify
        this.getMessageClient = deps.messageClient ?? (() => useDiscreteAPI(['message']).message)
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.getMaxDanmakuLength =
            deps.getMaxDanmakuLength ?? (() => useBiliStore().infoByuser?.property.danmu.length)
        this.getEmotionData = deps.getEmotionData ?? (() => useBiliStore().emotionData)
        this.coordinator = deps.coordinator ?? null
        this.fallbackChunkDelayMs = deps.fallbackChunkDelayMs ?? DEFAULT_FALLBACK_CHUNK_DELAY_MS
        this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    }

    private isCoordinatorActive(): boolean {
        if (!this.coordinator) return false
        return typeof this.coordinator.isEnabled === 'function'
            ? this.coordinator.isEnabled()
            : true
    }

    private async executeWithCoordinator(task: () => Promise<boolean>): Promise<boolean> {
        if (this.coordinator) {
            let ok = false
            const handle = this.coordinator.enqueue({
                isActive: () => true,
                task: async () => {
                    ok = await task()
                }
            })
            await handle.promise
            return ok
        }

        return task()
    }

    public async sendFavorite(panelKey: number): Promise<boolean> {
        const message = this.getMessageClient()
        const panel = this.moduleStore.moduleConfig.Favorites.favoritesTabPanels.find(
            (item) => item.key === panelKey
        )
        if (!panel || panel.msg.trim().length === 0) {
            message.error('该快捷条目内容为空')
            return false
        }

        const roomid = this.getRoomId()
        if (!roomid) {
            message.error('未获取到当前房间信息')
            return false
        }

        const maxDanmakuLength = this.getMaxDanmakuLength()
        const effectiveInterval = clampTextInterval(
            this.moduleStore.moduleConfig.TextSpam.textinterval,
            maxDanmakuLength
        )
        const msgs = splitAndSliceDanmaku(panel.msg, effectiveInterval)
        if (msgs.length === 0) {
            message.error('该快捷条目内容为空')
            return false
        }

        const label = panel.tab.trim() || msgs[0]

        let sentCount = 0
        for (let i = 0; i < msgs.length; i++) {
            const chunk = msgs[i]
            if (i > 0 && this.fallbackChunkDelayMs > 0 && !this.isCoordinatorActive()) {
                await this.sleep(this.fallbackChunkDelayMs)
            }
            const ok = await this.executeWithCoordinator(() =>
                sendTextDanmaku(chunk, roomid, true, this.logger, {
                    api: this.api,
                    notify: this.notify
                })
            )
            if (ok) sentCount++
        }

        if (sentCount === msgs.length) {
            message.success(
                msgs.length === 1
                    ? `已发送「${label}」`
                    : `已发送「${label}」（共 ${sentCount} 条）`,
                { duration: 2500 }
            )
            return true
        }

        if (sentCount > 0) {
            message.warning(`「${label}」已发送 ${sentCount}/${msgs.length} 条`, {
                duration: 3000
            })
        }
        return false
    }

    public async sendEmotion(emoticonUnique: string, displayLabel?: string): Promise<boolean> {
        const message = this.getMessageClient()
        const roomid = this.getRoomId()
        if (!roomid) {
            message.error('未获取到当前房间信息')
            return false
        }

        const availableMap = buildAvailableEmotionMap(this.getEmotionData())
        const emoticon = availableMap.get(emoticonUnique)
        if (!emoticon) {
            message.error('该表情已失效或当前账号无发送权限')
            return false
        }

        const label = displayLabel?.trim() || emoticon.emoji || emoticonUnique
        const ok = await this.executeWithCoordinator(() =>
            sendWithFeedback({
                label: '表情',
                content: label,
                send: () => this.api.sendEmotion(emoticonUnique, roomid),
                showDetail: true,
                logger: this.logger,
                notify: this.notify
            })
        )

        if (ok) {
            message.success(`已发送表情「${label}」`, { duration: 2000 })
            return true
        }
        return false
    }
}

export default QuickSender
