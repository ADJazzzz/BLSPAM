import { watch, type WatchStopHandle } from 'vue'
import {
    GM_addValueChangeListener,
    GM_getValue,
    GM_removeValueChangeListener,
    GM_setValue
} from '$'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { useBiliStore } from '@/stores/useBiliStore'
import { useUIStore } from '@/stores/useUIStore'
import { updateRoomInfoItem } from '@/utils/ui/roomInfoFormat'
import type { roomInfoItem } from '@/types'

export const ROOM_PRESENCE_STORAGE_KEY = 'roomPresence'
export const ROOM_PRESENCE_HEARTBEAT_INTERVAL = 5000
export const ROOM_PRESENCE_TTL = 15000

function toRoomInfoItem(item: unknown): roomInfoItem | null {
    if (!item || typeof item !== 'object') return null
    const uname = (item as { uname?: string }).uname
    const roomid = (item as { roomid?: number }).roomid
    const statusText = (item as { statusText?: string }).statusText
    const updateTime = (item as { updateTime?: number }).updateTime
    if (typeof uname !== 'string' || uname.length === 0) return null
    if (typeof roomid !== 'number' || !Number.isSafeInteger(roomid) || roomid <= 0) return null
    return {
        uname,
        roomid,
        statusText: typeof statusText === 'string' && statusText.length > 0 ? statusText : '闲置中',
        updateTime: typeof updateTime === 'number' && Number.isFinite(updateTime) ? updateTime : 0
    }
}

export function cleanRoomPresence(
    roomInfo: unknown,
    now: number = Date.now(),
    ttl: number = ROOM_PRESENCE_TTL
): roomInfoItem[] {
    if (!Array.isArray(roomInfo)) return []
    return roomInfo
        .map((item) => toRoomInfoItem(item))
        .filter((item): item is roomInfoItem => item !== null && now - item.updateTime <= ttl)
}

export interface RoomPresenceStorage {
    get: () => unknown
    set: (items: roomInfoItem[]) => void
}

export interface RoomPresenceDeps extends BaseModuleDeps {
    storage?: RoomPresenceStorage
    biliStore?: ReturnType<typeof useBiliStore>
    uiStore?: ReturnType<typeof useUIStore>
    heartbeatInterval?: number
    ttl?: number
    now?: () => number
    onRemoteChange?: (handler: (newValue: unknown) => void) => (() => void) | void
    addPageExitListener?: (fn: () => void) => void
}

class RoomPresence extends BaseModule {
    private storage: RoomPresenceStorage
    private getBiliStore: () => ReturnType<typeof useBiliStore>
    private getUiStore: () => ReturnType<typeof useUIStore>
    private heartbeatInterval: number
    private ttl: number
    private now: () => number
    private subscribeRemoteChange: (handler: (newValue: unknown) => void) => (() => void) | void
    private addPageExitListener: (fn: () => void) => void

    private stopRoomWatcher: WatchStopHandle | null = null
    private stopStatusWatcher: WatchStopHandle | null = null
    private heartbeatTimer: number | null = null
    private unsubscribeRemote: (() => void) | null = null
    private remoteListenerAttached = false
    private activeRoomId: number | null = null

