import { createDiscreteApi } from 'naive-ui'
import type { ConfigProviderProps, DiscreteApi } from 'naive-ui'
import { computed } from 'vue'
import { getBiliThemeConfig, type BiliThemeMode } from './theme'

type DiscreteAPIType = 'message' | 'dialog' | 'notification' | 'loadingBar'

export type ThemeModeGetter = () => BiliThemeMode

const ALL_DISCRETE_APIS: DiscreteAPIType[] = ['message', 'dialog', 'notification', 'loadingBar']

let themeModeGetter: ThemeModeGetter = () => 'light'
let cachedDiscreteAPI: DiscreteApi<DiscreteAPIType> | null = null

const disposeCachedDiscreteAPI = (): void => {
    if (!cachedDiscreteAPI) return
    cachedDiscreteAPI.unmount()
    cachedDiscreteAPI = null
}

export const configureDiscreteAPITheme = (getter: ThemeModeGetter): void => {
    themeModeGetter = getter
    disposeCachedDiscreteAPI()
}

export const resetDiscreteAPI = (): void => {
    themeModeGetter = () => 'light'
    disposeCachedDiscreteAPI()
}

const getOrCreateDiscreteAPI = (): DiscreteApi<DiscreteAPIType> => {
    if (!cachedDiscreteAPI) {
        const discreteAPIConfig = computed<ConfigProviderProps>(() =>
            getBiliThemeConfig(themeModeGetter())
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
