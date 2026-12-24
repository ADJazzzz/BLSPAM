export type IntervalValidationError = 'missing_min' | 'invalid_max'

export const DEFAULT_MIN_SEND_INTERVAL_SEC = 2
export const MIN_SEND_INTERVAL_SEC = 0.5
export const MAX_SEND_INTERVAL_SEC = 60

export function normalizeMinSendIntervalSec(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        return DEFAULT_MIN_SEND_INTERVAL_SEC
    }
    const clamped = Math.min(MAX_SEND_INTERVAL_SEC, Math.max(MIN_SEND_INTERVAL_SEC, value))
    return Math.round(clamped * 10) / 10
}

export interface IntervalConfig {
    timeinterval: number | null | undefined
    timeintervalMax: number | null | undefined
    randomize: boolean
}

export function validateIntervalConfig(config: IntervalConfig): IntervalValidationError | null {
    if (config.timeinterval === null || config.timeinterval === undefined) {
        return 'missing_min'
    }
    if (
        config.randomize &&
        (config.timeintervalMax === null ||
            config.timeintervalMax === undefined ||
            config.timeintervalMax < config.timeinterval)
    ) {
        return 'invalid_max'
    }
    return null
}

export function isValidTimeIntervalMax(config: IntervalConfig): boolean {
    if (!config.randomize) return true
    return validateIntervalConfig(config) === null
}
