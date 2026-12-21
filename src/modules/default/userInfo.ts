import { biliApi } from '@/modules/biliApi'
import { useBiliStore } from '@/stores/useBiliStore'
import { useUIStore } from '@/stores/useUIStore'
import { unsafeWindow } from '$'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { BiliAPIMethods, BiliAPIResponse } from '@/types'
import Storage from '@/utils/storage'
import { watch } from 'vue'
import { getRoomStatusText, updateRoomInfoItem } from '@/utils/ui/roomInfoFormat'

export interface UserInfoDeps extends BaseModuleDeps {
    api?: Pick<BiliAPIMethods, 'nav' | 'getEmoticons' | 'getInfoByUser' | 'masterInfo'>
    storage?: Pick<typeof Storage, 'getUiConfig' | 'setUiConfig' | 'roomInfoHeartbeatInterval'>
    biliStore?: ReturnType<typeof useBiliStore>
    uiStore?: ReturnType<typeof useUIStore>
    getWindowBiliLive?: () => Promise<Window['BilibiliLive']>
}

class UserInfo extends BaseModule {
    private api: Pick<BiliAPIMethods, 'nav' | 'getEmoticons' | 'getInfoByUser' | 'masterInfo'>
    private storage: Pick<
        typeof Storage,
        'getUiConfig' | 'setUiConfig' | 'roomInfoHeartbeatInterval'
    >
    private getBiliStore: () => ReturnType<typeof useBiliStore>
    private getUiStore: () => ReturnType<typeof useUIStore>
    private fetchWindowBiliLive: () => Promise<Window['BilibiliLive']>

    constructor(moduleName: string, deps: UserInfoDeps = {}) {
        super(moduleName, deps)
        this.api = deps.api ?? biliApi
        this.storage = deps.storage ?? Storage
        this.getBiliStore = () => deps.biliStore ?? useBiliStore()
        this.getUiStore = () => deps.uiStore ?? useUIStore()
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

    private onPageExit(fn: () => void) {
        for (const event of ['beforeunload', 'pagehide', 'unload'] as const) {
            window.addEventListener(event, fn, { once: true })
        }
    }

    private updateRoomInfo(roomid: number, uname: string) {
        const uiStore = this.getUiStore()
        const latestUiConfig = this.storage.getUiConfig()
        const roomInfo = Array.isArray(latestUiConfig.roomInfo) ? latestUiConfig.roomInfo : []
        const statusText = getRoomStatusText(this.moduleStore.runningState)
        const nextRoomInfo = updateRoomInfoItem(roomInfo, {
            uname,
            roomid,
            statusText,
            updateTime: Date.now()
        })

        latestUiConfig.roomInfo = nextRoomInfo
        this.storage.setUiConfig(latestUiConfig)
        uiStore.uiConfig.roomInfo = nextRoomInfo
    }

    private roomInfoStatusSync(roomid: number, uname: string) {
        this.updateRoomInfo(roomid, uname)

        const heartbeatTimer = window.setInterval(() => {
            this.updateRoomInfo(roomid, uname)
        }, this.storage.roomInfoHeartbeatInterval)

        const stopWatch = watch(
            () => [
                this.moduleStore.runningState.TextSpam,
                this.moduleStore.runningState.EmotionSpam,
                this.moduleStore.runningState.Favorites
            ],
            () => {
                this.updateRoomInfo(roomid, uname)
            }
        )

        this.onPageExit(() => {
            window.clearInterval(heartbeatTimer)
            stopWatch()
        })
    }

    private roomInfoCleanup(roomid: number) {
        this.onPageExit(() => {
            const uiConfig = this.storage.getUiConfig()
            const currentRoomInfo = Array.isArray(uiConfig.roomInfo) ? uiConfig.roomInfo : []
            const roomInfo = currentRoomInfo.filter((item) => item.roomid !== roomid)

            if (roomInfo.length !== currentRoomInfo.length) {
                uiConfig.roomInfo = roomInfo
                this.storage.setUiConfig(uiConfig)
            }
        })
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

        const roomID = biliStore.masterInfo?.room_id
        const uname = biliStore.masterInfo?.info?.uname
        if (uname && roomID) {
            this.roomInfoStatusSync(roomID, uname)
            this.roomInfoCleanup(roomID)
        }
    }
}

export default UserInfo
