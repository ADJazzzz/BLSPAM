import { defineStore } from 'pinia'
import { computed, reactive } from 'vue'
import { modulesConfig, QuickSendEntry, SpamerMode } from '@/types'
import Storage from '@/utils/storage'
import { getQuickSendLockId } from '@/utils/ui/quickSend'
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

export interface QuickSendHandler {
    sendFavorite: (panelKey: number) => Promise<boolean>
    sendEmotion: (emoticonUnique: string, displayLabel?: string) => Promise<boolean>
}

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
    let quickSendHandler: QuickSendHandler | null = null
    const quickSendingIds = reactive<Record<string, boolean>>({})

    const getRoomQuickSendEntries = (roomId: number | null | undefined): QuickSendEntry[] => {
        if (!roomId) return []
        const list = moduleConfig.QuickSend.itemsByRoom[String(roomId)]
        return Array.isArray(list) ? list : []
    }

    const isFavoriteQuickSend = (roomId: number | null | undefined, panelKey: number): boolean =>
        getRoomQuickSendEntries(roomId).some(
            (entry) => entry.kind === 'favorite' && entry.panelKey === panelKey
        )

    const isEmotionQuickSend = (
        roomId: number | null | undefined,
        emoticonUnique: string
    ): boolean =>
        getRoomQuickSendEntries(roomId).some(
            (entry) => entry.kind === 'emotion' && entry.emoticonUnique === emoticonUnique
        )

    const setRoomQuickSendEntry = (
        roomId: number | null | undefined,
        target: QuickSendEntry,
        enabled: boolean
    ) => {
        if (!roomId) return
        const roomKey = String(roomId)
        const current = getRoomQuickSendEntries(roomId)
        const targetId = getQuickSendLockId(target)

        if (enabled) {
            if (current.some((entry) => getQuickSendLockId(entry) === targetId)) return
            moduleConfig.QuickSend.itemsByRoom[roomKey] = [...current, target]
            return
        }

        const next = current.filter((entry) => getQuickSendLockId(entry) !== targetId)
        if (next.length === current.length) return
        if (next.length === 0) {
            delete moduleConfig.QuickSend.itemsByRoom[roomKey]
        } else {
            moduleConfig.QuickSend.itemsByRoom[roomKey] = next
        }
    }

    const setFavoriteQuickSend = (
        roomId: number | null | undefined,
        panelKey: number,
        enabled: boolean
    ) => {
        setRoomQuickSendEntry(roomId, { kind: 'favorite', panelKey }, enabled)
    }

    const setEmotionQuickSend = (
        roomId: number | null | undefined,
        emoticonUnique: string,
        enabled: boolean
    ) => {
        setRoomQuickSendEntry(roomId, { kind: 'emotion', emoticonUnique }, enabled)
    }

    const clearRoomQuickSend = (roomId: number | null | undefined) => {
        if (!roomId) return
        const roomKey = String(roomId)
        if (roomKey in moduleConfig.QuickSend.itemsByRoom) {
            delete moduleConfig.QuickSend.itemsByRoom[roomKey]
        }
    }

    const swapRoomQuickSendEntries = (
        roomId: number | null | undefined,
        firstId: string,
        secondId: string
    ) => {
        if (!roomId || firstId === secondId) return
        const roomKey = String(roomId)
        const current = getRoomQuickSendEntries(roomId)
        const firstIdx = current.findIndex((entry) => getQuickSendLockId(entry) === firstId)
        const secondIdx = current.findIndex((entry) => getQuickSendLockId(entry) === secondId)
        if (firstIdx === -1 || secondIdx === -1) return
        const next = [...current]
        const temp = next[firstIdx]
        next[firstIdx] = next[secondIdx]
        next[secondIdx] = temp
        moduleConfig.QuickSend.itemsByRoom[roomKey] = next
    }

    const removeFavoriteQuickSendEverywhere = (panelKey: number) => {
        const map = moduleConfig.QuickSend.itemsByRoom
        for (const roomKey of Object.keys(map)) {
            const current = map[roomKey]
            if (!Array.isArray(current)) continue
            const next = current.filter(
                (entry) => !(entry.kind === 'favorite' && entry.panelKey === panelKey)
            )
            if (next.length === current.length) continue
            if (next.length === 0) {
                delete map[roomKey]
            } else {
                map[roomKey] = next
            }
        }
    }

    const isQuickSending = (id: string): boolean => Boolean(quickSendingIds[id])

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
        if (!Number.isSafeInteger(roomId) || roomId <= 0) return
        removeSaveSpamerStatusRoom(roomId)
        if (!roomControlHandler) return
        roomControlHandler.stopRoom(roomId)
    }

    const stopAllRoomsSpamer = () => {
        clearSaveSpamerStatusList()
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

    const registerQuickSend = (handler: QuickSendHandler) => {
        quickSendHandler = handler
    }

    const sendQuickFavorite = async (panelKey: number): Promise<boolean> => {
        const lockId = getQuickSendLockId({ kind: 'favorite', panelKey })
        if (!quickSendHandler || quickSendingIds[lockId]) return false
        quickSendingIds[lockId] = true
        try {
            return await quickSendHandler.sendFavorite(panelKey)
        } finally {
            delete quickSendingIds[lockId]
        }
    }

    const sendQuickEmotion = async (
        emoticonUnique: string,
        displayLabel?: string
    ): Promise<boolean> => {
        const lockId = getQuickSendLockId({ kind: 'emotion', emoticonUnique })
        if (!quickSendHandler || quickSendingIds[lockId]) return false
        quickSendingIds[lockId] = true
        try {
            return await quickSendHandler.sendEmotion(emoticonUnique, displayLabel)
        } finally {
            delete quickSendingIds[lockId]
        }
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
            if (!moduleConfig.setting.saveSpamerStatus.enable) return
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

    const moduleConfigSync = Storage.createModuleConfigSync(moduleConfig)
    moduleConfigSync.start()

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
        checkUpdate,
        getRoomQuickSendEntries,
        isFavoriteQuickSend,
        isEmotionQuickSend,
        setFavoriteQuickSend,
        setEmotionQuickSend,
        clearRoomQuickSend,
        swapRoomQuickSendEntries,
        removeFavoriteQuickSendEverywhere,
        isQuickSending,
        registerQuickSend,
        sendQuickFavorite,
        sendQuickEmotion
    }
})
