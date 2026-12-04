import type { RouteRecordRaw } from 'vue-router'
import PlaceholderPane from '@/components/PlaceholderPane.vue'

/**
 * Definisi rute dipisah dari pembuatan router agar dapat diuji tanpa DOM.
 * Komponen PlaceholderPane diganti dengan view sebenarnya pada fase terkait.
 */
export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/spot/cepat' },
  {
    path: '/spot',
    component: () => import('@/views/SpotView.vue'),
    redirect: '/spot/cepat',
    children: [
      {
        path: 'cepat',
        name: 'spot-cepat',
        component: () => import('@/views/SpotCepatView.vue'),
        meta: { title: 'Spot Cepat', phase: 'Fase 2', profileScope: 'spot' },
      },
      {
        path: 'analisis',
        name: 'spot-analisis',
        component: PlaceholderPane,
        meta: { title: 'Spot Analisis', phase: 'Fase 6', profileScope: 'spot' },
      },
      {
        path: 'average',
        name: 'spot-average',
        component: PlaceholderPane,
        meta: { title: 'Average Posisi', phase: 'Fase 5', profileScope: 'spot' },
      },
    ],
  },
  {
    path: '/futures',
    name: 'futures',
    component: () => import('@/views/FuturesView.vue'),
    meta: { title: 'Futures', phase: 'Fase 3', profileScope: 'crypto' },
  },
  {
    path: '/spread',
    name: 'spread',
    component: () => import('@/views/SpreadView.vue'),
    meta: { title: 'Spread (Crypto)', phase: 'Fase 4', profileScope: 'crypto' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/SettingsView.vue'),
    meta: { title: 'Pengaturan', phase: 'Fase 1B' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/spot/cepat' },
]