<script setup lang="ts">
import { computed, watch } from 'vue'
import { NAvatar, NPopover, NText } from 'naive-ui'
import { useUIStore } from '@/stores/useUIStore'
import { BILI_PALETTE } from '@/utils/ui/theme'
import type { BiliAPIResponse } from '@/types'

const props = withDefaults(
    defineProps<{
        packages: BiliAPIResponse.GetEmoticons.EmoticonPackage[]
        selectedPkgId: number | null
        selectedUniques: string[]
        disabled?: boolean
        itemLabelPrefix?: string
        emptyText?: string
        maxGridHeight?: string
    }>(),
    {
        disabled: false,
        itemLabelPrefix: '表情',
        emptyText: '暂无可用表情包数据，请等待直播间初始化完成。',
        maxGridHeight: '220px'
    }
)

const emit = defineEmits<{
    (e: 'update:selectedPkgId', value: number): void
    (e: 'toggle', emoticonUnique: string): void
}>()

const uiStore = useUIStore()

const themeVars = computed<Record<string, string>>(() => {
    const palette = uiStore.uiConfig.theme === 'dark' ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        '--ep-border': palette.border,
        '--ep-hover': palette.hoverBg,
        '--ep-body': palette.bodyBg,
        '--ep-text-2': palette.text2,
        '--ep-text-3': palette.text3,
        '--ep-accent': BILI_PALETTE.brandPink
    }
})

const roomPackages = computed(() => props.packages.filter((pkg) => pkg.pkg_type === 2))
const commonPackages = computed(() => props.packages.filter((pkg) => pkg.pkg_type !== 2))

const selectedEmotionPackage = computed(() => {
    if (props.packages.length === 0) return null
    return props.packages.find((pkg) => pkg.pkg_id === props.selectedPkgId) ?? props.packages[0]
})

const activePkgId = computed(() => selectedEmotionPackage.value?.pkg_id ?? null)
const selectedUniqueSet = computed(() => new Set(props.selectedUniques))

watch(
    [() => props.packages, () => props.selectedPkgId],
    ([packages, selectedId]) => {
        if (packages.length === 0) return
        if (!packages.some((pkg) => pkg.pkg_id === selectedId)) {
            emit('update:selectedPkgId', packages[0].pkg_id)
        }
    },
    { immediate: true }
)

const isSelected = (emoticonUnique: string): boolean => selectedUniqueSet.value.has(emoticonUnique)

const handleSelectPackage = (pkgId: number) => {
    emit('update:selectedPkgId', pkgId)
}

const handleToggle = (emo: BiliAPIResponse.GetEmoticons.Emoticon) => {
    if (props.disabled || emo.perm === 0) return
    emit('toggle', emo.emoticon_unique)
}
</script>

