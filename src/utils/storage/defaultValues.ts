import { modulesConfig, uiConfig } from '@/types'

interface defaultValues {
    ui: uiConfig
    modules: modulesConfig
}

export default {
    ui: {
        activeMenuIndex: 'TextView',
        isShowPanel: false,
        isCollapsed: true,
        theme: 'light'
    },
    modules: {
        TextSpam: {
            msgByRoom: {},
            timeinterval: 5,
            timeintervalMax: 5,
            randomize: false,
            textinterval: 20,
            timelimit: 0
        },
        EmotionSpam: {
            timeinterval: 5,
            timeintervalMax: 5,
            randomize: false,
            emotionViewSelectedID: 1,
            msgByRoom: {},
            timelimit: 0
        },
        Favorites: {
            favoritesTabsValue: 1,
            favoritesTabPanels: [
                {
                    key: 1,
                    name: 1,
                    tab: '第一个',
                    msg: '',
                    enabled: false,
                    timeinterval: 5,
                    timeintervalMax: 5,
                    randomize: false
                }
            ],
            enabledOrder: [],
            timelimit: 0
        },
        QuickSend: {
            itemsByRoom: {}
        },
        setting: {
            saveSpamerStatus: {
                enable: false,
                saveSpamerStatusList: []
            },
            autoStopOnOffline: {
                enable: false
            },
            sendCoordinator: {
                enable: true,
                minInterval: 2
            },
            autoCheckUpdate: {
                enable: true
            },
            danmakuModules: {
                enable: false,
                mode: 'menu'
            },
            danmakuDetail: {
                enable: true
            }
        }
    }
} as defaultValues
