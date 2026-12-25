import type { ViewMode } from '../types';
import type { ShortcutCommand } from './engine';

/** App 이 그릴 때마다 새로 넘기는 기능. 명령은 단추가 하던 일을 그대로 부른다 (새 기능을 만들지 않는다) */
export interface KeyActions {
  ready: boolean;
  mode: ViewMode;
  /** 서재 · 아이디어 노트가 본문을 덮고 있을 때 */
  covered: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  /** 절을 하나 골랐고 관주를 쓸 수 있을 때 */
  canLink: boolean;
  home: () => void;
  /** Jude Studio 홈 (세 앱을 여는 첫 화면) */
  studio: () => void;
  search: () => void;
  save: () => void;
  print: () => void;
  newStudy: () => void;
  prev: () => void;
  next: () => void;
  setMode: (m: ViewMode) => void;
  library: () => void;
  ideas: () => void;
  link: () => void;
  settings: () => void;
  help: () => void;
  palette: () => void;
}

const q = (sel: string) => () => document.querySelector(sel);
/** 편집기(TipTap)가 쓰는 서식 키 — 사용자 지정에서도 고를 수 없게 한다 */
export const EDITOR_KEYS = ['Ctrl+B', 'Ctrl+I', 'Ctrl+U', 'Ctrl+E', 'Ctrl+K', 'Ctrl+,', 'Ctrl+.', 'Ctrl+Shift+7', 'Ctrl+Shift+8', 'Ctrl+Shift+9', 'Ctrl+Shift+B', 'Ctrl+Shift+H', 'Ctrl+Shift+L', 'Ctrl+Shift+E', 'Ctrl+Shift+R', 'Ctrl+Shift+J', 'Ctrl+Shift+S'];

