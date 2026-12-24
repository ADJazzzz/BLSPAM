import { watch, type WatchStopHandle } from 'vue'
import {
    GM_addValueChangeListener,
    GM_getValue,
    GM_removeValueChangeListener,
    GM_setValue
} from '$'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { useBiliStore } from '@/stores/useBiliStore'
import { SPAMER_MODES } from '@/stores/useModuleStore'
import { useUIStore } from '@/stores/useUIStore'
import {
    IDLE_ROOM_STATUS_TEXT,
    aggregateRoomPresence,
    upsertRoomPresenceRecord,
    type RoomPresenceRecord
} from '@/utils/ui/roomInfoFormat'
import type { SpamerMode, roomInfoItem } from '@/types'

export const ROOM_PRESENCE_STORAGE_KEY = 'roomPresence'
export const ROOM_CONTROL_STORAGE_KEY = 'roomControlCommands'
export const ROOM_PRESENCE_HEARTBEAT_INTERVAL = 5000
export const ROOM_PRESENCE_TTL = 15000
export const ROOM_CONTROL_COMMAND_TTL = 15000
export const ROOM_CONTROL_MAX_COMMANDS = 20

const SPAMER_MODE_SET = new Set<SpamerMode>(SPAMER_MODES.map((m) => m.key))
const RECENT_SAME_SYNC_WINDOW_MS = 100

export type { RoomPresenceRecord }

export interface RoomControlCommand {
    id: string
    action: 'stop'
    targetRoomId: number | null
    senderTabId: string
    createdAt: number
}

function createUniqueId(prefix: string): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `${prefix}-${crypto.randomUUID()}`
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function sameRunningModes(a: readonly SpamerMode[] | undefined, b: readonly SpamerMode[]): boolean {
    if (!Array.isArray(a) || a.length !== b.length) return false
    return a.every((mode, index) => mode === b[index])
}

function toRoomPresenceRecord(item: unknown): RoomPresenceRecord | null {
    if (!item || typeof item !== 'object') return null
    const raw = item as Partial<RoomPresenceRecord>
    const uname = raw.uname
    const roomid = raw.roomid
    const statusText = raw.statusText
    const updateTime = raw.updateTime
    const tabId = raw.tabId
    const runningModes = raw.runningModes

    if (typeof uname !== 'string' || uname.length === 0) return null
    if (typeof roomid !== 'number' || !Number.isSafeInteger(roomid) || roomid <= 0) return null

    const record: RoomPresenceRecord = {
        uname,
        roomid,
        statusText:
            typeof statusText === 'string' && statusText.length > 0
                ? statusText
                : IDLE_ROOM_STATUS_TEXT,
        updateTime: typeof updateTime === 'number' && Number.isFinite(updateTime) ? updateTime : 0
    }

    if (typeof tabId === 'string' && tabId.length > 0) {
        record.tabId = tabId
    }

    if (Array.isArray(runningModes)) {
        const validSet = new Set<SpamerMode>(
            runningModes.filter(
                (mode): mode is SpamerMode =>
                    typeof mode === 'string' && SPAMER_MODE_SET.has(mode as SpamerMode)
            )
        )
        record.runningModes = SPAMER_MODES.filter((m) => validSet.has(m.key)).map((m) => m.key)
    }

    return record
}

export function cleanRoomPresence(
    roomInfo: unknown,
    now: number = Date.now(),
    ttl: number = ROOM_PRESENCE_TTL
): RoomPresenceRecord[] {
    if (!Array.isArray(roomInfo)) return []
    return roomInfo
        .map((item) => toRoomPresenceRecord(item))
        .filter((item): item is RoomPresenceRecord => item !== null && now - item.updateTime <= ttl)
}

