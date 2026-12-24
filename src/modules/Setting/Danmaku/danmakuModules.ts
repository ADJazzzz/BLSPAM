import { h, render, Fragment, watch, type WatchStopHandle } from 'vue'
import { NButton, NIcon, NConfigProvider } from 'naive-ui'
import type { MessageApi, NotificationApi } from 'naive-ui'
import {
    createDanmakuActionContainer,
    createDanmakuMenuController,
    observeDanmakuList,
    type DanmakuMenuController,
    type DanmakuMenuTarget,
    type DanmakuPayload
} from '@/adapters/biliDom'
import { biliApi } from '@/modules/biliApi'
import { sendWithFeedback } from '@/modules/sendWithFeedback'
import { buildAvailableEmotionIndex, matchAvailableEmotion } from '@/utils/emotion'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import { BILI_PALETTE, getBiliThemeConfig } from '@/utils/ui/theme'
import { useBiliStore } from '@/stores/useBiliStore'
import { useUIStore } from '@/stores/useUIStore'
import type { BiliAPIMethods, BiliAPIResponse } from '@/types'
import PlusIcon from './assets/PlusIcon.svg?component'
import CopyIcon from './assets/CopyIcon.svg?component'
import BaseModule, { type BaseModuleDeps } from '@/modules/BaseModule'

export interface DanmakuDiscreteAPI {
    message: Pick<MessageApi, 'error' | 'success'>
    notification: Pick<NotificationApi, 'error'>
}

export interface DanmakuModulesDeps extends BaseModuleDeps {
    api?: Pick<BiliAPIMethods, 'sendMsg' | 'sendEmotion'>
    notify?: () => DanmakuDiscreteAPI
    getRoomId?: () => number | undefined
    getTheme?: () => 'light' | 'dark'
    getEmotionData?: () => BiliAPIResponse.GetEmoticons.EmoticonPackage[]
    observeList?: typeof observeDanmakuList
    createMenuController?: typeof createDanmakuMenuController
    createActionContainer?: typeof createDanmakuActionContainer
}

