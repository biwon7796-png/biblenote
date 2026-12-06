/**
 * BibleNote Library — 통합 연구 서재의 공통 자료 모델.
 *
 * 원칙
 * - 자료 유형은 '분류 이름' 일 뿐이다. 유형을 늘려도 저장소·엔진·Registry 가 새로 생기지 않는다.
 * - 원본은 원래 자리에 둔다. 서재에는 서지·출처·성경 연결·(가져온 경우) 본문 조각만 둔다.
 * - 출처에서 확인되지 않은 값(저자·페이지·승인 상태·성경 범위)은 만들지 않는다 — 비워 둔다.
 * - 전문 연구의 승인·계보 정보는 소유 프로젝트의 값을 그대로 보존할 뿐, 여기서 판정하거나 올리지 않는다.
 */

// ── 성경 범위 ────────────────────────────────────────────────────
/** 성경 범위. c1 이 없으면 책 전체, v1 이 없으면 장 전체, c2/v2 가 없으면 한 장/한 절 */
export interface ScriptureRange {
  book: string;
  c1?: number;
  v1?: number;
  c2?: number;
  v2?: number;
}
export interface BookName {
  id: string;
  name: string;
  short: string;
}

/** 범위가 그 장에 닿는가 */
export function rangeHitsChapter(r: ScriptureRange, book: string, chapter: number) {
  if (r.book !== book) return false;
  if (r.c1 == null) return true;
  const c2 = r.c2 ?? r.c1;
  return chapter >= r.c1 && chapter <= c2;
}
/** 그 장에서 범위가 덮는 절 [from, to] (끝을 모르면 Infinity) */
export function rangeVersesIn(r: ScriptureRange, chapter: number): [number, number] {
  const c1 = r.c1 ?? 1;
  const c2 = r.c2 ?? r.c1 ?? Infinity;
  const from = chapter === c1 && r.v1 != null ? r.v1 : 1;
  const to = chapter === c2 && (r.v2 ?? (r.c2 == null ? r.v1 : undefined)) != null ? (r.v2 ?? r.v1)! : Infinity;
  return [from, to];
}
export function rangeHitsVerse(r: ScriptureRange, book: string, chapter: number, verse: number) {
  if (!rangeHitsChapter(r, book, chapter)) return false;
  const [a, b] = rangeVersesIn(r, chapter);
  return verse >= a && verse <= b;
}
/** 표시용: 창 22:1–19, 창 1–5장, 창세기 전체 */
export function formatRange(r: ScriptureRange, books: BookName[]) {
  const b = books.find((x) => x.id === r.book);
  const s = b?.short ?? r.book;
  if (r.c1 == null) return `${b?.name ?? r.book} 전체`;
  const ch = r.book === 'PSA' ? '편' : '장';
  if (r.v1 == null) return r.c2 && r.c2 !== r.c1 ? `${s} ${r.c1}–${r.c2}${ch}` : `${s} ${r.c1}${ch}`;
  if (r.c2 != null && r.c2 !== r.c1) return `${s} ${r.c1}:${r.v1}–${r.c2}:${r.v2 ?? 1}`;
  return r.v2 != null && r.v2 !== r.v1 ? `${s} ${r.c1}:${r.v1}–${r.v2}` : `${s} ${r.c1}:${r.v1}`;
}
export const formatRanges = (rs: ScriptureRange[], books: BookName[]) => rs.map((r) => formatRange(r, books)).join('; ');
export const rangeKey = (r: ScriptureRange) => `${r.book}:${r.c1 ?? ''}:${r.v1 ?? ''}:${r.c2 ?? ''}:${r.v2 ?? ''}`;
export function dedupeRanges(rs: ScriptureRange[]) {
  const seen = new Set<string>();
  return rs.filter((r) => (seen.has(rangeKey(r)) ? false : (seen.add(rangeKey(r)), true)));
}

