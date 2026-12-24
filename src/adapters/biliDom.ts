import { dq, pollingQuery } from '@/utils/dom'

export const BILI_SELECTORS = {
    chatItems: '.chat-items',
    chatHistoryPanel: '.chat-history-panel',
    danmakuItemRight: '.danmaku-item-right',
    danmakuEmotionImage: '.danmaku-item-right img',
    danmakuMenu: '.danmaku-menu.p-fixed.ts-dot-4.p-relative.z-danmaku-menu',
    danmakuMenuContainer: '.none-select',
    controlPanel: '#control-panel-ctnr-box',
    controlPanelIconPart:
        '#control-panel-ctnr-box .icon-left-part, #control-panel-ctnr-box .icon-right-part'
} as const

export interface DanmakuNodeLike {
    classList: Pick<DOMTokenList, 'contains' | 'length'>
    dataset: {
        danmaku?: string
        replymid?: string
        type?: string
        fileId?: string
        image?: string
    }
    querySelector: (selector: string) => { getAttribute: (name: string) => string | null } | null
}

export type DanmakuPayload =
    | { kind: 'text'; msg: string }
    | {
          kind: 'emotion'
          emoticonUnique?: string
          label: string
          imageUrl?: string
      }

export type DanmakuParseResult =
    | { status: 'ignore' }
    | ({ status: 'ok' } & DanmakuPayload)
    | { status: 'invalid'; reason: 'missing_data' | 'missing_reply_uname' }

export function isBigEmotionDanmakuNode(
    node: Pick<DanmakuNodeLike, 'classList' | 'dataset'>
): boolean {
    if (!node.classList.contains('chat-item') || !node.classList.contains('danmaku-item')) {
        return false
    }
    return node.classList.contains('chat-emoticon') || node.dataset.type === '1'
}

export function isSupportedDanmakuClassList(
    classList: Pick<DOMTokenList, 'contains' | 'length'>
): boolean {
    if (!classList.contains('chat-item') || !classList.contains('danmaku-item')) {
        return false
    }
    // 白字弹幕
    if (classList.length === 2) return true
    // 舰长/提督/总督
    if (
        classList.contains('chat-colorful-bubble') &&
        classList.contains('has-bubble') &&
        classList.length === 4
    ) {
        return true
    }
    // 富哥气泡弹幕
    return classList.contains('has-bubble') && classList.length === 3
}

export function parseDanmakuNode(node: DanmakuNodeLike): DanmakuParseResult {
    if (isBigEmotionDanmakuNode(node)) {
        const emoticonUnique = node.dataset.fileId?.trim() || undefined
        const imgEl = node.querySelector(BILI_SELECTORS.danmakuEmotionImage)
        const imageUrl =
            node.dataset.image?.trim() || imgEl?.getAttribute('src')?.trim() || undefined
        const label = node.dataset.danmaku?.trim() || imgEl?.getAttribute('alt')?.trim() || ''

        if (!emoticonUnique && !imageUrl) {
            return { status: 'ignore' }
        }

        return {
            status: 'ok',
            kind: 'emotion',
            emoticonUnique,
            label,
            imageUrl
        }
    }

    if (!isSupportedDanmakuClassList(node.classList)) {
        return { status: 'ignore' }
    }

    const danmaku = node.dataset.danmaku
    const replyMid = node.dataset.replymid
    if (danmaku === undefined || replyMid === undefined) {
        return { status: 'invalid', reason: 'missing_data' }
    }

    if (replyMid === '0') {
        return { status: 'ok', kind: 'text', msg: danmaku }
    }

    const replyUname = node.querySelector('[data-uname]')?.getAttribute('data-uname')
    if (!replyUname) {
        return { status: 'invalid', reason: 'missing_reply_uname' }
    }

    return { status: 'ok', kind: 'text', msg: `@${replyUname} ${danmaku}` }
}

export interface DanmakuObserverCallbacks {
    onDanmaku: (node: HTMLElement, payload: DanmakuPayload) => void
    onInvalid: (node: HTMLElement, reason: 'missing_data' | 'missing_reply_uname') => void
    onRemoved?: (node: HTMLElement) => void
    includeExisting?: boolean
}

