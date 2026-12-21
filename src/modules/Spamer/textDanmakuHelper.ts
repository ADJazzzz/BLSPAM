import { biliApi } from '@/modules/biliApi'
import { sendWithFeedback, type NotifyResolver } from '@/modules/sendWithFeedback'
import { sliceDanmaku } from '@/utils/danmaku'
import type { BiliAPIMethods } from '@/types'
import type Logger from '@/utils/logger'

export type TextDanmakuApi = Pick<BiliAPIMethods, 'sendMsg'>

export interface SendTextDanmakuOptions {
    api?: TextDanmakuApi
    notify?: NotifyResolver
}

export function splitAndSliceDanmaku(msg: string, textinterval: number): string[] {
    return msg
        .split('\n')
        .filter((line) => line.length > 0)
        .flatMap((line) => sliceDanmaku(line, textinterval))
}

export function sendTextDanmaku(
    message: string,
    roomid: number,
    showDetail: boolean,
    logger: Logger,
    options: SendTextDanmakuOptions = {}
): Promise<boolean> {
    const api = options.api ?? biliApi
    return sendWithFeedback({
        label: '弹幕',
        content: message,
        send: () => api.sendMsg(message, roomid),
        showDetail,
        logger,
        notify: options.notify
    })
}
