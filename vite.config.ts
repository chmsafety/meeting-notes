import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// 배포 주소의 하위 경로 (예: GitHub Pages면 '/meeting-notes/'). 기본은 루트.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: '회의록 – 녹음하고 자동 정리',
        short_name: '회의록',
        description: '대면 회의를 녹음하면 받아쓰기, 화자 구분, 요약, 할 일과 결정 사항을 정리해 줍니다.',
        lang: 'ko',
        theme_color: '#f6f5f2',
        background_color: '#f6f5f2',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