// ── 자료 유형 (분류 이름일 뿐) ─────────────────────────────────────
export type TypeGroup = 'worbs' | 'commentary' | 'lang' | 'history' | 'theology' | 'paper' | 'sermon' | 'personal' | 'visual' | 'other' | 'geography' | 'reading' | 'education';
export interface ResourceType {
  key: string;
  label: string;
  group: TypeGroup;
  custom?: boolean;
}
export const DEFAULT_TYPES: ResourceType[] = [
  { key: 'worbs', label: 'WORBS', group: 'worbs' },
  { key: 'bics', label: 'BICS', group: 'worbs' },
  { key: 'commentary', label: '성경 주석', group: 'commentary' },
  { key: 'book-profile', label: 'Book Profile', group: 'commentary' },
  { key: 'hebrew', label: '히브리어 연구', group: 'lang' },
  { key: 'greek', label: '헬라어 연구', group: 'lang' },
  { key: 'lexicon', label: '원어 사전', group: 'lang' },
  { key: 'grammar', label: '문법 연구', group: 'lang' },
  { key: 'judaica', label: '유대교·랍비 연구', group: 'history' },
  { key: 'history', label: '성경 역사', group: 'history' },
  { key: 'geography', label: '성경 지리', group: 'history' },
  { key: 'biblical-theology', label: '성경신학', group: 'theology' },
  { key: 'systematic', label: '조직신학', group: 'theology' },
  { key: 'church-history', label: '교회사', group: 'theology' },
  { key: 'pastoral', label: '목회 및 상담', group: 'theology' },
  { key: 'paper', label: '학술 논문', group: 'paper' },
  { key: 'sermon', label: '기존 설교', group: 'sermon' },
  { key: 'illustration', label: '예화', group: 'personal' },
  { key: 'reading-note', label: '독서 노트', group: 'personal' },
  { key: 'personal', label: '개인 연구', group: 'personal' },
  { key: 'topic-verses', label: '주제 성구', group: 'personal' },
  { key: 'visual', label: '시각 자료', group: 'visual' },
  { key: 'education', label: '교육 자료', group: 'education' },
  { key: 'external', label: '외부 참고 자료', group: 'other' },
];
export const GROUPS: { key: TypeGroup | 'all'; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'worbs', label: 'WORBS' },
  { key: 'commentary', label: '성경 주석' },
  { key: 'lang', label: '원어' },
  { key: 'history', label: '역사·지리' },
  { key: 'theology', label: '신학' },
  { key: 'paper', label: '논문' },
  { key: 'sermon', label: '과거 설교' },
  { key: 'personal', label: '개인 자료' },
  { key: 'visual', label: '시각 자료' },
  { key: 'other', label: '기타' },
];

// ── 화면 분류 (보편 분류) ─────────────────────────────────────────
// 저장된 자료 유형(type)·유형 목록은 그대로 두고, 화면의 묶음·이름만 일반 사용자 용어로 보여 준다 (일괄 변환 없음).
/** 전문 연구 프로젝트에서 온 유형 — 화면에서는 ‘개인 연구’ 로 묶어 보이고, 새 자료의 유형 고르기에는 내놓지 않는다.
 *  원래 유형 키·출처·승인 정보는 자료에 그대로 남는다 (자료 상세의 ‘원래 자료 유형’ 에서 확인) */
export const PRO_TYPES = new Set(['worbs', 'bics', 'book-profile', 'judaica']);
export type DisplayGroup = 'personal' | 'commentary' | 'theology' | 'history' | 'geography' | 'reading' | 'sermon' | 'education' | 'visual' | 'other';
export const DISPLAY_GROUPS: { key: DisplayGroup; label: string }[] = [
  { key: 'personal', label: '개인 연구' },
  { key: 'commentary', label: '성경 주석' },
  { key: 'theology', label: '신학 자료' },
  { key: 'history', label: '역사·문화' },
  { key: 'geography', label: '성경 지리' },
  { key: 'reading', label: '독서 기록' },
  { key: 'sermon', label: '설교 자료' },
  { key: 'education', label: '교육 자료' },
  { key: 'visual', label: '시각 자료' },
  { key: 'other', label: '기타 자료' },
];
/** 기본 유형 → 화면 분류 (원어 연구는 본문 해석 자료라 성경 주석에, 논문·목회는 신학 자료에) */
const TYPE_DISPLAY: Record<string, DisplayGroup> = {
  worbs: 'personal', bics: 'personal', 'book-profile': 'personal', judaica: 'personal', personal: 'personal', 'topic-verses': 'personal',
  commentary: 'commentary', hebrew: 'commentary', greek: 'commentary', lexicon: 'commentary', grammar: 'commentary',
  'biblical-theology': 'theology', systematic: 'theology', 'church-history': 'theology', pastoral: 'theology', paper: 'theology',
  history: 'history', geography: 'geography', 'reading-note': 'reading', sermon: 'sermon', illustration: 'sermon',
  education: 'education', visual: 'visual', external: 'other',
};
/** 사용자가 만든 유형: 그 유형의 묶음으로 */
const GROUP_DISPLAY: Record<TypeGroup, DisplayGroup> = {
  worbs: 'personal', personal: 'personal', commentary: 'commentary', lang: 'commentary', theology: 'theology', paper: 'theology',
  history: 'history', geography: 'geography', reading: 'reading', sermon: 'sermon', education: 'education', visual: 'visual', other: 'other',
};
export function displayGroupOf(types: ResourceType[], key: string): DisplayGroup {
  const t = types.find((x) => x.key === key);
  if (t?.custom) return GROUP_DISPLAY[t.group] ?? 'other';
  return TYPE_DISPLAY[key] ?? (t ? GROUP_DISPLAY[t.group] ?? 'other' : 'other');
}
export const displayGroupLabel = (g: DisplayGroup) => DISPLAY_GROUPS.find((x) => x.key === g)?.label ?? '기타 자료';
/** 화면에 보이는 유형 이름: 전문 프로젝트 유형은 ‘개인 연구’ */
export const displayTypeLabel = (types: ResourceType[], key: string) => (PRO_TYPES.has(key) ? '개인 연구' : typeOf(types, key).label);
/** 새 자료·유형 바꾸기에 고를 수 있는 유형 (전문 프로젝트 유형 제외 — 이미 그 유형인 자료는 그대로 둔다) */
export const selectableTypes = (types: ResourceType[]) => types.filter((t) => !PRO_TYPES.has(t.key));

