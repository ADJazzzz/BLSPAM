<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { NButton, NPopover } from 'naive-ui'
import { useQuickSendStore } from '@/stores/useQuickSendStore'
import { useUIStore } from '@/stores/useUIStore'
import type { ResolvedQuickSendItem } from '@/utils/ui/quickSend'
import { BILI_PALETTE } from '@/utils/ui/theme'

const OVERFLOW_EPSILON = 1
const SCROLL_EDGE_EPSILON = 2
const SCROLL_SNAP_THRESHOLD = 24
const MIN_SCROLL_STEP = 120
const SCROLL_STEP_RATIO = 0.75

const props = defineProps<{
    items: ResolvedQuickSendItem[]
}>()

const emit = defineEmits<{
    (e: 'update:collapsed', value: boolean): void
}>()

const quickSendStore = useQuickSendStore()
const uiStore = useUIStore()

const isCollapsed = ref(false)
const viewportRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)
const hasOverflow = ref(false)
const canScrollLeft = ref(false)
const canScrollRight = ref(false)

let resizeObserver: ResizeObserver | null = null
let activeScrollTarget: number | null = null
let activeScrollDirection: -1 | 1 | null = null
let clearTargetTimer: number | null = null

const setCollapsed = (value: boolean) => {
    isCollapsed.value = value
    emit('update:collapsed', value)
}

const themeVars = computed<Record<string, string>>(() => {
    const isDark = uiStore.uiConfig.theme === 'dark'
    const palette = isDark ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        '--qs-bg': palette.bodyBg,
        '--qs-hover': palette.hoverBg,
        '--qs-pressed': palette.pressedBg,
        '--qs-border': palette.border,
        '--qs-divider': palette.divider,
        '--qs-text-1': palette.text1,
        '--qs-text-2': palette.text2,
        '--qs-text-3': palette.text3,
        '--qs-disabled': palette.disabled,
        '--qs-accent': BILI_PALETTE.brandPink,
        '--qs-shadow': isDark
            ? '0 -2px 8px rgba(0, 0, 0, 0.28)'
            : '0 -2px 8px rgba(24, 25, 28, 0.06)'
    }
})

const scrollFadeClass = computed(() => {
    if (canScrollLeft.value && canScrollRight.value) return 'quick-send-scroll--fade-both'
    if (canScrollLeft.value) return 'quick-send-scroll--fade-left'
    if (canScrollRight.value) return 'quick-send-scroll--fade-right'
    return ''
})

const clearActiveScrollTarget = () => {
    activeScrollTarget = null
    activeScrollDirection = null
    if (clearTargetTimer !== null) {
        window.clearTimeout(clearTargetTimer)
        clearTargetTimer = null
    }
}

const disconnectResizeObserver = () => {
    resizeObserver?.disconnect()
    resizeObserver = null
}

const updateScrollBounds = () => {
    const el = scrollRef.value
    if (!el || !hasOverflow.value) {
        canScrollLeft.value = false
        canScrollRight.value = false
        return
    }
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth)
    canScrollLeft.value = el.scrollLeft > SCROLL_EDGE_EPSILON
    canScrollRight.value = maxScrollLeft - el.scrollLeft > SCROLL_EDGE_EPSILON
}

const updateOverflowState = () => {
    const viewportEl = viewportRef.value
    const trackEl = trackRef.value
    if (!viewportEl || !trackEl) {
        hasOverflow.value = false
        canScrollLeft.value = false
        canScrollRight.value = false
        return
    }
    const viewportWidth = viewportEl.getBoundingClientRect().width
    const trackWidth = trackEl.getBoundingClientRect().width
    const nextOverflow = trackWidth - viewportWidth > OVERFLOW_EPSILON
    const overflowChanged = nextOverflow !== hasOverflow.value
    hasOverflow.value = nextOverflow

    if (overflowChanged) {
        void nextTick(updateScrollBounds)
    } else {
        updateScrollBounds()
    }
}

watch(
    [viewportRef, scrollRef, trackRef],
    ([viewportEl, scrollEl, trackEl]) => {
        disconnectResizeObserver()
        clearActiveScrollTarget()

        if (!viewportEl || !scrollEl || !trackEl) {
            hasOverflow.value = false
            canScrollLeft.value = false
            canScrollRight.value = false
            return
        }

        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => {
                updateOverflowState()
            })
            resizeObserver.observe(viewportEl)
            resizeObserver.observe(scrollEl)
            resizeObserver.observe(trackEl)
        }

        updateOverflowState()
    },
    { flush: 'post', immediate: true }
)

watch(
    () => props.items,
    () => {
        clearActiveScrollTarget()
        updateOverflowState()
    },
    { flush: 'post' }
)

onUnmounted(() => {
    disconnectResizeObserver()
    clearActiveScrollTarget()
})

const handleQuickSend = (item: ResolvedQuickSendItem) => {
    if (item.kind === 'favorite') {
        void quickSendStore.sendQuickFavorite(item.panelKey)
    } else {
        void quickSendStore.sendQuickEmotion(item.emoticonUnique, item.label)
    }
}

