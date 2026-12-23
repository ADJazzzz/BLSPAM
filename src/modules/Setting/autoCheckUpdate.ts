import { NButton } from 'naive-ui'
import type { NotificationApi } from 'naive-ui'
import { h } from 'vue'
import { GM_info, GM_xmlhttpRequest, unsafeWindow } from '$'
import { GitHubAPI } from '@/types'
import type { UpdateCheckType } from '@/stores/useModuleStore'
import BaseModule, { type BaseModuleDeps } from '../BaseModule'
import { useDiscreteAPI } from '@/utils/ui/discreteApi'

export interface ReleaseAssetInfo {
    name: string
    browser_download_url: string
}

export interface ReleaseInfo {
    tag_name: string
    html_url: string
    assets: ReleaseAssetInfo[]
}

export interface AutoCheckUpdateDeps extends BaseModuleDeps {
    fetchLatestRelease?: () => Promise<{
        response: Pick<GitHubAPI.ReleasesLatest.Response, 'tag_name' | 'html_url' | 'assets'>
    }>
    fetchFallbackRelease?: () => Promise<ReleaseInfo>
    getCurrentVersion?: () => string
    notify?: () => Pick<NotificationApi, 'create' | 'destroyAll'>
    openUrl?: (url: string) => void
}

const UPDATE_REQUEST_TIMEOUT_MS = 10000
const GITHUB_RELEASES_API_URL = 'https://api.github.com/repos/ADJazzzz/BLSPAM/releases/latest'
const RELEASES_LATEST_PAGE_URL = 'https://github.com/ADJazzzz/BLSPAM/releases/latest'

export function parseResponseHeader(
    headers: string | undefined,
    headerName: string
): string | undefined {
    if (!headers) return undefined
    const target = headerName.toLowerCase()
    for (const line of headers.split(/\r?\n/)) {
        const colonIdx = line.indexOf(':')
        if (colonIdx <= 0) continue
        if (line.slice(0, colonIdx).trim().toLowerCase() === target) {
            return line.slice(colonIdx + 1).trim()
        }
    }
    return undefined
}

export function isRateLimitedResponse(headers: string | undefined, status: number): boolean {
    if (status === 429) return true
    if (status !== 403) return false
    return (
        parseResponseHeader(headers, 'x-ratelimit-remaining') === '0' ||
        Boolean(parseResponseHeader(headers, 'retry-after'))
    )
}