function toRoomControlCommand(item: unknown): RoomControlCommand | null {
    if (!item || typeof item !== 'object') return null
    const raw = item as Partial<RoomControlCommand>
    if (typeof raw.id !== 'string' || raw.id.length === 0) return null
    if (raw.action !== 'stop') return null
    if (typeof raw.senderTabId !== 'string' || raw.senderTabId.length === 0) return null
    if (typeof raw.createdAt !== 'number' || !Number.isFinite(raw.createdAt)) return null

    const targetRoomId = raw.targetRoomId
    if (
        targetRoomId !== null &&
        (typeof targetRoomId !== 'number' ||
            !Number.isSafeInteger(targetRoomId) ||
            targetRoomId <= 0)
    ) {
        return null
    }

    return {
        id: raw.id,
        action: 'stop',
        targetRoomId,
        senderTabId: raw.senderTabId,
        createdAt: raw.createdAt
    }
}

export function cleanRoomControlCommands(
    commands: unknown,
    now: number = Date.now(),
    ttl: number = ROOM_CONTROL_COMMAND_TTL
): RoomControlCommand[] {
    if (!Array.isArray(commands)) return []
    return commands
        .map((item) => toRoomControlCommand(item))
        .filter((item): item is RoomControlCommand => item !== null && now - item.createdAt <= ttl)
        .slice(-ROOM_CONTROL_MAX_COMMANDS)
}

export interface RoomPresenceStorage {
    get: () => unknown
    set: (items: RoomPresenceRecord[]) => void
}

export interface RoomControlStorage {
    get: () => unknown
    set: (commands: RoomControlCommand[]) => void
}

export interface RoomPresenceDeps extends BaseModuleDeps {
    storage?: RoomPresenceStorage
    commandStorage?: RoomControlStorage
    biliStore?: ReturnType<typeof useBiliStore>
    uiStore?: ReturnType<typeof useUIStore>
    heartbeatInterval?: number
    ttl?: number
    commandTtl?: number
    now?: () => number
    tabId?: string
    onRemoteChange?: (handler: (newValue: unknown) => void) => (() => void) | void
    onRemoteCommand?: (handler: (newValue: unknown) => void) => (() => void) | void
    addPageExitListener?: (fn: () => void) => (() => void) | void
}

class RoomPresence extends BaseModule {
    private storage: RoomPresenceStorage
    private commandStorage: RoomControlStorage
    private getBiliStore: () => ReturnType<typeof useBiliStore>
    private getUiStore: () => ReturnType<typeof useUIStore>
    private heartbeatInterval: number
    private ttl: number
    private commandTtl: number
    private now: () => number
    private tabId: string
    private subscribeRemoteChange: (handler: (newValue: unknown) => void) => (() => void) | void
    private subscribeRemoteCommand: (handler: (newValue: unknown) => void) => (() => void) | void
    private addPageExitListener: (fn: () => void) => (() => void) | void

    private stopRoomWatcher: WatchStopHandle | null = null
    private stopStatusWatcher: WatchStopHandle | null = null
    private heartbeatTimer: number | null = null
    private resyncTimer: number | null = null
    private unsubscribeRemote: (() => void) | null = null
    private unsubscribeRemoteCommand: (() => void) | null = null
    private removePageExitListener: (() => void) | null = null
    private remoteListenerAttached = false
    private remoteCommandListenerAttached = false
    private activeRoomId: number | null = null
    private activeUname: string | null = null
    private lastWriteSignature = ''
    private lastWriteAt = 0
    private processedCommandIds = new Set<string>()

