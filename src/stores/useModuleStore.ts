import { defineStore } from 'pinia'
import { computed, reactive, watch } from 'vue'
import _ from 'lodash'
import { modulesConfig, SpamerMode } from '@/types'
import Storage from '@/utils/storage'
import { getRoomStatusText } from '@/utils/ui/roomInfoFormat'

export type { SpamerMode }
export type UpdateCheckType = 'auto' | 'manual'

export interface SpamerModeMeta {
    key: SpamerMode
    shortLabel: string
    label: string
}

export const SPAMER_MODES: readonly SpamerModeMeta[] = [
    { key: 'TextSpam', shortLabel: '文字', label: '文字独轮车' },
    { key: 'EmotionSpam', shortLabel: '表情', label: '表情独轮车' },
    { key: 'Favorites', shortLabel: '收藏', label: '收藏独轮车' }
] as const

export interface SpamerHandler {
    start: () => void | Promise<void>
    stop: () => void
}

export interface RoomControlHandler {
    stopRoom: (roomId: number) => void
    stopAllRooms: () => void
}

export type CheckUpdateHandler = (updateType: UpdateCheckType) => Promise<void>

export const useModuleStore = defineStore('modules', () => {
    const moduleConfig: modulesConfig = reactive(Storage.getModuleConfig())
    const runningState = reactive<Record<SpamerMode, boolean>>(
        Object.fromEntries(SPAMER_MODES.map((m) => [m.key, false])) as Record<SpamerMode, boolean>
    )
    const runningModes = computed<SpamerMode[]>(() =>
        SPAMER_MODES.filter((m) => runningState[m.key]).map((m) => m.key)
    )
    const isAnySpamerRunning = computed<boolean>(() => runningModes.value.length > 0)
    const runningStatusText = computed<string>(() => getRoomStatusText(runningState, SPAMER_MODES))

    const resetRunningStates = () => {
        for (const { key } of SPAMER_MODES) {
            runningState[key] = false
        }
    }

    const getSpamerModeLabel = (mode: SpamerMode): string =>
        SPAMER_MODES.find((m) => m.key === mode)?.label ?? mode

    const spamerHandlers = new Map<SpamerMode, SpamerHandler>()
    let checkUpdateHandler: CheckUpdateHandler | null = null
    let roomControlHandler: RoomControlHandler | null = null

    const registerSpamer = (mode: SpamerMode, handler: SpamerHandler) => {
        spamerHandlers.set(mode, handler)
    }

    const startSpamer = (mode: SpamerMode) => {
        const handler = spamerHandlers.get(mode)
        if (!handler) return
        void handler.start()
    }

    const stopSpamer = (mode: SpamerMode) => {
        const handler = spamerHandlers.get(mode)
        if (handler) {
            handler.stop()
        } else {
            runningState[mode] = false
        }
    }

    const stopAllLocalSpamers = (): SpamerMode[] => {
        const activeModes = [...runningModes.value]
        for (const mode of activeModes) {
            stopSpamer(mode)
        }
        return activeModes
    }

    const registerRoomControl = (handler: RoomControlHandler) => {
        roomControlHandler = handler
    }

    const stopRoomSpamer = (roomId: number) => {
        if (!roomControlHandler) return
        roomControlHandler.stopRoom(roomId)
    }

    const stopAllRoomsSpamer = () => {
        if (roomControlHandler) {
            roomControlHandler.stopAllRooms()
        } else {
            stopAllLocalSpamers()
        }
    }

    const registerCheckUpdate = (handler: CheckUpdateHandler) => {
        checkUpdateHandler = handler
    }

    const checkUpdate = async (updateType: UpdateCheckType): Promise<void> => {
        if (!checkUpdateHandler) return
        await checkUpdateHandler(updateType)
    }

    const updateSaveSpamerStatusList = (
        roomId: number | undefined,
        moduleName: SpamerMode,
        enabled: boolean,
        uname?: string
    ) => {
        if (!roomId) return
        const list = moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList
        const index = list.findIndex((item) => item.roomid === roomId)

        if (enabled) {
            if (index === -1) {
                list.push({ uname: uname ?? '未知主播', roomid: roomId, modules: [moduleName] })
                return
            }
            const entry = list[index]
            if (!entry.modules.includes(moduleName)) {
                list[index] = { ...entry, modules: [...entry.modules, moduleName] }
            }
            return
        }

        if (index === -1) return
        const entry = list[index]
        const next = entry.modules.filter((m) => m !== moduleName)
        if (next.length === 0) {
            list.splice(index, 1)
        } else {
            list[index] = { ...entry, modules: next }
        }
    }

    const removeSaveSpamerStatusRoom = (roomId: number | undefined) => {
        if (!roomId) return
        const list = moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList
        const index = list.findIndex((item) => item.roomid === roomId)
        if (index !== -1) {
            list.splice(index, 1)
        }
    }

    const clearSaveSpamerStatusList = () => {
        const list = moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList
        if (list.length > 0) {
            list.splice(0, list.length)
        }
    }

    watch(
        moduleConfig,
        _.debounce(
            (newModuleConfig: modulesConfig) => Storage.setModuleConfig(newModuleConfig),
            350
        )
    )

    return {
        moduleConfig,
        runningState,
        runningModes,
        isAnySpamerRunning,
        runningStatusText,
        resetRunningStates,
        getSpamerModeLabel,
        updateSaveSpamerStatusList,
        removeSaveSpamerStatusRoom,
        clearSaveSpamerStatusList,
        registerSpamer,
        startSpamer,
        stopSpamer,
        stopAllLocalSpamers,
        registerRoomControl,
        stopRoomSpamer,
        stopAllRoomsSpamer,
        registerCheckUpdate,
        checkUpdate
    }
})
