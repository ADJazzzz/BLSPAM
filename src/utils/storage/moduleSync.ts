import _ from 'lodash'
import { watch, type WatchStopHandle } from 'vue'
import type { modulesConfig, QuickSendEntry, SpamerMode } from '@/types'
import defaultValues from './defaultValues'
import { getDefaultStorageAdapter, STORAGE_KEYS, type StorageAdapter } from './gmChannel'

type SaveSpamerStatusListItem =
    modulesConfig['setting']['saveSpamerStatus']['saveSpamerStatusList'][number]

export type CoreModulesConfig = {
    TextSpam: Omit<modulesConfig['TextSpam'], 'msgByRoom'>
    EmotionSpam: Omit<modulesConfig['EmotionSpam'], 'msgByRoom'>
    Favorites: modulesConfig['Favorites']
    setting: {
        saveSpamerStatus: Omit<modulesConfig['setting']['saveSpamerStatus'], 'saveSpamerStatusList'>
        autoCheckUpdate: modulesConfig['setting']['autoCheckUpdate']
        danmakuModules: modulesConfig['setting']['danmakuModules']
        danmakuDetail: modulesConfig['setting']['danmakuDetail']
    }
}

export type SendCoordinatorSettings = modulesConfig['setting']['sendCoordinator']

const CORE_DEFAULTS: CoreModulesConfig = {
    TextSpam: _.omit(defaultValues.modules.TextSpam, ['msgByRoom']),
    EmotionSpam: _.omit(defaultValues.modules.EmotionSpam, ['msgByRoom']),
    Favorites: defaultValues.modules.Favorites,
    setting: {
        saveSpamerStatus: _.omit(defaultValues.modules.setting.saveSpamerStatus, [
            'saveSpamerStatusList'
        ]),
        autoCheckUpdate: defaultValues.modules.setting.autoCheckUpdate,
        danmakuModules: defaultValues.modules.setting.danmakuModules,
        danmakuDetail: defaultValues.modules.setting.danmakuDetail
    }
}

export function mergeConfigs(currentConfigItem: any, defaultConfigItem: any): any {
    const cleanConfig = _.pick(currentConfigItem, Object.keys(defaultConfigItem))
    const result: Record<string, any> = {}

    Object.keys(defaultConfigItem).forEach((key) => {
        if (_.isPlainObject(defaultConfigItem[key])) {
            if (Object.keys(defaultConfigItem[key]).length === 0) {
                result[key] = _.isPlainObject(currentConfigItem?.[key])
                    ? _.cloneDeep(currentConfigItem[key])
                    : {}
                return
            }
            result[key] = mergeConfigs(cleanConfig[key], defaultConfigItem[key])
        } else {
            result[key] =
                cleanConfig[key] !== undefined
                    ? _.cloneDeep(cleanConfig[key])
                    : _.cloneDeep(defaultConfigItem[key])
        }
    })

    return _.omitBy(result, _.isUndefined)
}

function normalizeDict<T>(raw: unknown): Record<string, T> {
    return _.isPlainObject(raw) ? (_.cloneDeep(raw) as Record<string, T>) : {}
}

function normalizeSaveSpamerStatusList(raw: unknown): SaveSpamerStatusListItem[] {
    if (!Array.isArray(raw)) return []
    return _.cloneDeep(raw) as SaveSpamerStatusListItem[]
}

function normalizeSendCoordinator(raw: unknown): SendCoordinatorSettings {
    return mergeConfigs(
        raw,
        defaultValues.modules.setting.sendCoordinator
    ) as SendCoordinatorSettings
}

function normalizeCoreModules(raw: unknown): CoreModulesConfig {
    return mergeConfigs(raw, CORE_DEFAULTS) as CoreModulesConfig
}

function extractCoreModules(config: modulesConfig): CoreModulesConfig {
    return {
        TextSpam: {
            timeinterval: config.TextSpam.timeinterval,
            timeintervalMax: config.TextSpam.timeintervalMax,
            randomize: config.TextSpam.randomize,
            textinterval: config.TextSpam.textinterval,
            timelimit: config.TextSpam.timelimit
        },
        EmotionSpam: {
            timeinterval: config.EmotionSpam.timeinterval,
            timeintervalMax: config.EmotionSpam.timeintervalMax,
            randomize: config.EmotionSpam.randomize,
            emotionViewSelectedID: config.EmotionSpam.emotionViewSelectedID,
            timelimit: config.EmotionSpam.timelimit
        },
        Favorites: config.Favorites,
        setting: {
            saveSpamerStatus: {
                enable: config.setting.saveSpamerStatus.enable
            },
            autoCheckUpdate: config.setting.autoCheckUpdate,
            danmakuModules: config.setting.danmakuModules,
            danmakuDetail: config.setting.danmakuDetail
        }
    }
}

