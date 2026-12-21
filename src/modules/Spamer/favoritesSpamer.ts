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
}

class FavoritesSpamer extends BaseModule {
    private favoritesConfig = this.moduleStore.moduleConfig.Favorites
    private textConfig = this.moduleStore.moduleConfig.TextSpam
    private timeoutId: NodeJS.Timeout | null = null
    private runGeneration = 0
    private api?: TextDanmakuApi
    private notify?: NotifyResolver
    private getRoomId: () => number | undefined

    constructor(moduleName: string, deps: FavoritesSpamerDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api
        this.notify = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().BilibiliLive?.ROOMID)
    }

    private get roomId(): number | undefined {
        return this.getRoomId()
    }

    private getEnabledPanelsInOrder(): PanelWithMsgs[] {
        const panels = this.favoritesConfig.favoritesTabPanels
        const order = this.favoritesConfig.enabledOrder
        return order
            .map((key) => panels.find((p) => p.key === key && p.enabled && p.msg))
            .filter((p): p is NonNullable<typeof p> => !!p)
            .map((p) => ({
                msgs: splitAndSliceDanmaku(p.msg, this.textConfig.textinterval),
                timeinterval: p.timeinterval,
                timeintervalMax: p.timeintervalMax,
                randomize: p.randomize
            }))
    }

    private cleanUP(): void {
        if (this.timeoutId) {
            clearTimeout(this.timeoutId)
            this.timeoutId = null
        }
    }

    public start(): void {
        this.cleanUP()
        const generation = ++this.runGeneration
        const roomid = this.roomId
        if (!roomid) {
            this.moduleStore.runningState.Favorites = false
            return
        }

        const enabledPanels = this.getEnabledPanelsInOrder()
        if (enabledPanels.length === 0) {
            this.moduleStore.runningState.Favorites = false
            return
        }

        this.moduleStore.runningState.Favorites = true
        const msgIndices = new Array(enabledPanels.length).fill(0)
        let panelIndex = 0

        const sendNext = async () => {
            if (generation !== this.runGeneration) return
            if (!this.moduleStore.runningState.Favorites) {
                this.cleanUP()
                return
            }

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
                if (generation !== this.runGeneration) return
                if (!this.moduleStore.runningState.Favorites) {
                    this.cleanUP()
                    return
                }
                msgIndices[panelIndex] = (msgIndex + 1) % panel.msgs.length
            }

            panelIndex = (panelIndex + 1) % enabledPanels.length
            const nextPanel = enabledPanels[panelIndex]

            const delayMin = formatTime(nextPanel.timeinterval)
            const delayMax = formatTime(nextPanel.timeintervalMax)
            const delay = nextPanel.randomize ? getRandomInterval(delayMin, delayMax) : delayMin

            this.timeoutId = setTimeout(sendNext, delay)
        }

        const firstPanel = enabledPanels[0]
        const firstDelayMin = formatTime(firstPanel.timeinterval)
        const firstDelayMax = formatTime(firstPanel.timeintervalMax)
        const firstDelay = firstPanel.randomize
            ? getRandomInterval(firstDelayMin, firstDelayMax)
            : firstDelayMin

        this.timeoutId = setTimeout(sendNext, firstDelay)
    }

    public stop(): void {
        this.runGeneration++
        this.moduleStore.runningState.Favorites = false
        this.cleanUP()
        this.logger.log('收藏夹独轮车已停止')
    }

    public async run(): Promise<void> {
        this.runGeneration++
        this.moduleStore.runningState.Favorites = false
        this.cleanUP()
    }
}

export default FavoritesSpamer
