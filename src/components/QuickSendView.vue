<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NFlex, NPageHeader, NPopover, NTabPane, NTabs, NTag } from 'naive-ui'
import EmotionPicker from '@/components/EmotionPicker.vue'
import { useBiliStore } from '@/stores/useBiliStore'
import { useModuleStore } from '@/stores/useModuleStore'
import { useQuickSendStore } from '@/stores/useQuickSendStore'
import { useUIStore } from '@/stores/useUIStore'
import { getSendableEmotionPackages } from '@/utils/emotion'
import { resolveQuickSendItems, type ResolvedQuickSendItem } from '@/utils/ui/quickSend'
import { BILI_PALETTE } from '@/utils/ui/theme'

const biliStore = useBiliStore()
const moduleStore = useModuleStore()
const quickSendStore = useQuickSendStore()
const uiStore = useUIStore()

const currentRoomId = computed<number | null>(() => biliStore.currentRoomId)

const themeVars = computed<Record<string, string>>(() => {
    const palette = uiStore.uiConfig.theme === 'dark' ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        '--qsv-border': palette.border,
        '--qsv-divider': palette.divider,
        '--qsv-hover': palette.hoverBg,
        '--qsv-surface': palette.siderBg,
        '--qsv-body': palette.bodyBg,
        '--qsv-text-1': palette.text1,
        '--qsv-text-2': palette.text2,
        '--qsv-text-3': palette.text3,
        '--qsv-accent': BILI_PALETTE.brandPink,
        '--qsv-error': BILI_PALETTE.error
    }
})

const rawRoomEntries = computed(() => quickSendStore.getRoomQuickSendEntries(currentRoomId.value))

const resolvedItems = computed<ResolvedQuickSendItem[]>(() =>
    resolveQuickSendItems(
        rawRoomEntries.value,
        moduleStore.moduleConfig.Favorites.favoritesTabPanels,
        biliStore.emotionData
    )
)

const favoritePanels = computed(() => moduleStore.moduleConfig.Favorites.favoritesTabPanels)

const allEmotionPackages = computed(() => getSendableEmotionPackages(biliStore.emotionData))
const selectedPkgId = ref<number | null>(null)
const selectedQuickEmotionUniques = computed<string[]>(() =>
    resolvedItems.value
        .filter(
            (item): item is Extract<ResolvedQuickSendItem, { kind: 'emotion' }> =>
                item.kind === 'emotion'
        )
        .map((item) => item.emoticonUnique)
)

const isFavoriteAdded = (panelKey: number): boolean =>
    quickSendStore.isFavoriteQuickSend(currentRoomId.value, panelKey)

const isEmotionAdded = (emoticonUnique: string): boolean =>
    quickSendStore.isEmotionQuickSend(currentRoomId.value, emoticonUnique)

const toggleFavorite = (panelKey: number) => {
    if (currentRoomId.value === null) return
    quickSendStore.setFavoriteQuickSend(currentRoomId.value, panelKey, !isFavoriteAdded(panelKey))
}

const toggleEmotion = (emoticonUnique: string) => {
    if (currentRoomId.value === null) return
    quickSendStore.setEmotionQuickSend(
        currentRoomId.value,
        emoticonUnique,
        !isEmotionAdded(emoticonUnique)
    )
}

const removeItem = (item: ResolvedQuickSendItem) => {
    if (currentRoomId.value === null) return
    if (item.kind === 'favorite') {
        quickSendStore.setFavoriteQuickSend(currentRoomId.value, item.panelKey, false)
    } else {
        quickSendStore.setEmotionQuickSend(currentRoomId.value, item.emoticonUnique, false)
    }
}

const moveItem = (index: number, direction: 'prev' | 'next') => {
    if (currentRoomId.value === null) return
    const targetIndex = direction === 'prev' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= resolvedItems.value.length) return
    quickSendStore.swapRoomQuickSendEntries(
        currentRoomId.value,
        resolvedItems.value[index].id,
        resolvedItems.value[targetIndex].id
    )
}

const handleClearRoom = () => {
    quickSendStore.clearRoomQuickSend(currentRoomId.value)
}

const goToFavorites = (tabName?: number) => {
    if (tabName !== undefined) {
        moduleStore.moduleConfig.Favorites.favoritesTabsValue = tabName
    }
    uiStore.updateMenuValue('FavoritesView')
}
</script>