const scrollByStep = (direction: -1 | 1) => {
    const el = scrollRef.value
    if (!el) return
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth)
    if (maxScrollLeft <= 0) return

    const step = Math.max(MIN_SCROLL_STEP, Math.round(el.clientWidth * SCROLL_STEP_RATIO))
    const baseLeft =
        activeScrollTarget !== null && activeScrollDirection === direction
            ? activeScrollTarget
            : el.scrollLeft

    let nextLeft = baseLeft + direction * step
    if (direction < 0) {
        nextLeft = nextLeft <= SCROLL_SNAP_THRESHOLD ? 0 : nextLeft
    } else {
        nextLeft = maxScrollLeft - nextLeft <= SCROLL_SNAP_THRESHOLD ? maxScrollLeft : nextLeft
    }
    nextLeft = Math.min(maxScrollLeft, Math.max(0, nextLeft))

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (prefersReducedMotion) {
        clearActiveScrollTarget()
        el.scrollTo({ left: nextLeft, behavior: 'auto' })
        updateScrollBounds()
        return
    }

    activeScrollTarget = nextLeft
    activeScrollDirection = direction
    if (clearTargetTimer !== null) {
        window.clearTimeout(clearTargetTimer)
    }
    clearTargetTimer = window.setTimeout(clearActiveScrollTarget, 450)

    el.scrollTo({ left: nextLeft, behavior: 'smooth' })
}

const handleScroll = () => {
    const el = scrollRef.value
    if (
        el &&
        activeScrollTarget !== null &&
        Math.abs(el.scrollLeft - activeScrollTarget) <= SCROLL_EDGE_EPSILON
    ) {
        clearActiveScrollTarget()
    }
    updateScrollBounds()
}

const normalizeWheelDelta = (delta: number, deltaMode: number, pageSize: number): number => {
    if (deltaMode === 1) return delta * 24
    if (deltaMode === 2) return delta * pageSize
    return delta
}

const handleWheelScroll = (event: WheelEvent) => {
    clearActiveScrollTarget()
    const el = scrollRef.value
    if (!el || el.scrollWidth <= el.clientWidth) return
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        const delta = normalizeWheelDelta(event.deltaY, event.deltaMode, el.clientWidth)
        if (delta === 0) return
        event.preventDefault()
        event.stopPropagation()
        el.scrollLeft += delta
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
            <div ref="viewportRef" class="quick-send-viewport" @wheel="handleWheelScroll">
                <button
                    v-if="hasOverflow"
                    type="button"
                    class="quick-send-nav-btn"
                    title="向左滚动"
                    aria-label="向左滚动快捷按钮"
                    :disabled="!canScrollLeft"
                    @click="scrollByStep(-1)"
                >
                    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                        <path
                            d="M7.5 2.5L4 6L7.5 9.5"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.75"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        />
                    </svg>
                </button>
                <div
                    ref="scrollRef"
                    class="quick-send-scroll"
                    :class="scrollFadeClass"
                    @scroll="handleScroll"
                >
                    <div ref="trackRef" class="quick-send-track">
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
                                        item.kind === 'emotion'
                                            ? `快捷发送表情 ${item.label}`
                                            : item.label
                                    "
                                    :loading="quickSendStore.isQuickSending(item.id)"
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
                                <img
                                    :src="item.url"
                                    :alt="item.label"
                                    class="quick-send-emo-preview-img"
                                />
                                <span class="quick-send-emo-preview-name">{{ item.label }}</span>
                            </div>
                            <div v-else class="quick-send-preview">{{ item.msg }}</div>
                        </n-popover>
                    </div>
                </div>
                <button
                    v-if="hasOverflow"
                    type="button"
                    class="quick-send-nav-btn"
                    title="向右滚动"
                    aria-label="向右滚动快捷按钮"
                    :disabled="!canScrollRight"
                    @click="scrollByStep(1)"
                >
                    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                        <path
                            d="M4.5 2.5L8 6L4.5 9.5"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.75"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        />
                    </svg>
                </button>
                <span v-if="hasOverflow" class="quick-send-divider" aria-hidden="true" />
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

.quick-send-viewport {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    min-width: 0;
}

.quick-send-scroll {
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
}

.quick-send-scroll::-webkit-scrollbar {
    display: none;
}

.quick-send-scroll--fade-left {
    -webkit-mask-image: linear-gradient(to right, transparent, #000 12px);
    mask-image: linear-gradient(to right, transparent, #000 12px);
}

.quick-send-scroll--fade-right {
    -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 12px), transparent);
    mask-image: linear-gradient(to right, #000 calc(100% - 12px), transparent);
}

.quick-send-scroll--fade-both {
    -webkit-mask-image: linear-gradient(
        to right,
        transparent,
        #000 12px,
        #000 calc(100% - 12px),
        transparent
    );
    mask-image: linear-gradient(
        to right,
        transparent,
        #000 12px,
        #000 calc(100% - 12px),
        transparent
    );
}

.quick-send-track {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.quick-send-nav-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    padding: 0;
    margin: 0;
    border: none;
    border-radius: 50%;
    background-color: transparent;
    color: var(--qs-text-2);
    cursor: pointer;
    flex-shrink: 0;
    appearance: none;
    outline: none;
    box-sizing: border-box;
    line-height: 1;
    transition:
        color 0.15s ease-out,
        background-color 0.15s ease-out,
        transform 0.12s ease-out;
}

.quick-send-nav-btn svg {
    display: block;
    flex-shrink: 0;
}

.quick-send-nav-btn:hover:not(:disabled) {
    color: var(--qs-text-1);
    background-color: var(--qs-hover);
}

.quick-send-nav-btn:active:not(:disabled) {
    background-color: var(--qs-pressed);
    transform: scale(0.92);
}

.quick-send-nav-btn:focus-visible {
    outline: 2px solid var(--qs-accent);
    outline-offset: 1px;
}

.quick-send-nav-btn:disabled {
    color: var(--qs-disabled);
    cursor: not-allowed;
}

.quick-send-divider {
    width: 1px;
    height: 12px;
    margin-left: 2px;
    background-color: var(--qs-divider);
    flex-shrink: 0;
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
