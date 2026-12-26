type SpamerMode = 'TextSpam' | 'EmotionSpam' | 'Favorites'

interface modulesConfig {
    TextSpam: {
        msgByRoom: Record<string, string>
        timeinterval: number
        timeintervalMax: number
        randomize: boolean
        textinterval: number
        timelimit: number
    }

    EmotionSpam: {
        timeinterval: number
        timeintervalMax: number
        randomize: boolean
        emotionViewSelectedID: number
        msgByRoom: Record<string, string[]>
        timelimit: number
    }

    Favorites: {
        favoritesTabsValue: number
        favoritesTabPanels: favoritesTabPanels[]
        enabledOrder: number[]
        timelimit: number
    }

    QuickSend: {
        itemsByRoom: Record<string, QuickSendEntry[]>
    }

    setting: {
        saveSpamerStatus: {
            enable: boolean
            saveSpamerStatusList: saveSpamerStatusListItem[]
        }
        autoStopOnOffline: {
            enable: boolean
        }
        sendCoordinator: {
            enable: boolean
            minInterval: number
        }
        autoCheckUpdate: {
            enable: boolean
        }
        danmakuModules: {
            enable: boolean
            mode: 'menu' | 'direct'
        }
        danmakuDetail: {
            enable: boolean
        }
    }
}

interface uiConfig {
    activeMenuIndex: menuIndex
    isShowPanel: boolean
    isCollapsed: boolean
    theme: 'dark' | 'light'
}

type saveSpamerStatusListItem = {
    uname: string
    roomid: number
    modules: SpamerMode[]
}

type roomInfoItem = {
    uname: string
    roomid: number
    statusText: string
    updateTime: number
    runningModes?: SpamerMode[]
    tabCount?: number
}

type favoritesTabPanels = {
    key: number
    name: number
    tab: string
    msg: string
    enabled: boolean
    timeinterval: number
    timeintervalMax: number
    randomize: boolean
}

type QuickSendEntry =
    { kind: 'favorite'; panelKey: number } | { kind: 'emotion'; emoticonUnique: string }

type menuIndex =
    'TextView' | 'EmotionView' | 'FavoritesView' | 'QuickSendView' | 'RoomsView' | 'SettingView'

export {
    modulesConfig,
    uiConfig,
    menuIndex,
    roomInfoItem,
    SpamerMode,
    favoritesTabPanels,
    QuickSendEntry
}
