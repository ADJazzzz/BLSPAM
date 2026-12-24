<script setup lang="ts">
import { computed } from 'vue'
import {
    NButton,
    NFlex,
    NForm,
    NFormItem,
    NInputNumber,
    NPageHeader,
    NPopover,
    NSwitch,
    useMessage
} from 'naive-ui'
import EmotionPicker from '@/components/EmotionPicker.vue'
import { useBiliStore } from '@/stores/useBiliStore'
import { useModuleStore } from '@/stores/useModuleStore'
import { useUIStore } from '@/stores/useUIStore'
import {
    filterAvailableEmotions,
    getSendableEmotionPackages,
    resolveAvailableEmotions
} from '@/utils/emotion'
import { isValidTimeIntervalMax, validateIntervalConfig } from '@/utils/ui/intervalValidation'
import { BILI_PALETTE } from '@/utils/ui/theme'

const biliStore = useBiliStore()
const moduleStore = useModuleStore()
const uiStore = useUIStore()
const message = useMessage()

const themeVars = computed<Record<string, string>>(() => {
    const palette = uiStore.uiConfig.theme === 'dark' ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        '--ev-border': palette.border,
        '--ev-divider': palette.divider,
        '--ev-hover': palette.hoverBg,
        '--ev-surface': palette.siderBg,
        '--ev-body': palette.bodyBg,
        '--ev-text-1': palette.text1,
        '--ev-text-2': palette.text2,
        '--ev-text-3': palette.text3,
        '--ev-accent': BILI_PALETTE.brandPink,
        '--ev-error': BILI_PALETTE.error
    }
})

const isRunning = computed(() => moduleStore.runningState.EmotionSpam)
const allEmotionPackages = computed(() => getSendableEmotionPackages(biliStore.emotionData))
const currentRoomID = computed<number | null>(() => biliStore.currentRoomId)
const currentRoomKey = computed<string | null>(() =>
    currentRoomID.value !== null ? String(currentRoomID.value) : null
)
const rawRoomEmotionMsg = computed(() => {
    if (!currentRoomKey.value) return []
    return moduleStore.moduleConfig.EmotionSpam.msgByRoom[currentRoomKey.value] ?? []
})
const currentRoomEmotionMsg = computed(() =>
    filterAvailableEmotions(rawRoomEmotionMsg.value, biliStore.emotionData)
)
const selectedEmotionList = computed(() =>
    resolveAvailableEmotions(rawRoomEmotionMsg.value, biliStore.emotionData)
)

const selectedPkgId = computed<number | null>({
    get: () => moduleStore.moduleConfig.EmotionSpam.emotionViewSelectedID,
    set: (value) => {
        if (value !== null) {
            moduleStore.moduleConfig.EmotionSpam.emotionViewSelectedID = value
        }
    }
})

const updateCurrentRoomEmotionMsg = (value: string[]) => {
    if (!currentRoomKey.value) return
    moduleStore.moduleConfig.EmotionSpam.msgByRoom[currentRoomKey.value] = value
}

const handleToggleEmotion = (emoticonUnique: string) => {
    if (!currentRoomKey.value || isRunning.value) return
    const current = currentRoomEmotionMsg.value
    if (current.includes(emoticonUnique)) {
        updateCurrentRoomEmotionMsg(current.filter((item) => item !== emoticonUnique))
    } else {
        updateCurrentRoomEmotionMsg([...current, emoticonUnique])
    }
}

const handleRemoveSelectedEmotion = (emoticonUnique: string) => {
    if (!currentRoomKey.value || isRunning.value) return
    updateCurrentRoomEmotionMsg(
        currentRoomEmotionMsg.value.filter((item) => item !== emoticonUnique)
    )
}

const handleMoveSelectedEmotion = (index: number, direction: 'prev' | 'next') => {
    if (!currentRoomKey.value || isRunning.value) return
    const uniques = selectedEmotionList.value.map((emotion) => emotion.emoticon_unique)
    const targetIndex = direction === 'prev' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= uniques.length) return
    ;[uniques[index], uniques[targetIndex]] = [uniques[targetIndex], uniques[index]]
    updateCurrentRoomEmotionMsg(uniques)
}

