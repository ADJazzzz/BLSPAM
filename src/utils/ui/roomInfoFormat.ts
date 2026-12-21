import type { SpamerMode, roomInfoItem } from '@/types'

export interface SpamerModeLabel {
    key: SpamerMode
    shortLabel: string
}

export const getRoomStatusText = (
    runningState: Record<SpamerMode, boolean>,
    modes: readonly SpamerModeLabel[]
): string => {
    const running = modes.filter((m) => runningState[m.key]).map((m) => m.shortLabel)

    if (running.length === 0) return '闲置中'

    return `正在运行${running.join('、')}独轮车中`
}

export const updateRoomInfoItem = (
    list: roomInfoItem[],
    nextItem: roomInfoItem
): roomInfoItem[] => {
    const index = list.findIndex((item) => item.roomid === nextItem.roomid)

    if (index === -1) {
        return [...list, nextItem]
    }

    const nextList = [...list]
    nextList[index] = nextItem
    return nextList
}

export const formatRoomInfoText = (list: roomInfoItem[]): string => {
    return list.map((item) => `${item.uname}(${item.roomid})-${item.statusText}`).join(' / ')
}
