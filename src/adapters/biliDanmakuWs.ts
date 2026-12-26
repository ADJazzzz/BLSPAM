import { unsafeWindow } from '$'
import { normalizePositiveId } from '@/stores/useBiliStore'
import Logger from '@/utils/logger'

declare const BrotliDecode: ((input: Uint8Array | Int8Array) => Int8Array | Uint8Array) | undefined

const HEADER_LENGTH = 16
const MAX_DECODE_DEPTH = 3

export const BILI_WS_PROTO_VER = {
    JSON: 0,
    HEARTBEAT: 1,
    ZLIB: 2,
    BROTLI: 3
} as const

export const BILI_WS_OP = {
    HEARTBEAT: 2,
    HEARTBEAT_REPLY: 3,
    MESSAGE: 5,
    AUTH: 7,
    AUTH_REPLY: 8
} as const

export type BiliWsLiveCmd = 'PREPARING' | 'LIVE' | 'CUT_OFF'

export interface BiliWsLiveStatusEvent {
    cmd: BiliWsLiveCmd
    roomId: number | null
    round: boolean
    msg?: string
    receivedAt: number
}

export type BiliWsLiveStatusListener = (event: BiliWsLiveStatusEvent) => void
export type BiliWsStateListener = (active: boolean) => void

export interface DecodeDanmakuFrameOptions {
    now?: () => number
    decompressZlib?: (input: Uint8Array) => Promise<Uint8Array | null>
    decompressBrotli?: (input: Uint8Array) => Promise<Uint8Array | null>
    onBrotliUnavailable?: () => void
}

const INTERESTING_CMD_RE = /"cmd"\s*:\s*"(PREPARING|LIVE|CUT_OFF)"/
const textDecoder = new TextDecoder('utf-8')
const logger = new Logger('BiliDanmakuWs')

export function isBiliDanmakuWsUrl(rawUrl: string | URL): boolean {
    try {
        const url =
            rawUrl instanceof URL ? rawUrl : new URL(String(rawUrl), 'https://live.bilibili.com')
        if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return false
        const host = url.hostname.toLowerCase()
        return host === 'chat.bilibili.com' || host.endsWith('.chat.bilibili.com')
    } catch {
        return false
    }
}

function resolveGlobalBrotliDecoder(): ((input: Uint8Array) => Uint8Array) | null {
    const candidate =
        (typeof BrotliDecode === 'function' ? BrotliDecode : undefined) ??
        (globalThis as { BrotliDecode?: unknown }).BrotliDecode ??
        (typeof window !== 'undefined'
            ? (window as unknown as { BrotliDecode?: unknown }).BrotliDecode
            : undefined) ??
        (unsafeWindow as unknown as { BrotliDecode?: unknown } | undefined)?.BrotliDecode

    if (typeof candidate !== 'function') return null

    return (input: Uint8Array) => {
        const safeInput = input.byteOffset === 0 ? input : input.slice()
        const decoded = (candidate as (buf: Uint8Array) => ArrayLike<number> | ArrayBufferView)(
            safeInput
        )
        if (decoded instanceof Uint8Array) return decoded
        if (ArrayBuffer.isView(decoded)) {
            return new Uint8Array(decoded.buffer, decoded.byteOffset, decoded.byteLength)
        }
        return Uint8Array.from(decoded)
    }
}

async function decompressWithStream(
    format: 'deflate' | 'brotli',
    input: Uint8Array
): Promise<Uint8Array> {
    const StreamCtor = (
        globalThis as unknown as {
            DecompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array>
        }
    ).DecompressionStream
    if (typeof StreamCtor !== 'function') {
        throw new Error(`DecompressionStream(${format}) unavailable`)
    }

    const copy = new Uint8Array(input.byteLength)
    copy.set(input)
    const readable = new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(copy)
            controller.close()
        }
    })
    const reader = readable.pipeThrough(new StreamCtor(format)).getReader()
    const chunks: Uint8Array[] = []
    let totalLength = 0

    while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value && value.byteLength > 0) {
            chunks.push(value)
            totalLength += value.byteLength
        }
    }

    const merged = new Uint8Array(totalLength)
    let offset = 0
    for (const chunk of chunks) {
        merged.set(chunk, offset)
        offset += chunk.byteLength
    }
    return merged
}

async function defaultDecompressZlib(input: Uint8Array): Promise<Uint8Array | null> {
    try {
        return await decompressWithStream('deflate', input)
    } catch {
        return null
    }
}

