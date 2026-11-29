import { createRouter, createWebHashHistory } from 'vue-router'
import { routes } from './routes'

/** Mode hash dipilih agar deploy statis tidak memerlukan fallback SPA. */
export const router = createRouter({
  history: createWebHashHistory(),
  routes,
})