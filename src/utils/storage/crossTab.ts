import { createCrossTabChannel, getDefaultStorageAdapter, type StorageAdapter } from './gmChannel'

export function createTabId(prefix: string = 'tab'): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `${prefix}-${crypto.randomUUID()}`
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function subscribeRemoteGmKey(
    key: string,
    handler: (newValue: unknown, oldValue: unknown) => void,
    adapter: StorageAdapter = getDefaultStorageAdapter()
): (() => void) | void {
    return createCrossTabChannel<unknown>(key, undefined, adapter).subscribeRemote(handler)
}

export interface PageLifecycleHandlers {
    onExit: () => void
    onRestore?: () => void
}

export interface PageLifecycleTarget {
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void
}

export function addPageLifecycleListener(
    handlers: PageLifecycleHandlers,
    target: PageLifecycleTarget = window
): () => void {
    const exitEvents = ['beforeunload', 'pagehide', 'unload'] as const
    let exited = false
    let disposed = false

    const handleExit = () => {
        if (disposed || exited) return
        exited = true
        handlers.onExit()
    }

    const handlePageShow = (event: Event) => {
        if (disposed || !exited) return
        if (!(event as PageTransitionEvent).persisted) return
        exited = false
        handlers.onRestore?.()
    }

    for (const event of exitEvents) {
        target.addEventListener(event, handleExit)
    }
    target.addEventListener('pageshow', handlePageShow)

    return () => {
        if (disposed) return
        disposed = true
        for (const event of exitEvents) {
            target.removeEventListener(event, handleExit)
        }
        target.removeEventListener('pageshow', handlePageShow)
    }
}