export function applyPlainObjectDiff3Way<T extends Record<string, any>>(
    target: T,
    base: Record<string, any>,
    local: Record<string, any>
): T {
    const next = _.cloneDeep(target) as Record<string, any>
    const keys = new Set([...Object.keys(base), ...Object.keys(local)])

    for (const key of keys) {
        const inBase = Object.prototype.hasOwnProperty.call(base, key)
        const inLocal = Object.prototype.hasOwnProperty.call(local, key)
        const baseVal = inBase ? base[key] : undefined
        const localVal = inLocal ? local[key] : undefined

        if (inBase === inLocal && _.isEqual(localVal, baseVal)) {
            continue
        }

        if (!inLocal) {
            delete next[key]
            continue
        }

        if (_.isPlainObject(localVal) && _.isPlainObject(baseVal) && _.isPlainObject(next[key])) {
            next[key] = applyPlainObjectDiff3Way(next[key], baseVal, localVal)
        } else {
            next[key] = _.cloneDeep(localVal)
        }
    }

    return next as T
}

export function hasObjectDiff(base: Record<string, any>, local: Record<string, any>): boolean {
    const keys = new Set([...Object.keys(base), ...Object.keys(local)])
    for (const key of keys) {
        const inBase = Object.prototype.hasOwnProperty.call(base, key)
        const inLocal = Object.prototype.hasOwnProperty.call(local, key)
        if (inBase !== inLocal || !_.isEqual(local[key], base[key])) {
            return true
        }
    }
    return false
}

export function applySaveSpamerStatusListDiff3Way(
    target: readonly SaveSpamerStatusListItem[],
    base: readonly SaveSpamerStatusListItem[],
    local: readonly SaveSpamerStatusListItem[]
): SaveSpamerStatusListItem[] {
    const next = _.cloneDeep([...target])
    const baseMap = new Map<number, SaveSpamerStatusListItem>(
        base.map((item) => [item.roomid, item])
    )
    const localMap = new Map<number, SaveSpamerStatusListItem>(
        local.map((item) => [item.roomid, item])
    )
    const roomIds = new Set<number>([...baseMap.keys(), ...localMap.keys()])

    for (const roomid of roomIds) {
        const baseItem = baseMap.get(roomid)
        const localItem = localMap.get(roomid)

        if (_.isEqual(baseItem, localItem)) {
            continue
        }

        const targetIdx = next.findIndex((item) => item.roomid === roomid)

        if (!localItem) {
            if (targetIdx !== -1) {
                next.splice(targetIdx, 1)
            }
            continue
        }

        if (!baseItem) {
            if (targetIdx !== -1) {
                next[targetIdx] = _.cloneDeep(localItem)
            } else {
                next.push(_.cloneDeep(localItem))
            }
            continue
        }

        if (targetIdx === -1) {
            next.push(_.cloneDeep(localItem))
            continue
        }

        const targetItem = next[targetIdx]
        const baseModes = new Set<SpamerMode>(baseItem.modules)
        const localModes = new Set<SpamerMode>(localItem.modules)
        const mergedModes = new Set<SpamerMode>(targetItem.modules)

        for (const mode of localModes) {
            if (!baseModes.has(mode)) {
                mergedModes.add(mode)
            }
        }
        for (const mode of baseModes) {
            if (!localModes.has(mode)) {
                mergedModes.delete(mode)
            }
        }

        if (mergedModes.size === 0) {
            next.splice(targetIdx, 1)
            continue
        }

        next[targetIdx] = {
            ...targetItem,
            uname: localItem.uname !== baseItem.uname ? localItem.uname : targetItem.uname,
            modules: Array.from(mergedModes)
        }
    }

    return next
}

