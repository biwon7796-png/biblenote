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
      includeAssets: ['icons/*.png'],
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
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 앱 셸, 성경 본문 JSON, 한글 폰트(woff2)까지 모두 미리 캐시 → 완전 오프라인 동작
        // mjs: PDF 열람기 작업자(pdf.js worker) — 이 기기에 보관한 PDF 를 오프라인에서도 열기 위해
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,json,woff2}'],
        // 연구 노트용 한글 글꼴(프리텐다드·본고딕·나눔명조·나눔손글씨)은 수 MB 라 미리 받지 않고,
        // 처음 쓸 때 받은 글자 묶음만 아래 runtimeCaching 으로 오프라인 저장한다.
        // (히브리어·헬라어 글꼴은 수십 KB 라 위 globPatterns 로 미리 저장)
        globIgnores: ['**/PretendardVariable*', '**/noto-sans-kr-*', '**/nanum-myeongjo-*', '**/nanum-pen-script-*'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/assets\/(PretendardVariable|noto-sans-kr-|nanum-myeongjo-|nanum-pen-script-)[^/]*\.woff2$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'biblenote-note-fonts',
              expiration: { maxEntries: 600 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
});
