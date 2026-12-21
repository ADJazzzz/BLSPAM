import { h } from 'vue'
import { HelpInfo } from '@/types'
import { BILI_PALETTE } from './theme'

const spHelpInfo: HelpInfo = {
    SettingView: {
        saveSpamerStatus: {
            title: '保持独轮车开关状态',
            content: () =>
                h('p', [
                    h(
                        'span',
                        '启用后，在直播间开启独轮车功能（文字、表情、收藏），下次进入该直播间时自动恢复相应的独轮车功能。未开启独轮车功能的直播间不受影响。'
                    ),
                    h('br'),
                    h('span', '该功能默认关闭。')
                ])
        },
        danmakuModules: {
            title: '弹幕+1和弹幕复制',
            content: () =>
                h('p', [
                    h('span', '菜单模式：'),
                    h('br'),
                    h(
                        'span',
                        '启用后，会在弹幕菜单中提供弹幕+1和弹幕复制功能。（点击弹幕列表即可触发弹幕菜单，该功能只支持文字弹幕）'
                    ),
                    h('br'),
                    h(
                        'span',
                        { style: { color: BILI_PALETTE.error, fontWeight: 'bold' } },
                        '温馨提示：B站的弹幕菜单有问题，如果在太低的地方触发，它有可能会无法完全显示所有选项。'
                    ),
                    h('br'),
                    h('span', '直接渲染模式：'),
                    h('br'),
                    h(
                        'span',
                        '启用后，会在弹幕列表中直接渲染弹幕+1和弹幕复制按钮。（该功能只支持文字弹幕）'
                    ),
                    h('br'),
                    h('span', '该功能默认关闭。')
                ])
        },
        danmakuDetail: {
            title: '显示弹幕详情',
            content: () =>
                h('p', [
                    h(
                        'span',
                        '启用后，将会在发送弹幕失败时直接显示相关通知，而不是只显示在控制台中。'
                    ),
                    h('br'),
                    h('span', '该功能默认开启。')
                ])
        },
        autoCheckUpdate: {
            title: '自动检测更新',
            content: () =>
                h('p', [
                    h(
                        'span',
                        '启用后，将会在脚本启动时自动检测更新，当然也可以手动检测更新。检测到新版本，会在左上角弹出通知。'
                    ),
                    h('br'),
                    h('span', '该功能默认开启。')
                ])
        }
    }
}

export default spHelpInfo
