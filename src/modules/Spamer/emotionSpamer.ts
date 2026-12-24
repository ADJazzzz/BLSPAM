import { biliApi } from '@/modules/biliApi'
import { sendWithFeedback, type NotifyResolver } from '@/modules/sendWithFeedback'
import { useBiliStore } from '@/stores/useBiliStore'
import { filterAvailableEmotions } from '@/utils/emotion'
import type { BiliAPIMethods, BiliAPIResponse } from '@/types'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import {
    SpamScheduler,
    formatTime,
    resolveIntervalDelay,
    type SendCoordinatorLike
} from './spamScheduler'
import { globalSendCoordinator } from './sendCoordinator'

export interface EmotionSpamerDeps extends BaseModuleDeps {
    api?: Pick<BiliAPIMethods, 'sendEmotion'>
    notify?: NotifyResolver
    getRoomId?: () => number | undefined
    getEmotionData?: () => BiliAPIResponse.GetEmoticons.EmoticonPackage[]
    coordinator?: SendCoordinatorLike | null
}

class EmotionSpamer extends BaseModule {
    config = this.moduleStore.moduleConfig.EmotionSpam
    private scheduler = new SpamScheduler()
    private api: Pick<BiliAPIMethods, 'sendEmotion'>
    private notify?: NotifyResolver
    private getRoomId: () => number | undefined
    private getEmotionData: () => BiliAPIResponse.GetEmoticons.EmoticonPackage[]
    private coordinator: SendCoordinatorLike | null

    constructor(moduleName: string, deps: EmotionSpamerDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.notify = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.getEmotionData = deps.getEmotionData ?? (() => useBiliStore().emotionData)
        this.coordinator = deps.coordinator === undefined ? globalSendCoordinator : deps.coordinator
    }

    public start(): void {
        this.scheduler.stop()
        const roomid = this.getRoomId()
        if (!roomid) {
            this.moduleStore.runningState.EmotionSpam = false
            return
        }

        const rawEmotions = this.config.msgByRoom[String(roomid)] ?? []
        const emotions = filterAvailableEmotions(rawEmotions, this.getEmotionData())
        const invalidCount = new Set(rawEmotions).size - emotions.length
        if (invalidCount > 0) {
            this.logger.warn(`已过滤 ${invalidCount} 个已下架或无使用权限的表情`)
        }
        if (emotions.length === 0) {
            this.moduleStore.runningState.EmotionSpam = false
            this.logger.warn(
                rawEmotions.length > 0
                    ? '表情独轮车已选表情均已失效或无使用权限，已跳过启动'
                    : '表情独轮车已选表情为空，已跳过启动'
            )
            return
        }

        this.moduleStore.runningState.EmotionSpam = true
        const { timeinterval, timeintervalMax, randomize, timelimit } = this.config
        let currentIndex = 0

        this.scheduler.start({
            isActive: () => this.moduleStore.runningState.EmotionSpam,
            task: async () => {
                if (currentIndex < emotions.length) {
                    const emotion = emotions[currentIndex]
                    await sendWithFeedback({
                        label: '表情',
                        content: emotion,
                        send: () => this.api.sendEmotion(emotion, roomid),
                        showDetail: this.moduleStore.moduleConfig.setting.danmakuDetail.enable,
                        logger: this.logger,
                        notify: this.notify
                    })
                    currentIndex++
                }
                if (currentIndex >= emotions.length) {
                    currentIndex = 0
                }
            },
            getDelayMs: () => resolveIntervalDelay(timeinterval, timeintervalMax, randomize),
            timeLimitMs: formatTime(timelimit),
            coordinator: this.coordinator,
            onTimeLimit: () => {
                this.stop()
                this.moduleStore.updateSaveSpamerStatusList(roomid, 'EmotionSpam', false)
            }
        })
    }

    public stop(): void {
        this.scheduler.stop()
        this.moduleStore.runningState.EmotionSpam = false
        this.logger.log('表情独轮车已停止')
    }

    public async run(): Promise<void> {
        this.scheduler.stop()
        this.moduleStore.runningState.EmotionSpam = false
    }
}

export default EmotionSpamer