function syncReactiveObjectInPlace(target: Record<string, any>, next: Record<string, any>): void {
    for (const key of Object.keys(target)) {
        if (!Object.prototype.hasOwnProperty.call(next, key)) {
            delete target[key]
        }
    }
    for (const key of Object.keys(next)) {
        const nextVal = next[key]
        const curVal = target[key]
        if (_.isPlainObject(curVal) && _.isPlainObject(nextVal)) {
            syncReactiveObjectInPlace(curVal, nextVal)
        } else if (Array.isArray(curVal) && Array.isArray(nextVal)) {
            if (!_.isEqual(curVal, nextVal)) {
                curVal.splice(0, curVal.length, ..._.cloneDeep(nextVal))
            }
        } else if (!_.isEqual(curVal, nextVal)) {
            target[key] = _.cloneDeep(nextVal)
        }
    }
}

function syncReactiveArrayInPlace<T>(target: T[], next: readonly T[]): void {
    if (!_.isEqual(target, next)) {
        target.splice(0, target.length, ..._.cloneDeep(next))
    }
}

function getLegacyField(rawLegacy: unknown, path: readonly string[]): unknown {
    if (!_.isPlainObject(rawLegacy)) return undefined
    let current: any = rawLegacy
    for (const segment of path) {
        if (!_.isPlainObject(current) || !Object.prototype.hasOwnProperty.call(current, segment)) {
            return undefined
        }
        current = current[segment]
    }
    return current
}

function readDomainValue<T>(
    adapter: StorageAdapter,
    key: string,
    legacyPath: readonly string[],
    normalize: (raw: unknown) => T,
    rawLegacyOverride?: unknown
): T {
    const raw = adapter.get<unknown>(key, undefined)
    if (raw !== undefined) {
        return normalize(raw)
    }
    const rawLegacy =
        rawLegacyOverride !== undefined
            ? rawLegacyOverride
            : adapter.get<unknown>(STORAGE_KEYS.modules, undefined)
    return normalize(getLegacyField(rawLegacy, legacyPath))
}

const LEGACY_DOMAIN_SPECS = [
    {
        key: STORAGE_KEYS.textSpamMsgByRoom,
        legacyPath: ['TextSpam', 'msgByRoom'],
        normalize: (raw: unknown) => normalizeDict<string>(raw)
    },
    {
        key: STORAGE_KEYS.emotionSpamMsgByRoom,
        legacyPath: ['EmotionSpam', 'msgByRoom'],
        normalize: (raw: unknown) => normalizeDict<string[]>(raw)
    },
    {
        key: STORAGE_KEYS.quickSendItemsByRoom,
        legacyPath: ['QuickSend', 'itemsByRoom'],
        normalize: (raw: unknown) => normalizeDict<QuickSendEntry[]>(raw)
    },
    {
        key: STORAGE_KEYS.sendCoordinatorConfig,
        legacyPath: ['setting', 'sendCoordinator'],
        normalize: normalizeSendCoordinator
    },
    {
        key: STORAGE_KEYS.saveSpamerStatusList,
        legacyPath: ['setting', 'saveSpamerStatus', 'saveSpamerStatusList'],
        normalize: normalizeSaveSpamerStatusList
    }
] as const

function migrateLegacyDomainsIfNeeded(adapter: StorageAdapter, rawLegacyOverride?: unknown): void {
    const rawLegacy =
        rawLegacyOverride !== undefined
            ? rawLegacyOverride
            : adapter.get<unknown>(STORAGE_KEYS.modules, undefined)
    if (!_.isPlainObject(rawLegacy)) return

    for (const spec of LEGACY_DOMAIN_SPECS) {
        if (adapter.get<unknown>(spec.key, undefined) !== undefined) continue
        const legacyValue = getLegacyField(rawLegacy, spec.legacyPath)
        if (legacyValue === undefined) continue
        adapter.set(spec.key, spec.normalize(legacyValue))
    }
}

