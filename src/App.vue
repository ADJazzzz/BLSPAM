<script setup lang="ts">
import { computed, onUnmounted, shallowRef } from 'vue'
import {
    NConfigProvider,
    NMessageProvider,
    NDialogProvider,
    zhCN,
    NModal,
    NLayout,
    NLayoutSider,
    NLayoutContent
} from 'naive-ui'
import { mountControlPanelButtonSlot } from './adapters/biliDom'
import { useUIStore } from './stores/useUIStore'
import ControlPanelButton from './components/ControlPanelButton.vue'
import PanelMenu from './components/PanelMenu.vue'
import PanelContent from './components/PanelContent.vue'
import Logger from './utils/logger'
import { GM_addStyle } from '$'
import { BILI_PALETTE, getBiliThemeConfig } from './utils/ui/theme'

const logger = new Logger('App')
const uiStore = useUIStore()
uiStore.uiConfig.isShowPanel = false
uiStore.startThemeSync()

const buttonSlot = shallowRef<Element | null>(null)
const isLeftPartSlot = computed(
    () => buttonSlot.value?.classList.contains('icon-left-part') ?? false
)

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

const handleUpdateCollapse = (collapsed: boolean) => {
    uiStore.uiConfig.isCollapsed = collapsed
}

const stopMountButtonSlot = mountControlPanelButtonSlot(
    (eleContent) => {
        buttonSlot.value = eleContent
    },
    (error) => logger.error('渲染入口按钮失败', error),
    () => logger.info('初始化完成')
)

onUnmounted(() => {
    stopMountButtonSlot()
    buttonSlot.value = null
})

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
                <Teleport v-if="buttonSlot" :to="buttonSlot">
                    <ControlPanelButton :is-left-part="isLeftPartSlot" />
                </Teleport>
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
