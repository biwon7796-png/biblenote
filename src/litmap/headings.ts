/**
 * 본문 위 문학 구조 제목 — 『말씀의 숲 성경문학지도』의 거시 문학 구획(대제목)과 세부 문학 단락(소제목).
 * 자료: public/litmap/headings.json (scripts/litmap/build.mjs 가 공개 웹북에서 제목 · 경계 · 계층만 그대로 옮김).
 * 앱 설치 때 서비스 워커가 미리 저장하므로 오프라인에서도 보인다.
 * 제목은 각 단위의 시작 절 바로 위에만 붙는다 — 장이 바뀐다고 새 제목을 만들지 않는다.
 * 읽기 전용 표시 자료: 사용자 기록(IndexedDB) · 백업 · 동기화와 무관하다.
 */

/** [id, 제목, 시작 장, 시작 절|null(장 단위 경계 → 1절), 끝 장, 끝 절|null] */
type MacroRow = [string, string, number, number | null, number, number | null];
/** [id, 제목, 시작 장, 시작 절, 끝 장, 끝 절, 이 책 m 안의 거시 구획 번호] */
type PassageRow = [string, string, number, number, number, number, number];

export interface LitmapData {
  schema: number;
  source: { name: string; support: string; page: string; passageVersion: string; fileSha256: string };
  attribution: string;
  support: string;
  counts: { books: number; macros: number; passages: number };
  books: Record<string, { m: MacroRow[]; p: PassageRow[] }>;
}

/** 표시 방식: 대제목 + 소제목(기본) · 소제목만 · 제목 없이 본문만 */
export type HeadingMode = 'both' | 'sub' | 'none';
export const HEADING_MODES: { id: HeadingMode; label: string }[] = [
  { id: 'both', label: '대제목 + 소제목' },
  { id: 'sub', label: '소제목만' },
  { id: 'none', label: '제목 없이 본문만' },
];
export const headingMode = (v: unknown): HeadingMode => (v === 'sub' || v === 'none' ? v : 'both');

/** 출처 표기 (설정 · 안내 화면) — 자료 파일을 받기 전에도 보이도록 같은 문구를 둔다 */
export const LITMAP_ATTRIBUTION = '본문의 문학 단위 구분과 대제목·소제목은 『말씀의 숲 성경문학지도』의 연구 성과를 바탕으로 제공합니다.';
export const LITMAP_SUPPORT = '연구 지원: Jude Lee OS';

export interface VerseHeading {
  /** 대제목 (거시 문학 구획) */
  macro?: { id: string; title: string; range: string };
  /** 소제목 (세부 문학 단락) */
  sub?: { id: string; title: string; range: string };
}

let pending: Promise<LitmapData | null> | null = null;
/** 한 번만 받는다. 받지 못하면(오프라인 첫 실행 등) null — 본문은 제목 없이 그대로 보인다. */
export function loadLitmap(): Promise<LitmapData | null> {
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}litmap/headings.json`)
      .then((r) => (r.ok ? (r.json() as Promise<LitmapData>) : null))
      .catch(() => null)
      .then((d) => {
        if (!d) pending = null; // 다음에 다시 시도
        return d;
      });
  }
  return pending;
}

const range = (c1: number, v1: number | null, c2: number, v2: number | null) => {
  const a = v1 == null ? `${c1}장` : `${c1}:${v1}`;
  const b = v2 == null ? `${c2}장` : c1 === c2 && v1 != null ? `${v2}` : `${c2}:${v2}`;
  return `${a}–${b}`;
};

/** 이 장에서 제목이 붙는 절 → 제목. 단위의 시작 절이 이 장에 있을 때만 넣는다. */
export function headingsFor(data: LitmapData | null, book: string, chapter: number, mode: HeadingMode): Map<number, VerseHeading> {
  const out = new Map<number, VerseHeading>();
  const b = data?.books[book];
  if (!b || mode === 'none') return out;
  const at = (v: number) => out.get(v) ?? (out.set(v, {}), out.get(v)!);
  if (mode === 'both')
    for (const [id, title, c1, v1, c2, v2] of b.m) if (c1 === chapter) at(v1 ?? 1).macro = { id, title, range: range(c1, v1, c2, v2) };
  for (const [id, title, c1, v1, c2, v2] of b.p) if (c1 === chapter) at(v1).sub = { id, title, range: range(c1, v1, c2, v2) };
  return out;
}
