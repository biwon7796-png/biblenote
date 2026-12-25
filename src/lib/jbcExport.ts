/**
 * JBC 내보내기 — 이 기기의 자료(읽기 전용)를 모아 buildJbc 로 묶고, JSON · Markdown · ZIP 패키지로 만든다.
 * 연구 본문은 기존 Markdown 내보내기(studyDoc)를 그대로 써서 옮긴다 (요약 · 재작성 없음).
 * 그림은 ZIP 의 assets/ 로, 파일마다 SHA-256 을 manifest.json · SHA256SUMS.txt 에 적는다.
 */
import type { StudyNote, TranslationIndex, VerseRef } from '../types';
import { loadChapter } from '../data/bible';
import { getAll } from '../data/db';
import { getAllResources, getSections } from '../library/store';
import { formatRange, typeOf, type BookName, type ResourceType, type ScriptureRange } from '../library/model';
import { getAllLinks, relationLabel } from './passageLinks';
import { studyDoc } from './mdExport';
import { makeZip } from './zip';
import { safeFileName } from './markdown';
import { loadOriginal } from './originalText';
import { buildJbc, canonIndex, manuscriptMd, validateJbc, JBC_PACKAGE_FORMAT, type JbcDoc, type JbcInclude, type JbcInput, type JbcRef, type JbcScopeKind } from './jbc';

