<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { NButton, NFlex, NPageHeader, NTag, useMessage } from 'naive-ui'
import { useBiliStore } from '@/stores/useBiliStore'
import { useModuleStore } from '@/stores/useModuleStore'
import { useUIStore } from '@/stores/useUIStore'
import { isRoomInfoRunning } from '@/utils/ui/roomInfoFormat'
import { BILI_PALETTE } from '@/utils/ui/theme'
import type { roomInfoItem } from '@/types'

const STOP_CONFIRM_TIMEOUT_MS = 3000

const uiStore = useUIStore()
const biliStore = useBiliStore()
const moduleStore = useModuleStore()
const message = useMessage()

const currentRoomId = computed<number | null>(() => biliStore.currentRoomId)

const themeVars = computed<Record<string, string>>(() => {
    const palette = uiStore.uiConfig.theme === 'dark' ? BILI_PALETTE.dark : BILI_PALETTE.light
    return {
        '--rooms-border': palette.border,
        '--rooms-divider': palette.divider,
        '--rooms-row-hover': palette.hoverBg,
        '--rooms-surface': palette.siderBg,
        '--rooms-text-1': palette.text1,
        '--rooms-text-2': palette.text2,
        '--rooms-text-3': palette.text3,
        '--rooms-status-running': BILI_PALETTE.success,
        '--rooms-status-idle': palette.rail
    }
})

const displayRooms = computed<roomInfoItem[]>(() => {
    let source = uiStore.roomInfo
    if (source.length === 0) {
        const roomID = biliStore.currentRoomId
        const uname = biliStore.masterInfo?.info?.uname
        if (roomID && uname) {
            source = [
                {
                    uname,
                    roomid: roomID,
                    runningModes: [...moduleStore.runningModes],
                    statusText: moduleStore.runningStatusText,
                    updateTime: 0,
                    tabCount: 1
                }
            ]
        }
    }

    const curId = currentRoomId.value
    return [...source].sort((a, b) => {
        const aCurrent = curId !== null && a.roomid === curId ? 1 : 0
        const bCurrent = curId !== null && b.roomid === curId ? 1 : 0
        if (aCurrent !== bCurrent) return bCurrent - aCurrent

        const aRunning = isRoomInfoRunning(a) ? 1 : 0
        const bRunning = isRoomInfoRunning(b) ? 1 : 0
        if (aRunning !== bRunning) return bRunning - aRunning

        return a.roomid - b.roomid
    })
})

const runningRooms = computed<roomInfoItem[]>(() =>
    displayRooms.value.filter((item) => isRoomInfoRunning(item))
)
const runningRoomCount = computed<number>(() => runningRooms.value.length)

const isCurrentRoom = (roomid: number): boolean =>
    currentRoomId.value !== null && roomid === currentRoomId.value

interface PendingSingleStop {
    timerId: number
    uname: string
}

const pendingSingleStops = reactive<Record<number, PendingSingleStop>>({})
const pendingBatchRoomIds = reactive<Record<number, true>>({})
const isStoppingAll = ref(false)
let stopAllTimerId: number | null = null

const isRoomPending = (roomid: number): boolean =>
    Boolean(pendingSingleStops[roomid] || pendingBatchRoomIds[roomid])

const clearSinglePending = (roomid: number): void => {
    const entry = pendingSingleStops[roomid]
    if (!entry) return
    window.clearTimeout(entry.timerId)
    delete pendingSingleStops[roomid]
}

const clearAllSinglePending = (): void => {
    for (const key of Object.keys(pendingSingleStops)) {
        clearSinglePending(Number(key))
    }
}

const clearStopAllPending = (): void => {
    if (stopAllTimerId !== null) {
        window.clearTimeout(stopAllTimerId)
        stopAllTimerId = null
    }
    for (const key of Object.keys(pendingBatchRoomIds)) {
        delete pendingBatchRoomIds[Number(key)]
    }
    isStoppingAll.value = false
}

