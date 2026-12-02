/**
 * 사용 안내 — 화면별 안내 단계 (정적 글, 외부 자료·네트워크 없음).
 * 대상(sel)이 화면에 없으면(좁은 화면에서 숨김 등) 말풍선을 화면 가운데에 띄운다.
 */
export interface Step {
  /** 강조할 요소 (여러 후보를 , 로 — 처음 보이는 것) */
  sel?: string;
  title: string;
  body: string;
}
export interface Tour {
  id: TourId;
  label: string;
  steps: Step[];
}
export type TourId = 'welcome' | 'read' | 'study' | 'annotate' | 'sermon' | 'library' | 'search';

export const TOURS: Tour[] = [
  {
    id: 'welcome',
    label: '처음 사용 안내',
    steps: [
      { title: 'BibleNote 에 오신 것을 환영합니다', body: '성경을 읽고, 밑줄·필기·연구 노트를 남기고, 설교를 준비하는 개인 연구 공간입니다. 모든 기록은 이 기기 안에만 저장되고 인터넷 없이도 열립니다. 한 단계씩 둘러보겠습니다 (Esc 로 언제든 닫기).' },
      { sel: '.tb-title', title: '성경 고르기 · 성구 검색', body: '책과 장을 고르는 곳입니다. 맨 위 검색칸에서 낱말·문장·성구 주소(요 3:16)로 성경 전체를 찾을 수 있습니다. 단축키 Ctrl(⌘)+K.' },
      { sel: '.mode-seg', title: '네 가지 보기', body: '성경 읽기 · 연구 모드 · 주석 모드 · 설교 준비. 같은 기록을 목적에 맞게 다르게 보여 줍니다. 모드를 바꿔도 기록은 그대로입니다.' },
      { sel: '.verse .vnum', title: '절 번호', body: '절 번호를 누르면 필기·절 전체 밑줄·연구 노트·탐구 메뉴가 열립니다. 본문 글자를 끌어 선택하면 밑줄·형광펜 도구가 나타납니다.' },
      { sel: '.ch-other', title: '다른 번역본', body: '대한성서공회 공식 성경 플랫폼을 새 창으로 열고, 지금 장의 주소를 복사해 둡니다.' },
      { sel: 'button[aria-label="연구 서재"]', title: '연구 서재', body: '주석·원어 연구·논문·설교문 같은 내 자료를 등록하고 성경 구절과 연결해 찾는 곳입니다.' },
      { sel: 'button[aria-label="사용 안내"]', title: '도움말', body: '이 단추(휴대전화에서는 설정 → 사용 안내)에서 지금 화면 안내, 기능별 안내, 자동 안내 켜기·끄기를 언제든 다시 할 수 있습니다.' },
    ],
  },
  {
    id: 'read',
    label: '성경 읽기',
    steps: [
      { sel: '.verse .vnum', title: '필기 · 절 메뉴', body: '절 번호를 누르면 그 절 아래에 필기를 쓰거나, 절 전체에 밑줄·형광펜을 칠하거나, 탐구 메뉴를 열 수 있습니다.' },
      { sel: '.ch-listen', title: '말씀 듣기', body: '장 제목 아래 ‘말씀 듣기’ 로 이 장을 음성으로 듣습니다 (기기·브라우저 음성, 순수 읽기에서도). 절 번호 메뉴의 ‘여기부터 듣기’, 글자를 고른 뒤 스피커 단추로 고른 절만 들을 수도 있습니다. 읽는 절은 옅게 표시됩니다.' },
      { sel: '.pen-btn', title: '펜', body: '밑줄·형광펜·필기 색을 고릅니다. 마지막으로 고른 색이 다음에도 그대로 쓰입니다.' },
      { sel: '.pure-toggle', title: '순수 읽기', body: '모든 표시를 잠시 숨기고 본문만 읽습니다. 기록은 지워지지 않습니다.' },
    ],
  },
  {
    id: 'study',
    label: '연구 모드',
    steps: [
      { sel: '.verse .vnum', title: '여러 절 선택', body: '절 번호를 눌러 고르고, Shift+클릭으로 범위를 한 번에 고르거나 풉니다. 절 번호를 끌어도 됩니다. 휴대전화에서는 선택 막대의 ‘범위’ 단추를 쓰세요.' },
      { sel: '.rx-list', title: '연구 노트 목록', body: '이 장에 연결된 연구가 번호와 색으로 표시됩니다. 누르면 오른쪽 편집기에서 열립니다.' },
      { title: '연구 노트 만들기', body: '절을 고른 뒤 선택 막대의 ‘+ 연구 노트’ 를 누르면 그 범위에 연결된 노트가 생깁니다. ‘탐구’ 로 성구 검색·원어·구글·AI 질문 준비도 할 수 있습니다.' },
      { sel: '.rt-btn.paint', title: '서식 복사 · 밑줄 색 · 붙여넣기', body: '붓 단추: 서식을 복사해 다른 글자에 칠합니다 (두 번 누르면 계속, Esc 로 끝). U 옆 ▾ 에서 밑줄 색을 글자색과 따로 고릅니다. 다른 문서에서 붙여넣으면 ‘원본 서식 · 서식 맞추기 · 텍스트만’ 을 고를 수 있습니다.' },
    ],
  },
  {
    id: 'annotate',
    label: '주석 모드',
    steps: [
      { sel: '.annot-filter', title: '주석 표시', body: '본문 옆 여백에 내 연구와 서재 자료를 주석처럼 보여 줍니다. 여기서 보여 줄 자료를 고릅니다.' },
      { title: '주석 카드', body: '카드를 누르면 그 연구나 자료가 열립니다. 본문과 카드의 연결은 같은 색으로 표시됩니다.' },
    ],
  },
  {
    id: 'sermon',
    label: '설교 준비',
    steps: [
      { sel: 'aside[aria-label="설교 목록"], .sm-items', title: '설교 목록', body: '설교를 만들고 고르는 곳입니다. 본문을 골라 ‘+ 이 본문으로 새 설교’ 를 눌러도 됩니다.' },
      { sel: '.sm-tabs', title: '자료함 · 개요 · 원고', body: '자료함에 성구·연구·서재 발췌를 모으고, 개요를 세운 뒤 원고를 씁니다. 자료의 출처가 함께 남습니다.' },
      { sel: '.sm-manuscript .rt-btn.paint', title: '원고 서식 복사 · 밑줄 색 · 붙여넣기', body: '붓 단추: 서식을 복사해 다른 글자에 칠합니다 (두 번 누르면 계속, Esc 로 끝). U 옆 ▾ 에서 밑줄 색을 글자색과 따로 고릅니다. 다른 문서에서 붙여넣으면 ‘원본 서식 · 서식 맞추기 · 텍스트만’ 을 고를 수 있습니다.' },
      { title: '강단 보기 · 인쇄', body: '‘강단 보기’ 는 큰 글씨로 원고를 띄웁니다. 오른쪽 위 출력 단추로 원고를 인쇄하거나 PDF 로 저장합니다.' },
    ],
  },
  {
    id: 'library',
    label: '연구 서재',
    steps: [
      { sel: '.lib-head', title: '연구 서재', body: '내 연구 자료를 모아 두는 곳입니다. 원본 파일은 원래 자리에 두고 색인·연결만 해도 됩니다.' },
      { sel: '.lib-search', title: '찾기', body: '제목·저자·태그·원어, 또는 성경 주소(창 22:3)로 자료를 찾습니다.' },
      { title: '발췌', body: '자료를 열어 문단을 고르면 출처와 함께 연구 노트나 설교 자료함으로 보낼 수 있습니다.' },
    ],
  },
  {
    id: 'search',
    label: '성구 검색 · 탐구',
    steps: [
      { title: '성구 검색', body: 'Ctrl(⌘)+K 또는 장 선택 창의 검색칸. 띄어쓰기가 달라도 찾고, 여러 낱말은 모두 들어 있는 절을, “따옴표” 는 그 문장 그대로를 찾습니다. 구약·신약·책으로 좁힐 수 있습니다.' },
      { title: '탐구 메뉴', body: '절 메뉴·선택 막대·글자 선택 도구의 ‘탐구’ 에서 관련 성구(내 주제 성구사전), 원어, 서재 자료, 구글 검색, AI 질문 만들기를 고릅니다. 외부 사이트는 누를 때만 새 창으로 열립니다.' },
    ],
  },
];
export const ALL_TOUR_IDS = TOURS.map((t) => t.id);
export const tourOf = (id: TourId) => TOURS.find((t) => t.id === id)!;
/** 보기 모드 → 화면 안내 */
export const tourForMode = (mode: string): TourId => (mode === 'study' ? 'study' : mode === 'annotate' ? 'annotate' : mode === 'sermon' ? 'sermon' : 'read');
