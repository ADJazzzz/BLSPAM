const graphemeSegmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })

const TEXT_EMOTION_REGEX = /\[[^[\]\r\n]+\]/g

const BREAK_AFTER_PUNCTUATION = new Set([
    '。',
    '！',
    '？',
    '，',
    '、',
    '；',
    '：',
    '…',
    '—',
    '～',
    '”',
    '’',
    '）',
    '】',
    '》',
    '」',
    '』',
    '〕',
    '〉',
    '!',
    '?',
    ';',
    '~',
    ')',
    '}',
    ']'
])

const CONTEXT_BREAK_AFTER_PUNCTUATION = new Set(['.', ',', ':'])

const OPENING_PUNCTUATION = new Set([
    '（',
    '【',
    '《',
    '「',
    '『',
    '〔',
    '〈',
    '“',
    '‘',
    '(',
    '{',
    '['
])

const NO_START_PUNCTUATION = new Set([
    ...BREAK_AFTER_PUNCTUATION,
    ...CONTEXT_BREAK_AFTER_PUNCTUATION
])

interface DanmakuToken {
    text: string
    length: number
    isEmotion: boolean
    isWhitespace: boolean
}

interface BreakPoint {
    chunkEnd: number
    nextStart: number
}

const isEmojiGrapheme = (grapheme: string): boolean => {
    return /\p{Extended_Pictographic}/u.test(grapheme)
}

const getSegmentLength = (segment: string): number => {
    return isEmojiGrapheme(segment) ? 2 : 1
}

const getTextLength = (text: string): number => {
    let total = 0
    for (const { segment } of graphemeSegmenter.segment(text)) {
        total += getSegmentLength(segment)
    }
    return total
}

const pushGraphemeTokens = (text: string, tokens: DanmakuToken[]): void => {
    for (const { segment } of graphemeSegmenter.segment(text)) {
        tokens.push({
            text: segment,
            length: getSegmentLength(segment),
            isEmotion: false,
            isWhitespace: /^\s+$/.test(segment)
        })
    }
}

const tokenizeDanmaku = (msg: string, maxLength: number): DanmakuToken[] => {
    const tokens: DanmakuToken[] = []
    let lastIndex = 0

    for (const match of msg.matchAll(TEXT_EMOTION_REGEX)) {
        const matchIndex = match.index
        if (matchIndex > lastIndex) {
            pushGraphemeTokens(msg.slice(lastIndex, matchIndex), tokens)
        }

        const emotionText = match[0]
        const hasNonWhitespaceContent = emotionText.slice(1, -1).trim().length > 0
        const emotionLength = hasNonWhitespaceContent ? getTextLength(emotionText) : Infinity

        if (emotionLength <= maxLength) {
            tokens.push({
                text: emotionText,
                length: emotionLength,
                isEmotion: true,
                isWhitespace: false
            })
        } else {
            pushGraphemeTokens(emotionText, tokens)
        }

        lastIndex = matchIndex + emotionText.length
    }

    if (lastIndex < msg.length) {
        pushGraphemeTokens(msg.slice(lastIndex), tokens)
    }

    return tokens
}

const isAsciiDigit = (token: DanmakuToken | undefined): boolean => {
    return !!token && !token.isEmotion && /^[0-9]$/.test(token.text)
}

const isAsciiAlphaNum = (token: DanmakuToken | undefined): boolean => {
    return !!token && !token.isEmotion && /^[A-Za-z0-9]$/.test(token.text)
}

const isBreakAfterPunctuation = (tokens: DanmakuToken[], idx: number): boolean => {
    const token = tokens[idx]
    if (token.isEmotion) return false
    if (BREAK_AFTER_PUNCTUATION.has(token.text)) return true
    if (token.text === '.') {
        return tokens[idx - 1]?.text === '.' || !isAsciiAlphaNum(tokens[idx + 1])
    }
    if (token.text === ',') {
        return !(isAsciiDigit(tokens[idx - 1]) && isAsciiDigit(tokens[idx + 1]))
    }
    if (token.text === ':') {
        const next = tokens[idx + 1]
        return !isAsciiAlphaNum(next) && next?.text !== '/'
    }
    return false
}

const isNoStartToken = (token: DanmakuToken): boolean => {
    return !token.isEmotion && NO_START_PUNCTUATION.has(token.text)
}

const isOpeningToken = (token: DanmakuToken): boolean => {
    return !token.isEmotion && OPENING_PUNCTUATION.has(token.text)
}