<template>
    <div class="quick-send-view" :style="themeVars">
        <n-page-header subtitle="快捷发送" class="qsv-header">
            <template #extra>
                <n-flex align="center" :size="12">
                    <span v-if="currentRoomId !== null" class="qsv-summary">
                        房间 {{ currentRoomId }} 独立保存 · 已选 {{ resolvedItems.length }} 项
                    </span>
                    <n-button
                        round
                        size="small"
                        secondary
                        type="error"
                        :disabled="currentRoomId === null || rawRoomEntries.length === 0"
                        @click="handleClearRoom"
                    >
                        清空本房
                    </n-button>
                </n-flex>
            </template>
        </n-page-header>

        <div v-if="currentRoomId === null" class="qsv-notice">
            未获取到当前直播间信息，请确认已进入直播间并完成初始化。
        </div>

        <section class="qsv-section">
            <div class="qsv-section-title">当前聊天栏快捷按钮</div>
            <div v-if="resolvedItems.length > 0" class="qsv-chip-box">
                <div v-for="(item, index) in resolvedItems" :key="item.id" class="qsv-chip">
                    <n-popover
                        trigger="hover"
                        placement="top"
                        :delay="200"
                        style="max-width: 240px"
                    >
                        <template #trigger>
                            <div class="qsv-chip-content">
                                <img
                                    v-if="item.kind === 'emotion'"
                                    :src="item.url"
                                    :alt="item.label"
                                    class="qsv-chip-img"
                                />
                                <span class="qsv-chip-label">{{ item.label }}</span>
                            </div>
                        </template>
                        <div v-if="item.kind === 'emotion'" class="qsv-emo-popover">
                            <img :src="item.url" :alt="item.label" class="qsv-emo-popover-img" />
                            <span>{{ item.label }}</span>
                        </div>
                        <div v-else class="qsv-text-popover">{{ item.msg }}</div>
                    </n-popover>
                    <div class="qsv-chip-actions">
                        <button
                            type="button"
                            class="qsv-chip-op"
                            title="前移"
                            aria-label="前移"
                            :disabled="index === 0"
                            @click="moveItem(index, 'prev')"
                        >
                            ←
                        </button>
                        <button
                            type="button"
                            class="qsv-chip-op"
                            title="后移"
                            aria-label="后移"
                            :disabled="index === resolvedItems.length - 1"
                            @click="moveItem(index, 'next')"
                        >
                            →
                        </button>
                        <button
                            type="button"
                            class="qsv-chip-op qsv-chip-op--remove"
                            title="移除"
                            :aria-label="`移除 ${item.label}`"
                            @click="removeItem(item)"
                        >
                            ×
                        </button>
                    </div>
                </div>
            </div>
            <div v-else class="qsv-empty-strip">
                <template v-if="rawRoomEntries.length > 0">
                    当前房间已保存的
                    {{ rawRoomEntries.length }}
                    个快捷条目均已失效、内容为空或暂无权限，可点击右上角「清空本房」或从下方重新添加。
                </template>
                <template v-else>
                    当前房间暂未配置快捷按钮。从下方添加收藏夹文案或大表情后，将在聊天输入框上方一键发送。
                </template>
            </div>
        </section>

        <n-tabs type="line" size="small">
            <n-tab-pane name="favorites" tab="收藏夹文案">
                <div v-if="favoritePanels.length > 0" class="qsv-fav-list" role="list">
                    <div
                        v-for="panel in favoritePanels"
                        :key="panel.key"
                        class="qsv-fav-row"
                        role="listitem"
                    >
                        <div class="qsv-fav-info">
                            <div class="qsv-fav-title-row">
                                <span class="qsv-fav-title">
                                    {{ panel.tab.trim() || '(未命名)' }}
                                </span>
                                <n-tag
                                    v-if="panel.msg.trim().length === 0"
                                    size="small"
                                    :bordered="false"
                                    type="warning"
                                >
                                    未填写内容
                                </n-tag>
                            </div>
                            <div
                                v-if="panel.msg.trim().length > 0"
                                class="qsv-fav-msg"
                                :title="panel.msg"
                            >
                                {{ panel.msg }}
                            </div>
                        </div>
                        <div class="qsv-fav-action">
                            <n-button
                                v-if="panel.msg.trim().length === 0"
                                text
                                size="tiny"
                                type="info"
                                @click="goToFavorites(panel.name)"
                            >
                                去填写
                            </n-button>
                            <n-button
                                v-else
                                size="tiny"
                                round
                                :focusable="false"
                                :type="isFavoriteAdded(panel.key) ? 'primary' : 'default'"
                                :secondary="isFavoriteAdded(panel.key)"
                                :disabled="currentRoomId === null"
                                @click="toggleFavorite(panel.key)"
                            >
                                {{ isFavoriteAdded(panel.key) ? '已添加' : '添加' }}
                            </n-button>
                        </div>
                    </div>
                </div>
                <div class="qsv-tab-footer">
                    <span>需要新建或修改常用文案？</span>
                    <n-button text size="tiny" type="info" @click="goToFavorites()">
                        前往收藏夹编辑
                    </n-button>
                </div>
            </n-tab-pane>

            <n-tab-pane name="emotions" tab="大表情">
                <EmotionPicker
                    :packages="allEmotionPackages"
                    v-model:selected-pkg-id="selectedPkgId"
                    :selected-uniques="selectedQuickEmotionUniques"
                    :disabled="currentRoomId === null"
                    item-label-prefix="快捷表情"
                    @toggle="toggleEmotion"
                />
            </n-tab-pane>
        </n-tabs>
    </div>
