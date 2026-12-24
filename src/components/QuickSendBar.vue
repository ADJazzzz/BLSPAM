<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NPopover } from 'naive-ui'
import { useModuleStore } from '@/stores/useModuleStore'
import { useUIStore } from '@/stores/useUIStore'
import type { ResolvedQuickSendItem } from '@/utils/ui/quickSend'
import { BILI_PALETTE } from '@/utils/ui/theme'

const props = defineProps<{
    items: ResolvedQuickSendItem[]
}>()

const emit = defineEmits<{
    (e: 'update:collapsed', value: boolean): void
}>()

const moduleStore = useModuleStore()
const uiStore = useUIStore()

const isCollapsed = ref(false)
const scrollRef = ref<HTMLElement | null>(null)

const setCollapsed = (value: boolean) => {
    isCollapsed.value = value
    emit('update:collapsed', value)
}

const themeVars = computed<Record<string, string>>(() => {
    const isDark = uiStore.uiConfig.theme === 'dark'
    const palette = isDark ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        '--qs-bg': palette.bodyBg,
        '--qs-border': palette.border,
        '--qs-divider': palette.divider,
        '--qs-text-3': palette.text3,
        '--qs-shadow': isDark
            ? '0 -2px 8px rgba(0, 0, 0, 0.28)'
            : '0 -2px 8px rgba(24, 25, 28, 0.06)'
    }
})

const handleQuickSend = (item: ResolvedQuickSendItem) => {
    if (item.kind === 'favorite') {
        void moduleStore.sendQuickFavorite(item.panelKey)
    } else {
        void moduleStore.sendQuickEmotion(item.emoticonUnique, item.label)
    }
}

const handleWheelScroll = (event: WheelEvent) => {
    const el = scrollRef.value
    if (!el || el.scrollWidth <= el.clientWidth) return
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault()
        el.scrollLeft += event.deltaY
    }
}
</script>

<template>
    <div v-if="props.items.length > 0" class="quick-send-chat-root" :style="themeVars">
        <div v-if="isCollapsed" class="quick-send-chat-collapsed">
            <n-button
                size="tiny"
                round
                class="quick-send-expand-pill"
                :focusable="false"
                @click="setCollapsed(false)"
            >
                快捷 ({{ props.items.length }})
            </n-button>
        </div>
        <div v-else class="quick-send-chat-bar">
            <div ref="scrollRef" class="quick-send-scroll" @wheel="handleWheelScroll">
                <n-popover
                    v-for="item in props.items"
                    :key="item.id"
                    trigger="hover"
                    placement="top"
                    :delay="250"
                    style="max-width: 240px"
                >
                    <template #trigger>
                        <n-button
                            size="tiny"
                            round
                            secondary
                            :focusable="false"
                            :class="{ 'quick-send-emo-btn': item.kind === 'emotion' }"
                            :aria-label="
                                item.kind === 'emotion' ? `快捷发送表情 ${item.label}` : item.label
                            "
                            :loading="moduleStore.isQuickSending(item.id)"
                            @click="handleQuickSend(item)"
                        >
                            <img
                                v-if="item.kind === 'emotion'"
                                :src="item.url"
                                :alt="item.label"
                                class="quick-send-emo-img"
                            />
                            <span v-else class="quick-send-label">
                                {{ item.label }}
                            </span>
                        </n-button>
                    </template>
                    <div v-if="item.kind === 'emotion'" class="quick-send-emo-preview">
                        <img :src="item.url" :alt="item.label" class="quick-send-emo-preview-img" />
                        <span class="quick-send-emo-preview-name">{{ item.label }}</span>
                    </div>
                    <div v-else class="quick-send-preview">{{ item.msg }}</div>
                </n-popover>
            </div>
            <n-button
                text
                size="tiny"
                :focusable="false"
                class="quick-send-collapse-btn"
                @click="setCollapsed(true)"
            >
                收起
            </n-button>
        </div>
    </div>
</template>

<style scoped>
.quick-send-chat-root {
    width: 100%;
    box-sizing: border-box;
}

.quick-send-chat-bar {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 8px;
    background-color: var(--qs-bg);
    border-top: 1px solid var(--qs-border);
    border-bottom: 1px solid var(--qs-divider);
    box-shadow: var(--qs-shadow);
    box-sizing: border-box;
}

.quick-send-scroll {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
}

.quick-send-scroll::-webkit-scrollbar {
    display: none;
}

.quick-send-collapse-btn {
    flex-shrink: 0;
    font-size: 11px;
    color: var(--qs-text-3);
    padding: 0 2px;
}

.quick-send-chat-collapsed {
    display: flex;
    justify-content: flex-end;
    padding: 0 8px 6px;
    pointer-events: none;
}

.quick-send-expand-pill {
    pointer-events: auto;
    background-color: var(--qs-bg);
    box-shadow: var(--qs-shadow);
}

.quick-send-label {
    display: inline-block;
    max-width: 104px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
}

.quick-send-emo-btn {
    padding: 0 6px;
}

.quick-send-emo-img {
    width: 18px;
    height: 18px;
    object-fit: contain;
    display: block;
}

.quick-send-emo-preview {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
}

.quick-send-emo-preview-img {
    width: 48px;
    height: 48px;
    object-fit: contain;
    display: block;
}

.quick-send-emo-preview-name {
    font-size: 12px;
    line-height: 1.4;
}

.quick-send-preview {
    font-size: 12px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
}
</style>