export function loadModuleConfigFromStorage(
    adapter: StorageAdapter = getDefaultStorageAdapter()
): modulesConfig {
    const rawLegacy = adapter.get<unknown>(STORAGE_KEYS.modules, undefined)
    migrateLegacyDomainsIfNeeded(adapter, rawLegacy)
    const core = normalizeCoreModules(rawLegacy)
    const textSpamMsgByRoom = readDomainValue(
        adapter,
        STORAGE_KEYS.textSpamMsgByRoom,
        ['TextSpam', 'msgByRoom'],
        (raw) => normalizeDict<string>(raw),
        rawLegacy
    )
    const emotionSpamMsgByRoom = readDomainValue(
        adapter,
        STORAGE_KEYS.emotionSpamMsgByRoom,
        ['EmotionSpam', 'msgByRoom'],
        (raw) => normalizeDict<string[]>(raw),
        rawLegacy
    )
    const quickSendItemsByRoom = readDomainValue(
        adapter,
        STORAGE_KEYS.quickSendItemsByRoom,
        ['QuickSend', 'itemsByRoom'],
        (raw) => normalizeDict<QuickSendEntry[]>(raw),
        rawLegacy
    )
    const sendCoordinator = readDomainValue(
        adapter,
        STORAGE_KEYS.sendCoordinatorConfig,
        ['setting', 'sendCoordinator'],
        normalizeSendCoordinator,
        rawLegacy
    )
    const saveSpamerStatusList = readDomainValue(
        adapter,
        STORAGE_KEYS.saveSpamerStatusList,
        ['setting', 'saveSpamerStatus', 'saveSpamerStatusList'],
        normalizeSaveSpamerStatusList,
        rawLegacy
    )

    return {
        TextSpam: {
            ...core.TextSpam,
            msgByRoom: textSpamMsgByRoom
        },
        EmotionSpam: {
            ...core.EmotionSpam,
            msgByRoom: emotionSpamMsgByRoom
        },
        Favorites: core.Favorites,
        QuickSend: {
            itemsByRoom: quickSendItemsByRoom
        },
        setting: {
            saveSpamerStatus: {
                ...core.setting.saveSpamerStatus,
                saveSpamerStatusList
            },
            sendCoordinator,
            autoCheckUpdate: core.setting.autoCheckUpdate,
            danmakuModules: core.setting.danmakuModules,
            danmakuDetail: core.setting.danmakuDetail
        }
    }
}

export function writeModuleConfigToStorage(
    config: modulesConfig,
    adapter: StorageAdapter = getDefaultStorageAdapter()
): void {
    adapter.set(STORAGE_KEYS.textSpamMsgByRoom, _.cloneDeep(config.TextSpam.msgByRoom))
    adapter.set(STORAGE_KEYS.emotionSpamMsgByRoom, _.cloneDeep(config.EmotionSpam.msgByRoom))
    adapter.set(STORAGE_KEYS.quickSendItemsByRoom, _.cloneDeep(config.QuickSend.itemsByRoom))
    adapter.set(STORAGE_KEYS.sendCoordinatorConfig, _.cloneDeep(config.setting.sendCoordinator))
    adapter.set(
        STORAGE_KEYS.saveSpamerStatusList,
        _.cloneDeep(config.setting.saveSpamerStatus.saveSpamerStatusList)
    )
    adapter.set(STORAGE_KEYS.modules, _.cloneDeep(extractCoreModules(config)))
}

export interface ModuleConfigSyncOptions {
    adapter?: StorageAdapter
    debounceMs?: number
}

export interface ModuleConfigSync {
    start: () => void
    flush: () => void
    dispose: () => void
}

interface DomainBinding {
    flush: () => void
    cancel: () => void
    stopWatch: WatchStopHandle | null
    unsubscribe: (() => void) | null
}

function createPlainObjectDomainBinding<T extends Record<string, any>>(params: {
    key: string
    adapter: StorageAdapter
    debounceMs: number
    getLocal: () => T
    readLatest: () => T
    normalizeRemote: (raw: unknown) => T
    applyToLocal: (next: T) => void
    watchSource: () => unknown
}): DomainBinding {
    let base = _.cloneDeep(params.getLocal())

    const flush = () => {
        const local = params.getLocal()
        if (!hasObjectDiff(base, local)) return
        const latest = params.readLatest()
        const next = applyPlainObjectDiff3Way(latest, base, local)
        params.adapter.set(params.key, next)
        base = _.cloneDeep(next)
        params.applyToLocal(next)
    }

    const scheduleFlush =
        params.debounceMs > 0
            ? _.debounce(flush, params.debounceMs)
            : Object.assign(flush, { cancel: () => {} })

    const binding: DomainBinding = {
        flush: () => {
            scheduleFlush.cancel()
            flush()
        },
        cancel: () => scheduleFlush.cancel(),
        stopWatch: null,
        unsubscribe: null
    }

    binding.stopWatch = watch(params.watchSource, () => scheduleFlush(), { deep: true })

    const unsub = params.adapter.subscribeRemote?.(params.key, (newValue) => {
        const remote = params.normalizeRemote(newValue)
        const local = params.getLocal()
        const mergedLocal = applyPlainObjectDiff3Way(remote, base, local)
        base = _.cloneDeep(remote)
        params.applyToLocal(mergedLocal)
    })
    if (typeof unsub === 'function') {
        binding.unsubscribe = unsub
    }

    return binding
}

