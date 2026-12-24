import type { BiliAPIResponse } from '@/types'

export const TEXT_EMOTION_PACKAGE_ID = 100

type EmoticonPackage = BiliAPIResponse.GetEmoticons.EmoticonPackage
type Emoticon = BiliAPIResponse.GetEmoticons.Emoticon

export interface AvailableEmotionIndex {
    byUnique: Map<string, Emoticon>
    byImageUrl: Map<string, Emoticon>
}

export interface EmotionMatchQuery {
    emoticonUnique?: string
    imageUrl?: string
}

export const getSendableEmotionPackages = (
    emotionData: readonly EmoticonPackage[]
): EmoticonPackage[] => {
    return emotionData.filter((pkg) => pkg.pkg_id !== TEXT_EMOTION_PACKAGE_ID)
}

export const normalizeEmotionImageUrl = (url: string): string => {
    const trimmed = url.trim()
    if (!trimmed) return ''
    return trimmed
        .replace(/^https?:/i, '')
        .split('?')[0]
        .replace(/@[^/]+$/, '')
}

export const buildAvailableEmotionMap = (
    emotionData: readonly EmoticonPackage[]
): Map<string, Emoticon> => {
    const map = new Map<string, Emoticon>()
    for (const pkg of getSendableEmotionPackages(emotionData)) {
        for (const emoticon of pkg.emoticons ?? []) {
            if (emoticon.perm !== 0 && !map.has(emoticon.emoticon_unique)) {
                map.set(emoticon.emoticon_unique, emoticon)
            }
        }
    }
    return map
}

export const buildAvailableEmotionIndex = (
    emotionData: readonly EmoticonPackage[]
): AvailableEmotionIndex => {
    const byUnique = new Map<string, Emoticon>()
    const byImageUrl = new Map<string, Emoticon>()
    for (const pkg of getSendableEmotionPackages(emotionData)) {
        for (const emoticon of pkg.emoticons ?? []) {
            if (emoticon.perm === 0) continue
            if (!byUnique.has(emoticon.emoticon_unique)) {
                byUnique.set(emoticon.emoticon_unique, emoticon)
            }
            const normalizedUrl = normalizeEmotionImageUrl(emoticon.url ?? '')
            if (normalizedUrl && !byImageUrl.has(normalizedUrl)) {
                byImageUrl.set(normalizedUrl, emoticon)
            }
        }
    }
    return { byUnique, byImageUrl }
}

export const matchAvailableEmotion = (
    query: EmotionMatchQuery,
    index: AvailableEmotionIndex
): Emoticon | null => {
    if (query.emoticonUnique) {
        return index.byUnique.get(query.emoticonUnique) ?? null
    }
    if (query.imageUrl) {
        const normalizedUrl = normalizeEmotionImageUrl(query.imageUrl)
        if (normalizedUrl) {
            return index.byImageUrl.get(normalizedUrl) ?? null
        }
    }
    return null
}

export const filterAvailableEmotions = (
    selectedUniques: readonly string[],
    emotionData: readonly EmoticonPackage[]
): string[] => {
    if (selectedUniques.length === 0 || emotionData.length === 0) return []
    const availableMap = buildAvailableEmotionMap(emotionData)
    const seen = new Set<string>()
    const result: string[] = []
    for (const unique of selectedUniques) {
        if (!seen.has(unique) && availableMap.has(unique)) {
            seen.add(unique)
            result.push(unique)
        }
    }
    return result
}

export const resolveAvailableEmotions = (
    selectedUniques: readonly string[],
    emotionData: readonly EmoticonPackage[]
): Emoticon[] => {
    if (selectedUniques.length === 0 || emotionData.length === 0) return []
    const availableMap = buildAvailableEmotionMap(emotionData)
    const seen = new Set<string>()
    const result: Emoticon[] = []
    for (const unique of selectedUniques) {
        if (seen.has(unique)) continue
        const emotion = availableMap.get(unique)
        if (emotion) {
            seen.add(unique)
            result.push(emotion)
        }
    }
    return result
}
