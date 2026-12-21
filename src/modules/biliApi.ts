import { createBiliAPI } from '@/utils/bili'
import { useBiliStore } from '@/stores/useBiliStore'

export const biliApi = createBiliAPI(() => useBiliStore().cookies?.bili_jct ?? null)