export function createModuleConfigSync(
    moduleConfig: modulesConfig,
    options: ModuleConfigSyncOptions = {}
): ModuleConfigSync {
    const adapter = options.adapter ?? getDefaultStorageAdapter()
    const debounceMs = options.debounceMs ?? 350
    let bindings: DomainBinding[] = []

    const start = () => {
        dispose()

        const coreBinding = createPlainObjectDomainBinding<CoreModulesConfig>({
            key: STORAGE_KEYS.modules,
            adapter,
            debounceMs,
            getLocal: () => extractCoreModules(moduleConfig),
            readLatest: () => {
                const rawLatest = adapter.get<unknown>(STORAGE_KEYS.modules, undefined)
                migrateLegacyDomainsIfNeeded(adapter, rawLatest)
                return normalizeCoreModules(rawLatest)
            },
            normalizeRemote: normalizeCoreModules,
            applyToLocal: (next) => {
                syncReactiveObjectInPlace(
                    moduleConfig.TextSpam,
                    Object.assign({}, next.TextSpam, { msgByRoom: moduleConfig.TextSpam.msgByRoom })
                )
                syncReactiveObjectInPlace(
                    moduleConfig.EmotionSpam,
                    Object.assign({}, next.EmotionSpam, {
                        msgByRoom: moduleConfig.EmotionSpam.msgByRoom
                    })
                )
                syncReactiveObjectInPlace(moduleConfig.Favorites, next.Favorites)
                moduleConfig.setting.saveSpamerStatus.enable = next.setting.saveSpamerStatus.enable
                syncReactiveObjectInPlace(
                    moduleConfig.setting.autoCheckUpdate,
                    next.setting.autoCheckUpdate
                )
                syncReactiveObjectInPlace(
                    moduleConfig.setting.danmakuModules,
                    next.setting.danmakuModules
                )
                syncReactiveObjectInPlace(
                    moduleConfig.setting.danmakuDetail,
                    next.setting.danmakuDetail
                )
            },
            watchSource: () => [
                moduleConfig.TextSpam.timeinterval,
                moduleConfig.TextSpam.timeintervalMax,
                moduleConfig.TextSpam.randomize,
                moduleConfig.TextSpam.textinterval,
                moduleConfig.TextSpam.timelimit,
                moduleConfig.EmotionSpam.timeinterval,
                moduleConfig.EmotionSpam.timeintervalMax,
                moduleConfig.EmotionSpam.randomize,
                moduleConfig.EmotionSpam.emotionViewSelectedID,
                moduleConfig.EmotionSpam.timelimit,
                moduleConfig.Favorites,
                moduleConfig.setting.saveSpamerStatus.enable,
                moduleConfig.setting.autoCheckUpdate,
                moduleConfig.setting.danmakuModules,
                moduleConfig.setting.danmakuDetail
            ]
        })

        const textMsgBinding = createPlainObjectDomainBinding<Record<string, string>>({
            key: STORAGE_KEYS.textSpamMsgByRoom,
            adapter,
            debounceMs,
            getLocal: () => moduleConfig.TextSpam.msgByRoom,
            readLatest: () =>
                readDomainValue(
                    adapter,
                    STORAGE_KEYS.textSpamMsgByRoom,
                    ['TextSpam', 'msgByRoom'],
                    (raw) => normalizeDict<string>(raw)
                ),
            normalizeRemote: (raw) => normalizeDict<string>(raw),
            applyToLocal: (next) =>
                syncReactiveObjectInPlace(moduleConfig.TextSpam.msgByRoom, next),
            watchSource: () => moduleConfig.TextSpam.msgByRoom
        })

        const emotionMsgBinding = createPlainObjectDomainBinding<Record<string, string[]>>({
            key: STORAGE_KEYS.emotionSpamMsgByRoom,
            adapter,
            debounceMs,
            getLocal: () => moduleConfig.EmotionSpam.msgByRoom,
            readLatest: () =>
                readDomainValue(
                    adapter,
                    STORAGE_KEYS.emotionSpamMsgByRoom,
                    ['EmotionSpam', 'msgByRoom'],
                    (raw) => normalizeDict<string[]>(raw)
                ),
            normalizeRemote: (raw) => normalizeDict<string[]>(raw),
            applyToLocal: (next) =>
                syncReactiveObjectInPlace(moduleConfig.EmotionSpam.msgByRoom, next),
            watchSource: () => moduleConfig.EmotionSpam.msgByRoom
        })

        const quickSendBinding = createPlainObjectDomainBinding<Record<string, QuickSendEntry[]>>({
            key: STORAGE_KEYS.quickSendItemsByRoom,
            adapter,
            debounceMs,
            getLocal: () => moduleConfig.QuickSend.itemsByRoom,
            readLatest: () =>
                readDomainValue(
                    adapter,
                    STORAGE_KEYS.quickSendItemsByRoom,
                    ['QuickSend', 'itemsByRoom'],
                    (raw) => normalizeDict<QuickSendEntry[]>(raw)
                ),
            normalizeRemote: (raw) => normalizeDict<QuickSendEntry[]>(raw),
            applyToLocal: (next) =>
                syncReactiveObjectInPlace(moduleConfig.QuickSend.itemsByRoom, next),
            watchSource: () => moduleConfig.QuickSend.itemsByRoom
        })

        const sendCoordinatorBinding = createPlainObjectDomainBinding<SendCoordinatorSettings>({
            key: STORAGE_KEYS.sendCoordinatorConfig,
            adapter,
            debounceMs,
            getLocal: () => moduleConfig.setting.sendCoordinator,
            readLatest: () =>
                readDomainValue(
                    adapter,
                    STORAGE_KEYS.sendCoordinatorConfig,
                    ['setting', 'sendCoordinator'],
                    normalizeSendCoordinator
                ),
            normalizeRemote: normalizeSendCoordinator,
            applyToLocal: (next) =>
                syncReactiveObjectInPlace(moduleConfig.setting.sendCoordinator, next),
            watchSource: () => moduleConfig.setting.sendCoordinator
        })

        const statusListBinding = (() => {
            let base = _.cloneDeep(moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList)
            const flush = () => {
                const local = moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList
                if (_.isEqual(base, local)) return
                const latest = readDomainValue(
                    adapter,
                    STORAGE_KEYS.saveSpamerStatusList,
                    ['setting', 'saveSpamerStatus', 'saveSpamerStatusList'],
                    normalizeSaveSpamerStatusList
                )
                const next = applySaveSpamerStatusListDiff3Way(latest, base, local)
                adapter.set(STORAGE_KEYS.saveSpamerStatusList, next)
                base = _.cloneDeep(next)
                syncReactiveArrayInPlace(
                    moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList,
                    next
                )
            }
            const scheduleFlush =
                debounceMs > 0
                    ? _.debounce(flush, debounceMs)
                    : Object.assign(flush, { cancel: () => {} })
            const stopWatch = watch(
                () => moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList,
                () => scheduleFlush(),
                { deep: true }
            )
            const unsub = adapter.subscribeRemote?.(
                STORAGE_KEYS.saveSpamerStatusList,
                (newValue) => {
                    const remote = normalizeSaveSpamerStatusList(newValue)
                    const local = moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList
                    const mergedLocal = applySaveSpamerStatusListDiff3Way(remote, base, local)
                    base = _.cloneDeep(remote)
                    syncReactiveArrayInPlace(
                        moduleConfig.setting.saveSpamerStatus.saveSpamerStatusList,
                        mergedLocal
                    )
                }
            )
            return {
                flush: () => {
                    scheduleFlush.cancel()
                    flush()
                },
                cancel: () => scheduleFlush.cancel(),
                stopWatch,
                unsubscribe: typeof unsub === 'function' ? unsub : null
            } satisfies DomainBinding
        })()

        bindings = [
            coreBinding,
            textMsgBinding,
            emotionMsgBinding,
            quickSendBinding,
            sendCoordinatorBinding,
            statusListBinding
        ]
    }

    const flush = () => {
        for (const binding of bindings) {
            binding.flush()
        }
    }

    const dispose = () => {
        for (const binding of bindings) {
            binding.cancel()
            binding.stopWatch?.()
            binding.unsubscribe?.()
        }
        bindings = []
    }

    return { start, flush, dispose }
}
