// 붙여넣기 진단 페이지 빌드 (앱 번들과 별개 · 실제 스마트폰 확인용)
//   npx vite build --config tests/paste-lab/vite.config.ts --outDir <폴더>
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';

const sha = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'unknown'; } })();

export default defineConfig({
  root: __dirname,
  base: './',
  define: { __APP_VERSION__: JSON.stringify('lab'), __LAB_SHA__: JSON.stringify(sha) },
  plugins: [react()],
  build: { emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
