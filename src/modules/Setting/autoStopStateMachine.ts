import { getOfflineStatusLabel, isRoomLive, type LiveStatus } from '@/modules/liveStatus'

export const MAX_ERROR_BACKOFF_MS = 60000
export const LIVE_VERIFY_RETRY_DELAY_MS = 300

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

export function markLiveVerifyRequested(state: MonitorState): MonitorState {
    if (!shouldTriggerLiveVerify(state.phase) || state.pendingLiveVerify) {
        return state
    }
    return { ...state, pendingLiveVerify: true }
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

    // 优先消费已标记的 WS LIVE 信号，避免因 HTTP 缓存延迟误停或进入长退避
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
