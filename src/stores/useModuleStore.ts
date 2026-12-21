import { defineStore } from 'pinia'
import { reactive, watch } from 'vue'
import _ from 'lodash'
import { modulesConfig, SpamerMode } from '@/types'
import Storage from '@/utils/storage'

export type { SpamerMode }
export type UpdateCheckType = 'auto' | 'manual'

export interface SpamerHandler {
    start: () => void | Promise<void>
    stop: () => void
}

export type CheckUpdateHandler = (updateType: UpdateCheckType) => Promise<void>

export const useModuleStore = defineStore('modules', () => {
    const moduleConfig: modulesConfig = reactive(Storage.getModuleConfig())
    const runningState = reactive<Record<SpamerMode, boolean>>({
        TextSpam: false,
        EmotionSpam: false,
        Favorites: false
    })
    const spamerHandlers = new Map<SpamerMode, SpamerHandler>()
    let checkUpdateHandler: CheckUpdateHandler | null = null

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
        updateSaveSpamerStatusList,
        registerSpamer,
        startSpamer,
        stopSpamer,
        registerCheckUpdate,
        checkUpdate
    }
})
