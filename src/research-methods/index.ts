/** 전문 연구 조합 엔진(research-methods.js, DeepReading 과 같은 파일)의 형식과 BibleNote 용 연결. */
import './research-methods.js';
import type { TranslationIndex, VerseRef } from '../types';
import { verseRuns } from '../lib/refs';

export interface Method { id: string; app: string; cat: string; name: string; ask: string; steps?: readonly string[]; separate?: boolean; lang?: 'he' | 'grc' }
export interface PackMethod { id: string; name: string; purpose: string; methodology: string; steps: readonly string[] }
export interface Pack { name: string; version: string; methods: Record<string, PackMethod> }
interface Note { code: string; text: string }
interface Passage { book: string; label: string; c1: number; v1: number; c2: number; v2: number }
export interface Request { app: 'biblenote'; methods: string[]; depth?: string; density?: string; length?: number; scope?: string; focus?: string; format?: string; target: { passages: Passage[]; verses: { at: string; v: number; text: string }[]; translation: string; words?: string }; extra?: string }
export interface Check { ok: boolean; errors: Note[]; warnings: Note[]; picked: Method[]; depth: string; density: string; scope: string | null; format: string }
export interface Composed { text: string; parts: string[]; missing: string[]; personal: string[]; general: string[] }
interface Api {
  DEPTHS: Record<string, { label: string }>;
  DENSITIES: Record<string, { label: string }>;
  SCOPES: { id: string; app: string; label: string; status: string }[];
  FOCUS_MAX: number;
  FORMATS: Record<string, { label: string; save: Record<string, string>; needs?: string[] }>;
  catalog(app: string): Method[];
  parsePack(input: string, app: string): Pack;
  check(r: Request): Check;
  compose(r: Request, pack?: Pack): Composed;
}
export const RM = (globalThis as unknown as { ResearchMethods: Api }).ResearchMethods;

/** 고른 절 → 책·장마다 한 묶음 (엔진은 이 묶음의 책으로 히브리어·헬라어를 가른다) */
export function passagesOf(refs: VerseRef[], index: TranslationIndex): Passage[] {
  const by = new Map<string, VerseRef[]>();
  for (const r of refs) by.set(`${r.book}.${r.chapter}`, [...(by.get(`${r.book}.${r.chapter}`) ?? []), r]);
  return [...by.values()].map((g) => {
    const vs = [...new Set(g.map((r) => r.verse))].sort((a, b) => a - b);
    const { book, chapter } = g[0];
    const runs = verseRuns(vs).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
    return { book, label: `${index.books.find((b) => b.id === book)?.name ?? book} ${chapter}:${runs}`, c1: chapter, v1: vs[0], c2: chapter, v2: vs[vs.length - 1] };
  });
}

/** 가져온 개인 방법론 — 메모리에만 둔다. 저장소 · 동기화 · 백업 어디에도 쓰지 않으며 앱을 새로 열면 사라진다. */
let held: Pack | null = null;
export const heldPack = () => held;
export const holdPack = (p: Pack | null) => void (held = p);
