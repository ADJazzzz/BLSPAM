import * as defaultModules from '@/modules/default'
import Default_RoomPresence from '@/modules/default/roomPresence'
import { globalSendCoordinator } from '@/modules/Spamer/sendCoordinator'
import * as functionModules from '@/modules'
import BaseModule from '@/modules/BaseModule'
import { useModuleStore } from '@/stores/useModuleStore'
import { useQuickSendStore } from '@/stores/useQuickSendStore'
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

    const roomPresence = getOrCreateModule('Default_RoomPresence', Default_RoomPresence)
    moduleStore.registerRoomControl({
        stopRoom: (roomId) => roomPresence.requestStopRoom(roomId),
        stopAllRooms: () => roomPresence.requestStopAllRooms()
    })

    const quickSender = getOrCreateModule('Spamer_QuickSender', functionModules.Spamer_QuickSender)
    const quickSendStore = useQuickSendStore()
    quickSendStore.registerQuickSend({
        sendFavorite: (panelKey) => quickSender.sendFavorite(panelKey),
        sendEmotion: (emoticonUnique, displayLabel) =>
            quickSender.sendEmotion(emoticonUnique, displayLabel)
    })
}

function loadDefaultModules(): Promise<void[]> {
    const promiseArray: Promise<void>[] = []
    for (const [name, ModuleClass] of Object.entries(defaultModules)) {
        const instance = getOrCreateModule<BaseModule>(name, ModuleClass)
        promiseArray.push(Promise.resolve(instance.run()))
    }
    return Promise.all<Promise<void>[]>(promiseArray)
}

async function loadFunctionModules(logger: Logger): Promise<void> {
    const textSpamer = getOrCreateModule('Spamer_TextSpamer', functionModules.Spamer_TextSpamer)
    const favoritesSpamer = getOrCreateModule(
        'Spamer_FavoritesSpamer',
        functionModules.Spamer_FavoritesSpamer
    )
    const emotionSpamer = getOrCreateModule(
        'Spamer_EmotionSpamer',
        functionModules.Spamer_EmotionSpamer
    )
    const danmakuModules = getOrCreateModule(
        'Danmaku_DanmakuModules',
        functionModules.Danmaku_DanmakuModules
    )
    const saveSpamerStatus = getOrCreateModule(
        'Setting_SaveSpamerStatus',
        functionModules.Setting_SaveSpamerStatus
    )
    const autoCheckUpdate = getOrCreateModule(
        'Setting_AutoCheckUpdate',
        functionModules.Setting_AutoCheckUpdate
    )

    // 阶段 1：初始化本地交互与各 Spamer 控制器（不等待外部网络请求）
    await Promise.all([
        Promise.resolve(textSpamer.run()),
        Promise.resolve(favoritesSpamer.run()),
        Promise.resolve(emotionSpamer.run()),
        Promise.resolve(danmakuModules.run())
    ])

    // 阶段 2：控制器就绪后立即执行状态恢复
    await saveSpamerStatus.run()

    // 阶段 3：以非阻塞、错误隔离的方式触发后台更新检测
    void Promise.resolve(autoCheckUpdate.run()).catch((error) => {
        logger.warn('自动检测更新失败', error)
    })
}

export async function loadModules(): Promise<void> {
    registerControllers()

    const roomPresence = getOrCreateModule('Default_RoomPresence', Default_RoomPresence)
    void roomPresence.run()
    globalSendCoordinator.start()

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
            await loadFunctionModules(logger)
        } catch (error) {
            logger.error('加载模块出错', error)
        }
    }
}
