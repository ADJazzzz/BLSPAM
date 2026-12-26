import { VNodeChild } from 'vue'

interface HelpInfoItem {
    title: string
    content: string | (() => VNodeChild)
}

interface HelpInfo {
    SettingView: {
        saveSpamerStatus: HelpInfoItem
        autoStopOnOffline: HelpInfoItem
        sendCoordinator: HelpInfoItem
        autoCheckUpdate: HelpInfoItem
        danmakuModules: HelpInfoItem
        danmakuDetail: HelpInfoItem
    }
}

export { HelpInfoItem, HelpInfo }