/** BibleNote 안에서 직접 쓴 장 개요의 출처 구분 (전문 승인과 무관 — AI 결과를 검증된 것으로 올리지 않는다) */
export type Origin = 'personal' | 'ai';
export const ORIGIN_LABEL: Record<Origin | 'external', string> = { personal: '개인 작성', ai: 'AI 연구 참고', external: '외부 연구 자료' };

// ── 자료 ─────────────────────────────────────────────────────────
export type Rights = 'private' | 'permitted' | 'public-domain' | 'restricted' | 'unknown';
export const RIGHTS_LABEL: Record<Rights, string> = {
  private: '개인 연구용 (공개 금지)',
  permitted: '이용 허락 받음',
  'public-domain': '저작권 만료·공개 자료',
  restricted: '외부 공개 금지 (원 프로젝트 지정)',
  unknown: '권리 미확인',
};
/** 공개용 내보내기를 허용하는 권리 — 그 밖은 막는다 */
export const PUBLISHABLE: Rights[] = ['permitted', 'public-domain'];

export type SourceKind = 'file' | 'reference' | 'package' | 'excerpt' | 'manual' | 'url';
export interface ResourceSource {
  kind: SourceKind;
  /** 원본 파일 이름 (경로는 브라우저가 알려 주지 않는다) */
  name?: string;
  size?: number;
  mime?: string;
  /** 사용자가 적은 원본 위치(경로·서가 위치 등) — 확인용 메모 */
  path?: string;
  url?: string;
  /** 소유 프로젝트의 식별 정보 (예: WORBS researchId) — 그대로 보존 */
  /** part: 한 연구 ID 안의 단위(예: 장별 투영 ‘GEN 7’) */
  external?: { system: string; id: string; part?: string; version?: string; sourcePath?: string; sourceSha256?: string; schema?: string };
}
export interface Biblio {
  publisher?: string;
  year?: string;
  edition?: string;
  volume?: string;
  isbn?: string;
  pages?: number;
  toc?: { title: string; page: number }[];
}
/** 소유 프로젝트가 붙인 승인·품질·공개 상태 (원문 그대로, 해석·승격 금지) */
export interface Authority {
  professionalStatus?: string;
  qualityStatus?: string;
  projectionStatus?: string;
  externalRelease?: string;
  lineage?: string;
}
export interface SectionMeta {
  title?: string;
  /** PDF 파일 안의 쪽 (1부터) */
  page?: number;
  /** 인쇄된 책의 쪽수 표기 (PDF 쪽과 다를 수 있음) */
  printed?: string;
  kind?: 'overview' | 'section' | 'lexical' | 'caution' | 'link' | 'page' | 'ocr' | 'text';
  refs?: ScriptureRange[];
}
export interface Section extends SectionMeta {
  text: string;
}
export interface Resource {
  id: string;
  title: string;
  type: string;
  author?: string;
  biblio?: Biblio;
  source: ResourceSource;
  /** 명시적 성경 연결 (출처가 밝힌 범위 · 사용자가 지정한 범위) */
  refs: ScriptureRange[];
  /** 자료가 함께 읽으라고 제시한 본문 (WORBS canonicalLinks 등) */
  crossRefs: ScriptureRange[];
  /** 본문 속에서 발견한 성경 언급 — 관련 후보일 뿐, 연결 아님 */
  mentions: ScriptureRange[];
  topics: string[];
  tags: string[];
  langs: string[];
  /** 원어 표제어 (검색용) */
  lemmas: string[];
  sections: SectionMeta[];
  /** 본문 글자 수 합 */
  chars: number;
  hash: string;
  version?: string;
  authority?: Authority;
  rights: Rights;
  ocr?: 'needed' | 'imported';
  pdf?: { pages: number; textPages: number; printedOffset?: number; bookmarks?: number[] };
  /** 원본 파일 상태: stored = 이 기기에 사본 보관, linked = 이번 세션에 파일 연결됨, fileHash = 원본 파일의 SHA-256 */
  file?: { stored: boolean; fileHash?: string; handle?: boolean };
  note?: string;
  /** BibleNote 에서 직접 쓴 장 개요 (개인 작성 · AI 연구 참고). 없으면 가져온 자료. 선택 필드라 예전 앱은 무시한다 */
  origin?: Origin;
  importedAt: string;
  updatedAt: string;
}

