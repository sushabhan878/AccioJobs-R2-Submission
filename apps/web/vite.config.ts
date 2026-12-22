import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Krikbuzz Live',
        short_name: 'Krikbuzz',
        theme_color: '#073832',
        display: 'standalone',
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/ws/],
        globPatterns: ['**/*.{html,js,css,png,woff2}'],
        maximumFileSizeToCacheInBytes: 5000000,
      },
    }),
  ],
  preview: {
    proxy: { '/api': 'http://127.0.0.1:3983', '/ws': { target: 'ws://127.0.0.1:3983', ws: true } },
  },
  server: {
    port: 5174,
    strictPort: true,
    host: 'localhost',
    fs: { allow: ['../..'] },
    proxy: { '/api': 'http://127.0.0.1:3000', '/ws': { target: 'ws://127.0.0.1:3000', ws: true } },
  },
})
