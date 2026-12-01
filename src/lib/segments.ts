import type { Underline } from '../types';
import { kindOf } from './marks';

export interface Segment {
  text: string;
  start: number;
  /** 이 구간에 보이는 밑줄 (예전 자료처럼 겹쳐 있으면 나중에 그은 것이 위) */
  underline: Underline | null;
  /** 이 구간의 형광펜 — 밑줄과 독립 */
  highlight: Underline | null;
}

/** 절 본문을 밑줄·형광펜 경계로 잘라 구간 목록을 만든다. */
export function segmentVerse(text: string, marks: Underline[]): Segment[] {
  const len = text.length;
  const ms = marks
    .map((u) => ({ ...u, start: Math.max(0, Math.min(len, u.start)), end: Math.max(0, Math.min(len, u.end)) }))
    .filter((u) => u.end > u.start)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const cuts = [...new Set([0, len, ...ms.flatMap((u) => [u.start, u.end])])].sort((a, b) => a - b);
  const top = (a: number, b: number, kind: 'underline' | 'highlight') => {
    const covering = ms.filter((u) => kindOf(u) === kind && u.start <= a && u.end >= b);
    return covering.length ? marks.find((u) => u.id === covering[covering.length - 1].id)! : null;
  };
  const out: Segment[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    const underline = top(a, b, 'underline');
    const highlight = top(a, b, 'highlight');
    const prev = out[out.length - 1];
    if (prev && prev.underline?.id === underline?.id && prev.highlight?.id === highlight?.id) prev.text += text.slice(a, b);
    else out.push({ text: text.slice(a, b), start: a, underline, highlight });
  }
  return out;
}
