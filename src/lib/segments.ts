import type { Underline } from '../types';

export interface Segment {
  text: string;
  start: number;
  /** 이 구간에 보이는 밑줄 (겹치면 나중에 그은 것이 위) */
  underline: Underline | null;
}

/** 절 본문을 밑줄 경계로 잘라 구간 목록을 만든다. */
export function segmentVerse(text: string, underlines: Underline[]): Segment[] {
  const len = text.length;
  const uls = underlines
    .map((u) => ({ ...u, start: Math.max(0, Math.min(len, u.start)), end: Math.max(0, Math.min(len, u.end)) }))
    .filter((u) => u.end > u.start)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const cuts = [...new Set([0, len, ...uls.flatMap((u) => [u.start, u.end])])].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    const covering = uls.filter((u) => u.start <= a && u.end >= b);
    const underline = covering.length ? underlines.find((u) => u.id === covering[covering.length - 1].id)! : null;
    const prev = out[out.length - 1];
    if (prev && prev.underline?.id === underline?.id) prev.text += text.slice(a, b);
    else out.push({ text: text.slice(a, b), start: a, underline });
  }
  return out;
}
