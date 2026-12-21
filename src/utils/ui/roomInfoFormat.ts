import type { SpamerMode, roomInfoItem } from '@/types'

type RunningSpamer = '文字' | '表情' | '收藏'

export const getRoomStatusText = (runningState: Record<SpamerMode, boolean>): string => {
    const running: RunningSpamer[] = []

    if (runningState.TextSpam) running.push('文字')
    if (runningState.EmotionSpam) running.push('表情')
    if (runningState.Favorites) running.push('收藏')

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
