/**
 * 본문 표시(밑줄·형광펜) 계산 — 화면·저장과 무관한 순수 함수.
 *
 * 원칙
 *  - 밑줄과 형광펜은 서로 독립된 표시다. 같은 종류끼리만 서로 덮어쓴다.
 *  - 같은 종류의 표시는 한 글자 위에 하나만 있다: 새로 칠하면 겹치는 부분의 기존 표시를 잘라 내거나(부분) 없애고(전체),
 *    정확히 같은 범위면 기존 기록의 색만 바꾼다 → 중복 기록·색 겹침이 생기지 않는다.
 *  - 기록 ID 는 가능한 한 유지한다: 범위가 같으면 그대로, 일부가 잘리면 남는 쪽이 원래 ID 를 가진다.
 *    그래서 밑줄에 연결된 필기(underlineId)는 끊기지 않는다. 새 범위에 완전히 덮인 밑줄의 필기는 새 밑줄로 옮겨 붙는다.
 *  - 밑줄의 색이 바뀌면 그 밑줄에 연결된 필기의 색도 같이 바뀐다(양방향 동기화의 한쪽).
 */
import type { Underline, VerseNote } from '../types';
import type { VerseSpan } from './selection';

export type MarkKind = 'underline' | 'highlight';
export const kindOf = (u: Pick<Underline, 'kind'>): MarkKind => (u.kind === 'highlight' ? 'highlight' : 'underline');

/** 한 번에 저장할 변경 묶음 (하나의 IndexedDB 트랜잭션으로 쓴다) */
export interface Changes {
  putUl: Underline[];
  delUl: string[];
  putNotes: VerseNote[];
  delNotes: string[];
}
export const emptyChanges = (): Changes => ({ putUl: [], delUl: [], putNotes: [], delNotes: [] });

/** 변경을 적용한 뒤의 상태 (계획 단계에서 여러 범위를 차례로 처리할 때 사용) */
export function applyToLists(uls: Underline[], notes: VerseNote[], c: Changes) {
  const putU = new Map(c.putUl.map((u) => [u.id, u]));
  const putN = new Map(c.putNotes.map((n) => [n.id, n]));
  const delU = new Set(c.delUl);
  const delN = new Set(c.delNotes);
  const nextUls = uls.filter((u) => !delU.has(u.id)).map((u) => putU.get(u.id) ?? u);
  for (const u of c.putUl) if (!uls.some((x) => x.id === u.id) && !delU.has(u.id)) nextUls.push(u);
  const nextNotes = notes.filter((n) => !delN.has(n.id)).map((n) => putN.get(n.id) ?? n);
  for (const n of c.putNotes) if (!notes.some((x) => x.id === n.id) && !delN.has(n.id)) nextNotes.push(n);
  return { uls: nextUls, notes: nextNotes };
}

/** 뒤 변경을 앞 변경 위에 합친다 (같은 ID 는 나중 것이 이김) */
export function mergeChanges(a: Changes, b: Changes): Changes {
  const delUl = new Set([...a.delUl, ...b.delUl]);
  const delNotes = new Set([...a.delNotes, ...b.delNotes]);
  const putUl = new Map(a.putUl.map((u) => [u.id, u]));
  for (const u of b.putUl) {
    putUl.set(u.id, u);
    if (b.delUl.includes(u.id)) continue;
    delUl.delete(u.id);
  }
  const putNotes = new Map(a.putNotes.map((n) => [n.id, n]));
  for (const n of b.putNotes) {
    putNotes.set(n.id, n);
    delNotes.delete(n.id);
  }
  for (const id of delUl) putUl.delete(id);
  for (const id of delNotes) putNotes.delete(id);
  return { putUl: [...putUl.values()], delUl: [...delUl], putNotes: [...putNotes.values()], delNotes: [...delNotes] };
}

interface Ctx {
  now: string;
  uid: () => string;
}

/** 범위 [a,b) 밖으로 남는 조각들. 왼쪽 조각이 원래 ID, 오른쪽만 남으면 오른쪽이 원래 ID. */
function outsidePieces(u: Underline, a: number, b: number, ctx: Ctx): Underline[] {
  const piece = (start: number, end: number, id: string): Underline => ({
    ...u,
    id,
    start,
    end,
    quote: u.quote.slice(start - u.start, end - u.start),
    updatedAt: ctx.now,
  });
  const out: Underline[] = [];
  if (u.start < a) out.push(piece(u.start, a, u.id));
  if (u.end > b) out.push(piece(b, u.end, out.length ? ctx.uid() : u.id));
  return out;
}

/** 연결된 필기의 색을 밑줄 색에 맞춘다 (필기 글자·작성일은 그대로, 색과 수정일만) */
function syncNotes(notes: VerseNote[], ulId: string, color: string, now: string, relinkTo = ulId): VerseNote[] {
  return notes
    .filter((n) => n.underlineId === ulId && (n.color !== color || relinkTo !== ulId))
    .map((n) => ({ ...n, underlineId: relinkTo, color, updatedAt: now }));
}

/**
 * 범위에 표시를 칠한다. 반환: 변경 묶음과, 그 범위를 맡은 표시 기록(밑줄 + 필기 연결용).
 * `base` 는 새 기록에 필요한 공통 필드(번역본·권·장·장 키).
 */