const getBreakPointAt = (
    tokens: DanmakuToken[],
    start: number,
    index: number
): BreakPoint | null => {
    if (index <= start || index >= tokens.length) return null

    const prev = tokens[index - 1]
    const next = tokens[index]

    if (next.isWhitespace) {
        let wsStart = index
        while (wsStart > start && tokens[wsStart - 1].isWhitespace) {
            wsStart--
        }
        if (wsStart === start) return null
        let wsEnd = index + 1
        while (wsEnd < tokens.length && tokens[wsEnd].isWhitespace) {
            wsEnd++
        }
        return { chunkEnd: wsStart, nextStart: wsEnd }
    }

    if (prev.isWhitespace) {
        let wsStart = index - 1
        while (wsStart > start && tokens[wsStart - 1].isWhitespace) {
            wsStart--
        }
        if (wsStart === start) return null
        return { chunkEnd: wsStart, nextStart: index }
    }

    if (isBreakAfterPunctuation(tokens, index - 1) && !isNoStartToken(next)) {
        return { chunkEnd: index, nextStart: index }
    }

    if (isOpeningToken(next) && !isOpeningToken(prev)) {
        return { chunkEnd: index, nextStart: index }
    }

    return null
}

const findLimit = (prefixLen: number[], start: number, maxLength: number): number => {
    const tokenCount = prefixLen.length - 1
    if (start >= tokenCount) return tokenCount

    const startLen = prefixLen[start]
    let end = start
    while (end < tokenCount && prefixLen[end + 1] - startLen <= maxLength) {
        end++
    }
    return Math.max(end, start + 1)
}

const findRightmostBreakPoint = (
    tokens: DanmakuToken[],
    start: number,
    limit: number
): BreakPoint | null => {
    for (let i = limit - 1; i > start; i--) {
        const bp = getBreakPointAt(tokens, start, i)
        if (bp) return bp
        if (tokens[i].isWhitespace || tokens[i - 1].isWhitespace) {
            return null
        }
    }
    return null
}

const hasCleanBreakInRange = (
    tokens: DanmakuToken[],
    nextStart: number,
    limit: number,
    nextLimit: number
): boolean => {
    for (let j = limit + 1; j <= nextLimit; j++) {
        if (getBreakPointAt(tokens, nextStart, j)) {
            return true
        }
    }
    return false
}

const joinTokens = (tokens: DanmakuToken[], start: number, end: number): string => {
    let text = ''
    for (let i = start; i < end; i++) {
        text += tokens[i].text
    }
    return text
}

export interface TextMsgConfig {
    msgByRoom: Record<string, string>
}

export const getRoomTextMsg = (
    config: TextMsgConfig,
    roomId: number | string | null | undefined
): string => {
    if (roomId === null || roomId === undefined) return ''
    return config.msgByRoom[String(roomId)] ?? ''
}

export const setRoomTextMsg = (
    config: TextMsgConfig,
    roomId: number | string | null | undefined,
    msg: string
): void => {
    if (roomId === null || roomId === undefined) return
    config.msgByRoom[String(roomId)] = msg
}

export const clampTextInterval = (textInterval: number, maxLength?: number | null): number => {
    const normalized = Number.isFinite(textInterval) ? Math.floor(textInterval) : 1
    const base = Math.max(1, normalized)
    if (typeof maxLength === 'number' && Number.isFinite(maxLength) && maxLength >= 1) {
        return Math.min(base, Math.floor(maxLength))
    }
    return base
}

export const getDanmakuLength = (str: string): number => {
    let count = 0
    for (const { segment } of graphemeSegmenter.segment(str)) {
        if (segment === '\n') continue
        count += getSegmentLength(segment)
    }
    return count
}

export const sliceDanmaku = (msg: string, maxLength: number): string[] => {
    if (msg.length === 0) return []
    if (!Number.isFinite(maxLength) || maxLength <= 0) return [msg]

    const tokens = tokenizeDanmaku(msg, maxLength)
    if (tokens.length === 0) return []

    const prefixLen = new Array<number>(tokens.length + 1)
    prefixLen[0] = 0
    for (let i = 0; i < tokens.length; i++) {
        prefixLen[i + 1] = prefixLen[i] + tokens[i].length
    }

    if (prefixLen[tokens.length] <= maxLength) return [msg]

    const result: string[] = []
    const minBreakLen = Math.ceil(maxLength / 2)
    let start = 0

    while (start < tokens.length) {
        const limit = findLimit(prefixLen, start, maxLength)
        if (limit === tokens.length) {
            result.push(joinTokens(tokens, start, limit))
            break
        }

        const boundaryBreak = getBreakPointAt(tokens, start, limit)
        if (boundaryBreak) {
            result.push(joinTokens(tokens, start, boundaryBreak.chunkEnd))
            start = boundaryBreak.nextStart
            continue
        }

        const candidate = findRightmostBreakPoint(tokens, start, limit)
        if (candidate) {
            const nextLimit = findLimit(prefixLen, candidate.nextStart, maxLength)
            const chunkLen = prefixLen[candidate.chunkEnd] - prefixLen[start]
            const makesForwardProgress = nextLimit > limit
            const isAccepted =
                makesForwardProgress &&
                (chunkLen >= minBreakLen ||
                    nextLimit === tokens.length ||
                    hasCleanBreakInRange(tokens, candidate.nextStart, limit, nextLimit))

            if (isAccepted) {
                result.push(joinTokens(tokens, start, candidate.chunkEnd))
                start = candidate.nextStart
                continue
            }
        }

        result.push(joinTokens(tokens, start, limit))
        start = limit
    }

    return result
}
