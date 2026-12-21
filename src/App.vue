<script setup lang="ts">
import { computed, h, render, watchEffect } from 'vue'
import {
    NButton,
    NIcon,
    NBadge,
    NPopover,
    NConfigProvider,
    NMessageProvider,
    NDialogProvider,
    zhCN,
    NModal,
    NLayout,
    NLayoutSider,
    NLayoutContent
} from 'naive-ui'
import { dq, pollingQuery } from './utils/dom'
import { useUIStore } from './stores/useUIStore'
import { useBiliStore } from './stores/useBiliStore'
import { useModuleStore } from './stores/useModuleStore'
import AppIcon from './assets/AppIcon.svg?component'
import PanelMenu from './components/PanelMenu.vue'
import PanelContent from './components/PanelContent.vue'
import Logger from './utils/logger'
import { GM_addStyle } from '$'
import { formatRoomInfoText, getRoomStatusText } from './utils/ui'
import { BILI_PALETTE, getBiliThemeConfig } from './utils/ui/theme'

const logger = new Logger('App')
const uiStore = useUIStore()
const moduleStore = useModuleStore()
uiStore.uiConfig.isShowPanel = false
uiStore.startThemeSync()
uiStore.multiSync()

const themeConfig = computed(() => getBiliThemeConfig(uiStore.uiConfig.theme))
const modalLayoutStyle = computed(() => {
    const palette = uiStore.uiConfig.theme === 'dark' ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        borderRadius: '8px',
        overflow: 'hidden',
        border: `1px solid ${palette.border}`,
        boxShadow: palette.modalShadow
    }
})

const getRoomInfoText = () => {
    const list = uiStore.uiConfig.roomInfo

    if (list.length) return formatRoomInfoText(list)

    const roomID = useBiliStore().BilibiliLive?.ROOMID
    const uname = useBiliStore().masterInfo?.info?.uname
    if (uname && roomID) {
        return formatRoomInfoText([
            {
                uname,
                roomid: roomID,
                statusText: getRoomStatusText(moduleStore.moduleConfig),
                updateTime: Date.now()
            }
        ])
    }

    return formatRoomInfoText([])
}

const renderAppBtn = () => {
    pollingQuery(
        document,
        '#control-panel-ctnr-box .icon-left-part, #control-panel-ctnr-box .icon-right-part',
        300,
        1200,
        true
    )
        .then((eleContent) => {
            const appStyle = eleContent.classList.contains('icon-left-part')
                ? {
                      marginLeft: '4px',
                      display: 'inline-block'
                  }
                : {
                      marginLeft: '5px',
                      display: 'inline-flex',
                      alignItems: 'center'
                  }

            watchEffect(() => {
                const roomInfoText = getRoomInfoText()
                const buttonNode = h(
                    NConfigProvider,
                    {
                        theme: themeConfig.value.theme,
                        themeOverrides: themeConfig.value.themeOverrides,
                        style: {
                            display: 'inline-flex',
                            alignItems: 'center',
                            flexShrink: 0
                        }
                    },
                    {
                        default: () =>
                            h(
                                NButton,
                                {
                                    class: 'blspam_app_btn',
                                    text: true,
                                    style: appStyle,
                                    focusable: false,
                                    bordered: false,
                                    onClick: () => {
                                        if (!useBiliStore().loginInfo?.isLogin) {
                                            uiStore.uiConfig.isShowPanel = false
                                        } else {
                                            uiStore.uiConfig.isShowPanel = true
                                        }
                                    }
                                },
                                {
                                    default: () =>
                                        h(
                                            NPopover,
                                            {
                                                trigger: 'hover'
                                            },
                                            {
                                                trigger: () =>
                                                    h(
                                                        NBadge,
                                                        {
                                                            dot: true,
                                                            processing: true,
                                                            offset: [-1, 2],
                                                            type:
                                                                moduleStore.moduleConfig.TextSpam
                                                                    .enable ||
                                                                moduleStore.moduleConfig.EmotionSpam
                                                                    .enable ||
                                                                moduleStore.moduleConfig.Favorites
                                                                    .enable
                                                                    ? 'success'
                                                                    : useBiliStore().loginInfo
                                                                            ?.isLogin &&
                                                                        useBiliStore().cookies
                                                                      ? 'info'
                                                                      : 'error'
                                                        },
                                                        {
                                                            default: () =>
                                                                h(NIcon, {
                                                                    component: AppIcon,
                                                                    size: 24
                                                                })
                                                        }
                                                    ),
                                                default: () => roomInfoText
                                            }
                                        )
                                }
                            )
                    }
                )
                render(buttonNode, eleContent)
            })
        })
        .catch((error) => {
            logger.error('渲染入口按钮失败', error)
        })
}
const handleUpdateCollapse = (collapsed: boolean) => {
    uiStore.uiConfig.isCollapsed = collapsed
}

const initAppBtn = () => {
    const controlPanel = dq('#control-panel-ctnr-box')
    if (!controlPanel) return false

    renderAppBtn()
    logger.info('初始化完成')
    return true
}

if (!initAppBtn()) {
    new MutationObserver((_mutationsList, observer) => {
        if (initAppBtn()) {
            observer.disconnect()
        }
    }).observe(document.body, { childList: true, subtree: true })
}
// n-config-provider 的 preflight-style-disabled 属性不知道为什么不生效，只能这样了
GM_addStyle('body { font-size: 12px }')
</script>

<template>
    <!-- <n-config-provider :locale="zhCN" preflight-style-disabled> -->
    <n-config-provider
        :locale="zhCN"
        :theme="themeConfig.theme"
        :theme-overrides="themeConfig.themeOverrides"
    >
        <n-message-provider>
            <n-dialog-provider>
                <n-modal v-model:show="uiStore.uiConfig.isShowPanel" style="max-width: 1200px">
                    <n-layout has-sider :style="modalLayoutStyle">
                        <n-layout-sider
                            bordered
                            show-trigger
                            collapse-mode="width"
                            :collapsed-width="64"
                            :width="240"
                            :native-scrollbar="false"
                            content-style="max-height: 320px; padding-top: 8px"
                            :collapsed="uiStore.uiConfig.isCollapsed"
                            :on-update:collapsed="handleUpdateCollapse"
                        >
                            <PanelMenu />
                        </n-layout-sider>
                        <n-layout-content content-style="padding: 24px;">
                            <PanelContent />
                        </n-layout-content>
                    </n-layout>
                </n-modal>
            </n-dialog-provider>
        </n-message-provider>
    </n-config-provider>
</template>
