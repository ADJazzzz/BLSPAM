<script setup lang="ts">
import { computed } from 'vue'
import {
    NButton,
    NForm,
    NFormItem,
    NInput,
    NInputNumber,
    NPopover,
    NFlex,
    NPageHeader,
    useMessage,
    NIcon,
    NAvatar,
    NSwitch,
    NText
} from 'naive-ui'
import { useUIStore } from '@/stores/useUIStore'
import { useModuleStore } from '@/stores/useModuleStore'
import { useBiliStore } from '@/stores/useBiliStore'
import {
    clampTextInterval,
    getDanmakuLength,
    getRoomTextMsg,
    setRoomTextMsg
} from '@/utils/danmaku'
import { isValidTimeIntervalMax, validateIntervalConfig } from '@/utils/ui/intervalValidation'
import EmotionIcon from '@/assets/EmotionIcon.svg?component'

const uiStore = useUIStore()
const moduleStore = useModuleStore()
const biliStore = useBiliStore()
const message = useMessage()

const currentRoomId = computed<number | null>(() => biliStore.currentRoomId)
const currentRoomKey = computed<string | null>(() =>
    currentRoomId.value !== null ? String(currentRoomId.value) : null
)
const currentRoomMsg = computed<string>(() =>
    getRoomTextMsg(moduleStore.moduleConfig.TextSpam, currentRoomId.value)
)

const updateCurrentRoomMsg = (val: string) => {
    setRoomTextMsg(moduleStore.moduleConfig.TextSpam, currentRoomId.value, val ?? '')
}

const handleAppendEmotion = (emoji: string) => {
    if (moduleStore.runningState.TextSpam || !currentRoomKey.value) return
    updateCurrentRoomMsg(currentRoomMsg.value + emoji)
}

const maxDanmakuLength = computed<number | undefined>(() => {
    const len = biliStore.infoByuser?.property.danmu.length
    return typeof len === 'number' && len >= 1 ? len : undefined
})

const isTextIntervalExceeded = computed(() => {
    const configured = moduleStore.moduleConfig.TextSpam.textinterval
    return (
        maxDanmakuLength.value !== undefined &&
        configured !== null &&
        configured > maxDanmakuLength.value
    )
})

const handleStartSpamer = () => {
    const intervalError = validateIntervalConfig(moduleStore.moduleConfig.TextSpam)
    if (currentRoomMsg.value === '') {
        message.error('没内容你车什么?')
    } else if (
        moduleStore.moduleConfig.TextSpam.textinterval === null ||
        moduleStore.moduleConfig.TextSpam.textinterval < 1 ||
        intervalError === 'missing_min' ||
        moduleStore.moduleConfig.TextSpam.timelimit === null
    ) {
        message.error('没参数你车什么?')
    } else if (intervalError === 'invalid_max') {
        message.error('最大时间间隔不能小于最小时间间隔')
    } else {
        if (isTextIntervalExceeded.value && maxDanmakuLength.value !== undefined) {
            const effectiveInterval = clampTextInterval(
                moduleStore.moduleConfig.TextSpam.textinterval,
                maxDanmakuLength.value
            )
            message.warning(
                `当前房间弹幕上限为 ${maxDanmakuLength.value} 字，本次将按 ${effectiveInterval} 字切分发送`
            )
        }
        uiStore.uiConfig.isShowPanel = false
        moduleStore.startSpamer('TextSpam')
        moduleStore.updateSaveSpamerStatusList(
            currentRoomId.value ?? undefined,
            'TextSpam',
            true,
            biliStore.masterInfo?.info?.uname
        )
    }
}
const handleStopSpamer = () => {
    moduleStore.stopSpamer('TextSpam')
    moduleStore.updateSaveSpamerStatusList(currentRoomId.value ?? undefined, 'TextSpam', false)
}

const rules = computed(() => ({
    timeinterval: {
        required: true,
        message: '最小为1',
        trigger: ['input', 'blur'],
        validator: () => {
            return moduleStore.moduleConfig.TextSpam.timeinterval !== null
        }
    },
    timeintervalMax: {
        required: true,
        message: '最小为1，且不能小于最小间隔',
        trigger: ['input', 'blur'],
        validator: () => isValidTimeIntervalMax(moduleStore.moduleConfig.TextSpam)
    },
    textinterval: {
        required: true,
        message: maxDanmakuLength.value
            ? `输入一个 1 到 ${maxDanmakuLength.value} 之间的数字`
            : '输入一个大于 0 的数字',
        trigger: ['input', 'blur'],
        validator: () => {
            const val = moduleStore.moduleConfig.TextSpam.textinterval
            return val !== null && val >= 1
        }
    },
    timelimit: {
        required: true,
        message: '输入一个大于等于0的数字',
        trigger: ['input', 'blur'],
        validator: () => {
            return moduleStore.moduleConfig.TextSpam.timelimit !== null
        }
    },
    msg: {
        required: true,
        message: '没内容你车什么',
        trigger: ['input', 'blur'],
        validator: () => {
            return currentRoomMsg.value.length > 0
        }
    }
}))
</script>

