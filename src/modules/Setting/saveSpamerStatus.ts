import { useBiliStore } from '@/stores/useBiliStore'
import { useDiscreteAPI } from '@/utils/ui'
import BaseModule from '../BaseModule'

class SaveSpamerStatus extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.saveSpamerStatus

    public async run() {
        if (this.config.enable) {
            const biliStore = useBiliStore()
            const currentRoomId = biliStore.BilibiliLive?.ROOMID

            if (!currentRoomId) {
                this.logger.log('未检测到房间ID，跳过恢复')
                this.moduleStore.runningState.TextSpam = false
                this.moduleStore.runningState.EmotionSpam = false
                this.moduleStore.runningState.Favorites = false
                return
            }

            const savedEntry = this.config.saveSpamerStatusList.find(
                (item) => item.roomid === currentRoomId
            )
            const modulesToRestore = savedEntry?.modules ?? []

            // 先同步当前标签页运行态为待恢复状态，确保 UI 在延迟启动前正确显示
            this.moduleStore.runningState.TextSpam = modulesToRestore.includes('TextSpam')
            this.moduleStore.runningState.EmotionSpam = modulesToRestore.includes('EmotionSpam')
            this.moduleStore.runningState.Favorites = modulesToRestore.includes('Favorites')

            if (modulesToRestore.length === 0) {
                this.logger.log(`房间 ${currentRoomId} 无待恢复的独轮车状态`)
                return
            }

            this.logger.log(
                `将在房间 ${currentRoomId} 恢复独轮车状态: ${modulesToRestore.join(', ')}`
            )

            const uname = savedEntry?.uname ?? '未知用户'

            setTimeout(() => {
                for (const module of modulesToRestore) {
                    this.moduleStore.startSpamer(module)
                }

                const { notification } = useDiscreteAPI(['notification'])
                notification.create({
                    content: `将在「${uname}」的直播间恢复独轮车状态，如需关闭请到控制面板关闭并刷新网页`,
                    closable: false,
                    duration: 6e3
                })
            }, 200)
        } else {
            this.config.saveSpamerStatusList = []
            this.moduleStore.runningState.TextSpam = false
            this.moduleStore.runningState.EmotionSpam = false
            this.moduleStore.runningState.Favorites = false
        }
    }
}

export default SaveSpamerStatus