class danmakuModules extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.danmakuModules
    private api: Pick<BiliAPIMethods, 'sendMsg' | 'sendEmotion'>
    private notify: () => DanmakuDiscreteAPI
    private getRoomId: () => number | undefined
    private getTheme: () => 'light' | 'dark'
    private getEmotionData: () => BiliAPIResponse.GetEmoticons.EmoticonPackage[]
    private observeList: typeof observeDanmakuList
    private createActionContainer: typeof createDanmakuActionContainer
    private menuController: DanmakuMenuController
    private mountedContainers = new Map<HTMLElement, HTMLElement>()
    private menuListeners = new Map<HTMLElement, () => void>()
    private stopObserving: (() => void) | null = null
    private stopConfigWatcher: WatchStopHandle | null = null

    private get discreteAPI(): DanmakuDiscreteAPI {
        return this.notify()
    }

    constructor(moduleName: string, deps: DanmakuModulesDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.notify =
            deps.notify ?? (() => useDiscreteAPI(['message', 'notification']) as DanmakuDiscreteAPI)
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.getTheme = deps.getTheme ?? (() => useUIStore().uiConfig.theme)
        this.getEmotionData = deps.getEmotionData ?? (() => useBiliStore().emotionData)
        this.observeList = deps.observeList ?? observeDanmakuList
        this.createActionContainer = deps.createActionContainer ?? createDanmakuActionContainer
        const createMenu = deps.createMenuController ?? createDanmakuMenuController
        this.menuController = createMenu({
            theme: {
                textColor: BILI_PALETTE.light.text2,
                textHoverColor: BILI_PALETTE.brandPink,
                itemHoverBg: BILI_PALETTE.light.menuItemHoverBg,
                darkTextColor: BILI_PALETTE.dark.menuItemText,
                darkTextHoverColor: BILI_PALETTE.brandPink,
                darkItemHoverBg: BILI_PALETTE.dark.menuItemHoverBg
            },
            onRepeat: (msg) => void this.dmRepeat(msg),
            onEmotionRepeat: (emoticonUnique, displayLabel) =>
                void this.dmEmotionRepeat(emoticonUnique, displayLabel),
            onCopy: (msg) => void this.dmCopy(msg)
        })
    }

    private handleInvalidNode(node: HTMLElement, reason: 'missing_data' | 'missing_reply_uname') {
        const message =
            reason === 'missing_reply_uname'
                ? '弹幕节点数据异常，未找到回复用户名，请检查以下节点:'
                : '弹幕节点数据异常，请检查以下节点:'
        this.logger.error(message, node)
        this.discreteAPI.message.error('发生错误，详情查看控制台👀')
    }

    private unmountDirect(node: HTMLElement) {
        const container = this.mountedContainers.get(node)
        if (!container) return
        render(null, container)
        container.remove()
        this.mountedContainers.delete(node)
    }

    private unmountAllDirect() {
        for (const container of this.mountedContainers.values()) {
            render(null, container)
            container.remove()
        }
        this.mountedContainers.clear()
    }

    private bindMenuListener(node: HTMLElement, target: DanmakuMenuTarget | null) {
        this.unbindMenuListener(node)
        const listener = () => {
            if (target) {
                this.menuController.show(target)
            } else {
                this.menuController.clear()
            }
        }
        node.addEventListener('click', listener, true)
        this.menuListeners.set(node, listener)
    }

    private unbindMenuListener(node: HTMLElement) {
        const listener = this.menuListeners.get(node)
        if (!listener) return
        node.removeEventListener('click', listener, true)
        this.menuListeners.delete(node)
    }

    private unbindAllMenuListeners() {
        for (const [node, listener] of this.menuListeners.entries()) {
            node.removeEventListener('click', listener, true)
        }
        this.menuListeners.clear()
    }

    private deactivate() {
        this.stopObserving?.()
        this.stopObserving = null
        this.unmountAllDirect()
        this.unbindAllMenuListeners()
        this.menuController.dispose()
    }

    private getDirectProviderConfig() {
        const { theme, themeOverrides } = getBiliThemeConfig(this.getTheme())
        return {
            theme,
            themeOverrides: {
                ...themeOverrides,
                Button: {
                    ...themeOverrides.Button,
                    textColorHover: BILI_PALETTE.infoBlue,
                    textColorFocus: BILI_PALETTE.infoBlue,
                    textColorPressed: BILI_PALETTE.infoBluePressed,
                    textColorTextHover: BILI_PALETTE.infoBlue,
                    textColorTextFocus: BILI_PALETTE.infoBlue,
                    textColorTextPressed: BILI_PALETTE.infoBluePressed
                }
            }
        }
    }

    private dmOB(mode: 'menu' | 'direct') {
        this.deactivate()
        const availableEmotionIndex = buildAvailableEmotionIndex(this.getEmotionData())

        this.stopObserving = this.observeList({
            onInvalid: (node, reason) => this.handleInvalidNode(node, reason),
            onDanmaku: (node: HTMLElement, payload: DanmakuPayload) => {
                if (payload.kind === 'text') {
                    if (mode === 'menu') {
                        this.bindMenuListener(node, { kind: 'text', msg: payload.msg })
                    } else {
                        this.renderTextDirectly(node, payload.msg)
                    }
                    return
                }

                const matched = matchAvailableEmotion(payload, availableEmotionIndex)
                if (!matched) {
                    if (mode === 'menu') {
                        this.bindMenuListener(node, null)
                    }
                    return
                }

                const displayLabel = payload.label || matched.emoji || matched.emoticon_unique
                if (mode === 'menu') {
                    this.bindMenuListener(node, {
                        kind: 'emotion',
                        emoticonUnique: matched.emoticon_unique,
                        displayLabel
                    })
                } else {
                    this.renderEmotionDirectly(node, matched.emoticon_unique, displayLabel)
                }
            },
            onRemoved: (node) => {
                this.unmountDirect(node)
                this.unbindMenuListener(node)
            }
        })
    }

    private renderTextDirectly(node: HTMLElement, msg: string) {
        this.unmountDirect(node)
        const btnContainer = this.createActionContainer(node, 'text')
        if (!btnContainer) return
        this.mountedContainers.set(node, btnContainer)

        const { theme, themeOverrides } = this.getDirectProviderConfig()
        render(
            h(
                NConfigProvider,
                {
                    theme,
                    themeOverrides,
                    style: { marginLeft: '2px', paddingTop: '5px' }
                },
                {
                    default: () =>
                        h(Fragment, [
                            h(
                                NButton,
                                {
                                    text: true,
                                    bordered: false,
                                    onClick: (e: MouseEvent) => {
                                        e.stopPropagation()
                                        void this.dmCopy(msg)
                                    }
                                },
                                { default: () => h(NIcon, { component: CopyIcon, size: 16 }) }
                            ),
                            h(
                                NButton,
                                {
                                    text: true,
                                    bordered: false,
                                    onClick: (e: MouseEvent) => {
                                        e.stopPropagation()
                                        void this.dmRepeat(msg)
                                    }
                                },
                                { default: () => h(NIcon, { component: PlusIcon, size: 16 }) }
                            )
                        ])
                }
            ),
            btnContainer
        )
    }

    private renderEmotionDirectly(node: HTMLElement, emoticonUnique: string, displayLabel: string) {
        this.unmountDirect(node)
        const btnContainer = this.createActionContainer(node, 'emotion')
        if (!btnContainer) return
        this.mountedContainers.set(node, btnContainer)

        const { theme, themeOverrides } = this.getDirectProviderConfig()
        render(
            h(
                NConfigProvider,
                {
                    theme,
                    themeOverrides,
                    style: { display: 'inline-flex', alignItems: 'center' }
                },
                {
                    default: () =>
                        h(
                            NButton,
                            {
                                text: true,
                                bordered: false,
                                title: '表情+1',
                                'aria-label': '表情+1',
                                style: { lineHeight: 1 },
                                onClick: (e: MouseEvent) => {
                                    e.stopPropagation()
                                    void this.dmEmotionRepeat(emoticonUnique, displayLabel)
                                }
                            },
                            { default: () => h(NIcon, { component: PlusIcon, size: 16 }) }
                        )
                }
            ),
            btnContainer
        )
    }

    private async dmRepeat(msg: string) {
        const roomid = this.getRoomId()
        if (!roomid) return
        await sendWithFeedback({
            label: '弹幕',
            content: msg,
            send: () => this.api.sendMsg(msg, roomid),
            showDetail: true,
            logger: this.logger,
            notify: () => this.discreteAPI.notification,
            onSuccess: () => {
                this.discreteAPI.message.success(`弹幕 ${msg} 发送成功`, { duration: 2500 })
            }
        })
    }

    private async dmEmotionRepeat(emoticonUnique: string, displayLabel: string) {
        const roomid = this.getRoomId()
        if (!roomid) return
        await sendWithFeedback({
            label: '表情',
            content: displayLabel,
            send: () => this.api.sendEmotion(emoticonUnique, roomid),
            showDetail: true,
            logger: this.logger,
            notify: () => this.discreteAPI.notification,
            onSuccess: () => {
                this.discreteAPI.message.success(`表情 ${displayLabel} 发送成功`, {
                    duration: 2500
                })
            }
        })
    }

    private async dmCopy(msg: string) {
        try {
            await navigator.clipboard.writeText(msg)
            this.discreteAPI.message.success(`弹幕 ${msg} 已复制`, { duration: 2500 })
        } catch (error) {
            this.logger.log('复制到剪切板失败', error)
        }
    }

    public dispose(): void {
        if (this.stopConfigWatcher) {
            this.stopConfigWatcher()
            this.stopConfigWatcher = null
        }
        this.deactivate()
    }

    public async run(): Promise<void> {
        this.dispose()
        this.stopConfigWatcher = watch(
            () =>
                [
                    this.config.enable,
                    this.config.mode,
                    this.config.enable && this.config.mode === 'direct' ? this.getTheme() : null,
                    this.config.enable ? this.getEmotionData() : null
                ] as const,
            ([enable, mode]) => {
                if (enable) {
                    this.dmOB(mode)
                } else {
                    this.deactivate()
                }
            },
            { immediate: true }
        )
    }
}

export default danmakuModules