watch(displayRooms, (rooms) => {
    const roomMap = new Map<number, roomInfoItem>(rooms.map((r) => [r.roomid, r]))

    for (const key of Object.keys(pendingSingleStops)) {
        const roomid = Number(key)
        const room = roomMap.get(roomid)
        if (!room || !isRoomInfoRunning(room)) {
            const uname = pendingSingleStops[roomid]?.uname ?? String(roomid)
            clearSinglePending(roomid)
            message.success(`已停止「${uname}」的独轮车`)
        }
    }

    if (isStoppingAll.value) {
        for (const key of Object.keys(pendingBatchRoomIds)) {
            const roomid = Number(key)
            const room = roomMap.get(roomid)
            if (!room || !isRoomInfoRunning(room)) {
                delete pendingBatchRoomIds[roomid]
            }
        }
        if (Object.keys(pendingBatchRoomIds).length === 0) {
            clearStopAllPending()
            message.success('已停止全部活跃直播间的独轮车')
        }
    }
})

const handleStopRoom = (room: roomInfoItem): void => {
    if (!isRoomInfoRunning(room) || isRoomPending(room.roomid)) return

    const isPurelyLocal = isCurrentRoom(room.roomid) && (room.tabCount ?? 1) <= 1
    if (isPurelyLocal) {
        moduleStore.stopRoomSpamer(room.roomid)
        message.success(`已停止「${room.uname}」的独轮车`)
        return
    }

    const targetRoomId = room.roomid
    const targetUname = room.uname
    clearSinglePending(targetRoomId)
    const timerId = window.setTimeout(() => {
        delete pendingSingleStops[targetRoomId]
        const latest = displayRooms.value.find((item) => item.roomid === targetRoomId)
        if (latest && isRoomInfoRunning(latest)) {
            message.warning(`未收到「${targetUname}」标签页的停止回执，该标签页可能已关闭或休眠`)
        }
    }, STOP_CONFIRM_TIMEOUT_MS)

    pendingSingleStops[targetRoomId] = { timerId, uname: targetUname }
    moduleStore.stopRoomSpamer(targetRoomId)
}

const handleStopAll = (): void => {
    if (runningRoomCount.value === 0 || isStoppingAll.value) return

    clearAllSinglePending()
    const remoteTargets = runningRooms.value.filter(
        (item) => !isCurrentRoom(item.roomid) || (item.tabCount ?? 1) > 1
    )

    if (remoteTargets.length === 0) {
        moduleStore.stopAllRoomsSpamer()
        message.success('已停止全部活跃直播间的独轮车')
        return
    }

    isStoppingAll.value = true
    for (const target of remoteTargets) {
        pendingBatchRoomIds[target.roomid] = true
    }

    stopAllTimerId = window.setTimeout(() => {
        const remainingCount = Object.keys(pendingBatchRoomIds).filter((key) => {
            const room = displayRooms.value.find((item) => item.roomid === Number(key))
            return room !== undefined && isRoomInfoRunning(room)
        }).length
        clearStopAllPending()
        if (remainingCount > 0) {
            message.warning(
                `仍有 ${remainingCount} 个直播间未收到停止回执，可能已关闭或被浏览器休眠`
            )
        }
    }, STOP_CONFIRM_TIMEOUT_MS)

    moduleStore.stopAllRoomsSpamer()
}

onUnmounted(() => {
    clearAllSinglePending()
    clearStopAllPending()
})
</script>

