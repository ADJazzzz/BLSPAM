import * as defaultModules from '@/modules/default'
import * as functionModules from '@/modules'
import BaseModule from '@/modules/BaseModule'
import { useModuleStore } from '@/stores/useModuleStore'
import Logger from '@/utils/logger'

const moduleInstances = new Map<string, BaseModule>()

function getOrCreateModule<T extends BaseModule>(
    name: string,
    ModuleClass: new (moduleName: string) => T
): T {
    const existing = moduleInstances.get(name)
    if (existing) return existing as T
    const instance = new ModuleClass(name)
    moduleInstances.set(name, instance)
    return instance
}

function registerControllers(): void {
    const moduleStore = useModuleStore()

    const textSpamer = getOrCreateModule('Spamer_TextSpamer', functionModules.Spamer_TextSpamer)
    moduleStore.registerSpamer('TextSpam', {
        start: () => textSpamer.start(),
        stop: () => textSpamer.stop()
    })

    const favoritesSpamer = getOrCreateModule(
        'Spamer_FavoritesSpamer',
        functionModules.Spamer_FavoritesSpamer
    )
    moduleStore.registerSpamer('Favorites', {
        start: () => favoritesSpamer.start(),
        stop: () => favoritesSpamer.stop()
    })

    const emotionSpamer = getOrCreateModule(
        'Spamer_EmotionSpamer',
        functionModules.Spamer_EmotionSpamer
    )
    moduleStore.registerSpamer('EmotionSpam', {
        start: () => emotionSpamer.start(),
        stop: () => emotionSpamer.stop()
    })

    const autoCheckUpdate = getOrCreateModule(
        'Setting_AutoCheckUpdate',
        functionModules.Setting_AutoCheckUpdate
    )
    moduleStore.registerCheckUpdate((updateType) => autoCheckUpdate.CheckUpdate(updateType))
}

function loadDefaultModules(): Promise<void[]> {
    const promiseArray: Promise<void>[] = []
    for (const [name, module] of Object.entries(defaultModules)) {
        promiseArray.push(new module(name).run())
    }
    return Promise.all<Promise<void>[]>(promiseArray)
}

function loadFunctionModules(): Promise<void[]> {
    const promiseArray: Promise<void>[] = []
    for (const [name, ModuleClass] of Object.entries(functionModules)) {
        const instance = getOrCreateModule<BaseModule>(name, ModuleClass)
        promiseArray.push(Promise.resolve(instance.run()))
    }
    return Promise.all<Promise<void>[]>(promiseArray)
}

export async function loadModules(): Promise<void> {
    registerControllers()

    const logger = new Logger('LoadModules')
    let errorCount = 0
    let retryCount = 0
    const maxRetries = 2
    const retryDelay = 2000

    while (retryCount <= maxRetries) {
        try {
            await loadDefaultModules()
            break
        } catch (error) {
            logger.warn(`重试次数: ${retryCount + 1}`, error)
            errorCount++
            retryCount++
            if (retryCount <= maxRetries) {
                await new Promise((resolve) => setTimeout(resolve, retryDelay))
            } else {
                logger.error('达到最大重试次数，终止运行')
                break
            }
        }
    }

    if (errorCount <= maxRetries) {
        try {
            await loadFunctionModules()
        } catch (error) {
            logger.error('加载模块出错', error)
        }
    }
}
