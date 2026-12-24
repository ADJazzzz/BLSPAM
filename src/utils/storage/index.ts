import defaultValues from './defaultValues'
import {
    addPageLifecycleListener,
    createTabId,
    subscribeRemoteGmKey,
    type PageLifecycleHandlers,
    type PageLifecycleTarget
} from './crossTab'
import {
    createCrossTabChannel,
    getDefaultStorageAdapter,
    resetStorageAdapter,
    setStorageAdapter,
    STORAGE_KEYS,
    type CrossTabChannel,
    type StorageAdapter,
    type StorageKey
} from './gmChannel'
import {
    createModuleConfigSync,
    loadModuleConfigFromStorage,
    mergeConfigs,
    writeModuleConfigToStorage,
    type ModuleConfigSync,
    type ModuleConfigSyncOptions
} from './moduleSync'
import { modulesConfig, uiConfig } from '@/types'

class Storage {
    public static setAdapter(adapter: StorageAdapter): void {
        setStorageAdapter(adapter)
    }

    public static resetAdapter(): void {
        resetStorageAdapter()
    }

    public static setUiConfig(
        uiConfig: uiConfig,
        adapter: StorageAdapter = getDefaultStorageAdapter()
    ) {
        adapter.set(STORAGE_KEYS.ui, uiConfig)
    }

    public static getUiConfig(adapter: StorageAdapter = getDefaultStorageAdapter()): uiConfig {
        const currentUiConfig = adapter.get(STORAGE_KEYS.ui, {})
        return mergeConfigs(currentUiConfig, defaultValues.ui) as uiConfig
    }

    public static setModuleConfig(
        moduleConfig: modulesConfig,
        adapter: StorageAdapter = getDefaultStorageAdapter()
    ) {
        writeModuleConfigToStorage(moduleConfig, adapter)
    }

    public static getModuleConfig(
        adapter: StorageAdapter = getDefaultStorageAdapter()
    ): modulesConfig {
        return loadModuleConfigFromStorage(adapter)
    }

    public static createModuleConfigSync(
        moduleConfig: modulesConfig,
        options?: ModuleConfigSyncOptions
    ): ModuleConfigSync {
        return createModuleConfigSync(moduleConfig, options)
    }

    public static createChannel<T>(
        key: string,
        defaultValue: T,
        adapter?: StorageAdapter
    ): CrossTabChannel<T> {
        return createCrossTabChannel(key, defaultValue, adapter)
    }
}

export {
    STORAGE_KEYS,
    addPageLifecycleListener,
    createCrossTabChannel,
    createModuleConfigSync,
    createTabId,
    getDefaultStorageAdapter,
    loadModuleConfigFromStorage,
    resetStorageAdapter,
    setStorageAdapter,
    subscribeRemoteGmKey,
    writeModuleConfigToStorage,
    type CrossTabChannel,
    type ModuleConfigSync,
    type ModuleConfigSyncOptions,
    type PageLifecycleHandlers,
    type PageLifecycleTarget,
    type StorageAdapter,
    type StorageKey
}

export default Storage