export const typeOf = (types: ResourceType[], key: string) => types.find((t) => t.key === key) ?? { key, label: key, group: 'other' as TypeGroup };

/** 검토·후보 단계 표시 (승인된 대표 연구로 보이지 않게) */
export function needsVerify(r: Pick<Resource, 'authority' | 'ocr'>) {
  const s = `${r.authority?.professionalStatus ?? ''} ${r.authority?.qualityStatus ?? ''}`.toUpperCase();
  return r.ocr === 'imported' || /HOLD|CANDIDATE|REVIEW|VERIFY|DRAFT/.test(s);
}
export function statusBadge(r: Pick<Resource, 'authority' | 'ocr'>): string | null {
  const s = (r.authority?.professionalStatus ?? '').toUpperCase();
  if (/HOLD/.test(s)) return 'HOLD — 승인된 연구 아님';
  if (/CANDIDATE|REVIEW_ONLY/.test(s)) return '후보·검토 전용 — 승인된 대표 연구 아님';
  if (/VERIFY/.test(s)) return '단계 승인·검증 필요';
  if (r.ocr === 'imported') return 'OCR 텍스트 — 원본 대조 필요';
  return null;
}

/** 저장된 기록을 현재 형식으로 (백업 복원·예전 기록) — 모르는 값은 버린다 */
/** 성경 범위 목록 정규화 (백업 복원 · 자료 읽기 공용) */
export const normalizeRanges = (v: unknown): ScriptureRange[] =>
  Array.isArray(v)
    ? v
        .filter((r) => r && typeof r.book === 'string' && /^[0-9A-Z]{3}$/.test(r.book))
        .map((r) => {
          const o: ScriptureRange = { book: r.book };
          for (const k of ['c1', 'v1', 'c2', 'v2'] as const) if (Number.isInteger(r[k]) && r[k] > 0 && r[k] < 1000) o[k] = r[k];
          return o;
        })
        .slice(0, 500)
    : [];

