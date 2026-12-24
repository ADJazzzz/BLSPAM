import { watch, type WatchStopHandle } from 'vue'
import {
    GM_addValueChangeListener,
    GM_getValue,
    GM_removeValueChangeListener,
    GM_setValue
} from '$'
import { useModuleStore } from '@/stores/useModuleStore'
import {
    DEFAULT_MIN_SEND_INTERVAL_SEC,
    MAX_SEND_INTERVAL_SEC,
    MIN_SEND_INTERVAL_SEC,
    normalizeMinSendIntervalSec
} from '@/utils/ui/intervalValidation'
import type { ScheduledSendHandle, SendCoordinatorLike } from './spamScheduler'

export const SEND_COORDINATOR_STORAGE_KEY = 'sendCoordinatorLease'
export {
    DEFAULT_MIN_SEND_INTERVAL_SEC,
    MIN_SEND_INTERVAL_SEC,
    MAX_SEND_INTERVAL_SEC,
    normalizeMinSendIntervalSec
}

const CLOCK_FUTURE_TOLERANCE_MS = 5000
const SLOW_SEND_REFRESH_THRESHOLD_MS = 300
const CROSS_TAB_JITTER_MIN_MS = 30
const CROSS_TAB_JITTER_RANGE_MS = 120

export interface SendCoordinatorConfig {
    enable: boolean
    minInterval: number | null
}

export interface SendCoordinatorLease {
    lastSlotAt: number
    senderTabId: string
}

export interface SendCoordinatorStorage {
    get: () => unknown
    set: (lease: SendCoordinatorLease) => void
}

export interface SendCoordinatorDeps {
    getConfig?: () => SendCoordinatorConfig
    storage?: SendCoordinatorStorage
    onRemoteLeaseChange?: (handler: (newValue: unknown) => void) => (() => void) | void
    addPageExitListener?: (fn: () => void) => (() => void) | void
    now?: () => number
    tabId?: string
    getCrossTabJitterMs?: () => number
}

interface QueueEntry {
    isActive: () => boolean
    task: () => Promise<void> | void
    cancelled: boolean
    resolve: (executed: boolean) => void
    reject: (error: unknown) => void
}

