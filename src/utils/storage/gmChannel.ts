import {
    GM_addValueChangeListener,
    GM_getValue,
    GM_removeValueChangeListener,
    GM_setValue
} from '$'

export const STORAGE_KEYS = {
    ui: 'ui',
    modules: 'modules',
    textSpamMsgByRoom: 'modules:textSpam:msgByRoom',
    emotionSpamMsgByRoom: 'modules:emotionSpam:msgByRoom',
    quickSendItemsByRoom: 'modules:quickSend:itemsByRoom',
    sendCoordinatorConfig: 'modules:setting:sendCoordinator',
    saveSpamerStatusList: 'modules:setting:saveSpamerStatusList',
    roomPresence: 'roomPresence',
    roomControlCommands: 'roomControlCommands',
    sendCoordinatorLease: 'sendCoordinatorLease'
} as const

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS]

export interface StorageAdapter {
    get: <T>(key: string, defaultValue: T) => T
    set: (key: string, value: unknown) => void
    subscribeRemote?: (
        key: string,
        handler: (newValue: unknown, oldValue: unknown) => void
    ) => (() => void) | void
}

export interface CrossTabChannel<T> {
    readonly key: string
    get: () => T
    set: (value: T) => void
    subscribeRemote: (
        handler: (newValue: unknown, oldValue: unknown) => void
    ) => (() => void) | void
}

const defaultGmAdapter: StorageAdapter = {
    get: <T>(key: string, defaultValue: T): T => GM_getValue(key, defaultValue),
    set: (key: string, value: unknown): void => {
        GM_setValue(key, value)
    },
    subscribeRemote: (key, handler) => {
        if (typeof GM_addValueChangeListener !== 'function') return
        let active = true
        const listenerId = GM_addValueChangeListener(key, (_name, oldValue, newValue, remote) => {
            if (!active || !remote) return
            handler(newValue, oldValue)
        })
        return () => {
            if (!active) return
            active = false
            if (typeof GM_removeValueChangeListener === 'function') {
                GM_removeValueChangeListener(listenerId)
            }
        }
    }
}

let activeStorageAdapter: StorageAdapter = defaultGmAdapter

export const getDefaultStorageAdapter = (): StorageAdapter => activeStorageAdapter

export const setStorageAdapter = (adapter: StorageAdapter): void => {
    activeStorageAdapter = adapter
}

export const resetStorageAdapter = (): void => {
    activeStorageAdapter = defaultGmAdapter
}

export function createCrossTabChannel<T>(
    key: string,
    defaultValue: T,
    adapter?: StorageAdapter
): CrossTabChannel<T> {
    const resolveAdapter = (): StorageAdapter => adapter ?? getDefaultStorageAdapter()
    return {
        key,
        get: () => resolveAdapter().get(key, defaultValue),
        set: (value: T) => resolveAdapter().set(key, value),
        subscribeRemote: (handler) => resolveAdapter().subscribeRemote?.(key, handler)
    }
}