export function normalizeResource(x: Partial<Resource> & { id: string }): Resource {
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  const arr = (v: unknown, max = 200) => (Array.isArray(v) ? [...new Set(v.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 80)).filter(Boolean))].slice(0, max) : []);
  const ranges = normalizeRanges;
  const rights: Rights = (['private', 'permitted', 'public-domain', 'restricted', 'unknown'] as const).includes(x.rights as Rights) ? (x.rights as Rights) : 'unknown';
  const src = (x.source ?? {}) as ResourceSource;
  const kinds: SourceKind[] = ['file', 'reference', 'package', 'excerpt', 'manual', 'url'];
  const ext = src.external && typeof src.external.id === 'string' ? { system: str(src.external.system, 40) ?? 'unknown', id: str(src.external.id, 200)!, part: str(src.external.part, 60), version: str(src.external.version, 60), sourcePath: str(src.external.sourcePath, 500), sourceSha256: str(src.external.sourceSha256, 80), schema: str(src.external.schema, 80) } : undefined;
  const url = str(src.url, 2000);
  return {
    id: x.id.slice(0, 64),
    title: str(x.title, 300) || '제목 없음',
    type: str(x.type, 60) || 'external',
    author: str(x.author, 200) || undefined,
    biblio: x.biblio
      ? {
          publisher: str(x.biblio.publisher, 200),
          year: str(x.biblio.year, 20),
          edition: str(x.biblio.edition, 60),
          volume: str(x.biblio.volume, 40),
          isbn: str(x.biblio.isbn, 40),
          pages: Number.isInteger(x.biblio.pages) ? x.biblio.pages : undefined,
          toc: Array.isArray(x.biblio.toc) ? x.biblio.toc.filter((t) => t && typeof t.title === 'string' && Number.isInteger(t.page)).slice(0, 2000).map((t) => ({ title: t.title.slice(0, 300), page: t.page })) : undefined,
        }
      : undefined,
    source: {
      kind: kinds.includes(src.kind) ? src.kind : 'manual',
      name: str(src.name, 300),
      size: Number.isFinite(src.size) ? src.size : undefined,
      mime: str(src.mime, 100),
      path: str(src.path, 1000),
      url: url && /^https?:\/\//i.test(url) ? url : undefined,
      external: ext,
    },
    refs: ranges(x.refs),
    crossRefs: ranges(x.crossRefs),
    mentions: ranges(x.mentions),
    topics: arr(x.topics),
    tags: arr(x.tags),
    langs: arr(x.langs, 10),
    lemmas: arr(x.lemmas, 2000),
    sections: Array.isArray(x.sections)
      ? x.sections.slice(0, 20000).map((s) => ({ title: str(s?.title, 300), page: Number.isInteger(s?.page) ? s.page : undefined, printed: str(s?.printed, 20), kind: str(s?.kind, 20) as SectionMeta['kind'], refs: s?.refs ? ranges(s.refs) : undefined }))
      : [],
    chars: Number.isFinite(x.chars) ? x.chars! : 0,
    hash: str(x.hash, 80) ?? '',
    version: str(x.version, 60),
    authority: x.authority
      ? { professionalStatus: str(x.authority.professionalStatus, 80), qualityStatus: str(x.authority.qualityStatus, 80), projectionStatus: str(x.authority.projectionStatus, 80), externalRelease: str(x.authority.externalRelease, 80), lineage: str(x.authority.lineage, 500) }
      : undefined,
    rights,
    ocr: x.ocr === 'needed' || x.ocr === 'imported' ? x.ocr : undefined,
    pdf: x.pdf && Number.isInteger(x.pdf.pages) ? { pages: x.pdf.pages, textPages: Number(x.pdf.textPages) || 0, printedOffset: Number.isInteger(x.pdf.printedOffset) ? x.pdf.printedOffset : undefined, bookmarks: Array.isArray(x.pdf.bookmarks) ? x.pdf.bookmarks.filter(Number.isInteger).slice(0, 500) : undefined } : undefined,
    file: x.file ? { stored: x.file.stored === true, fileHash: str(x.file.fileHash, 80), handle: x.file.handle === true } : undefined,
    note: str(x.note, 5000),
    origin: x.origin === 'personal' || x.origin === 'ai' ? x.origin : undefined,
    importedAt: str(x.importedAt, 40) ?? new Date(0).toISOString(),
    updatedAt: str(x.updatedAt, 40) ?? new Date(0).toISOString(),
  };
}


/** 발췌: 원본 자료에서 떼어 온 글과 그 출처 (개인 연구·설교로 옮길 때 쓰는 공통 형식) */
export interface Excerpt {
  resource: Resource;
  text: string;
  page?: number;
  printed?: string;
  locator?: string;
  refs: ScriptureRange[];
}
/** 인용 표기: 저자, 『서명』, 판, 출판사, 연도, 쪽 (확인된 값만) */
export function citation(r: Resource, ex?: { page?: number; printed?: string; locator?: string }) {
  const b = r.biblio ?? {};
  const where = ex?.printed ? `${ex.printed}쪽` : ex?.page ? `PDF ${ex.page}쪽` : ex?.locator ? ex.locator : '';
  const sys = r.source.external ? `${r.source.external.system} ${r.source.external.id}${r.version ? ` ${r.version}` : ''}` : '';
  return [r.author, `『${r.title}』`, b.edition, b.publisher, b.year, where, sys].filter(Boolean).join(', ');
}
/** 인쇄 쪽 표기 (OCR 색인의 표기 > 사용자가 정한 쪽 차이 > 없음) */
export function printedOf(r: Resource, page: number, sectionPrinted?: string) {
  if (sectionPrinted) return sectionPrinted;
  const k = r.pdf?.printedOffset;
  return k != null && page - k >= 1 ? String(page - k) : undefined;
}
