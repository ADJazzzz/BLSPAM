import { useBiliStore } from '@/stores/useBiliStore'
import type { NotifyResolver } from '@/modules/sendWithFeedback'
import { clampTextInterval, getRoomTextMsg } from '@/utils/danmaku'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import {
    SpamScheduler,
    formatTime,
    resolveIntervalDelay,
    type SendCoordinatorLike
} from './spamScheduler'
import { globalSendCoordinator } from './sendCoordinator'
import { sendTextDanmaku, splitAndSliceDanmaku, type TextDanmakuApi } from './textDanmakuHelper'

export interface TextSpamerDeps extends BaseModuleDeps {
    api?: TextDanmakuApi
    notify?: NotifyResolver
    getRoomId?: () => number | undefined
    getMaxDanmakuLength?: () => number | undefined
    coordinator?: SendCoordinatorLike | null
}

class TextSpamer extends BaseModule {
    private textConfig = this.moduleStore.moduleConfig.TextSpam
    private scheduler = new SpamScheduler()
    private api?: TextDanmakuApi
    private notify?: NotifyResolver
    private getRoomId: () => number | undefined
    private getMaxDanmakuLength: () => number | undefined
    private coordinator: SendCoordinatorLike | null

    constructor(moduleName: string, deps: TextSpamerDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api
        this.notify = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.getMaxDanmakuLength =
            deps.getMaxDanmakuLength ?? (() => useBiliStore().infoByuser?.property.danmu.length)
        this.coordinator = deps.coordinator === undefined ? globalSendCoordinator : deps.coordinator
    }

    public start(): void {
        this.scheduler.stop()
        const roomid = this.getRoomId()
        if (!roomid) {
            this.moduleStore.runningState.TextSpam = false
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

        const roomMsg = getRoomTextMsg(this.textConfig, roomid)
        const msgs = splitAndSliceDanmaku(roomMsg, effectiveTextInterval)
        if (msgs.length === 0) {
            this.moduleStore.runningState.TextSpam = false
            this.logger.warn('文字独轮车发送内容为空，已跳过启动')
            return
        }

        this.moduleStore.runningState.TextSpam = true
        const { timeinterval, timeintervalMax, randomize, timelimit } = this.textConfig
        let currentIndex = 0

        this.scheduler.start({
            isActive: () => this.moduleStore.runningState.TextSpam,
            task: async () => {
                await sendTextDanmaku(
                    msgs[currentIndex],
                    roomid,
                    this.moduleStore.moduleConfig.setting.danmakuDetail.enable,
                    this.logger,
                    { api: this.api, notify: this.notify }
                )
                currentIndex = (currentIndex + 1) % msgs.length
            },
            getDelayMs: () => resolveIntervalDelay(timeinterval, timeintervalMax, randomize),
            timeLimitMs: formatTime(timelimit),
            coordinator: this.coordinator,
            onTimeLimit: () => {
                this.stop()
                this.moduleStore.updateSaveSpamerStatusList(roomid, 'TextSpam', false)
            }
        })
    }

    public stop(): void {
        this.scheduler.stop()
        this.moduleStore.runningState.TextSpam = false
        this.logger.log('文字独轮车已停止')
    }

    public async run(): Promise<void> {
        this.scheduler.stop()
        this.moduleStore.runningState.TextSpam = false
    }
}

export default TextSpamer
