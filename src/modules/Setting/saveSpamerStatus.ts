import type { NotificationApi } from 'naive-ui'
import { useBiliStore } from '@/stores/useBiliStore'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'

export interface SaveSpamerStatusDeps extends BaseModuleDeps {
    getRoomId?: () => number | undefined
    notify?: () => Pick<NotificationApi, 'create'>
}

class SaveSpamerStatus extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.saveSpamerStatus
    private getRoomId: () => number | undefined
    private notify: () => Pick<NotificationApi, 'create'>

    constructor(moduleName: string, deps: SaveSpamerStatusDeps = {}) {
        super(moduleName, deps)
        this.getRoomId = deps.getRoomId ?? (() => useBiliStore().currentRoomId ?? undefined)
        this.notify = deps.notify ?? (() => useDiscreteAPI(['notification']).notification)
    }

    public async run() {
        if (this.config.enable) {
            const currentRoomId = this.getRoomId()

            if (!currentRoomId) {
                this.logger.log('未检测到房间ID，跳过恢复')
                this.moduleStore.resetRunningStates()
                return
            }

            const savedEntry = this.config.saveSpamerStatusList.find(
                (item) => item.roomid === currentRoomId
            )
            const modulesToRestore = savedEntry?.modules ?? []

            this.moduleStore.resetRunningStates()

            if (modulesToRestore.length === 0) {
                this.logger.log(`房间 ${currentRoomId} 无待恢复的独轮车状态`)
                return
            }

            this.logger.log(
                `将在房间 ${currentRoomId} 恢复独轮车状态: ${modulesToRestore.join(', ')}`
            )

            const uname = savedEntry?.uname ?? '未知用户'

            for (const module of modulesToRestore) {
                this.moduleStore.startSpamer(module)
            }

            const notification = this.notify()
            notification.create({
                content: `将在「${uname}」的直播间恢复独轮车状态，如需关闭请到控制面板关闭并刷新网页`,
                closable: false,
                duration: 6e3
            })
        } else {
            this.config.saveSpamerStatusList = []
            this.moduleStore.resetRunningStates()
        }
    }
}

export default SaveSpamerStatus
