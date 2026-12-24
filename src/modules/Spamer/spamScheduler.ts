export function formatTime(seconds: number): number {
    return seconds * 1000
}

export function getRandomInterval(min: number, max: number): number {
    if (max > min) {
        return Math.floor(Math.random() * (max - min + 1) + min)
    }
    return min
}

export function resolveIntervalDelay(
    minSeconds: number,
    maxSeconds: number,
    randomize: boolean
): number {
    const minMs = formatTime(minSeconds)
    const maxMs = formatTime(maxSeconds)
    return randomize ? getRandomInterval(minMs, maxMs) : minMs
}

export interface ScheduledSendHandle {
    promise: Promise<boolean>
    cancel: () => void
}

export interface SendCoordinatorLike {
    isEnabled?: () => boolean
    enqueue: (options: {
        isActive: () => boolean
        task: () => Promise<void> | void
    }) => ScheduledSendHandle
}

export interface SpamScheduleOptions {
    isActive: () => boolean
    task: () => Promise<void> | void
    getDelayMs: () => number
    initialDelayMs?: number
    timeLimitMs?: number
    onTimeLimit?: () => void
    coordinator?: SendCoordinatorLike | null
}

export class SpamScheduler {
    private timeoutId: NodeJS.Timeout | null = null
    private timeLimitId: NodeJS.Timeout | null = null
    private cancelQueuedSend: (() => void) | null = null
    private generation = 0

    public clearTimers(): void {
        if (this.timeoutId) {
            clearTimeout(this.timeoutId)
            this.timeoutId = null
        }
        if (this.timeLimitId) {
            clearTimeout(this.timeLimitId)
            this.timeLimitId = null
        }
        if (this.cancelQueuedSend) {
            const cancel = this.cancelQueuedSend
            this.cancelQueuedSend = null
            cancel()
        }
    }

    public stop(): void {
        this.generation++
        this.clearTimers()
    }

    public start(options: SpamScheduleOptions): void {
        this.clearTimers()
        const runGeneration = ++this.generation

        const tick = async () => {
            if (runGeneration !== this.generation) return
            if (!options.isActive()) {
                this.clearTimers()
                return
            }

            if (options.coordinator) {
                const handle = options.coordinator.enqueue({
                    isActive: () => runGeneration === this.generation && options.isActive(),
                    task: options.task
                })
                this.cancelQueuedSend = handle.cancel
                const executed = await handle.promise
                if (this.cancelQueuedSend === handle.cancel) {
                    this.cancelQueuedSend = null
                }
                if (!executed) {
                    return
                }
            } else {
                await options.task()
            }

            if (runGeneration !== this.generation) return
            if (!options.isActive()) {
                this.clearTimers()
                return
            }

            this.timeoutId = setTimeout(tick, options.getDelayMs())
        }

        if (options.initialDelayMs !== undefined) {
            this.timeoutId = setTimeout(tick, options.initialDelayMs)
        } else {
            void tick()
        }

        if (options.timeLimitMs && options.timeLimitMs > 0) {
            this.timeLimitId = setTimeout(() => {
                if (runGeneration !== this.generation) return
                this.stop()
                options.onTimeLimit?.()
            }, options.timeLimitMs)
        }
    }
}