<template>
    <div v-if="packages.length > 0" class="ep-root" :style="themeVars">
        <div class="ep-pkg-bar">
            <div class="ep-pkg-groups">
                <div v-if="roomPackages.length > 0" class="ep-pkg-group">
                    <span class="ep-pkg-label">房间</span>
                    <div class="ep-pkg-row">
                        <button
                            v-for="pkg in roomPackages"
                            :key="pkg.pkg_id"
                            type="button"
                            class="ep-pkg-btn"
                            :class="{ 'ep-pkg-btn--active': activePkgId === pkg.pkg_id }"
                            :title="pkg.pkg_name"
                            :aria-label="pkg.pkg_name || `房间表情包 ${pkg.pkg_id}`"
                            :aria-pressed="activePkgId === pkg.pkg_id"
                            @click="handleSelectPackage(pkg.pkg_id)"
                        >
                            <n-avatar color="transparent" :src="pkg.current_cover" :size="30" />
                        </button>
                    </div>
                </div>
                <div v-if="commonPackages.length > 0" class="ep-pkg-group">
                    <span class="ep-pkg-label">通用</span>
                    <div class="ep-pkg-row">
                        <button
                            v-for="pkg in commonPackages"
                            :key="pkg.pkg_id"
                            type="button"
                            class="ep-pkg-btn"
                            :class="{ 'ep-pkg-btn--active': activePkgId === pkg.pkg_id }"
                            :title="pkg.pkg_name"
                            :aria-label="pkg.pkg_name || `通用表情包 ${pkg.pkg_id}`"
                            :aria-pressed="activePkgId === pkg.pkg_id"
                            @click="handleSelectPackage(pkg.pkg_id)"
                        >
                            <n-avatar color="transparent" :src="pkg.current_cover" :size="30" />
                        </button>
                    </div>
                </div>
            </div>
            <span v-if="selectedEmotionPackage?.pkg_name" class="ep-pkg-active-name">
                {{ selectedEmotionPackage.pkg_name }}
            </span>
        </div>

        <div class="ep-emo-grid" :style="{ maxHeight: maxGridHeight }">
            <n-popover
                v-for="emo in selectedEmotionPackage?.emoticons ?? []"
                :key="emo.emoticon_id"
                trigger="hover"
                placement="top"
                :delay="250"
            >
                <template #trigger>
                    <button
                        type="button"
                        class="ep-emo-tile"
                        :class="{
                            'ep-emo-tile--active': isSelected(emo.emoticon_unique),
                            'ep-emo-tile--disabled': emo.perm === 0 || disabled
                        }"
                        :disabled="emo.perm === 0 || disabled"
                        :aria-pressed="isSelected(emo.emoticon_unique)"
                        :aria-label="
                            emo.perm === 0
                                ? `${emo.emoji}（未解锁）`
                                : `${isSelected(emo.emoticon_unique) ? '移除' : '添加'}${itemLabelPrefix} ${emo.emoji}`
                        "
                        @click="handleToggle(emo)"
                    >
                        <span
                            v-if="isSelected(emo.emoticon_unique)"
                            class="ep-emo-check"
                            aria-hidden="true"
                        >
                            <svg viewBox="0 0 12 12" width="10" height="10">
                                <path
                                    fill="none"
                                    stroke="#FFFFFF"
                                    stroke-width="2"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    d="M2.5 6.2L5 8.7L9.5 3.5"
                                />
                            </svg>
                        </span>
                        <img :src="emo.url" :alt="emo.emoji" class="ep-emo-tile-img" />
                        <span class="ep-emo-tile-name">{{ emo.emoji }}</span>
                    </button>
                </template>
                <span> {{ emo.emoji }}{{ emo.perm === 0 ? '（当前账号暂无发送权限）' : '' }} </span>
            </n-popover>
        </div>
    </div>
    <n-text v-else depth="3" style="font-size: 12px">
        {{ emptyText }}
    </n-text>
</template>

<style scoped>
.ep-root {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.ep-pkg-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
}

.ep-pkg-groups {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.ep-pkg-group {
    display: flex;
    align-items: center;
    gap: 6px;
}

.ep-pkg-label {
    font-size: 12px;
    color: var(--ep-text-3);
    flex-shrink: 0;
}

.ep-pkg-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
}

.ep-pkg-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 3px;
    border-radius: 6px;
    border: 2px solid transparent;
    background: transparent;
    cursor: pointer;
    transition:
        border-color 0.15s ease-out,
        background-color 0.15s ease-out;
}

.ep-pkg-btn:hover {
    background-color: rgba(255, 102, 153, 0.08);
}

.ep-pkg-btn:focus-visible {
    outline: 2px solid var(--ep-accent);
    outline-offset: 1px;
}

.ep-pkg-btn--active {
    border-color: var(--ep-accent);
    background-color: rgba(255, 102, 153, 0.12);
}

.ep-pkg-active-name {
    font-size: 12px;
    color: var(--ep-text-3);
    white-space: nowrap;
}

.ep-emo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
    gap: 8px;
    overflow-y: auto;
    padding: 2px;
    scrollbar-width: thin;
    scrollbar-color: var(--ep-border) transparent;
}

.ep-emo-tile {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 6px 6px;
    border-radius: 8px;
    border: 1px solid var(--ep-border);
    background-color: var(--ep-body);
    cursor: pointer;
    transition:
        border-color 0.15s ease-out,
        background-color 0.15s ease-out;
}

.ep-emo-tile:hover:not(:disabled) {
    border-color: var(--ep-accent);
    background-color: var(--ep-hover);
}

.ep-emo-tile:focus-visible {
    outline: 2px solid var(--ep-accent);
    outline-offset: 1px;
}

.ep-emo-tile--active {
    border-color: var(--ep-accent);
    background-color: rgba(255, 102, 153, 0.1);
}

.ep-emo-tile--disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.ep-emo-check {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background-color: var(--ep-accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
}

.ep-emo-tile-img {
    width: 44px;
    height: 44px;
    object-fit: contain;
    display: block;
}

.ep-emo-tile-name {
    font-size: 11px;
    color: var(--ep-text-2);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
