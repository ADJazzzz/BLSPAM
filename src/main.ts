import { createApp } from 'vue'
import { createPinia } from 'pinia'
import naive from 'naive-ui'
import { unsafeWindow } from '$'
import { dce } from './utils/dom'
import App from './App.vue'
import { useModuleStore } from './stores/useModuleStore'
import { loadModules } from './modules/loader'

const pinia = createPinia()

unsafeWindow.onload = () => {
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