<template>
    <div class="rooms-view" :style="themeVars">
        <n-page-header subtitle="活跃直播间" class="rooms-header">
            <template #extra>
                <n-flex align="center" :size="12">
                    <span v-if="displayRooms.length > 0" class="rooms-summary">
                        共 {{ displayRooms.length }} 个直播间 ·
                        {{ runningRoomCount > 0 ? `${runningRoomCount} 个运行中` : '当前均闲置' }}
                    </span>
                    <n-button
                        round
                        size="small"
                        type="error"
                        :disabled="runningRoomCount === 0"
                        :loading="isStoppingAll"
                        @click="handleStopAll"
                    >
                        一键停止全部
                    </n-button>
                </n-flex>
            </template>
        </n-page-header>

        <div v-if="displayRooms.length > 0" class="rooms-list" role="list">
            <div v-for="room in displayRooms" :key="room.roomid" class="room-row" role="listitem">
                <div class="room-main">
                    <span
                        class="room-status-dot"
                        :class="
                            isRoomInfoRunning(room)
                                ? 'room-status-dot--running'
                                : 'room-status-dot--idle'
                        "
                        aria-hidden="true"
                    />
                    <div class="room-info">
                        <div class="room-title-row">
                            <span class="room-uname" :title="room.uname">{{ room.uname }}</span>
                            <n-tag
                                v-if="isCurrentRoom(room.roomid)"
                                size="small"
                                :bordered="false"
                                type="info"
                            >
                                当前
                            </n-tag>
                            <n-tag v-if="(room.tabCount ?? 1) > 1" size="small" :bordered="false">
                                {{ room.tabCount }} 个标签页
                            </n-tag>
                        </div>
                        <div class="room-meta-row">
                            <span class="room-id">房间 {{ room.roomid }}</span>
                            <template v-if="isRoomInfoRunning(room)">
                                <span class="room-meta-sep" aria-hidden="true">·</span>
                                <template v-if="room.runningModes && room.runningModes.length > 0">
                                    <n-tag
                                        v-for="mode in room.runningModes"
                                        :key="mode"
                                        size="small"
                                        round
                                        :bordered="false"
                                        type="success"
                                    >
                                        {{ moduleStore.getSpamerModeLabel(mode) }}
                                    </n-tag>
                                </template>
                                <span v-else class="room-legacy-status">{{ room.statusText }}</span>
                            </template>
                        </div>
                    </div>
                </div>
                <div class="room-actions">
                    <n-button
                        v-if="isRoomInfoRunning(room) || isRoomPending(room.roomid)"
                        size="small"
                        round
                        secondary
                        type="error"
                        :loading="isRoomPending(room.roomid)"
                        :disabled="isStoppingAll && !isRoomPending(room.roomid)"
                        @click="handleStopRoom(room)"
                    >
                        停止
                    </n-button>
                    <span v-else class="room-idle-label">闲置中</span>
                </div>
            </div>
        </div>

        <div v-else class="rooms-empty">
            <div class="rooms-empty-title">暂无已同步的活跃直播间</div>
            <div class="rooms-empty-desc">
                打开 B 站直播间并完成初始化后，将自动同步各标签页的运行状态
            </div>
        </div>

        <div v-if="displayRooms.length > 0" class="rooms-footnote">
            状态通过跨标签心跳实时同步；异常关闭或休眠的标签页约 15 秒后自动清理
            <template v-if="moduleStore.moduleConfig.setting.saveSpamerStatus.enable">
                远程停止会同步取消对应直播间的开关保持状态
            </template>
        </div>
    </div>
</template>

<style scoped>
.rooms-view {
    min-width: min(560px, calc(100vw - 140px));
}

.rooms-header {
    margin-bottom: 14px;
}

.rooms-summary {
    font-size: 12px;
    color: var(--rooms-text-3);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.rooms-list {
    border: 1px solid var(--rooms-border);
    border-radius: 8px;
    max-height: 400px;
    overflow-y: auto;
}

.room-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 16px;
    transition: background-color 0.15s ease-out;
}

.room-row + .room-row {
    border-top: 1px solid var(--rooms-divider);
}

.room-row:hover {
    background-color: var(--rooms-row-hover);
}

.room-main {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    min-width: 0;
    flex: 1;
}

.room-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    margin-top: 7px;
}

.room-status-dot--running {
    background-color: var(--rooms-status-running);
}

.room-status-dot--idle {
    background-color: var(--rooms-status-idle);
}

.room-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    flex: 1;
}

.room-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex-wrap: wrap;
}

.room-uname {
    font-size: 14px;
    font-weight: 500;
    line-height: 22px;
    color: var(--rooms-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 280px;
}

.room-meta-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-height: 22px;
}

.room-id {
    font-size: 12px;
    color: var(--rooms-text-3);
    font-variant-numeric: tabular-nums;
}

.room-meta-sep {
    font-size: 12px;
    color: var(--rooms-text-3);
}

.room-legacy-status {
    font-size: 12px;
    color: var(--rooms-status-running);
}

.room-actions {
    flex-shrink: 0;
    display: flex;
    align-items: center;
}

.room-idle-label {
    font-size: 12px;
    color: var(--rooms-text-3);
    padding: 0 8px;
}

.rooms-empty {
    padding: 36px 20px;
    text-align: center;
    border: 1px solid var(--rooms-border);
    border-radius: 8px;
    background-color: var(--rooms-surface);
}

.rooms-empty-title {
    font-size: 14px;
    font-weight: 500;
    color: var(--rooms-text-1);
    margin-bottom: 6px;
}

.rooms-empty-desc {
    font-size: 12px;
    color: var(--rooms-text-3);
}

.rooms-footnote {
    margin-top: 10px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--rooms-text-3);
}
</style>
