<script setup lang="ts">
import { computed } from 'vue'
import { NPageHeader, NFlex, NSwitch, NButton, NText, NInputNumber } from 'naive-ui'
import InfoDialog from './helpInfoDialog.vue'
import { useModuleStore } from '@/stores/useModuleStore'
import {
    MAX_SEND_INTERVAL_SEC,
    MIN_SEND_INTERVAL_SEC,
    normalizeMinSendIntervalSec
} from '@/utils/ui/intervalValidation'

const moduleStore = useModuleStore()

const savedRoomEntries = computed(() => {
    return moduleStore.moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList
})

const showSavedRooms = computed(() => {
    return (
        moduleStore.moduleConfig.setting.saveSpamerStatus.enable &&
        savedRoomEntries.value.length > 0
    )
})

const handleRemoveRoom = (roomid: number) => {
    moduleStore.removeSaveSpamerStatusRoom(roomid)
}

const handleSendCoordinatorIntervalBlur = () => {
    moduleStore.moduleConfig.setting.sendCoordinator.minInterval = normalizeMinSendIntervalSec(
        moduleStore.moduleConfig.setting.sendCoordinator.minInterval
    )
}

const handleDanmakuModeChange = () => {
    if (moduleStore.moduleConfig.setting.danmakuModules.mode === 'menu') {
        moduleStore.moduleConfig.setting.danmakuModules.mode = 'direct'
    } else {
        moduleStore.moduleConfig.setting.danmakuModules.mode = 'menu'
    }
}
</script>

<template>
    <n-page-header subtitle="设置" style="margin-bottom: 10px" />
    <n-flex vertical>
        <n-flex align="center"
            ><n-switch
                v-model:value="
                    moduleStore.moduleConfig.setting.saveSpamerStatus.enable
                " />保持独轮车开关状态<InfoDialog id="SettingView.saveSpamerStatus"
        /></n-flex>
        <n-flex v-if="showSavedRooms" align="center" :wrap="true">
            <n-text depth="3" style="font-size: 12px; white-space: nowrap"
                >已开启的直播间（点击可移除保持，刷新生效）：</n-text
            >
            <n-button
                v-for="entry in savedRoomEntries"
                :key="entry.roomid"
                size="tiny"
                secondary
                round
                type="info"
                @click="handleRemoveRoom(entry.roomid)"
            >
                {{ entry.uname }}({{ entry.roomid }})
                {{ entry.modules.map((m) => moduleStore.getSpamerModeLabel(m)).join('、') }}
            </n-button>
        </n-flex>
        <n-flex align="center"
            ><n-switch
                v-model:value="
                    moduleStore.moduleConfig.setting.autoStopOnOffline.enable
                " />下播时自动停车<InfoDialog id="SettingView.autoStopOnOffline"
        /></n-flex>
        <n-flex align="center" :wrap="true"
            ><n-switch
                v-model:value="moduleStore.moduleConfig.setting.sendCoordinator.enable"
            />全局最小发送间隔协调<InfoDialog id="SettingView.sendCoordinator" />
            <template v-if="moduleStore.moduleConfig.setting.sendCoordinator.enable">
                <n-text depth="3" style="font-size: 12px">最小间隔</n-text>
                <n-input-number
                    v-model:value="moduleStore.moduleConfig.setting.sendCoordinator.minInterval"
                    size="small"
                    :show-button="false"
                    :min="MIN_SEND_INTERVAL_SEC"
                    :max="MAX_SEND_INTERVAL_SEC"
                    :step="0.5"
                    :precision="1"
                    placeholder="默认2"
                    style="width: 96px"
                    @blur="handleSendCoordinatorIntervalBlur"
                >
                    <template #suffix> 秒 </template>
                </n-input-number>
            </template>
        </n-flex>
        <n-flex align="center"
            ><n-switch
                v-model:value="moduleStore.moduleConfig.setting.danmakuModules.enable"
            />弹幕+1和弹幕复制<InfoDialog id="SettingView.danmakuModules" /> 目前模式为<NButton
                :focusable="false"
                quaternary
                size="tiny"
                type="info"
                @click="handleDanmakuModeChange"
                >{{
                    moduleStore.moduleConfig.setting.danmakuModules.mode === 'menu'
                        ? '菜单模式'
                        : '直接渲染模式'
                }}（点击切换模式）</NButton
            ></n-flex
        >
        <n-flex align="center"
            ><n-switch
                v-model:value="
                    moduleStore.moduleConfig.setting.danmakuDetail.enable
                " />显示弹幕详情<InfoDialog id="SettingView.danmakuDetail"
        /></n-flex>
        <n-flex align="center"
            ><n-switch
                v-model:value="moduleStore.moduleConfig.setting.autoCheckUpdate.enable"
            />自动检测更新<InfoDialog id="SettingView.autoCheckUpdate" /><n-button
                strong
                secondary
                round
                type="primary"
                @click="moduleStore.checkUpdate('manual')"
                >检测更新</n-button
            ></n-flex
        >
    </n-flex>
</template>
