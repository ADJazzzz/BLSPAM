import { biliApi } from '@/modules/biliApi'
import { useBiliStore } from '@/stores/useBiliStore'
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

    constructor(moduleName: string, deps: UserInfoDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.getBiliStore = () => deps.biliStore ?? useBiliStore()
        this.fetchWindowBiliLive = deps.getWindowBiliLive ?? (() => this.getWindowBiliLive())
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
        return new Promise((resolve, reject) => {
            const timer = setInterval(() => {
                const windowBiliLive = unsafeWindow.BilibiliLive
                if (windowBiliLive) {
                    clearInterval(timer)
                    clearTimeout(timeout)
                    this.logger.log('windowBiliLive', windowBiliLive)
                    resolve(windowBiliLive)
                }
            }, 200)

            const timeout = setTimeout(() => {
                clearInterval(timer)
                reject(new Error('获取 BilibiliLive 超时'))
            }, 10000)
        })
    }

    private async getEmotionData() {
        const roomID = this.getBiliStore().BilibiliLive?.ROOMID
        if (!roomID) {
            this.logger.error('获取用户信息出错', 'roomID 不存在')
            return Promise.reject('roomID 不存在')
        }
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

    private async getInfoByUser() {
        const roomID = this.getBiliStore().BilibiliLive?.ROOMID
        if (!roomID) {
            this.logger.error('获取用户信息出错', 'roomID 不存在')
            return Promise.reject('roomID 不存在')
        }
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

    private async getMasterInfo() {
        const uid = this.getBiliStore().BilibiliLive?.ANCHOR_UID
        if (!uid) {
            this.logger.error('获取主播信息出错', 'uid 不存在')
            return Promise.reject('uid 不存在')
        }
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
        const biliStore = this.getBiliStore()
        biliStore.BilibiliLive = await this.fetchWindowBiliLive()
        if (biliStore.BilibiliLive) {
            const [emotionData, loginInfo, infoByuser, masterInfo] = await Promise.all([
                this.getEmotionData(),
                this.getLoginInfo(),
                this.getInfoByUser(),
                this.getMasterInfo()
            ])
            biliStore.emotionData = emotionData
            biliStore.loginInfo = loginInfo
            biliStore.infoByuser = infoByuser
            biliStore.masterInfo = masterInfo
        }
    }
}

export default UserInfo
