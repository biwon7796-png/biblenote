/**
 * 연구 노트용 글꼴 (모두 SIL Open Font License 1.1, 자체 호스팅 — 외부 CDN 없음).
 *  - 히브리어·헬라어: 수십 KB 라 편집기와 함께 바로 불러오고, 서비스 워커가 처음부터 오프라인 저장한다.
 *  - 한글 글꼴(프리텐다드·본고딕·나눔명조·나눔손글씨): 노트에서 그 글꼴을 실제로 쓸 때만 @font-face 를 불러온다.
 *    글꼴 파일도 화면에 나타난 글자의 묶음(서브셋)만 받으며, 받은 묶음은 오프라인용으로 저장된다(vite.config.ts).
 */
import '@fontsource/noto-serif-hebrew/hebrew-400.css';
import '@fontsource/noto-serif-hebrew/hebrew-700.css';
import '@fontsource/gentium-book-plus/greek-400.css';
import '@fontsource/gentium-book-plus/greek-ext-400.css';
import '@fontsource/gentium-book-plus/greek-700.css';
import '@fontsource/gentium-book-plus/greek-ext-700.css';
import '@fontsource/gentium-book-plus/greek-400-italic.css';
import '@fontsource/gentium-book-plus/greek-ext-400-italic.css';

const LAZY: Record<string, () => Promise<unknown>> = {
  pretendard: () => import('pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'),
  'noto-sans': () => import('@fontsource-variable/noto-sans-kr/index.css'),
  'nanum-myeongjo': () => Promise.all([import('@fontsource/nanum-myeongjo/400.css'), import('@fontsource/nanum-myeongjo/700.css')]),
  'nanum-pen': () => import('@fontsource/nanum-pen-script/400.css'),
};
const loaded = new Set<string>();

/** 글꼴 키들의 @font-face 를 (한 번만) 불러온다 */
export function loadFonts(keys: Iterable<string>) {
  for (const k of keys) {
    if (loaded.has(k) || !LAZY[k]) continue;
    loaded.add(k);
    void LAZY[k]().catch(() => loaded.delete(k));
  }
}
/** 저장된 서식 HTML 에서 쓰인 글꼴 키를 찾아 불러온다 */
export function loadFontsIn(html: string | undefined) {
  if (!html || !html.includes('data-font')) return;
  loadFonts([...html.matchAll(/data-font="([a-z-]+)"/g)].map((m) => m[1]));
}
