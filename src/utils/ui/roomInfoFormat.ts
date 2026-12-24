import type { SpamerMode, roomInfoItem } from '@/types'

export interface SpamerModeLabel {
    key: SpamerMode
    shortLabel: string
}

export interface RoomPresenceRecord {
    tabId?: string
    uname: string
    roomid: number
    statusText: string
    runningModes?: SpamerMode[]
    updateTime: number
}

export const IDLE_ROOM_STATUS_TEXT = '闲置中'

export const getRoomStatusTextFromModes = (
    runningModes: readonly SpamerMode[],
    modes: readonly SpamerModeLabel[]
): string => {
    const modeSet = new Set(runningModes)
    const running = modes.filter((m) => modeSet.has(m.key)).map((m) => m.shortLabel)

    if (running.length === 0) return IDLE_ROOM_STATUS_TEXT

    return `正在运行${running.join('、')}独轮车中`
}

export const getRoomStatusText = (
    runningState: Record<SpamerMode, boolean>,
    modes: readonly SpamerModeLabel[]
): string => {
    const running = modes.filter((m) => runningState[m.key]).map((m) => m.shortLabel)

    if (running.length === 0) return IDLE_ROOM_STATUS_TEXT

    return `正在运行${running.join('、')}独轮车中`
}

export const isRoomInfoRunning = (
    item: Pick<roomInfoItem, 'runningModes' | 'statusText'>
): boolean => {
    if (Array.isArray(item.runningModes)) {
        return item.runningModes.length > 0
    }
    return item.statusText.length > 0 && item.statusText !== IDLE_ROOM_STATUS_TEXT
}

export const updateRoomInfoItem = (
    list: roomInfoItem[],
    nextItem: roomInfoItem
): roomInfoItem[] => {
    const index = list.findIndex((item) => item.roomid === nextItem.roomid)

    if (index === -1) {
        return [...list, nextItem]
    }

    const nextList = [...list]
    nextList[index] = nextItem
    return nextList
}

export const upsertRoomPresenceRecord = (
    list: RoomPresenceRecord[],
    nextRecord: RoomPresenceRecord
): RoomPresenceRecord[] => {
    const index = nextRecord.tabId
        ? list.findIndex((item) => item.tabId === nextRecord.tabId)
        : list.findIndex((item) => !item.tabId && item.roomid === nextRecord.roomid)

    if (index === -1) {
        return [...list, nextRecord]
    }

    const nextList = [...list]
    nextList[index] = nextRecord
    return nextList
}

export const aggregateRoomPresence = (
    records: readonly RoomPresenceRecord[],
    modes: readonly SpamerModeLabel[]
): roomInfoItem[] => {
    const groups = new Map<number, RoomPresenceRecord[]>()
    for (const record of records) {
        const bucket = groups.get(record.roomid)
        if (bucket) {
            bucket.push(record)
        } else {
            groups.set(record.roomid, [record])
        }
    }

    const result: roomInfoItem[] = []
    for (const [roomid, group] of groups.entries()) {
        let latestRecord = group[0]
        const modeSet = new Set<SpamerMode>()
        let legacyRunningStatusText: string | null = null

        for (const record of group) {
            if (record.updateTime >= latestRecord.updateTime) {
                latestRecord = record
            }
            if (Array.isArray(record.runningModes)) {
                for (const mode of record.runningModes) {
                    modeSet.add(mode)
                }
            } else if (record.statusText && record.statusText !== IDLE_ROOM_STATUS_TEXT) {
                legacyRunningStatusText = record.statusText
            }
        }

        const mergedModes = modes.filter((m) => modeSet.has(m.key)).map((m) => m.key)
        if (mergedModes.length > 0) {
            result.push({
                uname: latestRecord.uname,
                roomid,
                runningModes: mergedModes,
                statusText: getRoomStatusTextFromModes(mergedModes, modes),
                updateTime: latestRecord.updateTime,
                tabCount: group.length
            })
        } else if (legacyRunningStatusText !== null) {
            result.push({
                uname: latestRecord.uname,
                roomid,
                statusText: legacyRunningStatusText,
                updateTime: latestRecord.updateTime,
                tabCount: group.length
            })
        } else {
            result.push({
                uname: latestRecord.uname,
                roomid,
                runningModes: [],
                statusText: IDLE_ROOM_STATUS_TEXT,
                updateTime: latestRecord.updateTime,
                tabCount: group.length
            })
        }
    }

    return result
}

export const formatRoomInfoText = (list: roomInfoItem[]): string => {
    return list.map((item) => `${item.uname}(${item.roomid})-${item.statusText}`).join(' / ')
}