    constructor(moduleName: string, deps: RoomPresenceDeps = {}) {
        super(moduleName, deps)
        this.storage = deps.storage ?? {
            get: () => GM_getValue(ROOM_PRESENCE_STORAGE_KEY, []),
            set: (items) => GM_setValue(ROOM_PRESENCE_STORAGE_KEY, items)
        }
        this.commandStorage = deps.commandStorage ?? {
            get: () => GM_getValue(ROOM_CONTROL_STORAGE_KEY, []),
            set: (commands) => GM_setValue(ROOM_CONTROL_STORAGE_KEY, commands)
        }
        this.getBiliStore = () => deps.biliStore ?? useBiliStore()
        this.getUiStore = () => deps.uiStore ?? useUIStore()
        this.heartbeatInterval = deps.heartbeatInterval ?? ROOM_PRESENCE_HEARTBEAT_INTERVAL
        this.ttl = deps.ttl ?? ROOM_PRESENCE_TTL
        this.commandTtl = deps.commandTtl ?? ROOM_CONTROL_COMMAND_TTL
        this.now = deps.now ?? (() => Date.now())
        this.tabId = deps.tabId ?? createUniqueId('tab')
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
        this.subscribeRemoteCommand =
            deps.onRemoteCommand ??
            ((handler) => {
                if (this.remoteCommandListenerAttached) return
                if (typeof GM_addValueChangeListener !== 'function') return
                this.remoteCommandListenerAttached = true
                const listenerId = GM_addValueChangeListener(
                    ROOM_CONTROL_STORAGE_KEY,
                    (_key, _oldValue, newValue, remote) => {
                        if (!remote) return
                        handler(newValue)
                    }
                )
                return () => {
                    if (typeof GM_removeValueChangeListener === 'function') {
                        GM_removeValueChangeListener(listenerId)
                    }
                    this.remoteCommandListenerAttached = false
                }
            })
        this.addPageExitListener =
            deps.addPageExitListener ??
            ((fn) => {
                const events = ['beforeunload', 'pagehide', 'unload'] as const
                for (const event of events) {
                    window.addEventListener(event, fn, { once: true })
                }
                return () => {
                    for (const event of events) {
                        window.removeEventListener(event, fn)
                    }
                }
            })
    }

    private getCurrentRoomId(): number | null {
        return this.activeRoomId ?? this.getBiliStore().currentRoomId
    }

    private buildOwnRecord(roomid: number, uname: string): RoomPresenceRecord {
        return {
            tabId: this.tabId,
            uname,
            roomid,
            runningModes: [...this.moduleStore.runningModes],
            statusText: this.moduleStore.runningStatusText,
            updateTime: this.now()
        }
    }

    private toUiRoomInfo(records: readonly RoomPresenceRecord[]): roomInfoItem[] {
        return aggregateRoomPresence(records, SPAMER_MODES)
    }

    private readPresenceRecords(): RoomPresenceRecord[] {
        return cleanRoomPresence(this.storage.get(), this.now(), this.ttl)
    }

    private readControlCommands(): RoomControlCommand[] {
        return cleanRoomControlCommands(this.commandStorage.get(), this.now(), this.commandTtl)
    }

    private clearResyncTimer(): void {
        if (this.resyncTimer !== null) {
            window.clearTimeout(this.resyncTimer)
            this.resyncTimer = null
        }
    }

    private scheduleOwnPresenceResync(): void {
        if (this.resyncTimer !== null) return
        const delayMs = 50 + Math.floor(Math.random() * 100)
        this.resyncTimer = window.setTimeout(() => {
            this.resyncTimer = null
            if (this.activeRoomId !== null && this.activeUname !== null) {
                this.updateRoomInfo(this.activeRoomId, this.activeUname)
            }
        }, delayMs)
    }

    private updateRoomInfo(
        roomid: number,
        uname: string,
        options?: { skipIfRecentSame?: boolean }
    ): void {
        const now = this.now()
        const runningModes = [...this.moduleStore.runningModes]
        const signature = `${roomid}|${uname}|${runningModes.join(',')}`
        if (
            options?.skipIfRecentSame &&
            signature === this.lastWriteSignature &&
            now - this.lastWriteAt < RECENT_SAME_SYNC_WINDOW_MS
        ) {
            return
        }

        this.clearResyncTimer()
        const current = this.readPresenceRecords()
        const nextRecord: RoomPresenceRecord = {
            tabId: this.tabId,
            uname,
            roomid,
            runningModes,
            statusText: this.moduleStore.runningStatusText,
            updateTime: now
        }
        const next = cleanRoomPresence(upsertRoomPresenceRecord(current, nextRecord), now, this.ttl)

        this.lastWriteSignature = signature
        this.lastWriteAt = now
        this.storage.set(next)
        this.getUiStore().setRoomInfo(this.toUiRoomInfo(next))
    }

