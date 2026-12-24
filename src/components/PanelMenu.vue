<script setup lang="ts">
import { computed, h } from 'vue'
import type { Component } from 'vue'
import { NBadge, NIcon, NMenu } from 'naive-ui'
import type { MenuOption } from 'naive-ui'
import { useModuleStore } from '@/stores/useModuleStore'
import { useUIStore } from '../stores/useUIStore'
import TextIcon from '@/assets/TextIcon.svg?component'
import EmotionIcon from '@/assets/EmotionIcon.svg?component'
import FavoritesIcon from '@/assets/FavoritesIcon.svg?component'
import QuickSendIcon from '@/assets/QuickSendIcon.svg?component'
import RoomsIcon from '@/assets/RoomsIcon.svg?component'
import SettingIcon from '@/assets/SettingIcon.svg?component'

const uiStore = useUIStore()
const moduleStore = useModuleStore()

function renderIcon(icon: Component) {
    return () => h(NIcon, null, { default: () => h(icon) })
}

const menuOptions = computed<MenuOption[]>(() => [
    {
        label: '文字',
        key: 'TextView',
        icon: renderIcon(TextIcon)
    },
    {
        label: '表情',
        key: 'EmotionView',
        icon: renderIcon(EmotionIcon)
    },
    {
        label: '收藏夹',
        key: 'FavoritesView',
        icon: renderIcon(FavoritesIcon)
    },
    {
        label: '快捷发送',
        key: 'QuickSendView',
        icon: renderIcon(QuickSendIcon)
    },
    {
        label: '活跃直播间',
        key: 'RoomsView',
        icon: () =>
            h(
                NBadge,
                {
                    dot: true,
                    show: uiStore.runningRoomCount > 0 || moduleStore.isAnySpamerRunning,
                    type: 'success',
                    processing: true,
                    offset: [-2, 2]
                },
                {
                    default: () => h(NIcon, null, { default: () => h(RoomsIcon) })
                }
            )
    },
    {
        label: '全局设置',
        key: 'SettingView',
        icon: renderIcon(SettingIcon)
    }
])
</script>

<template>
    <n-menu
        :collapsed-width="64"
        :collapsed-icon-size="22"
        :options="menuOptions"
        @update:value="uiStore.updateMenuValue"
        v-model:value="uiStore.uiConfig.activeMenuIndex"
    />
</template>
