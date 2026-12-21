import { h, render, Fragment } from 'vue'
import { NButton, NIcon, NConfigProvider } from 'naive-ui'
import type { MessageApi, NotificationApi } from 'naive-ui'
import { dq } from '@/utils/dom'
import { biliApi } from '@/modules/biliApi'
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
    private notifyOverride?: DanmakuModulesDeps['notify']
    private getRoomId: () => number | undefined
    private getTheme: () => 'light' | 'dark'

    // 缓存反馈组件，防止重复生成n-config-provider
    private _discreteAPI: DanmakuDiscreteAPI | null = null
    private get discreteAPI(): DanmakuDiscreteAPI {
        if (!this._discreteAPI) {
            this._discreteAPI = this.notifyOverride
                ? this.notifyOverride()
                : (useDiscreteAPI(['message', 'notification']) as DanmakuDiscreteAPI)
        }
        return this._discreteAPI
    }

    constructor(moduleName: string, deps: DanmakuModulesDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.notifyOverride = deps.notify
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().BilibiliLive?.ROOMID)
        this.getTheme = deps.getTheme ?? (() => useUIStore().uiConfig.theme)
    }

    private async dmOB() {
        const dmArea = dq('.chat-items')
        if (dmArea) {
            new MutationObserver((mutationsList) => {
                mutationsList.forEach((mutationsList) => {
                    Array.from(mutationsList.addedNodes).forEach((node) => {
                        if (
                            node instanceof HTMLElement &&
                            node.classList.contains('chat-item') &&
                            node.classList.contains('danmaku-item') &&
                            // 白字
                            (node.classList.length === 2 ||
                                // 舰长提督总督
                                (node.classList.contains('chat-colorful-bubble') &&
                                    node.classList.contains('has-bubble') &&
                                    node.classList.length === 4) ||
                                // 富哥
                                (node.classList.contains('has-bubble') &&
                                    node.classList.length === 3))
                        ) {
                            const danmaku = node.dataset.danmaku
                            const replyMid = node.dataset.replymid
                            if (danmaku === undefined || replyMid === undefined) {
                                this.logger.error('弹幕节点数据异常，请检查以下节点:', node)
                                this.discreteAPI.message.error('发生错误，详情查看控制台👀')
                                return
                            }

                            let msg = danmaku
                            if (replyMid !== '0') {
                                const replyUname = node
                                    .querySelector<HTMLElement>('[data-uname]')
                                    ?.getAttribute('data-uname')
                                if (replyUname) {
                                    msg = `@${replyUname} ${danmaku}`
                                } else {
                                    this.logger.error(
                                        '弹幕节点数据异常，未找到回复用户名，请检查以下节点:',
                                        node
                                    )
                                    this.discreteAPI.message.error('发生错误，详情查看控制台👀')
                                    return
                                }
                            }

                            if (this.config.mode === 'menu') {
                                node.addEventListener('click', () => this.renderMenu(msg))
                            } else {
                                this.renderDirectly(node, msg)
                            }
                        }
                    })
                })
            }).observe(dmArea, { childList: true, subtree: false })
        }
    }

    private renderDirectly(node: HTMLElement, msg: string) {
        const msgEle = node.querySelector('.danmaku-item-right')
        if (!msgEle) return
        const btnContainer = document.createElement('div')
        btnContainer.style.cssText = 'display: inline-block; vertical-align: middle;'
        msgEle.after(btnContainer)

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
                                        this.dmCopy(msg)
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
                                        this.dmRepeat(msg)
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

    private renderMenu(msg: string) {
        const dmMenu = dq('.danmaku-menu.p-fixed.ts-dot-4.p-relative.z-danmaku-menu')
        if (dmMenu) {
            dmMenu.querySelectorAll('.none-select').forEach((element) => {
                if (!element.querySelector('.dm-repeat')) {
                    const dmRepeat = document.createElement('div')
                    dmRepeat.style.cursor = 'pointer'
                    dmRepeat.style.padding = 10 + 'px'
                    dmRepeat.addEventListener('click', () => this.dmRepeat(msg))
                    dmRepeat.classList.add('dm-repeat')

                    const ATag = document.createElement('a')
                    ATag.style.color = BILI_PALETTE.infoBlue
                    ATag.innerText = '弹幕+1'

                    dmRepeat.appendChild(ATag)
                    element.appendChild(dmRepeat)
                }

                if (!element.querySelector('.danmaku-copy')) {
                    const danmakuCopy = document.createElement('div')
                    danmakuCopy.style.cursor = 'pointer'
                    danmakuCopy.style.padding = 10 + 'px'
                    danmakuCopy.addEventListener('click', () => this.dmCopy(msg))
                    danmakuCopy.classList.add('danmaku-copy')

                    const ATag = document.createElement('a')
                    ATag.style.color = BILI_PALETTE.infoBlue
                    ATag.innerText = '弹幕复制'

                    danmakuCopy.appendChild(ATag)
                    element.appendChild(danmakuCopy)
                }
            })

            new MutationObserver((mutationsList, observer) => {
                mutationsList.forEach((mutation) => {
                    if (mutation.attributeName === 'style') {
                        if ((dmMenu as HTMLElement).style.display === 'none') {
                            dmMenu
                                .querySelectorAll('.dm-repeat, .danmaku-copy')
                                .forEach((element) => {
                                    element.remove()
                                    observer.disconnect()
                                })
                        }
                    }
                })
            }).observe(dmMenu, { attributes: true, attributeFilter: ['style'] })
        }
    }

    private async dmRepeat(msg: string) {
        const roomid = this.getRoomId()
        if (roomid) {
            try {
                const response = await this.api.sendMsg(msg, roomid)
                const { message, notification } = this.discreteAPI
                if (response.code === 0) {
                    this.logger.log(`弹幕 ${msg} 发送成功`, response)
                    message.success(`弹幕 ${msg} 发送成功`, { duration: 2500 })
                } else {
                    this.logger.error(`弹幕 ${msg} 发送失败`, response)
                    notification.error({
                        closable: false,
                        content: `弹幕"${msg}"发送失败: ${response.message}`,
                        duration: 3000
                    })
                }
            } catch (error) {
                this.logger.error(`弹幕 ${msg} 发送失败`, error)
            }
        }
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
