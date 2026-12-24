<script lang="ts">
import { defineComponent } from 'vue'
import TextView from './TextView.vue'
import EmotionView from './EmotionView.vue'
import FavoritesView from './FavoritesView.vue'
import QuickSendView from './QuickSendView.vue'
import RoomsView from './RoomsView.vue'
import SettingView from './SettingView.vue'
import { useUIStore } from '@/stores/useUIStore'

export default defineComponent({
    components: {
        TextView,
        FavoritesView,
        EmotionView,
        QuickSendView,
        RoomsView,
        SettingView
    },
    setup() {
        const uiStore = useUIStore()
        return {
            uiStore
        }
    }
})
</script>

<template>
    <component :is="uiStore.uiConfig.activeMenuIndex"></component>
</template>
