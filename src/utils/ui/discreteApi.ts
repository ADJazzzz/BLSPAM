import { createDiscreteApi } from 'naive-ui'
import type { ConfigProviderProps } from 'naive-ui'
import { computed } from 'vue'
import { useUIStore } from '@/stores/useUIStore'
import { getBiliThemeConfig } from './theme'

export const useDiscreteAPI = <T extends ('message' | 'dialog' | 'notification' | 'loadingBar')[]>(
    apis: T,
    disable: boolean = false
) => {
    if (disable) {
        const emptyAPI: Record<string, any> = {}
        apis.forEach((api) => {
            emptyAPI[api] = new Proxy(
                {},
                {
                    get: () => () => {}
                }
            )
        })
        return emptyAPI
    }

    const uiStore = useUIStore()

    const discreteAPIConfig = computed<ConfigProviderProps>(() =>
        getBiliThemeConfig(uiStore.uiConfig.theme)
    )

    const options = {
        configProviderProps: discreteAPIConfig
    }

    return createDiscreteApi(apis, options)
}
