import { watch, type WatchStopHandle } from 'vue'
import type { NotificationApi } from 'naive-ui'
import {
    isBiliDanmakuWsActive,
    subscribeBiliDanmakuWsState,
    subscribeBiliLiveStatusEvent,
    type BiliWsLiveStatusEvent,
    type BiliWsLiveStatusListener,
    type BiliWsStateListener
} from '@/adapters/biliDanmakuWs'
import { biliApi } from '@/modules/biliApi'
import { normalizePositiveId, useBiliStore } from '@/stores/useBiliStore'
import type { BiliAPIMethods } from '@/types'
import type Logger from '@/utils/logger'
import { addPageLifecycleListener, type PageLifecycleHandlers } from '@/utils/storage'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'

export type LiveStatus = 0 | 1 | 2

export const LIVE_STATUS = {
    OFFLINE: 0,
    LIVE: 1,
    ROUND: 2
} as const

export const OFFLINE_POLL_INTERVAL_MS = 15000
export const WS_FALLBACK_POLL_INTERVAL_MS = 60000
export const OFFLINE_CONFIRM_DELAY_MS = 4000
export const MAX_ERROR_BACKOFF_MS = 60000
const RESTORE_LIVE_CACHE_TTL_MS = 10000
const LIVE_VERIFY_RETRY_DELAY_MS = 300

export function parseLiveStatus(value: unknown): LiveStatus | null {
    if (
        value === LIVE_STATUS.OFFLINE ||
        value === LIVE_STATUS.LIVE ||
        value === LIVE_STATUS.ROUND
    ) {
        return value
    }
    return null
}

export function isRoomLive(status: LiveStatus): boolean {
    return status === LIVE_STATUS.LIVE
}

export function isRoomOffline(status: LiveStatus): boolean {
    return status === LIVE_STATUS.OFFLINE || status === LIVE_STATUS.ROUND
}

export function getOfflineStatusLabel(status: LiveStatus): string {
    return status === LIVE_STATUS.ROUND ? '轮播中' : '未开播'
}

