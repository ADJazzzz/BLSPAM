import { createApp } from 'vue'
import { createPinia } from 'pinia'
import naive from 'naive-ui'
import { installBiliDanmakuWsHook } from './adapters/biliDanmakuWs'
import { dce } from './utils/dom'
import App from './App.vue'
import { useModuleStore } from './stores/useModuleStore'
import { loadModules } from './modules/loader'

installBiliDanmakuWsHook()

const pinia = createPinia()
let mounted = false

const mountApp = () => {
    if (mounted) return
    mounted = true

    const app = createApp(App)

    app.use(pinia)
    app.use(naive)

    useModuleStore(pinia)
    loadModules()

    const div = dce('div')
    div.id = 'BLSPAM'
    document.body.appendChild(div)
    app.mount(div)
}

if (document.readyState === 'complete') {
    mountApp()
} else {
    window.addEventListener('load', mountApp, { once: true })
}
