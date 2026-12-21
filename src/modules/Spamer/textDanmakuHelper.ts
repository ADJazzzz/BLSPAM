import { BILIAPI } from '@/utils/bili'
import { useDiscreteAPI } from '@/utils/ui'
import { sliceDanmaku } from '@/utils/danmaku'
import type Logger from '@/utils/logger'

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
    logger: Logger
): Promise<boolean> {
    try {
        const response = await BILIAPI.sendMsg(message, roomid)
        const { notification } = useDiscreteAPI(['notification'], !showDetail)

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
