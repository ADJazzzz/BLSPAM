import _ from 'lodash'
import { BILIAPI } from '@/utils/bili'
import { useDiscreteAPI } from '@/utils/ui'
import { useBiliStore } from '@/stores/useBiliStore'
import { sliceDanmaku } from '@/utils/danmaku'
import BaseModule from '../BaseModule'

type SpamArea = 'text' | 'favorites'

interface SpamConfig {
    enable: boolean
    timeinterval: number
}

interface PanelWithMsgs {
    msgs: string[]
    timeinterval: number
    timeintervalMax: number
    randomize: boolean
}

class TextSpamer extends BaseModule {
    private textConfig = this.moduleStore.moduleConfig.TextSpam
    private favoritesConfig = this.moduleStore.moduleConfig.Favorites
    private timeoutId: NodeJS.Timeout | null = null
    private timeLimitId: NodeJS.Timeout | null = null
    private runGeneration = 0

    private get roomId(): number | undefined {
        return useBiliStore().BilibiliLive?.ROOMID
    }

    private getRandomInterval(min: number, max: number): number {
        if (max > min) {
            return Math.floor(Math.random() * (max - min + 1) + min)
        }
        return min
    }

    private splitLines(msg: string): string[] {
        return msg.split('\n').filter((line) => line.length > 0)
    }

    private splitAndSliceDanmaku(msg: string): string[] {
        return this.splitLines(msg).flatMap((line) =>
            sliceDanmaku(line, this.textConfig.textinterval)
        )
    }

    private getEnabledPanelsInOrder(): PanelWithMsgs[] {
        const panels = this.favoritesConfig.favoritesTabPanels
        const order = this.favoritesConfig.enabledOrder
        return order
            .map((key) => panels.find((p) => p.key === key && p.enabled && p.msg))
            .filter((p): p is NonNullable<typeof p> => !!p)
            .map((p) => ({
                msgs: this.splitAndSliceDanmaku(p.msg),
                timeinterval: p.timeinterval,
                timeintervalMax: p.timeintervalMax,
                randomize: p.randomize
            }))
    }

    private formatTime(seconds: number): number {
        return seconds * 1000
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

    private async sendMsg(message: string, roomid: number): Promise<boolean> {
        try {
            const response = await BILIAPI.sendMsg(message, roomid)
            const { notification } = useDiscreteAPI(
                ['notification'],
                !this.moduleStore.moduleConfig.setting.danmakuDetail.enable
            )

            if (response.code === 0) {
                this.logger.log(`弹幕 ${message} 发送成功`, response)
                return true
            }

            this.logger.error(`弹幕 ${message} 发送失败`, response)
            notification.error({
                closable: false,
                content: `弹幕"${message}"发送失败: ${response.message}`,
                duration: 3000
            })
            return false
        } catch (error) {
            this.logger.error(`弹幕 ${message} 发送失败`, error)
            return false
        }
    }

    private createCycleSender(
        msgs: string[],
        roomid: number,
        timeintervalMin: number,
        timeintervalMax: number,
        randomize: boolean,
        config: SpamConfig,
        generation: number
    ): void {
        let currentIndex = 0

        const sendNext = async () => {
            if (generation !== this.runGeneration) return
            if (!config.enable) {
                this.cleanUP()
                return
            }
            await this.sendMsg(msgs[currentIndex], roomid)
            if (generation !== this.runGeneration) return
            if (!config.enable) {
                this.cleanUP()
                return
            }
            currentIndex = (currentIndex + 1) % msgs.length

            const delay = randomize
                ? this.getRandomInterval(timeintervalMin, timeintervalMax)
                : timeintervalMin
            this.timeoutId = setTimeout(sendNext, delay)
        }

        sendNext()
    }

    private async startTextSpam(): Promise<void> {
        this.cleanUP()
        const generation = ++this.runGeneration
        if (!this.roomId) {
            this.textConfig.enable = false
            return
        }

        this.textConfig.enable = true
        const msgs = this.splitAndSliceDanmaku(this.textConfig.msg)
        const timeintervalMin = this.formatTime(this.textConfig.timeinterval)
        const timeintervalMax = this.formatTime(this.textConfig.timeintervalMax)
        const timelimit = this.formatTime(this.textConfig.timelimit)

        this.createCycleSender(
            msgs,
            this.roomId,
            timeintervalMin,
            timeintervalMax,
            this.textConfig.randomize,
            this.textConfig,
            generation
        )

        if (timelimit > 0) {
            this.timeLimitId = setTimeout(() => {
                if (generation !== this.runGeneration) return
                this.stop('text')
            }, timelimit)
        }
    }

    private async startFavoritesSpam(): Promise<void> {
        this.cleanUP()
        const generation = ++this.runGeneration
        if (!this.roomId) {
            this.favoritesConfig.enable = false
            return
        }

        const enabledPanels = this.getEnabledPanelsInOrder()
        if (enabledPanels.length === 0) {
            this.favoritesConfig.enable = false
            return
        }

        this.favoritesConfig.enable = true
        const msgIndices = new Array(enabledPanels.length).fill(0)
        let panelIndex = 0

        const sendNext = async () => {
            if (generation !== this.runGeneration) return
            if (!this.favoritesConfig.enable) {
                this.cleanUP()
                return
            }

            const panel = enabledPanels[panelIndex]
            if (panel.msgs.length > 0) {
                const msgIndex = msgIndices[panelIndex]
                await this.sendMsg(panel.msgs[msgIndex], this.roomId!)
                if (generation !== this.runGeneration) return
                if (!this.favoritesConfig.enable) {
                    this.cleanUP()
                    return
                }
                msgIndices[panelIndex] = (msgIndex + 1) % panel.msgs.length
            }

            panelIndex = (panelIndex + 1) % enabledPanels.length
            const nextPanel = enabledPanels[panelIndex]

            const delayMin = this.formatTime(nextPanel.timeinterval)
            const delayMax = this.formatTime(nextPanel.timeintervalMax)
            const delay = nextPanel.randomize
                ? this.getRandomInterval(delayMin, delayMax)
                : delayMin

            this.timeoutId = setTimeout(sendNext, delay)
        }

        const firstPanel = enabledPanels[0]
        const firstDelayMin = this.formatTime(firstPanel.timeinterval)
        const firstDelayMax = this.formatTime(firstPanel.timeintervalMax)
        const firstDelay = firstPanel.randomize
            ? this.getRandomInterval(firstDelayMin, firstDelayMax)
            : firstDelayMin

        this.timeoutId = setTimeout(sendNext, firstDelay)
    }

    public start(area: SpamArea): void {
        if (area === 'text') {
            void this.startTextSpam()
        } else {
            void this.startFavoritesSpam()
        }
    }

    public stop(area: SpamArea): void {
        const config = area === 'text' ? this.textConfig : this.favoritesConfig
        const log = area === 'text' ? '文字独轮车已停止' : '收藏夹独轮车已停止'

        this.runGeneration++
        config.enable = false
        this.cleanUP()
        this.logger.log(log)
    }

    public async run(): Promise<void> {
        this.runGeneration++
        this.cleanUP()
    }
}

export default TextSpamer
