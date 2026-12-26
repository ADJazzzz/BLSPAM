import * as defaultModules from '@/modules/default'
import Default_RoomPresence from '@/modules/default/roomPresence'
import { SendCoordinator } from '@/modules/Spamer/sendCoordinator'
import * as functionModules from '@/modules'
import { useModuleStore } from '@/stores/useModuleStore'
import { useQuickSendStore } from '@/stores/useQuickSendStore'
import { useUIStore } from '@/stores/useUIStore'
import Logger from '@/utils/logger'
import { configureDiscreteAPITheme } from '@/utils/ui/discreteApi'

interface RunnableModule {
    run: () => void | Promise<void>
}

const moduleInstances = new Map<string, RunnableModule>()
let sendCoordinator: SendCoordinator | null = null
let quickSenderInstance: functionModules.Spamer_QuickSender | null = null

function getOrCreateSendCoordinator(): SendCoordinator {
    if (!sendCoordinator) {
        sendCoordinator = new SendCoordinator()
    }
    return sendCoordinator
}

function getOrCreateQuickSender(coordinator: SendCoordinator): functionModules.Spamer_QuickSender {
    if (!quickSenderInstance) {
        quickSenderInstance = new functionModules.Spamer_QuickSender('Spamer_QuickSender', {
            coordinator
        })
    }
    return quickSenderInstance
}

function getOrCreateModule<T extends RunnableModule>(
    name: string,
    factory: (moduleName: string) => T
): T {
    const existing = moduleInstances.get(name)
    if (existing) return existing as T
    const instance = factory(name)
    moduleInstances.set(name, instance)
    return instance
}

function getSpamerModules() {
    const coordinator = getOrCreateSendCoordinator()
    const textSpamer = getOrCreateModule(
        'Spamer_TextSpamer',
        (name) => new functionModules.Spamer_TextSpamer(name, { coordinator })
    )
    const favoritesSpamer = getOrCreateModule(
        'Spamer_FavoritesSpamer',
        (name) => new functionModules.Spamer_FavoritesSpamer(name, { coordinator })
    )
    const emotionSpamer = getOrCreateModule(
        'Spamer_EmotionSpamer',
        (name) => new functionModules.Spamer_EmotionSpamer(name, { coordinator })
    )
    return { textSpamer, favoritesSpamer, emotionSpamer }
}

function registerControllers(): void {
    const moduleStore = useModuleStore()
    const { textSpamer, favoritesSpamer, emotionSpamer } = getSpamerModules()
    const quickSender = getOrCreateQuickSender(getOrCreateSendCoordinator())

    moduleStore.registerSpamer('TextSpam', {
        start: () => textSpamer.start(),
        stop: () => textSpamer.stop()
    })

    moduleStore.registerSpamer('Favorites', {
        start: () => favoritesSpamer.start(),
        stop: () => favoritesSpamer.stop()
    })

    moduleStore.registerSpamer('EmotionSpam', {
        start: () => emotionSpamer.start(),
        stop: () => emotionSpamer.stop()
    })

    const autoCheckUpdate = getOrCreateModule(
        'Setting_AutoCheckUpdate',
        (name) => new functionModules.Setting_AutoCheckUpdate(name)
    )
    moduleStore.registerCheckUpdate((updateType) => autoCheckUpdate.CheckUpdate(updateType))

    const roomPresence = getOrCreateModule(
        'Default_RoomPresence',
        (name) => new Default_RoomPresence(name)
    )
    moduleStore.registerRoomControl({
        stopRoom: (roomId) => roomPresence.requestStopRoom(roomId),
        stopAllRooms: () => roomPresence.requestStopAllRooms()
    })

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
        const instance = getOrCreateModule<RunnableModule>(
            name,
            (moduleName) => new ModuleClass(moduleName)
        )
        promiseArray.push(Promise.resolve(instance.run()))
    }
    return Promise.all<Promise<void>[]>(promiseArray)
}

async function loadFunctionModules(logger: Logger): Promise<void> {
    const { textSpamer, favoritesSpamer, emotionSpamer } = getSpamerModules()
    const danmakuModules = getOrCreateModule(
        'Danmaku_DanmakuModules',
        (name) => new functionModules.Danmaku_DanmakuModules(name)
    )
    const autoStopOnOffline = getOrCreateModule(
        'Setting_AutoStopOnOffline',
        (name) => new functionModules.Setting_AutoStopOnOffline(name)
    )
    const saveSpamerStatus = getOrCreateModule(
        'Setting_SaveSpamerStatus',
        (name) =>
            new functionModules.Setting_SaveSpamerStatus(name, {
                shouldCheckOfflineBeforeRestore: () => autoStopOnOffline.isEnabled(),
                checkRoomLiveStatus: (roomId) => autoStopOnOffline.checkRoomLiveStatus(roomId),
                onRestoreLiveConfirmed: (roomId, observedAt) =>
                    autoStopOnOffline.primeLiveObservation(roomId, observedAt)
            })
    )
    const autoCheckUpdate = getOrCreateModule(
        'Setting_AutoCheckUpdate',
        (name) => new functionModules.Setting_AutoCheckUpdate(name)
    )

    // 阶段 1：初始化本地交互与各 Spamer 控制器（不等待外部网络请求）
    await Promise.all([
        Promise.resolve(textSpamer.run()),
        Promise.resolve(favoritesSpamer.run()),
        Promise.resolve(emotionSpamer.run()),
        Promise.resolve(danmakuModules.run()),
        Promise.resolve(autoStopOnOffline.run())
    ])

    // 阶段 2：控制器就绪后立即执行状态恢复
    await saveSpamerStatus.run()

    // 阶段 3：以非阻塞、错误隔离的方式触发后台更新检测
    void Promise.resolve(autoCheckUpdate.run()).catch((error) => {
        logger.warn('自动检测更新失败', error)
    })
}

export async function loadModules(): Promise<void> {
    configureDiscreteAPITheme(() => useUIStore().uiConfig.theme)
    registerControllers()

    const roomPresence = getOrCreateModule(
        'Default_RoomPresence',
        (name) => new Default_RoomPresence(name)
    )
    void roomPresence.run()
    getOrCreateSendCoordinator().start()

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
