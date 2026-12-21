import * as defaultModules from '@/modules/default'
import * as functionModules from '@/modules'
import Logger from '@/utils/logger'

function loadDefaultModules(): Promise<void[]> {
    const promiseArray: Promise<void>[] = []
    for (const [name, module] of Object.entries(defaultModules)) {
        promiseArray.push(new module(name).run())
    }
    return Promise.all<Promise<void>[]>(promiseArray)
}

function loadFunctionModules(): Promise<void[]> {
    const promiseArray: Promise<void>[] = []
    for (const [name, module] of Object.entries(functionModules)) {
        promiseArray.push(new module(name).run())
    }
    return Promise.all<Promise<void>[]>(promiseArray)
}

export async function loadModules(): Promise<void> {
    const logger = new Logger('LoadModules')
    let errorCount = 0
    let retryCount = 0
    const maxRetries = 2
    const retryDelay = 2000

    while (retryCount <= maxRetries) {
        try {
            await loadDefaultModules()
            break
        } catch (error) {
            logger.warn(`重试次数: ${retryCount + 1}`, error)
            errorCount++
            retryCount++
            if (retryCount <= maxRetries) {
                await new Promise((resolve) => setTimeout(resolve, retryDelay))
            } else {
                logger.error('达到最大重试次数，终止运行')
                break
            }
        }
    }

    if (errorCount <= maxRetries) {
        try {
            await loadFunctionModules()
        } catch (error) {
            logger.error('加载模块出错', error)
        }
    }
}