export function observeDanmakuList(callbacks: DanmakuObserverCallbacks): () => void {
    const dmArea = dq(BILI_SELECTORS.chatItems)
    if (!dmArea) return () => {}

    const handleAddedNode = (node: Node) => {
        if (!(node instanceof HTMLElement)) return
        const parsed = parseDanmakuNode(node)
        if (parsed.status === 'ignore') return
        if (parsed.status === 'invalid') {
            callbacks.onInvalid(node, parsed.reason)
            return
        }
        if (parsed.kind === 'emotion') {
            callbacks.onDanmaku(node, {
                kind: 'emotion',
                emoticonUnique: parsed.emoticonUnique,
                label: parsed.label,
                imageUrl: parsed.imageUrl
            })
            return
        }
        callbacks.onDanmaku(node, { kind: 'text', msg: parsed.msg })
    }

    const observer = new MutationObserver((mutationsList) => {
        for (const mutation of mutationsList) {
            mutation.addedNodes.forEach(handleAddedNode)
            if (callbacks.onRemoved) {
                mutation.removedNodes.forEach((node) => {
                    if (node instanceof HTMLElement) {
                        callbacks.onRemoved?.(node)
                    }
                })
            }
        }
    })

    observer.observe(dmArea, { childList: true, subtree: false })

    if (callbacks.includeExisting !== false) {
        Array.from(dmArea.children).forEach(handleAddedNode)
    }

    return () => observer.disconnect()
}

export function createDanmakuActionContainer(
    node: HTMLElement,
    kind: 'text' | 'emotion' = 'text'
): HTMLElement | null {
    const msgEle = node.querySelector(BILI_SELECTORS.danmakuItemRight)
    if (!msgEle) return null
    const btnContainer = document.createElement('div')
    btnContainer.style.cssText =
        kind === 'emotion'
            ? 'display: inline-flex; align-items: center; align-self: center; vertical-align: middle; flex-shrink: 0; margin-left: 4px;'
            : 'display: inline-block; vertical-align: middle;'
    msgEle.after(btnContainer)
    return btnContainer
}

export interface DanmakuMenuTheme {
    textColor: string
    textHoverColor: string
    itemHoverBg: string
    darkTextColor: string
    darkTextHoverColor: string
    darkItemHoverBg: string
}

export interface DanmakuMenuActions {
    onRepeat: (msg: string) => void
    onCopy: (msg: string) => void
    theme: DanmakuMenuTheme
}

export interface DanmakuMenuController {
    show: (msg: string) => void
    dispose: () => void
}

const DANMAKU_MENU_STYLE_ID = 'blspam-danmaku-menu-style'

const ensureDanmakuMenuStyles = (theme: DanmakuMenuTheme) => {
    if (document.getElementById(DANMAKU_MENU_STYLE_ID)) return
    const style = document.createElement('style')
    style.id = DANMAKU_MENU_STYLE_ID
    style.textContent = `
.danmaku-menu .none-select .blspam-dm-menu-item {
    cursor: pointer;
    padding: 10px;
    background-color: transparent;
}
.danmaku-menu .none-select .blspam-dm-menu-item:hover {
    background-color: ${theme.itemHoverBg};
}
.danmaku-menu .none-select .blspam-dm-menu-item .blspam-dm-menu-link {
    display: inline;
    cursor: pointer;
    color: ${theme.textColor};
    text-decoration: none;
}
.danmaku-menu .none-select .blspam-dm-menu-item .blspam-dm-menu-link:hover {
    color: ${theme.textHoverColor};
}
html[lab-style*="dark"] .danmaku-menu .none-select .blspam-dm-menu-item:hover {
    background-color: ${theme.darkItemHoverBg};
}
html[lab-style*="dark"] .danmaku-menu .none-select .blspam-dm-menu-item .blspam-dm-menu-link {
    color: ${theme.darkTextColor};
}
html[lab-style*="dark"] .danmaku-menu .none-select .blspam-dm-menu-item .blspam-dm-menu-link:hover {
    color: ${theme.darkTextHoverColor};
}
`
    document.head.appendChild(style)
}

