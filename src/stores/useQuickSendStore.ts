import { defineStore } from 'pinia'
import { onScopeDispose, reactive } from 'vue'
import type { QuickSendEntry } from '@/types'
import { getQuickSendLockId } from '@/utils/ui/quickSend'
import { useModuleStore } from './useModuleStore'

export interface QuickSendHandler {
    sendFavorite: (panelKey: number) => Promise<boolean>
    sendEmotion: (emoticonUnique: string, displayLabel?: string) => Promise<boolean>
}

export const useQuickSendStore = defineStore('quickSend', () => {
    const moduleStore = useModuleStore()
    let quickSendHandler: QuickSendHandler | null = null
    const quickSendingIds = reactive<Record<string, boolean>>({})

    const getRoomQuickSendEntries = (roomId: number | null | undefined): QuickSendEntry[] => {
        if (!roomId) return []
        const list = moduleStore.moduleConfig.QuickSend.itemsByRoom[String(roomId)]
        return Array.isArray(list) ? list : []
    }

    const isFavoriteQuickSend = (roomId: number | null | undefined, panelKey: number): boolean =>
        getRoomQuickSendEntries(roomId).some(
            (entry) => entry.kind === 'favorite' && entry.panelKey === panelKey
        )

    const isEmotionQuickSend = (
        roomId: number | null | undefined,
        emoticonUnique: string
    ): boolean =>
        getRoomQuickSendEntries(roomId).some(
            (entry) => entry.kind === 'emotion' && entry.emoticonUnique === emoticonUnique
        )

    const setRoomQuickSendEntry = (
        roomId: number | null | undefined,
        target: QuickSendEntry,
        enabled: boolean
    ) => {
        if (!roomId) return
        const roomKey = String(roomId)
        const current = getRoomQuickSendEntries(roomId)
        const targetId = getQuickSendLockId(target)

        if (enabled) {
            if (current.some((entry) => getQuickSendLockId(entry) === targetId)) return
            moduleStore.moduleConfig.QuickSend.itemsByRoom[roomKey] = [...current, target]
            return
        }

        const next = current.filter((entry) => getQuickSendLockId(entry) !== targetId)
        if (next.length === current.length) return
        if (next.length === 0) {
            delete moduleStore.moduleConfig.QuickSend.itemsByRoom[roomKey]
        } else {
            moduleStore.moduleConfig.QuickSend.itemsByRoom[roomKey] = next
        }
    }

    const setFavoriteQuickSend = (
        roomId: number | null | undefined,
        panelKey: number,
        enabled: boolean
    ) => {
        setRoomQuickSendEntry(roomId, { kind: 'favorite', panelKey }, enabled)
    }

    const setEmotionQuickSend = (
        roomId: number | null | undefined,
        emoticonUnique: string,
        enabled: boolean
    ) => {
        setRoomQuickSendEntry(roomId, { kind: 'emotion', emoticonUnique }, enabled)
    }

    const clearRoomQuickSend = (roomId: number | null | undefined) => {
        if (!roomId) return
        const roomKey = String(roomId)
        if (roomKey in moduleStore.moduleConfig.QuickSend.itemsByRoom) {
            delete moduleStore.moduleConfig.QuickSend.itemsByRoom[roomKey]
        }
    }

    const swapRoomQuickSendEntries = (
        roomId: number | null | undefined,
        firstId: string,
        secondId: string
    ) => {
        if (!roomId || firstId === secondId) return
        const roomKey = String(roomId)
        const current = getRoomQuickSendEntries(roomId)
        const firstIdx = current.findIndex((entry) => getQuickSendLockId(entry) === firstId)
        const secondIdx = current.findIndex((entry) => getQuickSendLockId(entry) === secondId)
        if (firstIdx === -1 || secondIdx === -1) return
        const next = [...current]
        const temp = next[firstIdx]
        next[firstIdx] = next[secondIdx]
        next[secondIdx] = temp
        moduleStore.moduleConfig.QuickSend.itemsByRoom[roomKey] = next
    }

    const removeFavoriteQuickSendEverywhere = (panelKey: number) => {
        const map = moduleStore.moduleConfig.QuickSend.itemsByRoom
        for (const roomKey of Object.keys(map)) {
            const current = map[roomKey]
            if (!Array.isArray(current)) continue
            const next = current.filter(
                (entry) => !(entry.kind === 'favorite' && entry.panelKey === panelKey)
            )
            if (next.length === current.length) continue
            if (next.length === 0) {
                delete map[roomKey]
            } else {
                map[roomKey] = next
            }
        }
    }

    const unsubscribeFavoriteRemoved = moduleStore.onFavoritePanelRemoved(
        removeFavoriteQuickSendEverywhere
    )

    onScopeDispose(() => {
        unsubscribeFavoriteRemoved()
    })

    const isQuickSending = (id: string): boolean => Boolean(quickSendingIds[id])

    const registerQuickSend = (handler: QuickSendHandler) => {
        quickSendHandler = handler
    }

    const sendQuickFavorite = async (panelKey: number): Promise<boolean> => {
        const lockId = getQuickSendLockId({ kind: 'favorite', panelKey })
        if (!quickSendHandler || quickSendingIds[lockId]) return false
        quickSendingIds[lockId] = true
        try {
            return await quickSendHandler.sendFavorite(panelKey)
        } finally {
            delete quickSendingIds[lockId]
        }
    }

    const sendQuickEmotion = async (
        emoticonUnique: string,
        displayLabel?: string
    ): Promise<boolean> => {
        const lockId = getQuickSendLockId({ kind: 'emotion', emoticonUnique })
        if (!quickSendHandler || quickSendingIds[lockId]) return false
        quickSendingIds[lockId] = true
        try {
            return await quickSendHandler.sendEmotion(emoticonUnique, displayLabel)
        } finally {
            delete quickSendingIds[lockId]
        }
    }

    return {
        getRoomQuickSendEntries,
        isFavoriteQuickSend,
        isEmotionQuickSend,
        setFavoriteQuickSend,
        setEmotionQuickSend,
        clearRoomQuickSend,
        swapRoomQuickSendEntries,
        removeFavoriteQuickSendEverywhere,
        isQuickSending,
        registerQuickSend,
        sendQuickFavorite,
        sendQuickEmotion
    }
})
