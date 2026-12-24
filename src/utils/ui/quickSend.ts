import type { BiliAPIResponse, QuickSendEntry, favoritesTabPanels } from '@/types'
import { buildAvailableEmotionMap } from '@/utils/emotion'

export type ResolvedQuickSendItem =
    | {
          id: string
          kind: 'favorite'
          panelKey: number
          label: string
          msg: string
      }
    | {
          id: string
          kind: 'emotion'
          emoticonUnique: string
          label: string
          url: string
      }

export function getFavoriteQuickLabel(tab: string, msg: string): string {
    const trimmedTab = tab.trim()
    if (trimmedTab) return trimmedTab
    const firstLine = msg
        .split('\n')
        .map((line) => line.trim())
        .find((line) => line.length > 0)
    return firstLine || '快捷发送'
}

export function getQuickSendLockId(entry: QuickSendEntry): string {
    return entry.kind === 'favorite' ? `fav:${entry.panelKey}` : `emo:${entry.emoticonUnique}`
}

export function resolveQuickSendItems(
    entries: readonly QuickSendEntry[],
    favoritePanels: readonly favoritesTabPanels[],
    emotionData: readonly BiliAPIResponse.GetEmoticons.EmoticonPackage[]
): ResolvedQuickSendItem[] {
    if (entries.length === 0) return []

    const panelMap = new Map<number, favoritesTabPanels>(
        favoritePanels.map((panel) => [panel.key, panel])
    )
    const availableEmotions = buildAvailableEmotionMap(emotionData)
    const seen = new Set<string>()
    const result: ResolvedQuickSendItem[] = []

    for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue
        if (entry.kind === 'favorite') {
            const id = getQuickSendLockId(entry)
            if (seen.has(id)) continue
            const panel = panelMap.get(entry.panelKey)
            if (!panel || panel.msg.trim().length === 0) continue
            seen.add(id)
            result.push({
                id,
                kind: 'favorite',
                panelKey: panel.key,
                label: getFavoriteQuickLabel(panel.tab, panel.msg),
                msg: panel.msg
            })
        } else if (entry.kind === 'emotion') {
            const id = getQuickSendLockId(entry)
            if (seen.has(id)) continue
            const emotion = availableEmotions.get(entry.emoticonUnique)
            if (!emotion) continue
            seen.add(id)
            result.push({
                id,
                kind: 'emotion',
                emoticonUnique: emotion.emoticon_unique,
                label: emotion.emoji || emotion.emoticon_unique,
                url: emotion.url
            })
        }
    }

    return result
}
