import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    /** Judul halaman yang ditampilkan pada placeholder. */
    title: string
    /** Fase pengerjaan tempat halaman ini dibangun. */
    phase: string
    /**
     * Jenis profil yang relevan untuk pemilih di header. "spot" mengikuti mode pasar
     * Spot (saham atau crypto), "crypto" selalu profil crypto. Kosong berarti tanpa pemilih.
     */
    profileScope?: 'spot' | 'crypto'
  }
}