const handleClearRoom = () => {
    if (!currentRoomKey.value || isRunning.value) return
    updateCurrentRoomEmotionMsg([])
}

const rules = {
    timeinterval: {
        required: true,
        message: '最小为1',
        trigger: ['input', 'blur'],
        validator: () => {
            return moduleStore.moduleConfig.EmotionSpam.timeinterval !== null
        }
    },
    timeintervalMax: {
        required: true,
        message: '最小为1，且不能小于最小间隔',
        trigger: ['input', 'blur'],
        validator: () => isValidTimeIntervalMax(moduleStore.moduleConfig.EmotionSpam)
    },
    timelimit: {
        required: true,
        message: '输入一个大于等于0的数字',
        trigger: ['input', 'blur'],
        validator: () => {
            return moduleStore.moduleConfig.EmotionSpam.timelimit !== null
        }
    }
}

const handleStartSpamer = () => {
    const intervalError = validateIntervalConfig(moduleStore.moduleConfig.EmotionSpam)
    if (currentRoomEmotionMsg.value.length === 0) {
        message.error(
            rawRoomEmotionMsg.value.length > 0
                ? '已选表情均已失效或无使用权限，请重新选择'
                : '没选表情你车什么?'
        )
    } else if (
        intervalError === 'missing_min' ||
        moduleStore.moduleConfig.EmotionSpam.timelimit === null
    ) {
        message.error('没参数你车什么?')
    } else if (intervalError === 'invalid_max') {
        message.error('最大时间间隔不能小于最小时间间隔')
    } else {
        uiStore.uiConfig.isShowPanel = false
        moduleStore.startSpamer('EmotionSpam')
        moduleStore.updateSaveSpamerStatusList(
            currentRoomID.value ?? undefined,
            'EmotionSpam',
            true,
            biliStore.masterInfo?.info?.uname
        )
    }
}

const handleStopSpamer = () => {
    moduleStore.stopSpamer('EmotionSpam')
    moduleStore.updateSaveSpamerStatusList(currentRoomID.value ?? undefined, 'EmotionSpam', false)
}
</script>

