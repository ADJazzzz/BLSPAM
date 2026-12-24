import { defineStore } from 'pinia'
import { computed, onScopeDispose, reactive } from 'vue'
import { favoritesTabPanels, modulesConfig, SpamerMode } from '@/types'
import Storage, { addPageLifecycleListener } from '@/utils/storage'
import { getRoomStatusText } from '@/utils/ui/roomInfoFormat'

export type { SpamerMode }
export type UpdateCheckType = 'auto' | 'manual'

export interface TextMsgConfig {
    msgByRoom: Record<string, string>
}

export const getRoomTextMsg = (
    config: TextMsgConfig,
    roomId: number | string | null | undefined
): string => {
    if (roomId === null || roomId === undefined) return ''
    return config.msgByRoom[String(roomId)] ?? ''
}

export const setRoomTextMsg = (
    config: TextMsgConfig,
    roomId: number | string | null | undefined,
    msg: string
): void => {
    if (roomId === null || roomId === undefined) return
    config.msgByRoom[String(roomId)] = msg
}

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
export type FavoritePanelRemovedListener = (panelKey: number) => void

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
    const favoritePanelRemovedListeners = new Set<FavoritePanelRemovedListener>()

    const onFavoritePanelRemoved = (listener: FavoritePanelRemovedListener): (() => void) => {
        favoritePanelRemovedListeners.add(listener)
        return () => {
            favoritePanelRemovedListeners.delete(listener)
        }
    }

    const addFavoritePanel = (): favoritesTabPanels => {
        const panels = moduleConfig.Favorites.favoritesTabPanels
        const newKey = panels.length > 0 ? Math.max(...panels.map((p) => p.key)) + 1 : 1
        const newName = panels.length > 0 ? Math.max(...panels.map((p) => p.name)) + 1 : 1
        const panel: favoritesTabPanels = {
            key: newKey,
            name: newName,
            tab: '',
            msg: '',
            enabled: false,
            timeinterval: 5,
            timeintervalMax: 5,
            randomize: false
        }
        panels.push(panel)
        moduleConfig.Favorites.favoritesTabsValue = newName
        return panel
    }

    const removeFavoritePanel = (name: number): favoritesTabPanels | null => {
        const panels = moduleConfig.Favorites.favoritesTabPanels
        if (panels.length <= 1) return null
        const index = panels.findIndex((p) => p.name === name)
        if (index === -1) return null

        const [removed] = panels.splice(index, 1)

        const order = moduleConfig.Favorites.enabledOrder
        for (let i = order.length - 1; i >= 0; i--) {
            if (order[i] === removed.key) {
                order.splice(i, 1)
            }
        }

        const currentActive = moduleConfig.Favorites.favoritesTabsValue
        if (currentActive === name || !panels.some((panel) => panel.name === currentActive)) {
            const fallbackIndex = Math.min(index, panels.length - 1)
            moduleConfig.Favorites.favoritesTabsValue = panels[fallbackIndex].name
        }

        for (const listener of favoritePanelRemovedListeners) {
            listener(removed.key)
        }

        return removed
    }

    const setFavoritePanelEnabled = (key: number, enabled: boolean) => {
        const panel = moduleConfig.Favorites.favoritesTabPanels.find((p) => p.key === key)
        if (panel) {
            panel.enabled = enabled
        }
        const order = moduleConfig.Favorites.enabledOrder
        if (enabled) {
            if (!order.includes(key)) order.push(key)
        } else {
            for (let i = order.length - 1; i >= 0; i--) {
                if (order[i] === key) {
                    order.splice(i, 1)
                }
            }
        }
    }

    const clearFavoriteSequence = () => {
        for (const panel of moduleConfig.Favorites.favoritesTabPanels) {
            panel.enabled = false
        }
        moduleConfig.Favorites.enabledOrder.splice(0, moduleConfig.Favorites.enabledOrder.length)
    }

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
    const removePageLifecycle =
        typeof window !== 'undefined'
            ? addPageLifecycleListener({
                  onExit: () => moduleConfigSync.flush()
              })
            : null

    onScopeDispose(() => {
        removePageLifecycle?.()
        moduleConfigSync.dispose()
    })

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
        onFavoritePanelRemoved,
        addFavoritePanel,
        removeFavoritePanel,
        setFavoritePanelEnabled,
        clearFavoriteSequence
    }
})
