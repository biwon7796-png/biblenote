import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/noto-serif-kr/400.css';
import '@fontsource/noto-serif-kr/600.css';
import './styles/app.css';
import './styles/print.css';
import './styles/research.css';
import './styles/themes.css';
import './styles/xrefs.css';
// 화면 글자(--ui) 프리텐다드: 글꼴 선언만 싣고, 글자 묶음은 화면에 쓰인 것만 받는다 (자체 호스팅 · 서비스 워커가 미리 저장)
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/ui-font.css';
import './styles/read-pager.css';
import App from './App';
import { installImageHydrator } from './editor/images';
import { keepUsedFonts } from './lib/offlineFonts';

if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
  document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
}

// 연구 노트 그림: 어느 화면(편집 · 주석 · 자료함 · 강단 · 인쇄)이든 img[data-img] 에 이 기기의 이미지를 채운다
installImageHydrator();
keepUsedFonts();


createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
