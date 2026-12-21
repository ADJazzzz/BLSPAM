import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import type Logger from '@/utils/logger'

export interface NotificationClient {
    error: (options: { closable?: boolean; content: string; duration?: number }) => void
}

export type NotifyResolver = (showDetail: boolean) => NotificationClient

export interface SendWithFeedbackParams {
    label: string
    content: string
    send: () => Promise<{ code: number; message: string }>
    showDetail: boolean
    logger: Logger
    notify?: NotifyResolver
    onSuccess?: () => void
}

export async function sendWithFeedback(params: SendWithFeedbackParams): Promise<boolean> {
    const { label, content, send, showDetail, logger, notify, onSuccess } = params
    const resolveNotify =
        notify ?? ((detail: boolean) => useDiscreteAPI(['notification'], !detail).notification)

    try {
        const response = await send()
        if (response.code === 0) {
            logger.log(`${label} ${content} 发送成功`, response)
            onSuccess?.()
            return true
        }

        logger.error(`${label} ${content} 发送失败`, response)
        resolveNotify(showDetail).error({
            closable: false,
            content: `${label}"${content}"发送失败: ${response.message}`,
            duration: 3000
        })
        return false
    } catch (error) {
        logger.error(`${label} ${content} 发送失败`, error)
        return false
    }
}
