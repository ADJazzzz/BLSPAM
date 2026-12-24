<script setup lang="ts">
import { computed, onUnmounted, shallowRef, watch } from 'vue'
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
import {
    mountControlPanelButtonSlot,
    mountQuickSendBarSlot,
    setQuickSendBarHostActive
} from './adapters/biliDom'
import { useBiliStore } from './stores/useBiliStore'
import { useModuleStore } from './stores/useModuleStore'
import { useQuickSendStore } from './stores/useQuickSendStore'
import { useUIStore } from './stores/useUIStore'
import ControlPanelButton from './components/ControlPanelButton.vue'
import PanelMenu from './components/PanelMenu.vue'
import PanelContent from './components/PanelContent.vue'
import QuickSendBar from './components/QuickSendBar.vue'
import Logger from './utils/logger'
import { GM_addStyle } from '$'
import { resolveQuickSendItems } from './utils/ui/quickSend'
import { BILI_PALETTE, getBiliThemeConfig } from './utils/ui/theme'

const logger = new Logger('App')
const uiStore = useUIStore()
const biliStore = useBiliStore()
const moduleStore = useModuleStore()
const quickSendStore = useQuickSendStore()
uiStore.uiConfig.isShowPanel = false
uiStore.startThemeSync()

const buttonSlot = shallowRef<Element | null>(null)
const quickSendSlot = shallowRef<HTMLElement | null>(null)
const isQuickSendCollapsed = shallowRef(false)
const isLeftPartSlot = computed(
    () => buttonSlot.value?.classList.contains('icon-left-part') ?? false
)
const quickSendItems = computed(() =>
    resolveQuickSendItems(
        quickSendStore.getRoomQuickSendEntries(biliStore.currentRoomId),
        moduleStore.moduleConfig.Favorites.favoritesTabPanels,
        biliStore.emotionData
    )
)
const showChatQuickSendBar = computed(
    () =>
        Boolean(biliStore.loginInfo?.isLogin && biliStore.cookies) &&
        quickSendItems.value.length > 0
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

const stopMountQuickSendSlot = mountQuickSendBarSlot((slot) => {
    quickSendSlot.value = slot
})

watch(
    [quickSendSlot, showChatQuickSendBar, isQuickSendCollapsed],
    ([slot, active, collapsed]) => {
        setQuickSendBarHostActive(slot, Boolean(slot && active), !collapsed)
    },
    { immediate: true }
)

onUnmounted(() => {
    stopMountButtonSlot()
    stopMountQuickSendSlot()
    buttonSlot.value = null
    quickSendSlot.value = null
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
                <Teleport v-if="quickSendSlot && showChatQuickSendBar" :to="quickSendSlot">
                    <QuickSendBar
                        :items="quickSendItems"
                        @update:collapsed="(val) => (isQuickSendCollapsed = val)"
                    />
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
                            content-style="max-height: 360px; padding-top: 8px"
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
