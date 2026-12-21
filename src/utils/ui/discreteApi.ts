import { createDiscreteApi } from 'naive-ui'
import type { ConfigProviderProps, DiscreteApi } from 'naive-ui'
import { computed } from 'vue'
import { useUIStore } from '@/stores/useUIStore'
import { getBiliThemeConfig } from './theme'

type DiscreteAPIType = 'message' | 'dialog' | 'notification' | 'loadingBar'

const ALL_DISCRETE_APIS: DiscreteAPIType[] = ['message', 'dialog', 'notification', 'loadingBar']

let cachedDiscreteAPI: DiscreteApi<DiscreteAPIType> | null = null

const getOrCreateDiscreteAPI = (): DiscreteApi<DiscreteAPIType> => {
    if (!cachedDiscreteAPI) {
        const uiStore = useUIStore()
        const discreteAPIConfig = computed<ConfigProviderProps>(() =>
            getBiliThemeConfig(uiStore.uiConfig.theme)
        )
        cachedDiscreteAPI = createDiscreteApi(ALL_DISCRETE_APIS, {
            configProviderProps: discreteAPIConfig
        })
    }
    return cachedDiscreteAPI
}

export const useDiscreteAPI = <T extends DiscreteAPIType[]>(
    apis: T,
    disable: boolean = false
): DiscreteApi<T[number]> => {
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
        return emptyAPI as DiscreteApi<T[number]>
    }

    return getOrCreateDiscreteAPI() as unknown as DiscreteApi<T[number]>
}
