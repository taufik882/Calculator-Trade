import { createApp } from 'vue'
import { createPinia } from 'pinia'
import '@fontsource-variable/inter'
import './style.css'
import App from './App.vue'
import { router } from './router'
import { z } from 'zod'

// Mode tanpa JIT: zod tidak mencoba membangun fungsi lewat new Function, yang akan melanggar CSP tanpa unsafe-eval.
z.config({ jitless: true })
createApp(App).use(createPinia()).use(router).mount('#app')