export function formatClockTime(timestamp: number): string {
    const date = new Date(timestamp)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export async function fetchRoomLiveStatus(
    api: Pick<BiliAPIMethods, 'getRoomInfo'>,
    roomId: number,
    logger: Logger
): Promise<LiveStatus | null> {
    try {
        const response = await api.getRoomInfo(roomId)
        if (response.code !== 0) {
            logger.warn(`获取房间 ${roomId} 直播状态失败 (code=${response.code})`, response.message)
            return null
        }
        const status = parseLiveStatus(response.data?.live_status)
        if (status === null) {
            logger.warn(`房间 ${roomId} 返回了未知的直播状态`, response.data?.live_status)
            return null
        }
        return status
    } catch (error) {
        logger.warn(`获取房间 ${roomId} 直播状态出错`, error)
        return null
    }
}

export type MonitorPhase =
    | { kind: 'waiting_for_live'; logged: boolean }
    | { kind: 'live' }
    | { kind: 'confirming_offline' }

export interface MonitorState {
    phase: MonitorPhase
    pendingLiveVerify: boolean
    consecutiveErrors: number
}

export type PollTimerKind = 'poll' | 'confirm' | 'live_verify'

export type MonitorLogEvent =
    | { type: 'entered_live'; wsActive: boolean }
    | { type: 'recovered_live' }
    | { type: 'waiting_for_live'; statusLabel: string }
    | { type: 'confirm_cancelled_by_error' }
    | { type: 'live_verify_retry'; statusLabel: string | null }
    | { type: 'confirm_scheduled'; statusLabel: string; delayMs: number }

export type PollTransition =
    | {
          type: 'schedule'
          state: MonitorState
          delayMs: number
          timerKind: PollTimerKind
          event?: MonitorLogEvent
      }
    | {
          type: 'confirm_offline'
          statusLabel: string
      }

export function createInitialMonitorState(observedLive = false): MonitorState {
    return {
        phase: observedLive ? { kind: 'live' } : { kind: 'waiting_for_live', logged: false },
        pendingLiveVerify: false,
        consecutiveErrors: 0
    }
}

export function shouldTriggerLiveVerify(phase: MonitorPhase): boolean {
    return phase.kind !== 'live'
}

function computeErrorBackoffMs(nextIntervalMs: number, consecutiveErrors: number): number {
    return Math.min(
        nextIntervalMs * Math.pow(2, Math.min(Math.max(consecutiveErrors - 1, 0), 2)),
        MAX_ERROR_BACKOFF_MS
    )
}

export function resolvePollTransition(params: {
    state: MonitorState
    liveStatus: LiveStatus | null
    wsActive: boolean
    nextIntervalMs: number
    confirmDelayMs: number
}): PollTransition {
    const { state, liveStatus, wsActive, nextIntervalMs, confirmDelayMs } = params

    if (liveStatus !== null && isRoomLive(liveStatus)) {
        const event: MonitorLogEvent | undefined =
            state.phase.kind === 'waiting_for_live'
                ? { type: 'entered_live', wsActive }
                : state.phase.kind === 'confirming_offline'
                  ? { type: 'recovered_live' }
                  : undefined
        return {
            type: 'schedule',
            state: {
                phase: { kind: 'live' },
                pendingLiveVerify: false,
                consecutiveErrors: 0
            },
            delayMs: nextIntervalMs,
            timerKind: 'poll',
            event
        }
    }

    // 优先消费在途请求期间到达的 WS LIVE 信号，避免误停或进入长退避
    if (state.pendingLiveVerify) {
        const isError = liveStatus === null
        const nextPhase: MonitorPhase =
            state.phase.kind === 'confirming_offline' ? { kind: 'live' } : state.phase
        return {
            type: 'schedule',
            state: {
                phase: nextPhase,
                pendingLiveVerify: false,
                consecutiveErrors: isError ? state.consecutiveErrors + 1 : 0
            },
            delayMs: LIVE_VERIFY_RETRY_DELAY_MS,
            timerKind: 'live_verify',
            event: {
                type: 'live_verify_retry',
                statusLabel: isError ? null : getOfflineStatusLabel(liveStatus)
            }
        }
    }

    if (liveStatus === null) {
        const consecutiveErrors = state.consecutiveErrors + 1
        const wasConfirming = state.phase.kind === 'confirming_offline'
        return {
            type: 'schedule',
            state: {
                phase: wasConfirming ? { kind: 'live' } : state.phase,
                pendingLiveVerify: false,
                consecutiveErrors
            },
            delayMs: computeErrorBackoffMs(nextIntervalMs, consecutiveErrors),
            timerKind: 'poll',
            event: wasConfirming ? { type: 'confirm_cancelled_by_error' } : undefined
        }
    }

    const statusLabel = getOfflineStatusLabel(liveStatus)

    if (state.phase.kind === 'waiting_for_live') {
        return {
            type: 'schedule',
            state: {
                phase: { kind: 'waiting_for_live', logged: true },
                pendingLiveVerify: false,
                consecutiveErrors: 0
            },
            delayMs: nextIntervalMs,
            timerKind: 'poll',
            event: state.phase.logged ? undefined : { type: 'waiting_for_live', statusLabel }
        }
    }

    if (state.phase.kind === 'live') {
        return {
            type: 'schedule',
            state: {
                phase: { kind: 'confirming_offline' },
                pendingLiveVerify: false,
                consecutiveErrors: 0
            },
            delayMs: confirmDelayMs,
            timerKind: 'confirm',
            event: { type: 'confirm_scheduled', statusLabel, delayMs: confirmDelayMs }
        }
    }

    return {
        type: 'confirm_offline',
        statusLabel
    }
}

export interface AutoStopOnOfflineDeps extends BaseModuleDeps {
    api?: Pick<BiliAPIMethods, 'getRoomInfo'>
    getRoomId?: () => number | null
    getShortRoomId?: () => number | null
    getUname?: () => string | undefined
    notify?: () => Pick<NotificationApi, 'info'>
    pollIntervalMs?: number
    wsFallbackPollIntervalMs?: number
    confirmDelayMs?: number
    now?: () => number
    addPageLifecycleListener?: (handlers: PageLifecycleHandlers) => (() => void) | void
    addVisibilityChangeListener?: (handler: () => void) => (() => void) | void
    subscribeWsEvent?: (listener: BiliWsLiveStatusListener) => () => void
    subscribeWsState?: (listener: BiliWsStateListener) => () => void
    isWsActive?: () => boolean
}

function defaultAddVisibilityChangeListener(handler: () => void): () => void {
    if (typeof document === 'undefined') return () => {}
    document.addEventListener('visibilitychange', handler)
    return () => {
        document.removeEventListener('visibilitychange', handler)
    }
}

class AutoStopOnOffline extends BaseModule {
    private api: Pick<BiliAPIMethods, 'getRoomInfo'>
    private getRoomId: () => number | null
    private getShortRoomId: () => number | null
    private getUname: () => string | undefined
    private notify: () => Pick<NotificationApi, 'info'>
    private pollIntervalMs: number
    private wsFallbackPollIntervalMs: number
    private confirmDelayMs: number
    private now: () => number
    private bindPageLifecycle: (handlers: PageLifecycleHandlers) => (() => void) | void
    private bindVisibilityChange: (handler: () => void) => (() => void) | void
    private subscribeWsEvent: (listener: BiliWsLiveStatusListener) => () => void
    private subscribeWsState: (listener: BiliWsStateListener) => () => void
    private isWsActive: () => boolean

    private stopStateWatcher: WatchStopHandle | null = null
    private removePageLifecycleListener: (() => void) | null = null
    private removeVisibilityChangeListener: (() => void) | null = null
    private unsubscribeWsEvent: (() => void) | null = null
    private unsubscribeWsState: (() => void) | null = null
    private pollTimer: ReturnType<typeof setTimeout> | null = null
    private pollTimerKind: PollTimerKind | null = null
    private monitorGeneration = 0
    private activeRoomId: number | null = null
    private monitorState: MonitorState = createInitialMonitorState()
    private isChecking = false
    private lastCheckAt = 0
    private recentLiveObservation: { roomId: number; observedAt: number } | null = null

    constructor(moduleName: string, deps: AutoStopOnOfflineDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId)
        this.getShortRoomId =
            deps.getShortRoomId ??
            (() => normalizePositiveId(useBiliStore().BilibiliLive?.SHORT_ROOMID))
        this.getUname = deps.getUname ?? (() => useBiliStore().masterInfo?.info?.uname)
        this.notify = deps.notify ?? (() => useDiscreteAPI(['notification']).notification)
        this.pollIntervalMs = deps.pollIntervalMs ?? OFFLINE_POLL_INTERVAL_MS
        this.wsFallbackPollIntervalMs =
            deps.wsFallbackPollIntervalMs ?? WS_FALLBACK_POLL_INTERVAL_MS
        this.confirmDelayMs = deps.confirmDelayMs ?? OFFLINE_CONFIRM_DELAY_MS
        this.now = deps.now ?? (() => Date.now())
        this.bindPageLifecycle =
            deps.addPageLifecycleListener ?? ((handlers) => addPageLifecycleListener(handlers))
        this.bindVisibilityChange =
            deps.addVisibilityChangeListener ?? defaultAddVisibilityChangeListener
        this.subscribeWsEvent = deps.subscribeWsEvent ?? subscribeBiliLiveStatusEvent
        this.subscribeWsState = deps.subscribeWsState ?? subscribeBiliDanmakuWsState
        this.isWsActive = deps.isWsActive ?? isBiliDanmakuWsActive
    }

    private get config() {
        return this.moduleStore.moduleConfig.setting.autoStopOnOffline
    }

    public async checkRoomLiveStatus(roomId: number): Promise<LiveStatus | null> {
        const status = await fetchRoomLiveStatus(this.api, roomId, this.logger)
        if (status === LIVE_STATUS.LIVE) {
            this.recentLiveObservation = { roomId, observedAt: this.now() }
        } else if (status !== null && this.recentLiveObservation?.roomId === roomId) {
            this.recentLiveObservation = null
        }
        return status
    }

    private getActivePollIntervalMs(): number {
        return this.isWsActive() ? this.wsFallbackPollIntervalMs : this.pollIntervalMs
    }

    private clearPollTimer(): void {
        if (this.pollTimer !== null) {
            clearTimeout(this.pollTimer)
            this.pollTimer = null
        }
        this.pollTimerKind = null
    }

    private unsubscribeWs(): void {
        if (this.unsubscribeWsEvent) {
            this.unsubscribeWsEvent()
            this.unsubscribeWsEvent = null
        }
        if (this.unsubscribeWsState) {
            this.unsubscribeWsState()
            this.unsubscribeWsState = null
        }
    }

    private isStillMonitoring(roomId: number): boolean {
        return (
            this.config.enable && this.moduleStore.isAnySpamerRunning && this.getRoomId() === roomId
        )
    }

    private matchesCurrentRoom(eventRoomId: number | null, activeRoomId: number): boolean {
        if (eventRoomId === null) return true
        if (eventRoomId === activeRoomId) return true
        const shortRoomId = this.getShortRoomId()
        return shortRoomId !== null && eventRoomId === shortRoomId
    }

    private schedulePoll(
        generation: number,
        roomId: number,
        delayMs: number,
        timerKind: PollTimerKind = 'poll'
    ): void {
        this.clearPollTimer()
        if (generation !== this.monitorGeneration) return
        this.pollTimerKind = timerKind
        this.pollTimer = setTimeout(() => {
            this.pollTimer = null
            this.pollTimerKind = null
            void this.pollOnce(generation, roomId)
        }, delayMs)
    }

    private logMonitorEvent(roomId: number, event: MonitorLogEvent): void {
        switch (event.type) {
            case 'entered_live':
                this.logger.log(
                    event.wsActive
                        ? `房间 ${roomId} 正在直播，已开启下播自动停车监控（WebSocket 实时监听 + HTTP 兜底）`
                        : `房间 ${roomId} 正在直播，已开启下播自动停车监控（HTTP 轮询）`
                )
                return
            case 'recovered_live':
                this.logger.log(`房间 ${roomId} 二次确认已恢复直播状态，取消自动停车`)
                return
            case 'waiting_for_live':
                this.logger.log(
                    `房间 ${roomId} 当前为${event.statusLabel}，保持手动发车，待开播后再监控下播`
                )
                return
            case 'confirm_cancelled_by_error':
                this.logger.warn(
                    `房间 ${roomId} 下播二次确认请求失败，为防误停已取消本次确认并继续监控`
                )
                return
            case 'live_verify_retry':
                if (event.statusLabel === null) {
                    this.logger.warn(
                        `房间 ${roomId} 收到 WebSocket LIVE 信号，但当前请求失败，将在 ${LIVE_VERIFY_RETRY_DELAY_MS}ms 后快速重试校验`
                    )
                } else {
                    this.logger.log(
                        `房间 ${roomId} 收到 WebSocket LIVE 信号，但当前响应仍为${event.statusLabel}，将在 ${LIVE_VERIFY_RETRY_DELAY_MS}ms 后快速重试校验`
                    )
                }
                return
            case 'confirm_scheduled':
                this.logger.log(
                    `检测到房间 ${roomId} 状态变为${event.statusLabel}，将在 ${Math.round(event.delayMs / 1000)} 秒后二次确认`
                )
                return
        }
    }

    private stopMonitoring(): void {
        this.monitorGeneration += 1
        this.clearPollTimer()
        this.unsubscribeWs()
        this.activeRoomId = null
        this.monitorState = createInitialMonitorState()
        this.isChecking = false
        this.lastCheckAt = 0
    }

    private startMonitoring(roomId: number): void {
        this.stopMonitoring()
        const generation = this.monitorGeneration
        this.activeRoomId = roomId

        this.unsubscribeWsEvent = this.subscribeWsEvent((event) => {
            this.handleWsEvent(event)
        })
        this.unsubscribeWsState = this.subscribeWsState((active) => {
            this.handleWsStateChange(active)
        })

        const cached = this.recentLiveObservation
        this.recentLiveObservation = null
        if (
            cached &&
            cached.roomId === roomId &&
            this.now() - cached.observedAt <= RESTORE_LIVE_CACHE_TTL_MS
        ) {
            this.monitorState = createInitialMonitorState(true)
            this.lastCheckAt = cached.observedAt
            this.logMonitorEvent(roomId, { type: 'entered_live', wsActive: this.isWsActive() })
            this.schedulePoll(generation, roomId, this.getActivePollIntervalMs(), 'poll')
            return
        }

        void this.pollOnce(generation, roomId)
    }

    private handleWsStateChange(active: boolean): void {
        const roomId = this.activeRoomId
        if (roomId === null || !this.isStillMonitoring(roomId)) return
        if (
            this.isChecking ||
            this.pollTimerKind === 'confirm' ||
            this.pollTimerKind === 'live_verify'
        ) {
            return
        }

        const generation = this.monitorGeneration
        const elapsed = this.lastCheckAt > 0 ? this.now() - this.lastCheckAt : 0

        if (active) {
            this.logger.log(`房间 ${roomId} 已接入弹幕 WebSocket 实时监听，HTTP 轮询切换为低频兜底`)
            const remaining = Math.max(0, this.wsFallbackPollIntervalMs - elapsed)
            this.schedulePoll(generation, roomId, remaining, 'poll')
        } else {
            this.logger.log(`房间 ${roomId} 弹幕 WebSocket 实时监听不可用，已切换为 HTTP 轮询兜底`)
            if (elapsed >= this.pollIntervalMs) {
                this.clearPollTimer()
                void this.pollOnce(generation, roomId)
            } else {
                this.schedulePoll(generation, roomId, this.pollIntervalMs - elapsed, 'poll')
            }
        }
    }

    private handleWsEvent(event: BiliWsLiveStatusEvent): void {
        const roomId = this.activeRoomId
        if (roomId === null || !this.isStillMonitoring(roomId)) return
        if (!this.matchesCurrentRoom(event.roomId, roomId)) return

        if (event.cmd === 'LIVE') {
            if (shouldTriggerLiveVerify(this.monitorState.phase)) {
                this.logger.log(`收到 WebSocket LIVE 信号，立即校验房间 ${roomId} 直播状态`)
                if (this.isChecking) {
                    this.monitorState = { ...this.monitorState, pendingLiveVerify: true }
                } else {
                    this.clearPollTimer()
                    void this.pollOnce(this.monitorGeneration, roomId)
                }
            }
            return
        }

        if (this.monitorState.phase.kind === 'waiting_for_live') {
            this.logger.log(
                `收到 WebSocket ${event.cmd} 信号，但当前会话未处于直播中状态，忽略自动停车`
            )
            return
        }

        const reasonLabel =
            event.cmd === 'CUT_OFF' ? '直播被切断' : event.round ? '轮播中' : '未开播'
        this.logger.log(`收到 WebSocket ${event.cmd} 下播信号，立即执行自动停车`)
        this.handleConfirmedOffline(roomId, reasonLabel)
    }

    private handleConfirmedOffline(roomId: number, statusLabel: string): void {
        const uname = this.getUname() ?? `房间 ${roomId}`

        this.stopMonitoring()
        const stopped = this.moduleStore.stopAllLocalSpamers()
        if (stopped.length === 0) return

        const stoppedLabels = stopped
            .map((mode) => this.moduleStore.getSpamerModeLabel(mode))
            .join('、')
        const message = `检测到「${uname}」直播间已下播（${statusLabel}），已自动停止：${stoppedLabels}`
        this.logger.log(message)
        this.notify().info({
            title: '下播自动停车',
            content: message,
            meta: formatClockTime(this.now()),
            closable: true
        })
    }

    private async pollOnce(generation: number, roomId: number): Promise<void> {
        if (generation !== this.monitorGeneration) return
        if (this.isChecking) return
        if (!this.isStillMonitoring(roomId)) {
            this.stopMonitoring()
            return
        }

        this.isChecking = true
        let liveStatus: LiveStatus | null = null
        try {
            liveStatus = await fetchRoomLiveStatus(this.api, roomId, this.logger)
        } finally {
            if (generation === this.monitorGeneration) {
                this.isChecking = false
                this.lastCheckAt = this.now()
            }
        }

        if (generation !== this.monitorGeneration) return
        if (!this.isStillMonitoring(roomId)) {
            this.stopMonitoring()
            return
        }

        const transition = resolvePollTransition({
            state: this.monitorState,
            liveStatus,
            wsActive: this.isWsActive(),
            nextIntervalMs: this.getActivePollIntervalMs(),
            confirmDelayMs: this.confirmDelayMs
        })

        if (transition.type === 'confirm_offline') {
            this.handleConfirmedOffline(roomId, transition.statusLabel)
            return
        }

        this.monitorState = transition.state
        if (transition.event) {
            this.logMonitorEvent(roomId, transition.event)
        }
        this.schedulePoll(generation, roomId, transition.delayMs, transition.timerKind)
    }

    private handleVisibilityChange = (): void => {
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
            return
        }
        if (this.activeRoomId === null || this.isChecking) return
        if (!this.isStillMonitoring(this.activeRoomId)) return

        const elapsed = this.now() - this.lastCheckAt
        const minElapsed =
            this.pollTimerKind === 'confirm'
                ? this.confirmDelayMs
                : this.pollTimerKind === 'live_verify'
                  ? LIVE_VERIFY_RETRY_DELAY_MS
                  : this.getActivePollIntervalMs()
        if (elapsed >= minElapsed) {
            this.clearPollTimer()
            void this.pollOnce(this.monitorGeneration, this.activeRoomId)
        }
    }

    private stopRuntime(): void {
        this.stopMonitoring()
        this.recentLiveObservation = null
        if (this.stopStateWatcher) {
            this.stopStateWatcher()
            this.stopStateWatcher = null
        }
        if (this.removeVisibilityChangeListener) {
            this.removeVisibilityChangeListener()
            this.removeVisibilityChangeListener = null
        }
    }

    private startRuntime(): void {
        this.stopRuntime()

        const removeVisibility = this.bindVisibilityChange(this.handleVisibilityChange)
        if (typeof removeVisibility === 'function') {
            this.removeVisibilityChangeListener = removeVisibility
        }

        this.stopStateWatcher = watch(
            () =>
                [
                    this.config.enable,
                    this.moduleStore.isAnySpamerRunning,
                    this.getRoomId()
                ] as const,
            ([enabled, isRunning, roomId]) => {
                if (enabled && isRunning && roomId) {
                    if (this.activeRoomId !== roomId) {
                        this.startMonitoring(roomId)
                    }
                } else {
                    this.stopMonitoring()
                }
            },
            { immediate: true }
        )
    }

    public dispose(): void {
        this.stopRuntime()
        if (this.removePageLifecycleListener) {
            this.removePageLifecycleListener()
            this.removePageLifecycleListener = null
        }
    }

    public async run(): Promise<void> {
        this.dispose()
        this.startRuntime()

        const removeLifecycle = this.bindPageLifecycle({
            onExit: () => {
                this.stopRuntime()
            },
            onRestore: () => {
                this.startRuntime()
            }
        })
        if (typeof removeLifecycle === 'function') {
            this.removePageLifecycleListener = removeLifecycle
        }
    }
}

export default AutoStopOnOffline
