import { useBiliStore } from '@/stores/useBiliStore'
import type { NotifyResolver } from '@/modules/sendWithFeedback'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { SpamScheduler, formatTime, resolveIntervalDelay } from './spamScheduler'
import { sendTextDanmaku, splitAndSliceDanmaku, type TextDanmakuApi } from './textDanmakuHelper'

export interface TextSpamerDeps extends BaseModuleDeps {
    api?: TextDanmakuApi
    notify?: NotifyResolver
    getRoomId?: () => number | undefined
}

class TextSpamer extends BaseModule {
    private textConfig = this.moduleStore.moduleConfig.TextSpam
    private scheduler = new SpamScheduler()
    private api?: TextDanmakuApi
    private notify?: NotifyResolver
    private getRoomId: () => number | undefined

    constructor(moduleName: string, deps: TextSpamerDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api
        this.notify = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
    }

    public start(): void {
        this.scheduler.stop()
        const roomid = this.getRoomId()
        if (!roomid) {
            this.moduleStore.runningState.TextSpam = false
            return
        }

        const msgs = splitAndSliceDanmaku(this.textConfig.msg, this.textConfig.textinterval)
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
