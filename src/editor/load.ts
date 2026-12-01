/**
 * 편집기 모듈(Tiptap) 지연 로딩 + 캐시.
 * 한 번 불러온 뒤에는 React.lazy 를 거치지 않고 바로 그려서, 새 노트에서 제목 → Enter → 본문 입력이 한 박자도 끊기지 않게 한다.
 */
type EditorModule = typeof import('./RichEditor');
let mod: EditorModule | null = null;
let pending: Promise<EditorModule> | null = null;
export function loadEditor(): Promise<EditorModule> {
  pending ??= import('./RichEditor').then((m) => (mod = m));
  return pending;
}
export const loadedEditor = () => mod;
