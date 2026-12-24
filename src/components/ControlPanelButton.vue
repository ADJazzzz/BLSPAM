<script setup lang="ts">
import { computed } from 'vue'
import { NBadge, NButton, NIcon, NPopover } from 'naive-ui'
import AppIcon from '@/assets/AppIcon.svg?component'
import { useBiliStore } from '@/stores/useBiliStore'
import { useModuleStore } from '@/stores/useModuleStore'
import { useUIStore } from '@/stores/useUIStore'
import { formatRoomInfoText } from '@/utils/ui/roomInfoFormat'

const props = defineProps<{
    isLeftPart: boolean
}>()

const uiStore = useUIStore()
const biliStore = useBiliStore()
const moduleStore = useModuleStore()

const appStyle = computed(() =>
    props.isLeftPart
        ? {
              marginLeft: '4px',
              display: 'inline-block'
          }
        : {
              marginLeft: '5px',
              display: 'inline-flex',
              alignItems: 'center'
          }
)

const badgeType = computed<'success' | 'info' | 'error'>(() => {
    if (moduleStore.isAnySpamerRunning) return 'success'
    if (biliStore.loginInfo?.isLogin && biliStore.cookies) return 'info'
    return 'error'
})

const roomInfoText = computed(() => {
    const list = uiStore.roomInfo
    if (list.length) return formatRoomInfoText(list)

    const roomID = biliStore.currentRoomId
    const uname = biliStore.masterInfo?.info?.uname
    if (uname && roomID) {
        return formatRoomInfoText([
            {
                uname,
                roomid: roomID,
                runningModes: [...moduleStore.runningModes],
                statusText: moduleStore.runningStatusText,
                updateTime: 0
            }
        ])
    }

    return formatRoomInfoText([])
})

const handleOpenPanel = () => {
    uiStore.uiConfig.isShowPanel = Boolean(biliStore.loginInfo?.isLogin)
}
</script>

<template>
    <div style="display: inline-flex; align-items: center; flex-shrink: 0">
        <n-button
            class="blspam_app_btn"
            text
            :style="appStyle"
            :focusable="false"
            :bordered="false"
            @click="handleOpenPanel"
        >
            <n-popover trigger="hover" :disabled="!roomInfoText">
                <template #trigger>
                    <n-badge dot processing :offset="[-1, 2]" :type="badgeType">
                        <n-icon :component="AppIcon" :size="24" />
                    </n-badge>
                </template>
                {{ roomInfoText }}
            </n-popover>
        </n-button>
    </div>
</template>
