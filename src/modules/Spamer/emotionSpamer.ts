import { BILIAPI } from '@/utils/bili'
import { useDiscreteAPI } from '@/utils/ui'
import { useBiliStore } from '@/stores/useBiliStore'
import BaseModule from '../BaseModule'

class EmotionSpamer extends BaseModule {
    config = this.moduleStore.moduleConfig.EmotionSpam
    private timeoutId: NodeJS.Timeout | null = null
    private timeLimitId: NodeJS.Timeout | null = null
    private runGeneration = 0

    private formatTime(time: number): number {
        return time * 1000
    }

    private getRandomInterval(min: number, max: number): number {
        if (max > min) {
            return Math.floor(Math.random() * (max - min + 1) + min)
        }
        return min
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

    private cycleSendEmotion(
        emotions: string[],
        roomid: number,
        timeintervalMin: number,
        timeintervalMax: number,
        timelimit: number,
        randomize: boolean,
        generation: number
    ): void {
        let currentIndex = 0

        const sendEmotion = async (emotion: string) => {
            try {
                const response = await BILIAPI.sendEmotion(emotion, roomid)
                const { notification } = useDiscreteAPI(
                    ['notification'],
                    !this.moduleStore.moduleConfig.setting.danmakuDetail.enable
                )
                if (response.code === 0) {
                    this.logger.log(`表情 ${emotion} 发送成功`, response)
                } else {
                    this.logger.error(`表情 ${emotion} 发送失败`, response)
                    notification.error({
                        closable: false,
                        content: `表情"${emotion}"发送失败: ${response.message}`,
                        duration: 3000
                    })
                }
            } catch (error) {
                this.logger.error(`表情 ${emotion} 发送失败`, error)
            }
        }

        const sendNextEmotion = async () => {
            if (generation !== this.runGeneration) return
            if (!this.moduleStore.runningState.EmotionSpam) {
                this.cleanUP()
                return
            }

            if (currentIndex < emotions.length) {
                await sendEmotion(emotions[currentIndex])
                if (generation !== this.runGeneration) return
                if (!this.moduleStore.runningState.EmotionSpam) {
                    this.cleanUP()
                    return
                }
                currentIndex++
            }
            if (currentIndex >= emotions.length) {
                currentIndex = 0
            }
            const delay = randomize
                ? this.getRandomInterval(timeintervalMin, timeintervalMax)
                : timeintervalMin
            this.timeoutId = setTimeout(sendNextEmotion, delay)
        }

        void sendNextEmotion()

        if (timelimit > 0) {
            this.timeLimitId = setTimeout(() => {
                if (generation !== this.runGeneration) return
                this.stop()
            }, timelimit)
        }
    }

    public start(): void {
        this.cleanUP()
        const generation = ++this.runGeneration
        const roomid = useBiliStore().BilibiliLive?.ROOMID
        if (!roomid) {
            this.moduleStore.runningState.EmotionSpam = false
            return
        }

        this.moduleStore.runningState.EmotionSpam = true
        const formattedTimeIntervalMin = this.formatTime(this.config.timeinterval)
        const formattedTimeIntervalMax = this.formatTime(this.config.timeintervalMax)
        const formattedTime = this.formatTime(this.config.timelimit)
        const msg = this.config.msgByRoom[String(roomid)] ?? []
        this.cycleSendEmotion(
            msg,
            roomid,
            formattedTimeIntervalMin,
            formattedTimeIntervalMax,
            formattedTime,
            this.config.randomize,
            generation
        )
    }

    public stop(): void {
        this.runGeneration++
        this.moduleStore.runningState.EmotionSpam = false
        this.cleanUP()
        this.logger.log('表情独轮车已停止')
    }

    public async run(): Promise<void> {
        this.runGeneration++
        this.moduleStore.runningState.EmotionSpam = false
        this.cleanUP()
    }
}

export default EmotionSpamer