export function parseFallbackRelease(responseText: string, finalUrl?: string): ReleaseInfo | null {
    const htmlUrl = finalUrl || RELEASES_LATEST_PAGE_URL

    if (responseText) {
        try {
            const parsed = JSON.parse(responseText) as { tag_name?: unknown }
            if (typeof parsed?.tag_name === 'string' && parsed.tag_name.trim().length > 0) {
                return {
                    tag_name: parsed.tag_name.trim(),
                    html_url: htmlUrl,
                    assets: []
                }
            }
        } catch {
            // 非 JSON 响应，尝试从重定向 URL 提取 tag
        }
    }

    if (finalUrl) {
        const match = finalUrl.match(/\/releases\/tag\/([^/?#]+)/)
        if (match?.[1]) {
            try {
                return {
                    tag_name: decodeURIComponent(match[1]),
                    html_url: finalUrl,
                    assets: []
                }
            } catch {
                return {
                    tag_name: match[1],
                    html_url: finalUrl,
                    assets: []
                }
            }
        }
    }

    return null
}

function toReleaseInfo(release: {
    tag_name: string
    html_url?: string
    assets?: readonly Partial<ReleaseAssetInfo>[]
}): ReleaseInfo {
    const assets = Array.isArray(release.assets)
        ? release.assets
              .filter(
                  (asset): asset is ReleaseAssetInfo =>
                      typeof asset?.name === 'string' &&
                      typeof asset?.browser_download_url === 'string'
              )
              .map(({ name, browser_download_url }) => ({ name, browser_download_url }))
        : []
    return {
        tag_name: release.tag_name,
        html_url: release.html_url || RELEASES_LATEST_PAGE_URL,
        assets
    }
}

export function resolveReleaseDownloadUrl(
    release: Pick<ReleaseInfo, 'assets' | 'html_url'>
): string {
    const assets = Array.isArray(release.assets) ? release.assets : []
    const minAsset = assets.find(
        (asset) =>
            typeof asset?.name === 'string' &&
            asset.name.toLowerCase().endsWith('.min.user.js') &&
            Boolean(asset.browser_download_url)
    )
    return minAsset?.browser_download_url || release.html_url || RELEASES_LATEST_PAGE_URL
}

class checkUpdate extends BaseModule {
    config = this.moduleStore.moduleConfig.setting.autoCheckUpdate
    private fetchLatestRelease: () => Promise<{
        response: Pick<GitHubAPI.ReleasesLatest.Response, 'tag_name' | 'html_url' | 'assets'>
    }>
    private fetchFallbackRelease: () => Promise<ReleaseInfo>
    private readCurrentVersion: () => string
    private notify: () => Pick<NotificationApi, 'create' | 'destroyAll'>
    private openUrl: (url: string) => void

    constructor(moduleName: string, deps: AutoCheckUpdateDeps = {}) {
        super(moduleName, deps)
        this.fetchLatestRelease = deps.fetchLatestRelease ?? (() => this.getLatestVersionRes())
        this.fetchFallbackRelease =
            deps.fetchFallbackRelease ?? (() => this.getFallbackReleaseRes())
        this.readCurrentVersion = deps.getCurrentVersion ?? (() => this.getCurrentVersion())
        this.notify = deps.notify ?? (() => useDiscreteAPI(['notification']).notification)
        this.openUrl = deps.openUrl ?? ((url: string) => unsafeWindow.open(url))
    }

    private async getLatestVersionRes(): Promise<{ response: GitHubAPI.ReleasesLatest.Response }> {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: GITHUB_RELEASES_API_URL,
                headers: {
                    Accept: 'application/vnd.github+json'
                },
                timeout: UPDATE_REQUEST_TIMEOUT_MS,
                onload: (response) => {
                    if (response.status === 200) {
                        try {
                            resolve({ response: JSON.parse(response.responseText) })
                        } catch (error) {
                            this.logger.error('解析最新版本信息失败', error)
                            reject(error)
                        }
                        return
                    }

                    if (isRateLimitedResponse(response.responseHeaders, response.status)) {
                        this.logger.warn(
                            `GitHub API 触发限流 (HTTP ${response.status})，将切换备用更新源`
                        )
                        reject(new Error(`GitHub API 请求频率受限 (HTTP ${response.status})`))
                        return
                    }

                    this.logger.error('获取最新版本信息失败', response)
                    reject(new Error(`获取最新版本信息失败: HTTP ${response.status}`))
                },
                onerror: (error) => {
                    this.logger.error('获取最新版本信息网络错误', error)
                    reject(new Error('获取最新版本信息网络错误'))
                },
                ontimeout: () => {
                    this.logger.error('获取最新版本信息超时')
                    reject(new Error(`获取最新版本信息超时 (${UPDATE_REQUEST_TIMEOUT_MS}ms)`))
                }
            })
        })
    }

    private async getFallbackReleaseRes(): Promise<ReleaseInfo> {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: RELEASES_LATEST_PAGE_URL,
                headers: {
                    Accept: 'application/json'
                },
                timeout: UPDATE_REQUEST_TIMEOUT_MS,
                onload: (response) => {
                    if (response.status >= 200 && response.status < 400) {
                        const release = parseFallbackRelease(
                            response.responseText,
                            response.finalUrl
                        )
                        if (release) {
                            resolve(release)
                            return
                        }
                    }
                    reject(new Error(`备用更新源获取失败: HTTP ${response.status}`))
                },
                onerror: () => {
                    reject(new Error('备用更新源网络错误'))
                },
                ontimeout: () => {
                    reject(new Error(`备用更新源请求超时 (${UPDATE_REQUEST_TIMEOUT_MS}ms)`))
                }
            })
        })
    }

    private async resolveLatestRelease(): Promise<ReleaseInfo> {
        try {
            const { response } = await this.fetchLatestRelease()
            return toReleaseInfo(response)
        } catch (error) {
            this.logger.warn('主更新源不可用，尝试切换备用更新源', error)
            return await this.fetchFallbackRelease()
        }
    }

    private getCurrentVersion(): string {
        return GM_info.script.version
    }

    private compareVersion(curVer: string, latVer: string): number {
        const curVerParts = curVer.trim().replace(/^v/i, '').split('.').map(Number)
        const latVerParts = latVer.trim().replace(/^v/i, '').split('.').map(Number)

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
        const notification = this.notify()

        let latestRelease: ReleaseInfo
        try {
            latestRelease = await this.resolveLatestRelease()
        } catch (error) {
            this.logger.warn('检测更新失败', error)
            if (updateType === 'manual') {
                notification.create({
                    title: '检测更新失败',
                    content:
                        error instanceof Error ? error.message : '网络异常或请求受限，请稍后重试',
                    duration: 5000,
                    action: () =>
                        h(
                            NButton,
                            {
                                text: true,
                                type: 'info',
                                onClick: () => this.openUrl(RELEASES_LATEST_PAGE_URL)
                            },
                            { default: () => '前往发布页' }
                        )
                })
            }
            return
        }

        const compareRes = this.compareVersion(currentVersion, latestRelease.tag_name)

        if (compareRes >= 0) {
            this.logger.log('当前已是最新的版本')
            if (updateType === 'manual') {
                notification.create({
                    content: '当前已是最新的版本',
                    closable: false,
                    duration: 3000
                })
            }
        } else {
            const installUrl = resolveReleaseDownloadUrl(latestRelease)
            this.logger.log(`发现新版本：${latestRelease.tag_name}`)
            notification.create({
                title: `发现新版本：${latestRelease.tag_name}`,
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
                            onClick: () => this.openUrl(installUrl)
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