const enc = new TextEncoder();
export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const u8 = typeof data === 'string' ? enc.encode(data) : data;
  const h = await crypto.subtle.digest('SHA-256', u8 as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface JbcRequest {
  kind: JbcScopeKind;
  translationId: string;
  from: JbcRef;
  to: JbcRef;
  noteIds?: string[];
  include: JbcInclude;
  title?: string;
  author?: string;
}
export interface JbcBuilt {
  doc: JbcDoc;
  files: { name: string; data: Uint8Array }[];
  errors: string[];
  baseName: string;
}

const rangeToRefs = (r: ScriptureRange): { refs: (JbcRef & { verse: number })[]; chapters: { book: string; chapter: number }[] } => {
  if (r.c1 == null) return { refs: [], chapters: [] };
  if (r.v1 == null) {
    const out = [];
    for (let c = r.c1; c <= (r.c2 ?? r.c1); c++) out.push({ book: r.book, chapter: c });
    return { refs: [], chapters: out };
  }
  // 범위는 양 끝만 옮긴다 (중간 절을 추정해 채우지 않음)
  const a = { book: r.book, chapter: r.c1, verse: r.v1 };
  const b = { book: r.book, chapter: r.c2 ?? r.c1, verse: r.v2 ?? r.v1 };
  return { refs: a.chapter === b.chapter && a.verse === b.verse ? [a] : [a, b], chapters: [] };
};

/** 패키지 · 파일 이름 — 운영체제 · 압축 도구 어디서나 같은 ASCII (JBC-GEN-1, JBC-GEN-1_2-3, JBC-GEN-book, JBC-GEN-notes) */
export function jbcBaseName(req: Pick<JbcRequest, 'kind' | 'from' | 'to'>) {
  const { from: f, to: t } = req;
  const code =
    req.kind === 'book' ? 'book'
    : req.kind === 'notes' ? 'notes'
    : req.kind === 'chapter' ? `${f.chapter}`
    : req.kind === 'verse' ? `${f.chapter}_${f.verse}`
    : f.chapter === t.chapter ? `${f.chapter}_${f.verse ?? 1}-${t.verse ?? 'end'}` : `${f.chapter}${f.verse ? `_${f.verse}` : ''}-${t.chapter}${t.verse ? `_${t.verse}` : ''}`;
  return safeFileName(`JBC-${f.book}-${code}`, 'JBC');
}

export function scopeLabel(req: Pick<JbcRequest, 'kind' | 'from' | 'to'>, index: TranslationIndex) {
  const nm = (b: string) => index.books.find((x) => x.id === b)?.name ?? b;
  const { from: f, to: t } = req;
  if (req.kind === 'book') return `${nm(f.book)} 전체`;
  if (req.kind === 'notes') return '선택한 연구 노트';
  if (req.kind === 'chapter') return `${nm(f.book)} ${f.chapter}장`;
  if (req.kind === 'verse') return `${nm(f.book)} ${f.chapter}:${f.verse}`;
  return f.chapter === t.chapter ? `${nm(f.book)} ${f.chapter}:${f.verse ?? 1}–${t.verse ?? ''}` : `${nm(f.book)} ${f.chapter}${f.verse ? `:${f.verse}` : ''}–${t.chapter}${t.verse ? `:${t.verse}` : '장'}`;
}

export async function buildJbcExport(req: JbcRequest, env: { index: TranslationIndex; refLabel: (r: VerseRef[]) => string; types: ResourceType[]; appVersion: string }): Promise<JbcBuilt> {
  const { index } = env;
  const books = index.books as unknown as BookName[];
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const data = await getAll();
  // 범위 장 목록 (정경순)
  const chs: { book: string; chapter: number }[] = [];
  for (const b of index.books)
    for (const c of b.chapters) {
      const k = { book: b.id, chapter: c };
      if (req.kind === 'notes') continue;
      const ci = canonIndex(b.id);
      if (ci < canonIndex(req.from.book) || ci > canonIndex(req.to.book)) continue;
      if (b.id === req.from.book && c < req.from.chapter) continue;
      if (b.id === req.to.book && c > req.to.chapter) continue;
      chs.push(k);
    }
  const picked = req.kind === 'notes' ? data.studyNotes.filter((n) => req.noteIds?.includes(n.id)) : null;
  if (picked) for (const n of picked) for (const k of [{ book: n.book, chapter: n.chapter }, ...(n.refs ?? []).map((r) => ({ book: r.book, chapter: r.chapter }))]) if (!chs.some((c) => c.book === k.book && c.chapter === k.chapter)) chs.push(k);
  const chapters = req.include.scripture
    ? await Promise.all(chs.map(async (c) => ({ ...c, verses: (await loadChapter({ translationId: req.translationId, ...c })).verses })))
    : [];
  // 노트 본문 → 기존 Markdown 내보내기 (그림은 assets/)
  const studies: JbcInput['studies'] = [];
  const files: JbcBuilt['files'] = [];
  const tid = req.translationId;
  for (const n of (picked ?? data.studyNotes).filter((n: StudyNote) => n.translationId === tid)) {
    const md = await studyDoc(n, { refLabel: env.refLabel, books, images: 'files' }, `${index.books.find((b) => b.id === n.book)?.name ?? n.book} ${n.chapter}장`);
    const assets: string[] = [];
    let body = md.body;
    for (const f of md.files) {
      const name = `assets/${f.name.replace(/^images\//, '')}`;
      body = body.split(f.name).join(name);
      if (!files.some((x) => x.name === name)) files.push({ name, data: f.data });
      assets.push(name);
    }
    studies.push({ id: n.id, book: n.book, chapter: n.chapter, title: n.title, refs: n.refs, tags: n.tags, markdown: body, lost: [...md.lost], sha256: await sha256Hex(n.rich ?? n.body), assets, sources: n.sources, createdAt: n.createdAt, updatedAt: n.updatedAt });
  }
  // 연구 서재의 WORBS 자료 (원본 표기 그대로)
  const worbs: JbcInput['worbs'] = [];
  if (req.include.worbs && req.kind !== 'notes')
    for (const r of await getAllResources()) {
      if (typeOf(env.types, r.type).group !== 'worbs') continue;
      const conv = r.refs.map(rangeToRefs);
      const refs = conv.flatMap((x) => x.refs);
      const chapters2 = conv.flatMap((x) => x.chapters);
      const first = [...refs, ...chapters2].sort((a, b) => canonIndex(a.book) - canonIndex(b.book) || a.chapter - b.chapter || ((a as JbcRef).verse ?? 0) - ((b as JbcRef).verse ?? 0))[0];
      if (!first) continue;
      const inRange = (x: { book: string; chapter: number }) => chs.some((c) => c.book === x.book && c.chapter === x.chapter);
      if (![...refs, ...chapters2].some(inRange)) continue;
      const secs = await getSections(r.id);
      const markdown = secs.map((s) => (s.title ? `## ${s.title}\n\n${s.text}` : s.text)).join('\n\n');
      worbs.push({
        id: r.id, title: r.title, author: r.author, anchor: first, refs, chapters: chapters2, rangeLabel: r.refs.map((x) => formatRange(x, books)).join(', '),
        markdown, sha256: await sha256Hex(secs.map((s) => s.text).join('\n')), tags: r.tags, authority: r.authority?.professionalStatus ?? null, rights: r.rights, version: r.version,
        updatedAt: r.updatedAt, importedAt: r.importedAt,
      });
    }
  const links = req.include.crossReferences
    ? (await getAllLinks())
        .filter((l) => chs.some((c) => c.book === l.from.book && (l.from.c1 == null || (c.chapter >= l.from.c1 && c.chapter <= (l.from.c2 ?? l.from.c1)))))
        .map((l) => ({ id: l.id, from: formatRange(l.from, books), ...(l.from.c1 != null ? { fromRef: { book: l.from.book, chapter: l.from.c1, ...(l.from.v1 != null ? { verse: l.from.v1 } : {}) } } : {}), to: l.to.map((t) => formatRange(t, books)), relation: l.relation ? relationLabel(l.relation) : undefined, note: l.reason, research: l.noteId }))
    : [];
  const notes = data.notes.filter((n) => n.translationId === tid).map((n) => ({ id: n.id, book: n.book, chapter: n.chapter, verse: n.verse, text: n.text, color: n.color, createdAt: n.createdAt, updatedAt: n.updatedAt }));
  const label = scopeLabel(req, index);
  // 원어 본문 (선택) — 범위의 개역한글 절에 맞춘 OSHB · TAGNT 빌드를 읽는다
  const original = req.include.originalText && req.include.scripture && chapters.length
    ? await loadOriginal(chapters.flatMap((c) => c.verses.map((v) => ({ book: c.book, chapter: c.chapter, verse: v.v }))), !!req.include.morphology, undefined, !!req.include.readingAid)
    : undefined;
  const doc = buildJbc({
    title: req.title?.trim() || `${label} 연구`,
    author: req.author?.trim() || '',
    scope: { kind: req.kind, label, from: req.from, to: req.to, noteIds: req.noteIds },
    include: req.include,
    translation: { id: index.id, name: index.name, copyright: index.copyright ?? '', rights: (index as unknown as { rights?: string }).rights ?? '', source: (index as unknown as { source?: { origin?: string } }).source?.origin ?? '' },
    books: index.books.map((b) => ({ id: b.id, name: b.name })),
    chapters, notes, studies, worbs, links, refLabel: env.refLabel, now, sourceVersion: env.appVersion, original,
    documentId: `jbc-${req.from.book}-${now.replace(/\D/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`,
  });
  // 내보내지 않은 연구의 그림은 패키지에 넣지 않는다
  const used = new Set(doc.research.flatMap((r) => r.assets));
  return { doc, files: files.filter((f) => used.has(f.name)), errors: validateJbc(doc), baseName: jbcBaseName(req) };
}

/** ZIP 패키지: manifest · commentary.json · manuscript.md · metadata.json · research/*.md · assets/* · SHA256SUMS.txt · README.md */
export async function jbcZip(b: JbcBuilt): Promise<Blob> {
  const { doc } = b;
  const top = b.baseName;
  const entries: { name: string; data: Uint8Array }[] = [];
  const put = (name: string, s: string | Uint8Array) => entries.push({ name, data: typeof s === 'string' ? enc.encode(s) : s });
  put('commentary.json', JSON.stringify(doc, null, 1));
  put('manuscript.md', manuscriptMd(doc));
  put('metadata.json', JSON.stringify({ format: doc.format, schemaVersion: doc.schemaVersion, documentId: doc.documentId, title: doc.title, author: doc.author, bibleBookId: doc.bibleBookId, bibleBookName: doc.bibleBookName, bibleTranslation: doc.bibleTranslation, chapterRange: doc.chapterRange, scope: doc.scope, createdAt: doc.createdAt, exportedAt: doc.exportedAt, sourceApplication: doc.sourceApplication, sourceVersion: doc.sourceVersion, copyright: doc.copyright, license: doc.license, counts: { verses: doc.scripture.length, annotations: doc.annotations.length, research: doc.research.length, crossReferences: doc.crossReferences.length, references: doc.references.length } }, null, 1));
  for (const r of doc.research) put(`research/${r.id.replace('/', '-')}.md`, `<!-- ${r.id} · sha256 ${r.source.sha256} · ${r.approval.label} -->\n# ${r.title}\n\n${r.markdown}\n`);
  for (const f of b.files) put(f.name, f.data);
  put('README.md', [
    `# ${doc.title}`, '', `JBC (Jude Bible Commentary Exchange Format) ${doc.schemaVersion} 패키지 — BibleNote ${doc.sourceVersion} 에서 ${doc.exportedAt} 에 내보냄.`, '',
    '- `commentary.json` : 전체 자료 (권위 있는 사본 — 성경 본문 · 개인 주석 · 연구 · 관주 · 참고문헌이 모두 이 한 파일에 있다)',
    '- `manuscript.md` : 같은 내용을 정경순 · 장절순으로 펼친 구조화 Markdown (Paper Atelier 원고로 책 만들기용)',
    '- `research/` : 연구 원고를 하나씩 (읽기 · 대조용 사본, 내용은 commentary.json 과 같다)',
    '- `assets/` : 연구 원고 속 그림', '- `SHA256SUMS.txt` · `manifest.json` : 파일 지문 (손상 · 변조 확인)', '',
    '중복 저장을 줄이려고 scripture/ · annotations/ · references/ 폴더는 따로 두지 않고 commentary.json 에 담았다.', '',
    ...(doc.editions?.length ? ['원어 본문 (commentary.json 의 originalText · editions — manuscript.md 에는 넣지 않음):', ...doc.editions.map((e) => `- ${e.name}${e.version ? ` ${e.version}` : ''} — ${e.license}. ${e.attribution}. 변경: ${e.changes}`), '- 앱 원어 본문은 WORBS 학술 기준 판본(BHS · NA28)과 다르다. 사역은 넣지 않았다.', ''] : []),
    `권리: ${doc.copyright}. ${doc.license}.`, '',
  ].join('\n'));
  const files = [];
  for (const e of entries) files.push({ path: e.name, bytes: e.data.length, sha256: await sha256Hex(e.data) });
  put('SHA256SUMS.txt', files.map((f) => `${f.sha256}  ${f.path}`).join('\n') + '\n');
  put('manifest.json', JSON.stringify({ format: JBC_PACKAGE_FORMAT, schemaVersion: doc.schemaVersion, documentId: doc.documentId, title: doc.title, main: 'commentary.json', manuscript: 'manuscript.md', createdBy: { app: 'BibleNote', version: doc.sourceVersion }, exportedAt: doc.exportedAt, files }, null, 1));
  return makeZip(entries.map((e) => ({ name: `${top}/${e.name}`, data: e.data })));
}
