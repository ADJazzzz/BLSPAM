import { useBiliStore } from '@/stores/useBiliStore'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import {
    formatTime,
    getRandomInterval,
    sendTextDanmaku,
    splitAndSliceDanmaku,
    type NotifyResolver,
    type TextDanmakuApi
} from './textDanmakuHelper'

export interface TextSpamerDeps extends BaseModuleDeps {
    api?: TextDanmakuApi
    notify?: NotifyResolver
    getRoomId?: () => number | undefined
}

class TextSpamer extends BaseModule {
    private textConfig = this.moduleStore.moduleConfig.TextSpam
    private timeoutId: NodeJS.Timeout | null = null
    private timeLimitId: NodeJS.Timeout | null = null
    private runGeneration = 0
    private api?: TextDanmakuApi
    private notify?: NotifyResolver
    private getRoomId: () => number | undefined

    constructor(moduleName: string, deps: TextSpamerDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api
        this.notify = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().BilibiliLive?.ROOMID)
    }

    private get roomId(): number | undefined {
        return this.getRoomId()
    }

    private cleanUP(): void {
        if (this.timeoutId) {
            clearTimeout(this.timeoutId)
            this.timeoutId = null
        }
        if (this.timeLimitId) {
            clearTimeout(this.timeLimitId)
            this.timeLimitId = null
        }
    }

    private createCycleSender(
        msgs: string[],
        roomid: number,
        timeintervalMin: number,
        timeintervalMax: number,
        randomize: boolean,
        generation: number
    ): void {
        let currentIndex = 0

        const sendNext = async () => {
            if (generation !== this.runGeneration) return
            if (!this.moduleStore.runningState.TextSpam) {
                this.cleanUP()
                return
            }
            await sendTextDanmaku(
                msgs[currentIndex],
                roomid,
                this.moduleStore.moduleConfig.setting.danmakuDetail.enable,
                this.logger,
                { api: this.api, notify: this.notify }
            )
            if (generation !== this.runGeneration) return
            if (!this.moduleStore.runningState.TextSpam) {
                this.cleanUP()
                return
            }
            currentIndex = (currentIndex + 1) % msgs.length

            const delay = randomize
                ? getRandomInterval(timeintervalMin, timeintervalMax)
                : timeintervalMin
            this.timeoutId = setTimeout(sendNext, delay)
        }

        void sendNext()
    }

    public start(): void {
        this.cleanUP()
        const generation = ++this.runGeneration
        const roomid = this.roomId
        if (!roomid) {
            this.moduleStore.runningState.TextSpam = false
            return
        }

        this.moduleStore.runningState.TextSpam = true
        const msgs = splitAndSliceDanmaku(this.textConfig.msg, this.textConfig.textinterval)
        const timeintervalMin = formatTime(this.textConfig.timeinterval)
        const timeintervalMax = formatTime(this.textConfig.timeintervalMax)
        const timelimit = formatTime(this.textConfig.timelimit)

        this.createCycleSender(
            msgs,
            roomid,
            timeintervalMin,
            timeintervalMax,
            this.textConfig.randomize,
            generation
        )

        if (timelimit > 0) {
            this.timeLimitId = setTimeout(() => {
                if (generation !== this.runGeneration) return
                this.stop()
            }, timelimit)
        }
    }

    public stop(): void {
        this.runGeneration++
        this.moduleStore.runningState.TextSpam = false
        this.cleanUP()
        this.logger.log('文字独轮车已停止')
    }

    public async run(): Promise<void> {
        this.runGeneration++
        this.moduleStore.runningState.TextSpam = false
        this.cleanUP()
    }
}

export default TextSpamer
