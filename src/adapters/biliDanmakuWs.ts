import { unsafeWindow } from '$'
import {
    BILI_WS_OP,
    BILI_WS_PROTO_VER,
    decodeBiliDanmakuFrame,
    isBiliDanmakuWsUrl,
    resolveGlobalBrotliDecoder,
    type BiliWsLiveCmd,
    type BiliWsLiveStatusEvent,
    type DecodeDanmakuFrameOptions
} from '@/utils/bili/danmakuWsProtocol'
import Logger from '@/utils/logger'

export {
    BILI_WS_OP,
    BILI_WS_PROTO_VER,
    decodeBiliDanmakuFrame,
    isBiliDanmakuWsUrl,
    type BiliWsLiveCmd,
    type BiliWsLiveStatusEvent,
    type DecodeDanmakuFrameOptions
}

export type BiliWsLiveStatusListener = (event: BiliWsLiveStatusEvent) => void
export type BiliWsStateListener = (active: boolean) => void

const logger = new Logger('BiliDanmakuWs')

const getHostBrotliDecoder = (): ((input: Uint8Array) => Uint8Array) | null =>
    resolveGlobalBrotliDecoder([
        (unsafeWindow as unknown as { BrotliDecode?: unknown } | undefined)?.BrotliDecode
    ])

export interface BiliDanmakuWsHookController {
    install: (targetWindow?: { WebSocket?: typeof WebSocket }) => boolean
    subscribeEvent: (listener: BiliWsLiveStatusListener) => () => void
    subscribeState: (listener: BiliWsStateListener) => () => void
    isActive: () => boolean
    isInstalled: () => boolean
    dispose: () => void
}

export function createBiliDanmakuWsHook(
    decodeOptions: DecodeDanmakuFrameOptions = {}
): BiliDanmakuWsHookController {
    const eventListeners = new Set<BiliWsLiveStatusListener>()
    const stateListeners = new Set<BiliWsStateListener>()
    const openSockets = new Set<WebSocket>()
    const hookedSockets = new WeakSet<WebSocket>()

    let installed = false
    let brotliDegraded = false
    let loggedBrotliWarning = false
    let lastReportedActive = false
    let hookedWindow: { WebSocket?: typeof WebSocket } | null = null
    let originalWebSocket: typeof WebSocket | null = null
    let wrappedWebSocket: typeof WebSocket | null = null

    const isActive = (): boolean => openSockets.size > 0 && !brotliDegraded

    const notifyStateIfChanged = (): void => {
        const nextActive = isActive()
        if (nextActive === lastReportedActive) return
        lastReportedActive = nextActive
        for (const listener of [...stateListeners]) {
            try {
                listener(nextActive)
            } catch (error) {
                logger.warn('WebSocket 状态监听回调异常', error)
            }
        }
    }

    const markBrotliUnavailable = (): void => {
        if (!loggedBrotliWarning) {
            loggedBrotliWarning = true
            logger.warn('未检测到可用的 Brotli 解压器，将自动保持 HTTP 轮询兜底检测下播')
        }
        if (!brotliDegraded) {
            brotliDegraded = true
            notifyStateIfChanged()
        }
        decodeOptions.onBrotliUnavailable?.()
    }

    const emitEvent = (event: BiliWsLiveStatusEvent): void => {
        for (const listener of [...eventListeners]) {
            try {
                listener(event)
            } catch (error) {
                logger.warn('处理 WebSocket 直播状态事件异常', error)
            }
        }
    }

    const attachPassiveListener = (ws: WebSocket): void => {
        if (hookedSockets.has(ws)) return
        hookedSockets.add(ws)

        const markOpen = () => {
            if (!openSockets.has(ws)) {
                openSockets.add(ws)
                notifyStateIfChanged()
            }
        }

        const markClosed = () => {
            if (openSockets.delete(ws)) {
                notifyStateIfChanged()
            }
        }

        if (ws.readyState === 1) {
            markOpen()
        }

        ws.addEventListener('open', markOpen)
        ws.addEventListener('close', markClosed)
        ws.addEventListener('message', (event: MessageEvent) => {
            // 无活跃订阅者时完全跳过解包，保持零开销
            if (eventListeners.size === 0) return
            const payload = event.data
            if (
                !(payload instanceof ArrayBuffer) &&
                !(typeof Blob !== 'undefined' && payload instanceof Blob)
            ) {
                return
            }

            void decodeBiliDanmakuFrame(payload, {
                getGlobalBrotliDecoder: getHostBrotliDecoder,
                ...decodeOptions,
                onBrotliUnavailable: markBrotliUnavailable
            })
                .then((events) => {
                    if (eventListeners.size === 0 || events.length === 0) return
                    for (const liveEvent of events) {
                        emitEvent(liveEvent)
                    }
                })
                .catch((error) => {
                    logger.warn('解析直播间 WebSocket 数据包失败', error)
                })
        })
    }

    const install = (targetWindow: { WebSocket?: typeof WebSocket } = unsafeWindow): boolean => {
        if (installed) return true
        const OrigWebSocket = targetWindow?.WebSocket
        if (typeof OrigWebSocket !== 'function') return false

        const proxy = new Proxy(OrigWebSocket, {
            construct(target, args, newTarget) {
                const ws = Reflect.construct(target, args, newTarget) as WebSocket
                try {
                    const url = args[0]
                    if (
                        (typeof url === 'string' || url instanceof URL) &&
                        isBiliDanmakuWsUrl(url)
                    ) {
                        attachPassiveListener(ws)
                    }
                } catch {
                    // 绝不干扰宿主页面建立 WebSocket 连接
                }
                return ws
            }
        })

        try {
            targetWindow.WebSocket = proxy
            hookedWindow = targetWindow
            originalWebSocket = OrigWebSocket
            wrappedWebSocket = proxy
            installed = true
            return true
        } catch (error) {
            logger.warn('劫持页面 WebSocket 失败，将回退到 HTTP 轮询检测', error)
            return false
        }
    }

    const dispose = (): void => {
        eventListeners.clear()
        stateListeners.clear()
        openSockets.clear()
        lastReportedActive = false
        brotliDegraded = false
        loggedBrotliWarning = false
        if (
            installed &&
            hookedWindow &&
            originalWebSocket &&
            hookedWindow.WebSocket === wrappedWebSocket
        ) {
            try {
                hookedWindow.WebSocket = originalWebSocket
            } catch {
                // ignore restore failure
            }
        }
        installed = false
        hookedWindow = null
        originalWebSocket = null
        wrappedWebSocket = null
    }

    return {
        install,
        subscribeEvent: (listener) => {
            eventListeners.add(listener)
            return () => {
                eventListeners.delete(listener)
            }
        },
        subscribeState: (listener) => {
            stateListeners.add(listener)
            return () => {
                stateListeners.delete(listener)
            }
        },
        isActive,
        isInstalled: () => installed,
        dispose
    }
}

const defaultWsHook = createBiliDanmakuWsHook()

export const installBiliDanmakuWsHook = (): boolean => defaultWsHook.install(unsafeWindow)
export const subscribeBiliLiveStatusEvent = (listener: BiliWsLiveStatusListener): (() => void) =>
    defaultWsHook.subscribeEvent(listener)
export const subscribeBiliDanmakuWsState = (listener: BiliWsStateListener): (() => void) =>
    defaultWsHook.subscribeState(listener)
export const isBiliDanmakuWsActive = (): boolean => defaultWsHook.isActive()
