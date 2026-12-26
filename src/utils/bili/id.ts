export const normalizePositiveId = (value: unknown): number | null => {
    const num =
        typeof value === 'number'
            ? value
            : typeof value === 'string' && value.trim() !== ''
              ? Number(value)
              : NaN
    return Number.isSafeInteger(num) && num > 0 ? num : null
}
