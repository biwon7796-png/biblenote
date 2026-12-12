/**
 * 주석 작업실(BN-COMMENTARY-WORKSPACE-01) — 연구 원고의 목차와 ‘핵심 연구 / 더 깊은 연구’ 표지 찾기.
 *
 * 원칙: 원고를 요약하거나 나누지 않는다. 원고에 이미 있는 표지(예: `[더 깊은 연구]` 문단)와 제목만 찾아
 * 그 위치로 이동할 수 있게 할 뿐이다. 표지가 없는 원고는 전문을 그대로 보여 준다.
 * 이 모듈은 아무것도 저장하지 않는다 (DOM 을 읽기만 한다).
 */

export type MarkerKind = 'core' | 'deep';

/** 표지 문단의 글자 → 종류. ‘[더 깊은 연구]’ · ‘더 깊은 연구’ · ‘[핵심 연구]’ 처럼 그 문단 전체가 표지일 때만 */
export function markerKind(text: string): MarkerKind | null {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length > 24) return null;
  const m = /^[[［【〔(]?\s*(핵심\s*연구|더\s*깊은\s*연구|심화\s*연구)\s*[\]］】〕)]?\s*:?$/.exec(t);
  if (!m) return null;
  return /핵심/.test(m[1]) ? 'core' : 'deep';
}

export interface OutlineItem {
  /** 원고 안 차례 (렌더된 블록 순서) */
  index: number;
  level: 1 | 2 | 3 | 4;
  text: string;
  kind: 'heading' | MarkerKind;
  el: HTMLElement;
}

/**
 * 렌더된 원고(.rt)의 목차: h1–h4 제목 + 표지 문단. 빈 제목은 건너뛴다.
 * 표지 문단은 원고에 있는 그대로의 글자를 쓴다 (새 제목을 만들지 않는다).
 */
export function outlineOf(root: ParentNode | null): OutlineItem[] {
  if (!root) return [];
  const out: OutlineItem[] = [];
  let i = 0;
  for (const el of root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, p')) {
    i++;
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const mk = markerKind(text);
    if (el.tagName === 'P') {
      if (mk) out.push({ index: i, level: 3, text, kind: mk, el });
      continue;
    }
    out.push({ index: i, level: Number(el.tagName[1]) as OutlineItem['level'], text, kind: mk ?? 'heading', el });
  }
  return out;
}

/** 원고의 첫 ‘더 깊은 연구’ 표지 (없으면 null) */
export const deepMarker = (items: OutlineItem[]) => items.find((x) => x.kind === 'deep') ?? null;
export const coreMarker = (items: OutlineItem[]) => items.find((x) => x.kind === 'core') ?? null;