<template>
    <div class="emotion-view" :style="themeVars">
        <n-page-header subtitle="表情独轮车，好用爱用" class="ev-header">
            <template #extra>
                <n-flex align="center" :size="12">
                    <span v-if="currentRoomID !== null" class="ev-summary">
                        房间 {{ currentRoomID }} 独立保存 · 已选 {{ selectedEmotionList.length }} 个
                    </span>
                    <n-button
                        round
                        size="small"
                        secondary
                        type="error"
                        :disabled="!currentRoomKey || rawRoomEmotionMsg.length === 0 || isRunning"
                        @click="handleClearRoom"
                    >
                        清空本房
                    </n-button>
                </n-flex>
            </template>
        </n-page-header>

        <div v-if="currentRoomID === null" class="ev-notice">
            未获取到当前直播间信息，请确认已进入直播间并完成初始化。
        </div>

        <section id="selectedEmo" class="ev-section">
            <div class="ev-section-title">已选表情（按顺序循环发送）</div>
            <div v-if="selectedEmotionList.length > 0" class="ev-chip-box">
                <div
                    v-for="(emotion, index) in selectedEmotionList"
                    :key="emotion.emoticon_id"
                    class="ev-chip"
                >
                    <n-popover
                        trigger="hover"
                        placement="top"
                        :delay="200"
                        style="max-width: 240px"
                    >
                        <template #trigger>
                            <div class="ev-chip-content">
                                <img :src="emotion.url" :alt="emotion.emoji" class="ev-chip-img" />
                                <span class="ev-chip-label">{{ emotion.emoji }}</span>
                            </div>
                        </template>
                        <div class="ev-emo-popover">
                            <img
                                :src="emotion.url"
                                :alt="emotion.emoji"
                                class="ev-emo-popover-img"
                            />
                            <span>{{ emotion.emoji }}</span>
                        </div>
                    </n-popover>
                    <div class="ev-chip-actions">
                        <button
                            type="button"
                            class="ev-chip-op"
                            title="前移"
                            aria-label="前移"
                            :disabled="index === 0 || isRunning"
                            @click="handleMoveSelectedEmotion(index, 'prev')"
                        >
                            ←
                        </button>
                        <button
                            type="button"
                            class="ev-chip-op"
                            title="后移"
                            aria-label="后移"
                            :disabled="index === selectedEmotionList.length - 1 || isRunning"
                            @click="handleMoveSelectedEmotion(index, 'next')"
                        >
                            →
                        </button>
                        <button
                            type="button"
                            class="ev-chip-op ev-chip-op--remove"
                            title="移除"
                            :aria-label="`移除 ${emotion.emoji}`"
                            :disabled="isRunning"
                            @click="handleRemoveSelectedEmotion(emotion.emoticon_unique)"
                        >
                            ×
                        </button>
                    </div>
                </div>
            </div>
            <div v-else class="ev-empty-strip">
                <template v-if="rawRoomEmotionMsg.length > 0">
                    当前房间已保存的
                    {{ rawRoomEmotionMsg.length }} 个表情均已失效或暂无权限，请从下方重新选择。
                </template>
                <template v-else>
                    当前房间暂无已选表情。点击下方表情即可加入循环发送列表。
                </template>
            </div>
        </section>

        <section id="emotionContent" class="ev-section">
            <EmotionPicker
                :packages="allEmotionPackages"
                v-model:selected-pkg-id="selectedPkgId"
                :selected-uniques="currentRoomEmotionMsg"
                :disabled="!currentRoomKey || isRunning"
                @toggle="handleToggleEmotion"
            />
        </section>

        <div class="ev-footer">
            <n-form class="ev-form" :rules="rules" :disabled="isRunning">
                <n-flex align="start" :size="[12, 0]">
                    <n-form-item label="随机时间间隔">
                        <n-popover trigger="hover" style="max-width: 300px" placement="right">
                            <template #trigger>
                                <n-switch
                                    v-model:value="moduleStore.moduleConfig.EmotionSpam.randomize"
                                />
                            </template>
                            <span>开启后在选定的最小和最大时间间隔范围内随机发送弹幕</span>
                        </n-popover>
                    </n-form-item>
                    <n-form-item
                        :label="
                            moduleStore.moduleConfig.EmotionSpam.randomize
                                ? '最小时间间隔'
                                : '时间间隔'
                        "
                        path="timeinterval"
                    >
                        <n-popover trigger="hover" style="max-width: 300px">
                            <template #trigger>
                                <n-input-number
                                    class="ev-number-input"
                                    clearable
                                    :show-button="false"
                                    v-model:value="
                                        moduleStore.moduleConfig.EmotionSpam.timeinterval
                                    "
                                    placeholder="默认5，单位为秒"
                                    :min="1"
                                    :precision="0"
                                >
                                    <template #suffix> 秒 </template>
                                </n-input-number>
                            </template>
                            <span>
                                弹幕发送时间间隔，默认为5秒，也是b站最快的发弹幕频率，当然这里可以设置小于该值
                            </span>
                        </n-popover>
                    </n-form-item>
                    <n-form-item
                        v-if="moduleStore.moduleConfig.EmotionSpam.randomize"
                        label="最大时间间隔"
                        path="timeintervalMax"
                    >
                        <n-popover trigger="hover" style="max-width: 300px">
                            <template #trigger>
                                <n-input-number
                                    class="ev-number-input"
                                    clearable
                                    :show-button="false"
                                    v-model:value="
                                        moduleStore.moduleConfig.EmotionSpam.timeintervalMax
                                    "
                                    placeholder="默认5，单位为秒"
                                    :min="1"
                                    :precision="0"
                                >
                                    <template #suffix> 秒 </template>
                                </n-input-number>
                            </template>
                            <span>
                                弹幕发送最大时间间隔，将在最小和最大时间间隔范围内随机，与最小时间间隔相同时不随机
                            </span>
                        </n-popover>
                    </n-form-item>
                    <n-form-item label="时间限制" path="timelimit">
                        <n-popover trigger="hover">
                            <template #trigger>
                                <n-input-number
                                    class="ev-number-input"
                                    clearable
                                    :show-button="false"
                                    v-model:value="moduleStore.moduleConfig.EmotionSpam.timelimit"
                                    placeholder="默认0"
                                    :min="0"
                                    :precision="0"
                                >
                                    <template #suffix> 秒 </template>
                                </n-input-number>
                            </template>
                            <span>设定一个时间，计时完成后自动停止，单位为秒，0为关闭该功能</span>
                        </n-popover>
                    </n-form-item>
                </n-flex>
            </n-form>

            <div class="ev-actions">
                <n-button round @click="uiStore.uiConfig.isShowPanel = false">取消</n-button>
                <n-button v-if="!isRunning" round type="primary" @click="handleStartSpamer">
                    开车
                </n-button>
                <n-button v-else round type="error" @click="handleStopSpamer">停车</n-button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.emotion-view {
    width: 100%;
    box-sizing: border-box;
}