    private removeOwnPresence(): void {
        const current = this.readPresenceRecords()
        const next = current.filter((item) => item.tabId !== this.tabId)
        if (next.length !== current.length) {
            this.storage.set(next)
            this.getUiStore().setRoomInfo(this.toUiRoomInfo(next))
        }
    }

    private handleRemotePresenceChange(newValue: unknown): void {
        const records = cleanRoomPresence(newValue, this.now(), this.ttl)
        let uiRecords = records

        if (this.activeRoomId !== null && this.activeUname !== null) {
            const mine = records.find((item) => item.tabId === this.tabId)
            const expectedModes = this.moduleStore.runningModes
            const isMatched =
                mine !== undefined &&
                mine.roomid === this.activeRoomId &&
                mine.uname === this.activeUname &&
                sameRunningModes(mine.runningModes, expectedModes)

            if (isMatched) {
                this.clearResyncTimer()
            } else {
                uiRecords = upsertRoomPresenceRecord(
                    records,
                    this.buildOwnRecord(this.activeRoomId, this.activeUname)
                )
                this.scheduleOwnPresenceResync()
            }
        }

        this.getUiStore().setRoomInfo(this.toUiRoomInfo(uiRecords))
    }

    private dispatchStopCommand(targetRoomId: number | null): void {
        const now = this.now()
        const existing = this.readControlCommands()
        const command: RoomControlCommand = {
            id: createUniqueId('cmd'),
            action: 'stop',
            targetRoomId,
            senderTabId: this.tabId,
            createdAt: now
        }
        this.processedCommandIds.add(command.id)
        const next = [...existing, command].slice(-ROOM_CONTROL_MAX_COMMANDS)
        this.commandStorage.set(next)
    }

    private handleRemoteCommands(rawCommands: unknown): void {
        const commands = cleanRoomControlCommands(rawCommands, this.now(), this.commandTtl)
        const currentRoomId = this.getCurrentRoomId()
        let shouldSyncPresence = false

        for (const cmd of commands) {
            if (this.processedCommandIds.has(cmd.id)) continue
            this.processedCommandIds.add(cmd.id)

            if (cmd.senderTabId === this.tabId) continue
            if (cmd.action !== 'stop') continue

            const targetsThisTab =
                cmd.targetRoomId === null ||
                (currentRoomId !== null && cmd.targetRoomId === currentRoomId)
            if (!targetsThisTab) continue

            const stopped = this.moduleStore.stopAllLocalSpamers()
            if (this.moduleStore.moduleConfig.setting.saveSpamerStatus.enable) {
                if (cmd.targetRoomId === null) {
                    this.moduleStore.clearSaveSpamerStatusList()
                } else {
                    this.moduleStore.removeSaveSpamerStatusRoom(cmd.targetRoomId)
                }
            }

            if (stopped.length > 0) {
                const labels = stopped
                    .map((mode) => this.moduleStore.getSpamerModeLabel(mode))
                    .join('、')
                this.logger.log(`收到跨标签远程停止指令，已停止：${labels}`)
            }
            shouldSyncPresence = true
        }

        if (this.processedCommandIds.size > ROOM_CONTROL_MAX_COMMANDS * 4) {
            this.processedCommandIds = new Set(commands.map((cmd) => cmd.id))
        }

        if (shouldSyncPresence && this.activeRoomId !== null && this.activeUname !== null) {
            this.updateRoomInfo(this.activeRoomId, this.activeUname)
        }
    }