export function buildCommands(at: () => KeyActions): ShortcutCommand[] {
  const page = () => at().ready && !at().covered;
  const mode = (m: ViewMode, n: number, label: string, keywords: string[]): ShortcutCommand => ({
    commandId: `biblenote.mode.${m}`, label, description: '보기 모드 바꾸기', shortcut: `Alt+${n}`, scope: 'app', context: '모든 화면',
    enabled: () => at().ready, handler: () => at().setMode(m), targetElement: q(`[data-mode="${m}"]`), showKeyHint: true, editableContext: true, keywords,
  });
  return [
    { commandId: 'common.palette', label: '명령 팔레트', description: '기능 이름으로 찾아 실행', shortcut: 'Ctrl+/', scope: 'common', context: '모든 화면', handler: () => at().palette(), showKeyHint: false, editableContext: true, palette: false },
    { commandId: 'common.search', label: '성구 검색', description: '낱말, 문장, 주소로 성경 전체 찾기', shortcut: 'Ctrl+K', scope: 'common', context: '모든 화면', enabled: () => at().ready, handler: () => at().search(), targetElement: q('.tb-title'), showKeyHint: true, editableContext: true, native: true, keywords: ['찾기', '성경 검색', '본문 이동', '구절'] },
    { commandId: 'common.save', label: '지금 저장', description: '입력한 내용을 이 기기에 바로 저장', shortcut: 'Ctrl+S', scope: 'common', context: '모든 화면', enabled: () => at().ready, handler: () => at().save(), targetElement: q('[data-testid="save-status"]'), showKeyHint: true, editableContext: true, allowInModal: true, keywords: ['즉시 저장', '보관'] },
    { commandId: 'common.print', label: '출력', description: '인쇄와 PDF 미리보기', shortcut: 'Ctrl+P', scope: 'common', context: '모든 화면', enabled: page, handler: () => at().print(), targetElement: q('.tb-tools [aria-label="출력"]'), showKeyHint: true, editableContext: true, keywords: ['인쇄', 'PDF', '프린트', '미리보기'] },
    { commandId: 'common.home', label: '홈', description: '마지막으로 읽던 장의 성경 읽기로', shortcut: 'Alt+H', scope: 'common', context: '모든 화면', enabled: () => at().ready, handler: () => at().home(), targetElement: q('.tb-brand'), showKeyHint: true, editableContext: true, keywords: ['처음', '성경 읽기'] },
    { commandId: 'common.studio', label: 'Jude Studio 홈', description: '세 앱을 여는 첫 화면으로', shortcut: '', scope: 'common', context: '모든 화면', enabled: () => at().ready, handler: () => at().studio(), showKeyHint: false, keywords: ['통합 홈', '다른 앱', 'DeepReading', 'Paper Atelier'] },
    { commandId: 'common.new', label: '새 연구 노트', description: '지금 장에 연구 노트 만들기 (고른 절이 있으면 그 절에 연결)', shortcut: 'Alt+N', scope: 'common', context: '본문 화면', enabled: () => page() && at().mode !== 'sermon', handler: () => at().newStudy(), targetElement: q('.rx-new'), showKeyHint: true, editableContext: false, keywords: ['노트 작성', '추가', '기록'] },
    { commandId: 'common.help', label: '단축키 도움말', description: '전체 단축키 보기와 바꾸기', shortcut: '?', scope: 'common', context: '입력 중이 아닐 때', handler: () => at().help(), targetElement: q('.help-btn'), showKeyHint: true, editableContext: false, fixed: true, keywords: ['키보드', '설정'] },
    { commandId: 'common.close', label: '맨 위 창 닫기', description: '', shortcut: 'Esc', scope: 'common', context: '창이 열렸을 때', handler: () => {}, native: true, palette: false },
    { commandId: 'biblenote.chapter.prev', label: '이전 장', description: '앞 장으로 이동', shortcut: '←', scope: 'app', context: '본문 화면', enabled: () => page() && at().hasPrev, handler: () => at().prev(), targetElement: q('.tb-nav [aria-label="이전 장"]'), showKeyHint: true, native: true, keywords: ['앞', '이동'] },
    { commandId: 'biblenote.chapter.next', label: '다음 장', description: '뒷 장으로 이동', shortcut: '→', scope: 'app', context: '본문 화면', enabled: () => page() && at().hasNext, handler: () => at().next(), targetElement: q('.tb-nav [aria-label="다음 장"]'), showKeyHint: true, native: true, keywords: ['뒤', '이동'] },
    mode('read', 1, '성경 읽기', ['읽기 모드']),
    mode('study', 2, '연구 모드', ['연구 노트']),
    mode('annotate', 3, '주석 모드', ['주석']),
    mode('sermon', 4, '설교 준비', ['설교']),
    { commandId: 'biblenote.library', label: '연구 서재', description: '서재 자료 열기', shortcut: 'Alt+L', scope: 'app', context: '모든 화면', enabled: () => at().ready, handler: () => at().library(), targetElement: q('.tb-tools [aria-label="연구 서재"]'), showKeyHint: true, editableContext: true, keywords: ['자료', '책'] },
    { commandId: 'biblenote.ideas', label: '아이디어 노트', description: '본문에 묶이지 않는 자유 노트', shortcut: 'Alt+I', scope: 'app', context: '모든 화면', enabled: () => at().ready, handler: () => at().ideas(), targetElement: q('[data-ideas-btn]'), showKeyHint: true, editableContext: true, keywords: ['묵상', '생각', '메모'] },
    { commandId: 'biblenote.link', label: '관련 구절 연결', description: '고른 절의 관주 열기', shortcut: '', scope: 'app', context: '절을 하나 골랐을 때', enabled: () => page() && at().canLink, handler: () => at().link(), showKeyHint: false, keywords: ['관주', '연결'] },
    { commandId: 'biblenote.settings', label: '설정', description: '읽기, 표시, 백업, 단축키', shortcut: '', scope: 'app', context: '모든 화면', enabled: () => at().ready, handler: () => at().settings(), showKeyHint: false, keywords: ['백업', '복원', '테마', '글자 크기'] },
  ];
}
