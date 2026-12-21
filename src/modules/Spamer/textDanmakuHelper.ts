import { biliApi } from '@/modules/biliApi'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import { sliceDanmaku } from '@/utils/danmaku'
import type { BiliAPIMethods } from '@/types'
import type Logger from '@/utils/logger'

export interface NotificationClient {
    error: (options: { closable?: boolean; content: string; duration?: number }) => void
}

export type TextDanmakuApi = Pick<BiliAPIMethods, 'sendMsg'>
export type NotifyResolver = (showDetail: boolean) => NotificationClient

export interface SendTextDanmakuOptions {
    api?: TextDanmakuApi
    notify?: NotifyResolver
}

export function formatTime(seconds: number): number {
    return seconds * 1000
}

export function getRandomInterval(min: number, max: number): number {
    if (max > min) {
        return Math.floor(Math.random() * (max - min + 1) + min)
    }
    return min
}

export function splitAndSliceDanmaku(msg: string, textinterval: number): string[] {
    return msg
        .split('\n')
        .filter((line) => line.length > 0)
        .flatMap((line) => sliceDanmaku(line, textinterval))
}

export async function sendTextDanmaku(
    message: string,
    roomid: number,
    showDetail: boolean,
    logger: Logger,
    options: SendTextDanmakuOptions = {}
): Promise<boolean> {
    const api = options.api ?? biliApi
    const resolveNotify =
        options.notify ??
        ((detail: boolean) => useDiscreteAPI(['notification'], !detail).notification)
    try {
        const response = await api.sendMsg(message, roomid)
        const notification = resolveNotify(showDetail)

        if (response.code === 0) {
            logger.log(`弹幕 ${message} 发送成功`, response)
            return true
        }

        logger.error(`弹幕 ${message} 发送失败`, response)
        notification.error({
            closable: false,
            content: `弹幕"${message}"发送失败: ${response.message}`,
            duration: 3000
        })
        return false
    } catch (error) {
        logger.error(`弹幕 ${message} 发送失败`, error)
        return false
    }
}