    public requestStopRoom(roomId: number): void {
        if (!Number.isSafeInteger(roomId) || roomId <= 0) return

        const currentRoomId = this.getCurrentRoomId()
        if (currentRoomId === roomId) {
            const stopped = this.moduleStore.stopAllLocalSpamers()
            if (this.moduleStore.moduleConfig.setting.saveSpamerStatus.enable) {
                this.moduleStore.removeSaveSpamerStatusRoom(roomId)
            }
            if (stopped.length > 0 && this.activeRoomId !== null && this.activeUname !== null) {
                this.updateRoomInfo(this.activeRoomId, this.activeUname)
            }
        } else if (this.moduleStore.moduleConfig.setting.saveSpamerStatus.enable) {
            this.moduleStore.removeSaveSpamerStatusRoom(roomId)
        }

        this.dispatchStopCommand(roomId)
    }

    public requestStopAllRooms(): void {
        const stopped = this.moduleStore.stopAllLocalSpamers()
        if (this.moduleStore.moduleConfig.setting.saveSpamerStatus.enable) {
            this.moduleStore.clearSaveSpamerStatusList()
        }
        if (stopped.length > 0 && this.activeRoomId !== null && this.activeUname !== null) {
            this.updateRoomInfo(this.activeRoomId, this.activeUname)
        }
        this.dispatchStopCommand(null)
    }

    private stopActiveRoomSync(): void {
        this.clearResyncTimer()
        if (this.heartbeatTimer !== null) {
            window.clearInterval(this.heartbeatTimer)
            this.heartbeatTimer = null
        }
        if (this.stopStatusWatcher) {
            this.stopStatusWatcher()
            this.stopStatusWatcher = null
        }
        this.activeRoomId = null
        this.activeUname = null
    }

    private startActiveRoomSync(roomid: number, uname: string): void {
        this.stopActiveRoomSync()
        this.activeRoomId = roomid
        this.activeUname = uname
        this.updateRoomInfo(roomid, uname)

        this.heartbeatTimer = window.setInterval(() => {
            this.updateRoomInfo(roomid, uname)
        }, this.heartbeatInterval)

        this.stopStatusWatcher = watch(
            () => this.moduleStore.runningModes,
            () => {
                this.updateRoomInfo(roomid, uname, { skipIfRecentSame: true })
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
        if (this.unsubscribeRemoteCommand) {
            this.unsubscribeRemoteCommand()
            this.unsubscribeRemoteCommand = null
        }
        if (this.removePageExitListener) {
            this.removePageExitListener()
            this.removePageExitListener = null
        }
    }

    public async run(): Promise<void> {
        this.dispose()
        const uiStore = this.getUiStore()
        const biliStore = this.getBiliStore()

        uiStore.setRoomInfo(this.toUiRoomInfo(this.readPresenceRecords()))

        this.processedCommandIds = new Set(this.readControlCommands().map((cmd) => cmd.id))

        const unsubPresence = this.subscribeRemoteChange((newValue) => {
            this.handleRemotePresenceChange(newValue)
        })
        if (typeof unsubPresence === 'function') {
            this.unsubscribeRemote = unsubPresence
        }

        const unsubCommand = this.subscribeRemoteCommand((newValue) => {
            this.handleRemoteCommands(newValue)
        })
        if (typeof unsubCommand === 'function') {
            this.unsubscribeRemoteCommand = unsubCommand
        }

        this.stopRoomWatcher = watch(
            () => [biliStore.currentRoomId, biliStore.masterInfo?.info?.uname] as const,
            ([roomid, uname]) => {
                if (roomid && uname) {
                    this.startActiveRoomSync(roomid, uname)
                } else {
                    const hadActiveRoom = this.activeRoomId !== null
                    this.stopActiveRoomSync()
                    if (hadActiveRoom) {
                        this.removeOwnPresence()
                    }
                }
            },
            { immediate: true }
        )

        const removeExit = this.addPageExitListener(() => {
            const hadActiveRoom = this.activeRoomId !== null
            this.dispose()
            if (hadActiveRoom) {
                this.removeOwnPresence()
            }
        })
        if (typeof removeExit === 'function') {
            this.removePageExitListener = removeExit
        }
    }
}

export default RoomPresence