export function createDanmakuMenuController(actions: DanmakuMenuActions): DanmakuMenuController {
    let currentMsg = ''
    let observedMenu: HTMLElement | null = null
    let menuObserver: MutationObserver | null = null

    const removeMenuItems = (menu: HTMLElement) => {
        menu.querySelectorAll('.dm-repeat, .danmaku-copy').forEach((element) => {
            element.remove()
        })
    }

    const ensureMenuItem = (
        container: Element,
        className: string,
        label: string,
        onClick: () => void
    ) => {
        if (container.querySelector(`.${className}`)) return
        const item = document.createElement('div')
        item.classList.add('blspam-dm-menu-item', className)
        item.addEventListener('click', onClick)

        const link = document.createElement('a')
        link.classList.add('blspam-dm-menu-link')
        link.innerText = label
        item.appendChild(link)
        container.appendChild(item)
    }

    const ensureObserver = (menu: HTMLElement) => {
        if (menuObserver && observedMenu === menu) return
        menuObserver?.disconnect()
        observedMenu = menu
        menuObserver = new MutationObserver((mutationsList) => {
            for (const mutation of mutationsList) {
                if (mutation.attributeName === 'style' && menu.style.display === 'none') {
                    removeMenuItems(menu)
                    menuObserver?.disconnect()
                    menuObserver = null
                    observedMenu = null
                    break
                }
            }
        })
        menuObserver.observe(menu, { attributes: true, attributeFilter: ['style'] })
    }

    return {
        show: (msg: string) => {
            currentMsg = msg
            const rawMenu = dq(BILI_SELECTORS.danmakuMenu)
            if (!(rawMenu instanceof HTMLElement)) return

            ensureDanmakuMenuStyles(actions.theme)
            rawMenu.querySelectorAll(BILI_SELECTORS.danmakuMenuContainer).forEach((container) => {
                ensureMenuItem(container, 'dm-repeat', '弹幕+1', () => actions.onRepeat(currentMsg))
                ensureMenuItem(container, 'danmaku-copy', '弹幕复制', () =>
                    actions.onCopy(currentMsg)
                )
            })
            ensureObserver(rawMenu)
        },
        dispose: () => {
            menuObserver?.disconnect()
            menuObserver = null
            if (observedMenu) {
                removeMenuItems(observedMenu)
                observedMenu = null
            }
        }
    }
}

export function mountControlPanelButtonSlot(
    onReady: (eleContent: Element) => void,
    onError: (error: unknown) => void,
    onInit?: () => void
): () => void {
    let disposed = false
    let observer: MutationObserver | null = null

    const startPolling = () => {
        pollingQuery(document, BILI_SELECTORS.controlPanelIconPart, 300, 1200, true)
            .then((eleContent) => {
                if (!disposed) onReady(eleContent)
            })
            .catch((error) => {
                if (!disposed) onError(error)
            })
    }

    const tryInit = () => {
        if (!dq(BILI_SELECTORS.controlPanel)) return false
        startPolling()
        onInit?.()
        return true
    }

    if (!tryInit()) {
        observer = new MutationObserver(() => {
            if (tryInit()) {
                observer?.disconnect()
                observer = null
            }
        })
        observer.observe(document.body, { childList: true, subtree: true })
    }

    return () => {
        disposed = true
        observer?.disconnect()
        observer = null
    }
}

const QUICK_SEND_SLOT_ID = 'blspam-quick-send-slot'
const QUICK_SEND_STYLE_ID = 'blspam-quick-send-host-style'
const QUICK_SEND_HISTORY_HOST_CLASS = 'blspam-quick-send-history-host'
const QUICK_SEND_HISTORY_EXPANDED_CLASS = 'blspam-quick-send-history-expanded'

const ensureQuickSendHostStyles = () => {
    if (document.getElementById(QUICK_SEND_STYLE_ID)) return
    const style = document.createElement('style')
    style.id = QUICK_SEND_STYLE_ID
    style.textContent = `
.chat-history-panel.${QUICK_SEND_HISTORY_HOST_CLASS} {
    position: relative;
    isolation: isolate;
}
.chat-history-panel.${QUICK_SEND_HISTORY_EXPANDED_CLASS} #chat-history-list {
    padding-bottom: 38px !important;
}
.chat-history-panel.${QUICK_SEND_HISTORY_EXPANDED_CLASS} #brush-prompt,
.chat-history-panel.${QUICK_SEND_HISTORY_EXPANDED_CLASS} .brush-prompt,
.chat-history-panel.${QUICK_SEND_HISTORY_EXPANDED_CLASS} #welcome-area-bottom-vm {
    bottom: 36px !important;
}
#${QUICK_SEND_SLOT_ID} {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 50;
    pointer-events: none;
    box-sizing: border-box;
}
#${QUICK_SEND_SLOT_ID}:empty {
    display: none;
}
`
    document.head.appendChild(style)
}

