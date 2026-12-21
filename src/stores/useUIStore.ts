import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'
import _ from 'lodash'
import { uiConfig, menuIndex, roomInfoItem } from '@/types'
import Storage from '@/utils/storage'

export const useUIStore = defineStore('ui', () => {
    const uiConfig: uiConfig = reactive(Storage.getUiConfig())
    const roomInfo = ref<roomInfoItem[]>([])

    const updateMenuValue = (key: menuIndex) => {
        uiConfig.activeMenuIndex = key
    }

    const setRoomInfo = (items: roomInfoItem[]) => {
        roomInfo.value = items
    }

    let themeObserver: MutationObserver | null = null
    const startThemeSync = () => {
        if (themeObserver) return
        const sync = () => {
            const labStyle = document.documentElement.getAttribute('lab-style') || ''
            const theme: 'dark' | 'light' = labStyle.includes('dark') ? 'dark' : 'light'
            if (theme !== uiConfig.theme) {
                uiConfig.theme = theme
            }
        }

        sync()
        themeObserver = new MutationObserver(_.debounce(sync, 300))
        themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['lab-style']
        })
    }

    watch(
        uiConfig,
        _.debounce((newUiConfig: uiConfig) => Storage.setUiConfig(newUiConfig), 350)
    )

    return { uiConfig, roomInfo, setRoomInfo, updateMenuValue, startThemeSync }
})
