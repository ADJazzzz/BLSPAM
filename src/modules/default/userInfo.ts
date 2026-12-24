import { biliApi } from '@/modules/biliApi'
import { normalizePositiveId, useBiliStore } from '@/stores/useBiliStore'
import { unsafeWindow } from '$'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { BiliAPIMethods, BiliAPIResponse } from '@/types'

export interface UserInfoDeps extends BaseModuleDeps {
    api?: Pick<BiliAPIMethods, 'nav' | 'getEmoticons' | 'getInfoByUser' | 'masterInfo'>
    biliStore?: ReturnType<typeof useBiliStore>
    getWindowBiliLive?: () => Promise<Window['BilibiliLive']>
}

class UserInfo extends BaseModule {
    private api: Pick<BiliAPIMethods, 'nav' | 'getEmoticons' | 'getInfoByUser' | 'masterInfo'>
    private getBiliStore: () => ReturnType<typeof useBiliStore>
    private fetchWindowBiliLive: () => Promise<Window['BilibiliLive']>
    private runGeneration = 0
    private cancelWindowBiliLivePoll: (() => void) | null = null

    constructor(moduleName: string, deps: UserInfoDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.getBiliStore = () => deps.biliStore ?? useBiliStore()
        this.fetchWindowBiliLive = deps.getWindowBiliLive ?? (() => this.getWindowBiliLive())
    }

    private cancelPendingWindowBiliLivePoll(): void {
        if (this.cancelWindowBiliLivePoll) {
            const cancel = this.cancelWindowBiliLivePoll
            this.cancelWindowBiliLivePoll = null
            cancel()
        }
    }

    private async getLoginInfo() {
        try {
            const response = await this.api.nav()
            if (response.code === 0) {
                this.logger.log('LoginInfo', response)
                return Promise.resolve(response.data)
            } else {
                this.logger.error('获取登陆信息出错', response.message)
                return Promise.reject(response.message)
            }
        } catch (error) {
            this.logger.error('获取登陆信息出错', error)
            return Promise.reject(error)
        }
    }

    private getWindowBiliLive(): Promise<Window['BilibiliLive']> {
        this.cancelPendingWindowBiliLivePoll()

        return new Promise((resolve, reject) => {
            let timer: ReturnType<typeof setInterval> | null = null
            let timeout: ReturnType<typeof setTimeout> | null = null
            let settled = false

            const cleanup = () => {
                if (timer !== null) {
                    clearInterval(timer)
                    timer = null
                }
                if (timeout !== null) {
                    clearTimeout(timeout)
                    timeout = null
                }
                if (this.cancelWindowBiliLivePoll === cancel) {
                    this.cancelWindowBiliLivePoll = null
                }
            }

            const cancel = () => {
                if (settled) return
                settled = true
                cleanup()
                reject(new Error('获取 BilibiliLive 已取消'))
            }

            const tryResolve = (): boolean => {
                const windowBiliLive = unsafeWindow.BilibiliLive
                const roomID = normalizePositiveId(windowBiliLive?.ROOMID)
                const anchorUid = normalizePositiveId(windowBiliLive?.ANCHOR_UID)
                if (windowBiliLive && roomID !== null && anchorUid !== null) {
                    settled = true
                    cleanup()
                    const snapshot: Window['BilibiliLive'] = {
                        ...windowBiliLive,
                        ROOMID: roomID,
                        ANCHOR_UID: anchorUid
                    }
                    this.logger.log('windowBiliLive', snapshot)
                    resolve(snapshot)
                    return true
                }
                return false
            }

            if (tryResolve()) return

            this.cancelWindowBiliLivePoll = cancel

            timer = setInterval(() => {
                tryResolve()
            }, 200)

            timeout = setTimeout(() => {
                if (settled) return
                settled = true
                cleanup()
                reject(new Error('获取 BilibiliLive 超时'))
            }, 10000)
        })
    }

    private async getEmotionData(roomID: number) {
        const EmotionData: BiliAPIResponse.GetEmoticons.EmoticonPackage[] = []
        try {
            const response = await this.api.getEmoticons('pc', roomID)
            if (response.code === 0) {
                this.logger.log('EmotionData', response)
                EmotionData.push(...response.data.data)
                return Promise.resolve(EmotionData)
            } else {
                this.logger.error('获取表情包出错', response.message)
                return Promise.reject(response.message)
            }
        } catch (error) {
            this.logger.error('获取表情包出错', error)
            return Promise.reject(error)
        }
    }

    private async getInfoByUser(roomID: number) {
        try {
            const response = await this.api.getInfoByUser(roomID)
            if (response.code === 0) {
                this.logger.log('infoByuser', response)
                return Promise.resolve(response.data)
            } else {
                this.logger.error('获取用户信息出错', response.message)
                return Promise.reject(response.message)
            }
        } catch (error) {
            this.logger.error('获取用户信息出错', error)
            return Promise.reject(error)
        }
    }

    private async getMasterInfo(uid: number) {
        try {
            const response = await this.api.masterInfo(uid)
            if (response.code === 0) {
                this.logger.log('masterInfo', response)

                return Promise.resolve(response.data)
            } else {
                this.logger.error('获取主播信息出错', response.message)
                return Promise.reject(response.message)
            }
        } catch (error) {
            this.logger.error('获取主播信息出错', error)
            return Promise.reject(error)
        }
    }

    public async run(): Promise<void> {
        const currentRun = ++this.runGeneration
        this.cancelPendingWindowBiliLivePoll()

        const biliStore = this.getBiliStore()
        let windowBiliLive: Window['BilibiliLive'] | null
        try {
            windowBiliLive = await this.fetchWindowBiliLive()
        } catch (error) {
            if (currentRun !== this.runGeneration) return
            throw error
        }

        if (currentRun !== this.runGeneration) return
        if (!windowBiliLive) {
            this.logger.error('获取 BilibiliLive 出错', 'BilibiliLive 不存在')
            return Promise.reject('BilibiliLive 不存在')
        }

        const roomID = normalizePositiveId(windowBiliLive.ROOMID)
        if (roomID === null) {
            this.logger.error('获取用户信息出错', 'roomID 不存在')
            return Promise.reject('roomID 不存在')
        }

        const uid = normalizePositiveId(windowBiliLive.ANCHOR_UID)
        if (uid === null) {
            this.logger.error('获取主播信息出错', 'uid 不存在')
            return Promise.reject('uid 不存在')
        }

        const biliLiveSnapshot: Window['BilibiliLive'] = {
            ...windowBiliLive,
            ROOMID: roomID,
            ANCHOR_UID: uid
        }

        let results: [
            BiliAPIResponse.GetEmoticons.EmoticonPackage[],
            BiliAPIResponse.Nav.Data,
            BiliAPIResponse.GetInfoByUser.Data,
            BiliAPIResponse.MasterInfo.Data
        ]
        try {
            results = await Promise.all([
                this.getEmotionData(roomID),
                this.getLoginInfo(),
                this.getInfoByUser(roomID),
                this.getMasterInfo(uid)
            ])
        } catch (error) {
            if (currentRun !== this.runGeneration) return
            throw error
        }

        if (currentRun !== this.runGeneration) return

        const [emotionData, loginInfo, infoByuser, masterInfo] = results
        biliStore.BilibiliLive = biliLiveSnapshot
        biliStore.emotionData = emotionData
        biliStore.loginInfo = loginInfo
        biliStore.infoByuser = infoByuser
        biliStore.masterInfo = masterInfo
    }
}

export default UserInfo
