import Logger from '@/utils/logger'
import { useModuleStore } from '@/stores/useModuleStore'

export type ModuleStore = ReturnType<typeof useModuleStore>

export interface BaseModuleDeps {
    store?: ModuleStore
    logger?: Logger
}

class BaseModule {
    public moduleName: string

    protected logger: Logger

    protected moduleStore: ModuleStore

    constructor(moduleName: string, deps: BaseModuleDeps = {}) {
        this.moduleName = moduleName
        this.logger = deps.logger ?? new Logger(this.moduleName)
        this.moduleStore = deps.store ?? useModuleStore()
    }

    public run(): void | Promise<void> {
        throw new Error('Method not implemented.')
    }
}

export default BaseModule
