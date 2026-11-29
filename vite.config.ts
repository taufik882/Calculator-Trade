import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    // Mesin kalkulasi berupa fungsi murni, sehingga lingkungan Node sudah memadai.
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})