import { NButton } from 'naive-ui'
import type { NotificationApi } from 'naive-ui'
import { h } from 'vue'
import { GM_xmlhttpRequest, GM_info, unsafeWindow } from '$'
import { GitHubAPI } from '@/types'
import type { UpdateCheckType } from '@/stores/useModuleStore'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'

export interface AutoCheckUpdateDeps extends BaseModuleDeps {
    fetchLatestRelease?: () => Promise<{ response: GitHubAPI.ReleasesLatest.Response }>
    getCurrentVersion?: () => string
    notify?: () => Pick<NotificationApi, 'create' | 'destroyAll'>
    openUrl?: (url: string) => void
}

class checkUpdate extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.autoCheckUpdate
    private fetchLatestRelease: () => Promise<{ response: GitHubAPI.ReleasesLatest.Response }>
    private readCurrentVersion: () => string
    private notify: () => Pick<NotificationApi, 'create' | 'destroyAll'>
    private openUrl: (url: string) => void

    constructor(moduleName: string, deps: AutoCheckUpdateDeps = {}) {
        super(moduleName, deps)
        this.fetchLatestRelease = deps.fetchLatestRelease ?? (() => this.getLatestVersionRes())
        this.readCurrentVersion = deps.getCurrentVersion ?? (() => this.getCurrentVersion())
        this.notify = deps.notify ?? (() => useDiscreteAPI(['notification']).notification)
        this.openUrl = deps.openUrl ?? ((url: string) => unsafeWindow.open(url))
    }

    private async getLatestVersionRes(): Promise<{ response: GitHubAPI.ReleasesLatest.Response }> {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: 'https://api.github.com/repos/ADJazzzz/BLSPAM/releases/latest',
                onload: (response) => {
                    if (response.status === 200) {
                        resolve({ response: JSON.parse(response.responseText) })
                    } else {
                        reject(this.logger.error('获取最新版本信息失败', response))
                    }
                }
            })
        })
    }

    private getCurrentVersion(): string {
        return GM_info.script.version
    }

    private compareVersion(curVer: string, latVer: string): number {
        const curVerParts = curVer.split('.').map(Number)
        const latVerParts = latVer.split('.').map(Number)

        for (let i = 0; i < Math.max(curVerParts.length, latVerParts.length); i++) {
            const curVerPart = curVerParts[i] ?? 0
            const latVerPart = latVerParts[i] ?? 0

            if (curVerPart !== latVerPart) {
                return curVerPart > latVerPart ? 1 : -1
            }
        }

        return 0
    }

    public async CheckUpdate(updateType: UpdateCheckType) {
        const currentVersion = this.readCurrentVersion()
        const getGitHubAPI: GitHubAPI.ReleasesLatest.Response = (await this.fetchLatestRelease())
            .response

        const compareRes = this.compareVersion(currentVersion, getGitHubAPI.tag_name)
        const notification = this.notify()

        if (compareRes === 0) {
            this.logger.log('当前已是最新的版本')
            if (updateType === 'manual') {
                notification.create({
                    content: '当前已是最新的版本',
                    closable: false,
                    duration: 3000
                })
            }
        } else if (compareRes === -1) {
            this.logger.log(`发现新版本：${getGitHubAPI.tag_name}`)
            notification.create({
                title: `发现新版本：${getGitHubAPI.tag_name}`,
                action: () => [
                    h(
                        NButton,
                        {
                            text: true,
                            type: 'info',
                            style: 'margin-right: 10px',
                            onClick: () =>
                                this.openUrl(
                                    'https://github.com/ADJazzzz/BLSPAM/blob/main/CHANGELOG.md'
                                )
                        },
                        { default: () => '查看更新日志' }
                    ),
                    h(
                        NButton,
                        {
                            text: true,
                            type: 'primary',
                            style: 'margin-right: 10px',
                            onClick: () => this.openUrl(getGitHubAPI.assets[0].browser_download_url)
                        },
                        {
                            default: () => '安装'
                        }
                    ),
                    ...(updateType === 'auto'
                        ? [
                              h(
                                  NButton,
                                  {
                                      text: true,
                                      type: 'error',
                                      onClick: () => {
                                          this.config.enable = false
                                          notification.destroyAll()
                                      }
                                  },
                                  { default: () => '关闭检测' }
                              )
                          ]
                        : [])
                ]
            })
        }
    }

    public async run() {
        if (this.config.enable) {
            await this.CheckUpdate('auto')
        }
    }
}

export default checkUpdate
