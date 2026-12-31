import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// 배포 위치에 따른 기준 경로. GitHub Pages 는 /biblenote/, 로컬 개발·미리보기는 /
// (본문 데이터·manifest·서비스 워커 경로가 모두 이 값을 따른다)
const base = process.env.BASE_PATH ?? '/';

/**
 * Mermaid(다이어그램 그리기) 묶음은 수 MB 라 앱 설치 때 미리 받지 않는다 → assets/mmd/ 에 따로 두고,
 * 처음 다이어그램을 그릴 때 받은 묶음만 아래 runtimeCaching 으로 기기에 저장해 그 뒤로는 오프라인에서도 쓴다.
 * (앱 자신의 코드가 섞인 묶음은 여기에 넣지 않는다)
 */
const MERMAID_DEPS = /[\\/]node_modules[\\/](mermaid|@mermaid-js|cytoscape[\w-]*|elkjs|katex|dagre-d3-es|khroma|roughjs|langium|chevrotain|@chevrotain|vscode-[\w-]+|d3[\w-]*|lodash-es|dayjs|stylis|@iconify|@upsetjs|@braintree|dompurify|layout-base|cose-base|delaunator|robust-predicates|internmap|hachure-fill|path-data-parser|points-on-[\w-]+|ts-dedent|uuid|marked|commander|es-toolkit)[\\/]/;
const isMermaidChunk = (ids: string[]) => ids.length > 0 && ids.every((id) => MERMAID_DEPS.test(id) || /^\0/.test(id)) && ids.some((id) => /[\\/]node_modules[\\/](mermaid|@mermaid-js|cytoscape|elkjs|katex|dagre-d3-es|langium|d3-)/.test(id));

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  build: {
    rollupOptions: {
      output: {
        chunkFileNames: (c) => (isMermaidChunk(c.moduleIds) ? 'assets/mmd/[name]-[hash].js' : 'assets/[name]-[hash].js'),
      },
    },
  },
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
        // 화면 글꼴(프리텐다드, 3MB)은 메뉴·패널에 늘 쓰므로 미리 저장한다.
        // 연구 노트용 한글 글꼴(본고딕·나눔명조·나눔손글씨)은 수 MB 라 미리 받지 않고,
        // 처음 쓸 때 받은 글자 묶음만 아래 runtimeCaching 으로 오프라인 저장한다.
        // (히브리어·헬라어 글꼴은 수십 KB 라 위 globPatterns 로 미리 저장)
        // 원어 본문(public/original, 약 19MB)은 미리 받지 않고, 내보내기 · 원어 탐구 · 원어 보기에서 처음 읽은 책만 아래 runtimeCaching 으로 저장한다
        // 출력 디자인의 제목 서체(editorial-engine, 약 2.5MB)는 오프라인 화면·출력이 같도록 미리 저장한다
        globIgnores: ['**/original/**', '**/assets/noto-sans-kr-*', '**/nanum-myeongjo-*', '**/nanum-pen-script-*', '**/assets/mmd/**', '**/assets/KaTeX_*'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/original\/[^/]+(\/[^/]+)?\.json$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'biblenote-original', expiration: { maxEntries: 80 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // Mermaid 묶음 — 처음 쓸 때 받은 것만 저장 (파일 이름에 내용 해시가 있어 바뀌면 새로 받는다)
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/mmd\/[^/]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'biblenote-mermaid',
              expiration: { maxEntries: 200 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/assets\/(noto-sans-kr-|nanum-myeongjo-|nanum-pen-script-)[^/]*\.woff2$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'biblenote-note-fonts',
              // 글꼴은 요청 방식(Origin)과 무관하게 같은 파일이다 — 서버가 Vary: Origin 을 보내도 저장본을 찾게 한다
              matchOptions: { ignoreVary: true },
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