.ev-header {
    margin-bottom: 12px;
}

.ev-summary {
    font-size: 12px;
    color: var(--ev-text-3);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.ev-notice {
    margin-bottom: 12px;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--ev-border);
    background-color: var(--ev-surface);
    font-size: 12px;
    color: var(--ev-text-2);
}

.ev-section {
    margin-bottom: 14px;
}

.ev-section-title {
    font-size: 12px;
    font-weight: 500;
    color: var(--ev-text-2);
    margin-bottom: 8px;
}

.ev-chip-box {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--ev-border);
    border-radius: 8px;
    background-color: var(--ev-surface);
    max-height: 112px;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--ev-border) transparent;
}

.ev-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px 3px 8px;
    border-radius: 999px;
    border: 1px solid var(--ev-border);
    background-color: var(--ev-body);
    max-width: 240px;
}

.ev-chip-content {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
}

.ev-chip-img {
    width: 20px;
    height: 20px;
    object-fit: contain;
    flex-shrink: 0;
    display: block;
}

.ev-chip-label {
    font-size: 12px;
    color: var(--ev-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 112px;
}

.ev-chip-actions {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding-left: 4px;
    border-left: 1px solid var(--ev-divider);
}

.ev-chip-op {
    border: none;
    background: transparent;
    color: var(--ev-text-3);
    cursor: pointer;
    padding: 0 3px;
    font-size: 12px;
    line-height: 18px;
    border-radius: 4px;
    transition:
        color 0.15s ease-out,
        background-color 0.15s ease-out;
}

.ev-chip-op:hover:not(:disabled) {
    color: var(--ev-text-1);
    background-color: var(--ev-hover);
}

.ev-chip-op:focus-visible {
    outline: 2px solid var(--ev-accent);
    outline-offset: 1px;
}

.ev-chip-op--remove:hover:not(:disabled) {
    color: var(--ev-error);
}

.ev-chip-op:disabled {
    opacity: 0.3;
    cursor: not-allowed;
}

.ev-empty-strip {
    padding: 14px 16px;
    border: 1px dashed var(--ev-border);
    border-radius: 8px;
    background-color: var(--ev-surface);
    font-size: 12px;
    color: var(--ev-text-3);
}

.ev-emo-popover {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    font-size: 12px;
}

.ev-emo-popover-img {
    width: 48px;
    height: 48px;
    object-fit: contain;
    display: block;
}

.ev-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    padding-top: 14px;
    border-top: 1px solid var(--ev-divider);
}

.ev-form {
    flex: 0 1 auto;
    min-width: 0;
}

.ev-number-input {
    width: 120px;
}

.ev-actions {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin-left: auto;
    flex-shrink: 0;
}
</style>
