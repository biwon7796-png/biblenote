/**
 * 「Obsidian 저장」 — 연구 노트 · 장 필기를 공통 저장 규격(obsidian-bridge.js)의 한 건으로 바꾼다.
 * 본문은 기존 Markdown 내보내기(mdExport)의 결과를 그대로 쓴다. 앱 자료는 읽기만 한다.
 */
import './obsidian-bridge.js';
import './obsidian-bridge-ui.js';
import type { StudyNote, VerseRef } from '../types';
import type { PassageLink } from '../lib/passageLinks';
import { formatRange, type BookName, type ScriptureRange } from '../library/model';
import type { ExportEnv, MdDocOut, NotesVerse } from '../lib/mdExport';

export interface Passage {
  book: string;
  name: string;
  chapter: number;
  v1?: number;
  v2?: number;
  label: string;
}
export interface BridgePayload {
  app: 'BibleNote';
  id: string;
  title: string;
  type: string;
  passages: Passage[];
  related?: string[];
  created?: string;
  updated?: string;
  sources: string[];
  ai: string;
  verification: string;
  tags: string[];
  links: { name: string; id?: string; kind?: string; by: 'user'; concept?: boolean }[];
  location: string;
  url: string;
  body: string;
  files: { name: string; data: Uint8Array }[];
}
interface BridgeUI {
  configure(o: { accent?: string }): void;
  save(build: () => Promise<BridgePayload>): Promise<void>;
}
export const bridgeUI = () => (globalThis as unknown as { JudeObsidianUI: BridgeUI }).JudeObsidianUI;

const AI_TAG = 'AI 답변(검증 필요)';
const appUrl = () => `${location.origin}${location.pathname}`;

/** 이어진 절은 한 범위로 묶는다. 절 연결이 없으면 그 장 전체 */
function passagesOf(n: StudyNote, books: BookName[]): Passage[] {
  const nameOf = (b: string) => books.find((x) => x.id === b)?.name ?? b;
  const label = (r: ScriptureRange) => formatRange(r, books);
  const refs: VerseRef[] = n.refs ?? [];
  if (!refs.length) return [{ book: n.book, name: nameOf(n.book), chapter: n.chapter, label: label({ book: n.book, c1: n.chapter } as ScriptureRange) }];
  const out: Passage[] = [];
  for (const r of refs) {
    const last = out[out.length - 1];
    if (last && last.book === r.book && last.chapter === r.chapter && last.v2 === r.verse - 1) last.v2 = r.verse;
    else out.push({ book: r.book, name: nameOf(r.book), chapter: r.chapter, v1: r.verse, v2: r.verse, label: '' });
  }
  for (const p of out) p.label = label({ book: p.book, c1: p.chapter, v1: p.v1, c2: p.chapter, v2: p.v2 } as ScriptureRange);
  return out;
}

/** 개인 관주: 이 연구에 붙였거나, 기준 본문이 이 연구의 본문과 겹치는 것 */
function relatedOf(n: StudyNote, ps: Passage[], links: PassageLink[], books: BookName[]): string[] {
  const hit = (f: ScriptureRange) => ps.some((p) => p.v1 != null && f.book === p.book && f.c1 === p.chapter && (f.c2 ?? f.c1) === p.chapter && f.v1 != null && f.v1 <= (p.v2 ?? p.v1) && (f.v2 ?? f.v1) >= p.v1);
  return [...new Set(links.filter((l) => l.noteId === n.id || hit(l.from)).flatMap((l) => l.to.map((r) => formatRange(r, books))))];
}

/** 앱 안에서만 열리는 bn: 주소 → 글자만 남기고 위키링크 후보로 옮긴다 */
function takeAppLinks(md: string) {
  const ids: { id: string; label: string }[] = [];
  const body = md.replace(/\[((?:\\.|[^\]\\])*)\]\(<?bn:([a-z]+\/[A-Za-z0-9_-]{1,64})>?(?:\s+"[^"]*")?\)/g, (_, label: string, id: string) => {
    ids.push({ id, label: label.replace(/\\(.)/g, '$1') });
    return label;
  });
  return { body, ids };
}

export async function studyPayload(n: StudyNote, env: ExportEnv, chapterLabel: string, links: PassageLink[], titleOf: (id: string) => string | undefined): Promise<BridgePayload> {
  const { studyDoc } = await import('../lib/mdExport');
  const d: MdDocOut = await studyDoc(n, env, chapterLabel);
  const { body, ids } = takeAppLinks(d.body);
  const tags = n.tags ?? [];
  const ai = tags.includes(AI_TAG);
  const passages = passagesOf(n, env.books);
  const place = passages.map((p) => p.label).join('; ');
  return {
    app: 'BibleNote',
    id: `biblenote/study/${n.id}`,
    title: d.title,
    type: '연구 노트',
    passages,
    related: relatedOf(n, passages, links, env.books),
    created: n.createdAt,
    updated: n.updatedAt,
    sources: (d.meta.sources as string[] | undefined) ?? [],
    ai: ai ? '원본에 AI 답변(검증 필요) 표시 있음' : '원본에 AI 표시 없음',
    verification: ai ? '검증 필요' : '원본에 표기 없음',
    tags,
    links: [
      ...ids.map((x) => ({ name: (x.id.startsWith('study/') && titleOf(x.id.slice(6))?.trim()) || x.label, id: `biblenote/${x.id}`, by: 'user' as const })),
      ...tags.filter((t) => t !== AI_TAG).map((t) => ({ name: t, kind: '주제', by: 'user' as const, concept: true })),
    ],
    location: `BibleNote › ${chapterLabel} › 연구 노트${place && place !== chapterLabel ? ` (${place})` : ''}`,
    url: appUrl(),
    body,
    files: d.files,
  };
}

export async function notesPayload(o: { book: string; chapter: number; label: string; translationId: string; translation: string; verses: NotesVerse[]; created?: string; updated?: string }, env: ExportEnv): Promise<BridgePayload> {
  const { notesDoc } = await import('../lib/mdExport');
  const d = notesDoc({ ...o, key: `${o.book}:${o.chapter}` }, env);
  return {
    app: 'BibleNote',
    id: `biblenote/notes/${o.translationId}:${o.book}:${o.chapter}`,
    title: d.title,
    type: '개인 성경 필기',
    passages: [{ book: o.book, name: env.books.find((b) => b.id === o.book)?.name ?? o.book, chapter: o.chapter, label: o.label }],
    created: o.created,
    updated: o.updated,
    sources: o.translation ? [`성경 번역본: ${o.translation}`] : [],
    ai: '개인 기록',
    verification: '원본에 표기 없음',
    tags: [],
    links: [],
    location: `BibleNote › ${o.label} › 개인 주석`,
    url: appUrl(),
    body: d.body,
    files: [],
  };
}
