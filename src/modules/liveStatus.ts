import type { BiliAPIMethods } from '@/types'
import type Logger from '@/utils/logger'

export type LiveStatus = 0 | 1 | 2

export const LIVE_STATUS = {
    OFFLINE: 0,
    LIVE: 1,
    ROUND: 2
} as const

export const AUTO_STOP_NOTIFICATION_TITLE = '下播自动停车'

export function parseLiveStatus(value: unknown): LiveStatus | null {
    if (
        value === LIVE_STATUS.OFFLINE ||
        value === LIVE_STATUS.LIVE ||
        value === LIVE_STATUS.ROUND
    ) {
        return value
    }
    return null
}

export function isRoomLive(status: LiveStatus): boolean {
    return status === LIVE_STATUS.LIVE
}

export function isRoomOffline(status: LiveStatus): boolean {
    return status === LIVE_STATUS.OFFLINE || status === LIVE_STATUS.ROUND
}

export function getOfflineStatusLabel(status: LiveStatus): string {
    return status === LIVE_STATUS.ROUND ? '轮播中' : '未开播'
}

export async function fetchRoomLiveStatus(
    api: Pick<BiliAPIMethods, 'getRoomInfo'>,
    roomId: number,
    logger: Logger
): Promise<LiveStatus | null> {
    try {
        const response = await api.getRoomInfo(roomId)
        if (response.code !== 0) {
            logger.warn(`获取房间 ${roomId} 直播状态失败 (code=${response.code})`, response.message)
            return null
        }
        const status = parseLiveStatus(response.data?.live_status)
        if (status === null) {
            logger.warn(`房间 ${roomId} 返回了未知的直播状态`, response.data?.live_status)
            return null
        }
        return status
    } catch (error) {
        logger.warn(`获取房间 ${roomId} 直播状态出错`, error)
        return null
    }
}