export function setQuickSendBarHostActive(
    slot: HTMLElement | null,
    active: boolean,
    expanded: boolean = active
): void {
    const historyPanel = slot?.parentElement ?? dq(BILI_SELECTORS.chatHistoryPanel)

    if (slot) {
        slot.style.display = active ? '' : 'none'
    }
    if (
        historyPanel instanceof HTMLElement &&
        historyPanel.classList.contains('chat-history-panel')
    ) {
        historyPanel.classList.toggle(QUICK_SEND_HISTORY_HOST_CLASS, active)
        historyPanel.classList.toggle(QUICK_SEND_HISTORY_EXPANDED_CLASS, active && expanded)
    }
}

export function mountQuickSendBarSlot(onReady: (slot: HTMLElement | null) => void): () => void {
    let disposed = false
    let bodyObserver: MutationObserver | null = null
    let hostObserver: MutationObserver | null = null
    let observedHost: HTMLElement | null = null
    let observedParent: HTMLElement | null = null
    let pollingStarted = false
    let mountedSlot: HTMLElement | null = null

    const watchHost = (host: HTMLElement) => {
        if (disposed) return
        const parent = host.parentElement
        if (hostObserver && observedHost === host && observedParent === parent) return

        if (!hostObserver) {
            hostObserver = new MutationObserver(() => {
                if (disposed) return
                const latestHost = dq(BILI_SELECTORS.chatHistoryPanel)
                if (
                    latestHost instanceof HTMLElement &&
                    (!mountedSlot ||
                        !mountedSlot.isConnected ||
                        mountedSlot.parentElement !== latestHost)
                ) {
                    attachToHost(latestHost)
                }
            })
        } else {
            hostObserver.disconnect()
        }

        hostObserver.observe(host, { childList: true, subtree: false })
        if (parent) {
            hostObserver.observe(parent, { childList: true, subtree: false })
        }
        observedHost = host
        observedParent = parent
    }

    const attachToHost = (host: HTMLElement) => {
        if (disposed) return
        ensureQuickSendHostStyles()
        watchHost(host)

        const existing = host.querySelector(`:scope > #${QUICK_SEND_SLOT_ID}`)
        if (existing instanceof HTMLElement) {
            mountedSlot = existing
            onReady(existing)
            return
        }

        if (mountedSlot && mountedSlot.parentElement !== host) {
            mountedSlot.remove()
        }

        const slot = document.createElement('div')
        slot.id = QUICK_SEND_SLOT_ID
        slot.style.display = 'none'
        host.appendChild(slot)
        mountedSlot = slot
        onReady(slot)
    }

    const startPolling = () => {
        if (pollingStarted || disposed) return
        pollingStarted = true

        const immediateHost = dq(BILI_SELECTORS.chatHistoryPanel)
        if (immediateHost instanceof HTMLElement) {
            attachToHost(immediateHost)
            return
        }

        pollingQuery(document, BILI_SELECTORS.chatHistoryPanel, 300, 1200, true)
            .then((el) => {
                if (disposed || !(el instanceof HTMLElement)) return
                attachToHost(el)
            })
            .catch(() => {})
    }

    if (!dq(BILI_SELECTORS.chatHistoryPanel)) {
        bodyObserver = new MutationObserver(() => {
            if (dq(BILI_SELECTORS.chatHistoryPanel)) {
                bodyObserver?.disconnect()
                bodyObserver = null
                startPolling()
            }
        })
        bodyObserver.observe(document.body, { childList: true, subtree: true })
    } else {
        startPolling()
    }

    return () => {
        disposed = true
        bodyObserver?.disconnect()
        bodyObserver = null
        hostObserver?.disconnect()
        hostObserver = null
        observedHost = null
        observedParent = null
        setQuickSendBarHostActive(mountedSlot, false)
        if (mountedSlot) {
            mountedSlot.remove()
            mountedSlot = null
        }
        onReady(null)
    }
}