    constructor(moduleName: string, deps: RoomPresenceDeps = {}) {
        super(moduleName, deps)
        this.storage = deps.storage ?? {
            get: () => GM_getValue(ROOM_PRESENCE_STORAGE_KEY, []),
            set: (items) => GM_setValue(ROOM_PRESENCE_STORAGE_KEY, items)
        }
        this.getBiliStore = () => deps.biliStore ?? useBiliStore()
        this.getUiStore = () => deps.uiStore ?? useUIStore()
        this.heartbeatInterval = deps.heartbeatInterval ?? ROOM_PRESENCE_HEARTBEAT_INTERVAL
        this.ttl = deps.ttl ?? ROOM_PRESENCE_TTL
        this.now = deps.now ?? (() => Date.now())
        this.subscribeRemoteChange =
            deps.onRemoteChange ??
            ((handler) => {
                if (this.remoteListenerAttached) return
                if (typeof GM_addValueChangeListener !== 'function') return
                this.remoteListenerAttached = true
                const listenerId = GM_addValueChangeListener(
                    ROOM_PRESENCE_STORAGE_KEY,
                    (_key, _oldValue, newValue, remote) => {
                        if (!remote) return
                        handler(newValue)
                    }
                )
                return () => {
                    if (typeof GM_removeValueChangeListener === 'function') {
                        GM_removeValueChangeListener(listenerId)
                    }
                    this.remoteListenerAttached = false
                }
            })
        this.addPageExitListener =
            deps.addPageExitListener ??
            ((fn) => {
                for (const event of ['beforeunload', 'pagehide', 'unload'] as const) {
                    window.addEventListener(event, fn, { once: true })
                }
            })
    }

    private readRoomInfo(): roomInfoItem[] {
        return cleanRoomPresence(this.storage.get(), this.now(), this.ttl)
    }

    private updateRoomInfo(roomid: number, uname: string): void {
        const current = this.readRoomInfo()
        const next = cleanRoomPresence(
            updateRoomInfoItem(current, {
                uname,
                roomid,
                statusText: this.moduleStore.runningStatusText,
                updateTime: this.now()
            }),
            this.now(),
            this.ttl
        )

        this.storage.set(next)
        this.getUiStore().setRoomInfo(next)
    }

    private removeRoomInfo(roomid: number): void {
        const current = this.readRoomInfo()
        const next = current.filter((item) => item.roomid !== roomid)
        if (next.length !== current.length) {
            this.storage.set(next)
            this.getUiStore().setRoomInfo(next)
        }
    }

    private stopActiveRoomSync(): void {
        if (this.heartbeatTimer !== null) {
            window.clearInterval(this.heartbeatTimer)
            this.heartbeatTimer = null
        }
        if (this.stopStatusWatcher) {
            this.stopStatusWatcher()
            this.stopStatusWatcher = null
        }
        this.activeRoomId = null
    }

    private startActiveRoomSync(roomid: number, uname: string): void {
        this.stopActiveRoomSync()
        this.activeRoomId = roomid
        this.updateRoomInfo(roomid, uname)

        this.heartbeatTimer = window.setInterval(() => {
            this.updateRoomInfo(roomid, uname)
        }, this.heartbeatInterval)

        this.stopStatusWatcher = watch(
            () => this.moduleStore.runningModes,
            () => {
                this.updateRoomInfo(roomid, uname)
            }
        )
    }

    public dispose(): void {
        this.stopActiveRoomSync()
        if (this.stopRoomWatcher) {
            this.stopRoomWatcher()
            this.stopRoomWatcher = null
        }
        if (this.unsubscribeRemote) {
            this.unsubscribeRemote()
            this.unsubscribeRemote = null
        }
    }

    public async run(): Promise<void> {
        this.dispose()
        const uiStore = this.getUiStore()
        const biliStore = this.getBiliStore()

        uiStore.setRoomInfo(this.readRoomInfo())

        const unsub = this.subscribeRemoteChange((newValue) => {
            uiStore.setRoomInfo(cleanRoomPresence(newValue, this.now(), this.ttl))
        })
        if (typeof unsub === 'function') {
            this.unsubscribeRemote = unsub
        }

        this.stopRoomWatcher = watch(
            () => [biliStore.currentRoomId, biliStore.masterInfo?.info?.uname] as const,
            ([roomid, uname]) => {
                if (roomid && uname) {
                    this.startActiveRoomSync(roomid, uname)
                } else {
                    this.stopActiveRoomSync()
                }
            },
            { immediate: true }
        )

        this.addPageExitListener(() => {
            const roomid = this.activeRoomId
            this.dispose()
            if (roomid !== null) {
                this.removeRoomInfo(roomid)
            }
        })
    }
}

export default RoomPresence
