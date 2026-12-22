import { h, render, Fragment } from 'vue'
import { NButton, NIcon, NConfigProvider } from 'naive-ui'
import type { MessageApi, NotificationApi } from 'naive-ui'
import {
    createDanmakuActionContainer,
    createDanmakuMenuController,
    observeDanmakuList,
    type DanmakuMenuController
} from '@/adapters/biliDom'
import { biliApi } from '@/modules/biliApi'
import { sendWithFeedback } from '@/modules/sendWithFeedback'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import { BILI_PALETTE, getBiliThemeConfig } from '@/utils/ui/theme'
import { useBiliStore } from '@/stores/useBiliStore'
import { useUIStore } from '@/stores/useUIStore'
import type { BiliAPIMethods } from '@/types'
import PlusIcon from './assets/PlusIcon.svg?component'
import CopyIcon from './assets/CopyIcon.svg?component'
import BaseModule, { type BaseModuleDeps } from '@/modules/BaseModule'

export interface DanmakuDiscreteAPI {
    message: Pick<MessageApi, 'error' | 'success'>
    notification: Pick<NotificationApi, 'error'>
}

export interface DanmakuModulesDeps extends BaseModuleDeps {
    api?: Pick<BiliAPIMethods, 'sendMsg'>
    notify?: () => DanmakuDiscreteAPI
    getRoomId?: () => number | undefined
    getTheme?: () => 'light' | 'dark'
}

class danmakuModules extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.danmakuModules
    private api: Pick<BiliAPIMethods, 'sendMsg'>
    private notify: () => DanmakuDiscreteAPI
    private getRoomId: () => number | undefined
    private getTheme: () => 'light' | 'dark'
    private menuController: DanmakuMenuController
    private mountedContainers = new Map<HTMLElement, HTMLElement>()
    private stopObserving: (() => void) | null = null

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
        this.menuController = createDanmakuMenuController({
            theme: {
                textColor: BILI_PALETTE.light.text2,
                textHoverColor: BILI_PALETTE.brandPink,
                itemHoverBg: BILI_PALETTE.light.menuItemHoverBg,
                darkTextColor: BILI_PALETTE.dark.menuItemText,
                darkTextHoverColor: BILI_PALETTE.brandPink,
                darkItemHoverBg: BILI_PALETTE.dark.menuItemHoverBg
            },
            onRepeat: (msg) => void this.dmRepeat(msg),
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

    private dmOB() {
        this.stopObserving?.()
        this.stopObserving = observeDanmakuList({
            onInvalid: (node, reason) => this.handleInvalidNode(node, reason),
            onDanmaku: (node, msg) => {
                if (this.config.mode === 'menu') {
                    node.addEventListener('click', () => this.menuController.show(msg))
                } else {
                    this.renderDirectly(node, msg)
                }
            },
            onRemoved: (node) => this.unmountDirect(node)
        })
    }

    private renderDirectly(node: HTMLElement, msg: string) {
        const btnContainer = createDanmakuActionContainer(node)
        if (!btnContainer) return
        this.unmountDirect(node)
        this.mountedContainers.set(node, btnContainer)

        const { theme, themeOverrides } = getBiliThemeConfig(this.getTheme())
        render(
            h(
                NConfigProvider,
                {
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
                    },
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

    private async dmCopy(msg: string) {
        try {
            await navigator.clipboard.writeText(msg)
            this.discreteAPI.message.success(`弹幕 ${msg} 已复制`, { duration: 2500 })
        } catch (error) {
            this.logger.log('复制到剪切板失败', error)
        }
    }

    public async run() {
        if (this.config.enable) {
            this.dmOB()
        }
    }
}

export default danmakuModules