async function defaultDecompressBrotli(
    input: Uint8Array,
    onUnavailable?: () => void
): Promise<Uint8Array | null> {
    const syncDecoder = resolveGlobalBrotliDecoder()
    if (syncDecoder) {
        try {
            return syncDecoder(input)
        } catch {
            return null
        }
    }

    try {
        return await decompressWithStream('brotli', input)
    } catch {
        onUnavailable?.()
        return null
    }
}

function parseLiveStatusJsonBody(
    body: Uint8Array,
    now: () => number
): BiliWsLiveStatusEvent | null {
    if (body.byteLength === 0) return null
    const text = textDecoder.decode(body)
    if (!INTERESTING_CMD_RE.test(text)) return null

    let parsed: Record<string, unknown>
    try {
        parsed = JSON.parse(text) as Record<string, unknown>
    } catch {
        return null
    }

    const cmd = parsed?.cmd
    if (cmd !== 'PREPARING' && cmd !== 'LIVE' && cmd !== 'CUT_OFF') {
        return null
    }

    const rawRoomId =
        parsed.roomid ??
        (parsed.data && typeof parsed.data === 'object'
            ? (parsed.data as Record<string, unknown>).roomid
            : undefined)
    const roomId = normalizePositiveId(rawRoomId)
    const rawRound = parsed.round
    const round = rawRound === 1 || rawRound === '1' || rawRound === true
    const msg = typeof parsed.msg === 'string' && parsed.msg.length > 0 ? parsed.msg : undefined

    return {
        cmd,
        roomId,
        round,
        msg,
        receivedAt: now()
    }
}

async function decodePacketsRecursive(
    bytes: Uint8Array,
    options: DecodeDanmakuFrameOptions,
    depth: number
): Promise<BiliWsLiveStatusEvent[]> {
    if (depth > MAX_DECODE_DEPTH || bytes.byteLength < HEADER_LENGTH) {
        return []
    }

    const events: BiliWsLiveStatusEvent[] = []
    const now = options.now ?? (() => Date.now())
    const zlibDecompress = options.decompressZlib ?? defaultDecompressZlib
    const brotliDecompress =
        options.decompressBrotli ??
        ((input: Uint8Array) => defaultDecompressBrotli(input, options.onBrotliUnavailable))

    let offset = 0
    while (offset + HEADER_LENGTH <= bytes.byteLength) {
        const view = new DataView(
            bytes.buffer,
            bytes.byteOffset + offset,
            bytes.byteLength - offset
        )
        const packetLength = view.getUint32(0)
        const headerLength = view.getUint16(4)
        const protover = view.getUint16(6)
        const operation = view.getUint32(8)

        if (
            packetLength < HEADER_LENGTH ||
            headerLength < HEADER_LENGTH ||
            headerLength > packetLength ||
            offset + packetLength > bytes.byteLength
        ) {
            break
        }

        const body = bytes.subarray(offset + headerLength, offset + packetLength)
        offset += packetLength

        if (operation !== BILI_WS_OP.MESSAGE) {
            continue
        }

        if (protover === BILI_WS_PROTO_VER.JSON) {
            const event = parseLiveStatusJsonBody(body, now)
            if (event) events.push(event)
        } else if (protover === BILI_WS_PROTO_VER.ZLIB) {
            const decompressed = await zlibDecompress(body)
            if (decompressed) {
                const inner = await decodePacketsRecursive(decompressed, options, depth + 1)
                events.push(...inner)
            }
        } else if (protover === BILI_WS_PROTO_VER.BROTLI) {
            const decompressed = await brotliDecompress(body)
            if (decompressed) {
                const inner = await decodePacketsRecursive(decompressed, options, depth + 1)
                events.push(...inner)
            }
        }
    }

    return events
}

export async function decodeBiliDanmakuFrame(
    data: ArrayBuffer | Uint8Array | Blob,
    options: DecodeDanmakuFrameOptions = {}
): Promise<BiliWsLiveStatusEvent[]> {
    let bytes: Uint8Array
    if (data instanceof Uint8Array) {
        bytes = data
    } else if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data)
    } else if (typeof Blob !== 'undefined' && data instanceof Blob) {
        bytes = new Uint8Array(await data.arrayBuffer())
    } else {
        return []
    }

    return decodePacketsRecursive(bytes, options, 0)
}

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
