import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// 배포 위치에 따른 기준 경로. GitHub Pages 는 /biblenote/, 로컬 개발·미리보기는 /
// (본문 데이터·manifest·서비스 워커 경로가 모두 이 값을 따른다)
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/*.svg', 'icons/*.png'],
      manifest: {
        name: 'BibleNote 바이블노트',
        short_name: 'BibleNote',
        description: '읽을수록 완성되는 나만의 성경책 — 성경을 한 장씩 읽으며 밑줄과 필기를 쌓아 가는 개인 연구·묵상 노트',
        lang: 'ko',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#FBF8F1',
        theme_color: '#FBF8F1',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 앱 셸, 성경 본문 JSON, 한글 폰트(woff2)까지 모두 미리 캐시 → 완전 오프라인 동작
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
});
