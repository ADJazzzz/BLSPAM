export type IntervalValidationError = 'missing_min' | 'invalid_max'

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