function createTabId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `coord-${crypto.randomUUID()}`
    }
    return `coord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function parseSendCoordinatorLease(
    raw: unknown,
    now: number = Date.now()
): SendCoordinatorLease | null {
    if (!raw || typeof raw !== 'object') return null
    const candidate = raw as Partial<SendCoordinatorLease>
    if (
        typeof candidate.lastSlotAt !== 'number' ||
        !Number.isFinite(candidate.lastSlotAt) ||
        candidate.lastSlotAt <= 0
    ) {
        return null
    }
    if (typeof candidate.senderTabId !== 'string' || candidate.senderTabId.length === 0) {
        return null
    }
    if (candidate.lastSlotAt > now + CLOCK_FUTURE_TOLERANCE_MS) {
        return null
    }
    return {
        lastSlotAt: candidate.lastSlotAt,
        senderTabId: candidate.senderTabId
    }
}

export class SendCoordinator implements SendCoordinatorLike {
    private getConfig: () => SendCoordinatorConfig
    private storage: SendCoordinatorStorage
    private subscribeRemoteLease: (handler: (newValue: unknown) => void) => (() => void) | void
    private addPageExitListener: (fn: () => void) => (() => void) | void
    private now: () => number
    private tabId: string
    private getCrossTabJitterMs: () => number

    private queue: QueueEntry[] = []
    private draining = false
    private localLastSlotAt = 0
    private remoteLastSlotAt = 0
    private waitTimer: ReturnType<typeof setTimeout> | null = null
    private resolveWait: (() => void) | null = null

    private unsubscribeRemote: (() => void) | null = null
    private stopConfigWatcher: WatchStopHandle | null = null
    private removePageExitListener: (() => void) | null = null
    private remoteListenerAttached = false

    constructor(deps: SendCoordinatorDeps = {}) {
        this.getConfig =
            deps.getConfig ?? (() => useModuleStore().moduleConfig.setting.sendCoordinator)
        this.storage = deps.storage ?? {
            get: () => GM_getValue(SEND_COORDINATOR_STORAGE_KEY, null),
            set: (lease) => GM_setValue(SEND_COORDINATOR_STORAGE_KEY, lease)
        }
        this.subscribeRemoteLease =
            deps.onRemoteLeaseChange ??
            ((handler) => {
                if (this.remoteListenerAttached) return
                if (typeof GM_addValueChangeListener !== 'function') return
                this.remoteListenerAttached = true
                const listenerId = GM_addValueChangeListener(
                    SEND_COORDINATOR_STORAGE_KEY,
                    (_key, _oldValue, newValue, remote) => {
                        if (!remote) return
                        handler(newValue)
                    }
                )
                return () => {
                    if (typeof GM_removeValueChangeListener === 'function') {
                        GM_removeValueChangeListener(listenerId)
                    }
                    this.remoteListenerAttached = false
                }
            })
        this.addPageExitListener =
            deps.addPageExitListener ??
            ((fn) => {
                const events = ['beforeunload', 'pagehide', 'unload'] as const
                for (const event of events) {
                    window.addEventListener(event, fn, { once: true })
                }
                return () => {
                    for (const event of events) {
                        window.removeEventListener(event, fn)
                    }
                }
            })
        this.now = deps.now ?? (() => Date.now())
        this.tabId = deps.tabId ?? createTabId()
        this.getCrossTabJitterMs =
            deps.getCrossTabJitterMs ??
            (() => CROSS_TAB_JITTER_MIN_MS + Math.floor(Math.random() * CROSS_TAB_JITTER_RANGE_MS))
    }

    private getMinIntervalMs(): number {
        const config = this.getConfig()
        if (!config?.enable) return 0
        const raw = config.minInterval
        if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
            return DEFAULT_MIN_SEND_INTERVAL_SEC * 1000
        }
        return Math.round(Math.min(MAX_SEND_INTERVAL_SEC, raw) * 1000)
    }

    private getEffectiveLastSlotAt(now: number): {
        effectiveLastSlotAt: number
        isBlockedByRemote: boolean
    } {
        if (this.localLastSlotAt > now + CLOCK_FUTURE_TOLERANCE_MS) {
            this.localLastSlotAt = 0
        }
        const storedLease = parseSendCoordinatorLease(this.storage.get(), now)
        const validRemoteCache =
            this.remoteLastSlotAt > 0 && this.remoteLastSlotAt <= now + CLOCK_FUTURE_TOLERANCE_MS
                ? this.remoteLastSlotAt
                : 0
        const storedLastSlotAt = storedLease?.lastSlotAt ?? 0
        const sharedLastSlotAt = Math.max(storedLastSlotAt, validRemoteCache)
        const effectiveLastSlotAt = Math.max(this.localLastSlotAt, sharedLastSlotAt)
        const isBlockedByRemote = sharedLastSlotAt > this.localLastSlotAt
        return { effectiveLastSlotAt, isBlockedByRemote }
    }

    private recordSlot(timestamp: number, writeShared: boolean): void {
        if (this.localLastSlotAt > timestamp + CLOCK_FUTURE_TOLERANCE_MS) {
            this.localLastSlotAt = 0
        }
        if (timestamp > this.localLastSlotAt) {
            this.localLastSlotAt = timestamp
        }
        if (writeShared) {
            this.storage.set({
                lastSlotAt: this.localLastSlotAt,
                senderTabId: this.tabId
            })
        }
    }

    private waitFor(delayMs: number): Promise<void> {
        return new Promise((resolve) => {
            this.resolveWait = () => {
                if (this.waitTimer !== null) {
                    clearTimeout(this.waitTimer)
                    this.waitTimer = null
                }
                this.resolveWait = null
                resolve()
            }
            this.waitTimer = setTimeout(() => {
                this.waitTimer = null
                const done = this.resolveWait
                this.resolveWait = null
                done?.()
            }, delayMs)
        })
    }

    public wakeWaiter(): void {
        this.resolveWait?.()
    }

    private async drain(): Promise<void> {
        if (this.draining) return
        this.draining = true

        try {
            while (this.queue.length > 0) {
                const entry = this.queue[0]
                if (entry.cancelled || !entry.isActive()) {
                    this.queue.shift()
                    entry.resolve(false)
                    continue
                }

                const minIntervalMs = this.getMinIntervalMs()
                if (minIntervalMs > 0) {
                    const now = this.now()
                    const { effectiveLastSlotAt, isBlockedByRemote } =
                        this.getEffectiveLastSlotAt(now)
                    const nextAllowedAt =
                        effectiveLastSlotAt > 0 ? effectiveLastSlotAt + minIntervalMs : 0
                    const baseWaitMs = nextAllowedAt - now

                    if (baseWaitMs > 0) {
                        const jitterMs = isBlockedByRemote ? this.getCrossTabJitterMs() : 0
                        await this.waitFor(baseWaitMs + jitterMs)
                        continue
                    }
                }

                if (entry.cancelled || !entry.isActive()) {
                    this.queue.shift()
                    entry.resolve(false)
                    continue
                }

                this.queue.shift()
                const startNow = this.now()
                if (this.getMinIntervalMs() > 0) {
                    this.recordSlot(startNow, true)
                }

                try {
                    await entry.task()
                    entry.resolve(true)
                } catch (error) {
                    entry.reject(error)
                } finally {
                    const endNow = this.now()
                    if (this.getMinIntervalMs() > 0 && endNow > startNow) {
                        this.recordSlot(endNow, endNow - startNow >= SLOW_SEND_REFRESH_THRESHOLD_MS)
                    }
                }
            }
        } finally {
            this.draining = false
            if (this.queue.length > 0) {
                void this.drain()
            }
        }
    }

    public enqueue(options: {
        isActive: () => boolean
        task: () => Promise<void> | void
    }): ScheduledSendHandle {
        if (this.getMinIntervalMs() <= 0) {
            let cancelled = false
            const promise = (async () => {
                if (cancelled || !options.isActive()) return false
                await options.task()
                return !cancelled
            })()
            return {
                promise,
                cancel: () => {
                    cancelled = true
                }
            }
        }

        let settled = false
        let resolveEntry!: (executed: boolean) => void
        let rejectEntry!: (error: unknown) => void

        const promise = new Promise<boolean>((resolve, reject) => {
            resolveEntry = (executed) => {
                if (settled) return
                settled = true
                resolve(executed)
            }
            rejectEntry = (error) => {
                if (settled) return
                settled = true
                reject(error)
            }
        })

        const entry: QueueEntry = {
            isActive: options.isActive,
            task: options.task,
            cancelled: false,
            resolve: resolveEntry,
            reject: rejectEntry
        }

        this.queue.push(entry)
        void this.drain()

        return {
            promise,
            cancel: () => {
                if (entry.cancelled) return
                entry.cancelled = true
                const idx = this.queue.indexOf(entry)
                const wasHead = idx === 0
                if (idx !== -1) {
                    this.queue.splice(idx, 1)
                }
                entry.resolve(false)
                if (wasHead) {
                    this.wakeWaiter()
                }
            }
        }
    }

    public start(): void {
        this.dispose()

        const unsub = this.subscribeRemoteLease((newValue) => {
            const parsed = parseSendCoordinatorLease(newValue, this.now())
            if (!parsed || parsed.senderTabId === this.tabId) return
            if (parsed.lastSlotAt > this.remoteLastSlotAt) {
                this.remoteLastSlotAt = parsed.lastSlotAt
            }
        })
        if (typeof unsub === 'function') {
            this.unsubscribeRemote = unsub
        }

        this.stopConfigWatcher = watch(
            () => {
                const config = this.getConfig()
                return [config.enable, config.minInterval] as const
            },
            () => {
                this.wakeWaiter()
            }
        )

        const removeExit = this.addPageExitListener(() => {
            this.dispose()
        })
        if (typeof removeExit === 'function') {
            this.removePageExitListener = removeExit
        }
    }

    public dispose(): void {
        if (this.unsubscribeRemote) {
            this.unsubscribeRemote()
            this.unsubscribeRemote = null
        }
        if (this.stopConfigWatcher) {
            this.stopConfigWatcher()
            this.stopConfigWatcher = null
        }
        if (this.removePageExitListener) {
            this.removePageExitListener()
            this.removePageExitListener = null
        }
        for (const entry of this.queue) {
            entry.cancelled = true
            entry.resolve(false)
        }
        this.queue = []
        this.wakeWaiter()
    }
}

export const globalSendCoordinator = new SendCoordinator()
