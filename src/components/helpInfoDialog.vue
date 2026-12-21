<script setup lang="ts">
import { NIcon, useDialog } from 'naive-ui'
import _ from 'lodash'
import { HelpInfoItem } from '@/types'
import spHelpInfo from '@/utils/ui/helpInfo'
import { BILI_PALETTE } from '@/utils/ui/theme'

const dialog = useDialog()
const props = defineProps<{
    id: string
}>()

const openDialog = () => {
    const { title, content }: HelpInfoItem = _.get(spHelpInfo, props.id)
    dialog.info({
        title,
        content,
        positiveText: '知道了'
    })
}
</script>

<template>
    <n-icon style="cursor: pointer" @click="openDialog">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">
            <path
                :fill="BILI_PALETTE.infoBlue"
                d="M0 4c0-2.209 1.791-4 4-4h28c2.209 0 4 1.791 4 4v28c0 2.209-1.791 4-4 4H4c-2.209 0-4-1.791-4-4V4z"
            />
            <path
                fill="#FFF"
                d="M20.512 8.071c0 1.395-1.115 2.573-2.511 2.573-1.333 0-2.511-1.209-2.511-2.573 0-1.271 1.178-2.45 2.511-2.45 1.333.001 2.511 1.148 2.511 2.45zm-4.744 6.728c0-1.488.931-2.481 2.232-2.481 1.302 0 2.232.992 2.232 2.481v11.906c0 1.488-.93 2.48-2.232 2.48s-2.232-.992-2.232-2.48V14.799z"
            />
        </svg>
    </n-icon>
</template>