</template>

<style scoped>
.quick-send-view {
    width: 100%;
    box-sizing: border-box;
}

.qsv-header {
    margin-bottom: 12px;
}

.qsv-summary {
    font-size: 12px;
    color: var(--qsv-text-3);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.qsv-notice {
    margin-bottom: 12px;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--qsv-border);
    background-color: var(--qsv-surface);
    font-size: 12px;
    color: var(--qsv-text-2);
}

.qsv-section {
    margin-bottom: 14px;
}

.qsv-section-title {
    font-size: 12px;
    font-weight: 500;
    color: var(--qsv-text-2);
    margin-bottom: 8px;
}

.qsv-chip-box {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--qsv-border);
    border-radius: 8px;
    background-color: var(--qsv-surface);
    max-height: 124px;
    overflow-y: auto;
}

.qsv-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px 3px 8px;
    border-radius: 999px;
    border: 1px solid var(--qsv-border);
    background-color: var(--qsv-body);
    max-width: 240px;
}

.qsv-chip-content {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
}

.qsv-chip-img {
    width: 20px;
    height: 20px;
    object-fit: contain;
    flex-shrink: 0;
    display: block;
}

.qsv-chip-label {
    font-size: 12px;
    color: var(--qsv-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 112px;
}

.qsv-chip-actions {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding-left: 4px;
    border-left: 1px solid var(--qsv-divider);
}

.qsv-chip-op {
    border: none;
    background: transparent;
    color: var(--qsv-text-3);
    cursor: pointer;
    padding: 0 3px;
    font-size: 12px;
    line-height: 18px;
    border-radius: 4px;
    transition:
        color 0.15s ease-out,
        background-color 0.15s ease-out;
}

.qsv-chip-op:hover:not(:disabled) {
    color: var(--qsv-text-1);
    background-color: var(--qsv-hover);
}

.qsv-chip-op:focus-visible {
    outline: 2px solid var(--qsv-accent);
    outline-offset: 1px;
}

.qsv-chip-op--remove:hover:not(:disabled) {
    color: var(--qsv-error);
}

.qsv-chip-op:disabled {
    opacity: 0.3;
    cursor: not-allowed;
}

.qsv-empty-strip {
    padding: 14px 16px;
    border: 1px dashed var(--qsv-border);
    border-radius: 8px;
    background-color: var(--qsv-surface);
    font-size: 12px;
    color: var(--qsv-text-3);
}

.qsv-fav-list {
    border: 1px solid var(--qsv-border);
    border-radius: 8px;
    max-height: 240px;
    overflow-y: auto;
}

.qsv-fav-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    transition: background-color 0.15s ease-out;
}

.qsv-fav-row + .qsv-fav-row {
    border-top: 1px solid var(--qsv-divider);
}

.qsv-fav-row:hover {
    background-color: var(--qsv-hover);
}

.qsv-fav-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
}

.qsv-fav-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.qsv-fav-title {
    font-size: 13px;
    font-weight: 500;
    color: var(--qsv-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.qsv-fav-msg {
    font-size: 12px;
    color: var(--qsv-text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.qsv-fav-action {
    flex-shrink: 0;
}

.qsv-tab-footer {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    font-size: 12px;
    color: var(--qsv-text-3);
}

.qsv-emo-popover {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    font-size: 12px;
}

.qsv-emo-popover-img {
    width: 48px;
    height: 48px;
    object-fit: contain;
    display: block;
}

.qsv-text-popover {
    font-size: 12px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
}
</style>
