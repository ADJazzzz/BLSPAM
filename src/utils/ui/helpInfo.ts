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
        autoStopOnOffline: {
            title: '下播时自动停车',
            content: () =>
                h('p', [
                    h(
                        'span',
                        '启用后，在独轮车运行期间主播下播/被切，将立即停止当前直播间运行中的所有独轮车。'
                    ),
                    h('br'),
                    h(
                        'span',
                        '在未开播/轮播状态下开车时，若开车期间主播开播后再下播，同样会自动停车。'
                    ),
                    h('br'),
                    h(
                        'span',
                        '若同时开启了「保持独轮车开关状态」，重新进入已未开播或轮播中的直播间时将自动取消恢复并清理该房间的保持记录。修改后立即生效，无需刷新页面。'
                    ),
                    h('br'),
                    h('span', '该功能默认关闭。')
                ])
        },
        sendCoordinator: {
            title: '全局最小发送间隔协调',
            content: () =>
                h('p', [
                    h(
                        'span',
                        '启用后，文字、表情、收藏夹独轮车（以及多标签页同时挂车）在发送弹幕前会进入全局发送队列错峰执行，确保任意两次发送至少间隔设定时间，减少撞上 B 站账号级发弹幕 CD 的概率。'
                    ),
                    h('br'),
                    h(
                        'span',
                        '仅开启单个独轮车且其自身发送间隔不小于该最小间隔时，不会引入额外延迟。修改后立即生效，无需刷新页面。'
                    ),
                    h('br'),
                    h('span', '该功能默认开启（默认最小间隔 2 秒）。')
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
                        '启用后，会在弹幕菜单中提供弹幕+1和弹幕复制功能；点击当前账号有发送权限的大表情弹幕也会在菜单中提供表情+1功能。（点击弹幕列表即可触发弹幕菜单）'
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
                        '启用后，会在弹幕列表中直接渲染弹幕+1和弹幕复制按钮；对当前账号有发送权限的大表情弹幕也会直接渲染+1按钮。'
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