export function planPaint(
  uls: Underline[],
  notes: VerseNote[],
  span: VerseSpan,
  kind: MarkKind,
  color: string,
  base: Pick<Underline, 'translationId' | 'book' | 'chapter' | 'chapterKey'>,
  ctx: Ctx,
): { changes: Changes; target: Underline } {
  const { verse, start: a, end: b } = span;
  const c = emptyChanges();
  const same = uls.filter((u) => u.verse === verse && kindOf(u) === kind && u.start < b && u.end > a);
  // 이미 같은 색으로 이 범위를 온전히 덮고 있고 다른 표시가 섞여 있지 않으면 아무것도 바꾸지 않는다
  const holder = same.length === 1 && same[0].start <= a && same[0].end >= b ? same[0] : null;
  if (holder && holder.color === color) return { changes: c, target: holder };

  const exact = same.find((u) => u.start === a && u.end === b) ?? null;
  const target: Underline = exact
    ? { ...exact, color, updatedAt: ctx.now }
    : {
        ...base,
        id: ctx.uid(),
        verse,
        start: a,
        end: b,
        quote: span.quote,
        color,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        ...(kind === 'highlight' ? { kind: 'highlight' as const } : {}),
      };
  c.putUl.push(target);
  if (kind === 'underline') c.putNotes.push(...syncNotes(notes, target.id, color, ctx.now));

  for (const u of same) {
    if (u === exact) continue;
    if (u.start >= a && u.end <= b) {
      // 새 범위에 완전히 덮임 → 없애고, 연결된 필기는 새 밑줄로 옮긴다
      c.delUl.push(u.id);
      if (kind === 'underline') c.putNotes.push(...syncNotes(notes, u.id, color, ctx.now, target.id));
    } else {
      // 일부만 겹침 → 겹친 부분만 잘라 내고 나머지(선택하지 않은 부분)는 원래 색 그대로
      c.putUl.push(...outsidePieces(u, a, b, ctx));
    }
  }
  return { changes: c, target };
}

/**
 * 범위에서 표시를 지운다(지우개). 일부만 겹친 표시는 잘라 내고 나머지를 남긴다.
 * withNotes=false: 완전히 지워진 밑줄의 필기는 남기고 연결만 푼다.
 */
export function planErase(uls: Underline[], notes: VerseNote[], span: Pick<VerseSpan, 'verse' | 'start' | 'end'>, kind: MarkKind, ctx: Ctx): Changes {
  const c = emptyChanges();
  for (const u of uls) {
    if (u.verse !== span.verse || kindOf(u) !== kind || u.start >= span.end || u.end <= span.start) continue;
    if (u.start >= span.start && u.end <= span.end) {
      c.delUl.push(u.id);
      if (kind === 'underline') c.putNotes.push(...notes.filter((n) => n.underlineId === u.id).map((n) => ({ ...n, underlineId: null, updatedAt: ctx.now })));
    } else c.putUl.push(...outsidePieces(u, span.start, span.end, ctx));
  }
  return c;
}

/** 지정한 밑줄들과 그 연결 필기를 통째로 지운다 */
export function planDeleteWithNotes(ulIds: string[], notes: VerseNote[]): Changes {
  const set = new Set(ulIds);
  return { ...emptyChanges(), delUl: [...set], delNotes: notes.filter((n) => n.underlineId && set.has(n.underlineId)).map((n) => n.id) };
}

/** 표시 하나의 색을 바꾼다. 밑줄이면 연결된 필기의 색도 함께. */
export function planRecolor(uls: Underline[], notes: VerseNote[], id: string, color: string, now: string): Changes {
  const u = uls.find((x) => x.id === id);
  if (!u) return emptyChanges();
  return {
    ...emptyChanges(),
    putUl: u.color === color ? [] : [{ ...u, color, updatedAt: now }],
    putNotes: kindOf(u) === 'underline' ? syncNotes(notes, id, color, now) : [],
  };
}

/** 필기의 색을 바꾼다. 밑줄에 연결된 필기면 그 밑줄과, 같은 밑줄의 다른 필기도 함께. */
export function planNoteColor(uls: Underline[], notes: VerseNote[], noteId: string, color: string, now: string): Changes {
  const n = notes.find((x) => x.id === noteId);
  if (!n) return emptyChanges();
  const u = n.underlineId ? uls.find((x) => x.id === n.underlineId) : null;
  if (!u) return { ...emptyChanges(), putNotes: [{ ...n, color, updatedAt: now }] };
  const c = planRecolor(uls, notes, u.id, color, now);
  if (!c.putNotes.some((x) => x.id === n.id) && n.color !== color) c.putNotes.push({ ...n, color, updatedAt: now });
  return c;
}

/** 선택 범위의 현재 표시 상태: 종류별로 범위를 한 색이 온전히 덮으면 그 색, 아니면 null. 겹치는 표시가 있는지도. */
export function markState(uls: Underline[], notes: VerseNote[], spans: Pick<VerseSpan, 'verse' | 'start' | 'end'>[]) {
  const res = {
    underline: { color: null as string | null, any: false },
    highlight: { color: null as string | null, any: false },
    linkedNotes: 0,
  };
  for (const kind of ['underline', 'highlight'] as const) {
    let color: string | null | undefined;
    for (const s of spans) {
      const over = uls.filter((u) => u.verse === s.verse && kindOf(u) === kind && u.start < s.end && u.end > s.start);
      if (over.length) res[kind].any = true;
      // 범위의 모든 글자가 덮였는지, 모두 같은 색인지
      const colors = new Set(over.map((u) => u.color));
      let pos = s.start;
      for (const u of [...over].sort((x, y) => x.start - y.start)) if (u.start <= pos) pos = Math.max(pos, u.end);
      const full = pos >= s.end && colors.size === 1;
      const c = full ? [...colors][0] : null;
      color = color === undefined ? c : color === c ? c : null;
      if (kind === 'underline') res.linkedNotes += notes.filter((n) => over.some((u) => u.id === n.underlineId)).length;
    }
    res[kind].color = color ?? null;
  }
  return res;
}