<template>
    <n-form :rules="rules" :disabled="moduleStore.runningState.TextSpam">
        <n-page-header subtitle="文字独轮车" style="margin-bottom: 10px" />
        <n-form-item :show-label="false">
            <n-flex align="center">
                <n-form-item label="随机时间间隔">
                    <n-popover trigger="hover" style="max-width: 300px" placement="right">
                        <template #trigger>
                            <n-switch v-model:value="moduleStore.moduleConfig.TextSpam.randomize" />
                        </template>
                        <span>开启后在选定的最小和最大时间间隔范围内随机发送弹幕</span>
                    </n-popover>
                </n-form-item>
                <n-form-item
                    :label="
                        moduleStore.moduleConfig.TextSpam.randomize ? '最小时间间隔' : '时间间隔'
                    "
                    path="timeinterval"
                >
                    <n-popover trigger="hover" style="max-width: 300px" placement="bottom">
                        <template #trigger>
                            <n-input-number
                                clearable
                                :show-button="false"
                                v-model:value="moduleStore.moduleConfig.TextSpam.timeinterval"
                                placeholder="默认5，单位为秒"
                                min="1"
                                :precision="0"
                            >
                                <template #suffix> 秒 </template>
                            </n-input-number>
                        </template>
                        <span
                            >弹幕发送时间间隔，默认为5秒，也是b站最快的发弹幕频率，当然这里可以设置小于该值</span
                        >
                    </n-popover>
                </n-form-item>
                <n-form-item
                    v-if="moduleStore.moduleConfig.TextSpam.randomize"
                    label="最大时间间隔"
                    path="timeintervalMax"
                >
                    <n-popover trigger="hover" style="max-width: 300px" placement="bottom">
                        <template #trigger>
                            <n-input-number
                                clearable
                                :show-button="false"
                                v-model:value="moduleStore.moduleConfig.TextSpam.timeintervalMax"
                                placeholder="默认5，单位为秒"
                                min="1"
                                :precision="0"
                            >
                                <template #suffix> 秒 </template>
                            </n-input-number>
                        </template>
                        <span
                            >弹幕发送最大时间间隔，将在最小和最大时间间隔范围内随机，与最小时间间隔相同时不随机</span
                        >
                    </n-popover>
                </n-form-item>
                <n-form-item
                    label="数量间隔"
                    path="textinterval"
                    :validation-status="isTextIntervalExceeded ? 'warning' : undefined"
                    :feedback="
                        isTextIntervalExceeded
                            ? `超上限，将按 ${maxDanmakuLength} 字发送`
                            : undefined
                    "
                >
                    <n-popover trigger="hover" placement="bottom">
                        <template #trigger>
                            <n-input-number
                                clearable
                                :show-button="false"
                                v-model:value="moduleStore.moduleConfig.TextSpam.textinterval"
                                placeholder="默认20"
                                min="1"
                                :max="maxDanmakuLength"
                                :precision="0"
                            />
                        </template>
                        <span v-if="isTextIntervalExceeded">
                            每次弹幕发送字数，当前房间上限为 {{ maxDanmakuLength }}（启动时将自动按
                            {{ maxDanmakuLength }} 字切分）
                        </span>
                        <span v-else> 每次弹幕发送字数，最大为 {{ maxDanmakuLength ?? '-' }} </span>
                    </n-popover>
                </n-form-item>
                <n-form-item label="时间限制" path="timelimit">
                    <n-popover trigger="hover" placement="bottom">
                        <template #trigger>
                            <n-input-number
                                clearable
                                :show-button="false"
                                v-model:value="moduleStore.moduleConfig.TextSpam.timelimit"
                                placeholder="默认0"
                                min="0"
                                :precision="0"
                            >
                                <template #suffix> 秒 </template>
                            </n-input-number>
                        </template>
                        <span>设定一个时间，计时完成后自动停止，单位为秒，0为关闭该功能</span>
                    </n-popover>
                </n-form-item>
            </n-flex>
        </n-form-item>
        <n-form-item path="msg">
            <template #label>
                <n-flex align="center" :size="8">
                    <span>发送内容</span>
                    <n-text v-if="currentRoomKey" depth="3" style="font-size: 12px">
                        当前房间({{ currentRoomKey }})独立保存
                    </n-text>
                </n-flex>
            </template>
            <n-input
                round
                clearable
                type="textarea"
                show-count
                :value="currentRoomMsg"
                :disabled="!currentRoomKey"
                @update:value="updateCurrentRoomMsg"
                placeholder="车了可能会被禁，但不车就等于一直被禁"
                rows="5"
            >
                <template #count="{ value }">
                    {{ getDanmakuLength(value ?? '') }}
                </template>
            </n-input>
            <n-popover trigger="click" placement="left" style="width: 500px">
                <template #trigger>
                    <n-button text style="padding-left: 4px">
                        <n-icon :size="24">
                            <EmotionIcon />
                        </n-icon>
                    </n-button>
                </template>
                <div
                    style="
                        display: grid;
                        grid-template-columns: repeat(auto-fill, minmax(32px, 1fr));
                        gap: 8px;
                        padding: 8px;
                    "
                >
                    <div
                        v-for="data in biliStore.emotionData.find((data) => data.pkg_id === 100)
                            ?.emoticons"
                        :key="data.emoticon_id"
                        :disabled="data.perm === 0"
                    >
                        <n-avatar
                            color="transparent"
                            :size="24"
                            :src="data.url"
                            object-fit="contain"
                            style="cursor: pointer"
                            @click="handleAppendEmotion(data.emoji)"
                        />
                    </div>
                </div>
            </n-popover>
        </n-form-item>
        <n-flex justify="end" style="margin-top: 10px" v-if="!moduleStore.runningState.TextSpam">
            <n-button round @click="uiStore.uiConfig.isShowPanel = false">取消</n-button>
            <n-button round type="primary" @click="handleStartSpamer">开车</n-button>
        </n-flex>
        <n-flex justify="end" style="margin-top: 10px" v-if="moduleStore.runningState.TextSpam">
            <n-button round @click="uiStore.uiConfig.isShowPanel = false">取消</n-button>
            <n-button round type="error" @click="handleStopSpamer">停车</n-button>
        </n-flex>
    </n-form>
</template>
