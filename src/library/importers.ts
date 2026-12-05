/**
 * 자료 가져오기 — 파일을 읽어 ‘후보’(자료 정보 + 본문 조각)를 만든다. 저장은 미리보기에서 사용자가 확인한 뒤에만.
 * 모든 처리는 이 기기 안에서만 한다 (외부 전송 없음). HTML 은 글자만 뽑고 화면에 그대로 그리지 않는다.
 */
import {
  dedupeRanges,
  formatRange,
  type BookName,
  type Resource,
  type ScriptureRange,
  type Section,
} from './model';
import { contentHash, findMentions, newId, parseJsLiteral, parseRefs, sha256 } from './parse';

export interface Candidate {
  resource: Resource;
  sections: Section[];
  /** 원본 파일 (사본 보관을 고르면 저장) */
  file?: File;
  warnings: string[];
}
/** OCR·페이지 색인 패키지: 기존 PDF 자료에 붙인다 */
export interface OcrPackage {
  kind: 'ocr';
  name: string;
  fileSha256?: string;
  fileName?: string;
  pages: { page: number; printed?: string; text: string }[];
  engine?: string;
}
export type ImportResult = { kind: 'resources'; items: Candidate[] } | OcrPackage;

const MAX_CHUNK = 4000;
const now = () => new Date().toISOString();
const HEB = /[֑-״]+/g;
const GRK = /[Ͱ-Ͽἀ-῿]{2,}/g;

function langsAndLemmas(text: string) {
  const he = [...new Set(text.match(HEB) ?? [])].filter((w) => w.length > 1);
  const gr = [...new Set(text.match(GRK) ?? [])];
  const langs = [/[가-힣]/.test(text) ? 'ko' : '', /[A-Za-z]{3}/.test(text) ? 'en' : '', he.length ? 'he' : '', gr.length ? 'grc' : ''].filter(Boolean);
  return { langs, lemmas: [...he, ...gr].slice(0, 500) };
}
/** 긴 글은 문단 경계에서 나눈다 */
function chunk(text: string, base: Omit<Section, 'text'> = {}): Section[] {
  const paras = text.split(/\n{2,}/);
  const out: Section[] = [];
  let cur = '';
  for (const p of paras) {
    if (cur && cur.length + p.length > MAX_CHUNK) {
      out.push({ ...base, text: cur.trim() });
      cur = '';
    }
    cur += (cur ? '\n\n' : '') + p;
    while (cur.length > MAX_CHUNK * 1.5) {
      out.push({ ...base, text: cur.slice(0, MAX_CHUNK) });
      cur = cur.slice(MAX_CHUNK);
    }
  }
  if (cur.trim()) out.push({ ...base, text: cur.trim() });
  return out;
}

async function finish(partial: Partial<Resource> & { title: string; type: string; source: Resource['source'] }, sections: Section[], books: BookName[], warnings: string[] = [], file?: File): Promise<Candidate> {
  const all = sections.map((s) => s.text).join('\n');
  const { langs, lemmas } = langsAndLemmas(all);
  const refs = dedupeRanges(partial.refs ?? []);
  const mentions = dedupeRanges(findMentions(all, books)).filter((m) => !refs.some((r) => JSON.stringify(r) === JSON.stringify(m)));
  const t = now();
  const resource: Resource = {
    id: newId(),
    author: undefined,
    topics: [],
    tags: [],
    crossRefs: [],
    rights: 'private',
    ...partial,
    refs,
    mentions,
    langs: [...new Set([...(partial.langs ?? []), ...langs])],
    lemmas: [...new Set([...(partial.lemmas ?? []), ...lemmas])].slice(0, 2000),
    sections: sections.map(({ text: _t, ...m }) => m),
    chars: all.length,
    hash: await contentHash(sections),
    importedAt: t,
    updatedAt: t,
  };
  // 원본 파일 해시: 나중에 다시 연결할 때 같은 파일인지 확인
  if (file && !resource.file?.fileHash) resource.file = { stored: false, ...(resource.file ?? {}), fileHash: await sha256(await file.arrayBuffer()) };
  return { resource, sections, warnings, file };
}

// ── 머리말(front matter) ──
function frontMatter(text: string): { meta: Record<string, string | string[]>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string | string[]> = {};
  let last = '';
  for (const line of m[1].split(/\r?\n/)) {
    const li = /^\s*-\s+(.*)$/.exec(line);
    if (li && last) {
      meta[last] = [...(Array.isArray(meta[last]) ? (meta[last] as string[]) : meta[last] ? [meta[last] as string] : []), li[1].trim().replace(/^["']|["']$/g, '')];
      continue;
    }
    const kv = /^\s*([\w가-힣-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    last = kv[1].toLowerCase();
    const v = kv[2].trim();
    meta[last] = /^\[.*\]$/.test(v) ? v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : v.replace(/^["']|["']$/g, '');
  }
  return { meta, body: text.slice(m[0].length) };
}
const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : []);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(', ') : v) || undefined;

/** 마크다운 서식 기호를 걷어 읽기용 글로 (링크·이미지는 글자만 남기고 주소는 버린다) */
function mdText(s: string) {
  return s
    .replace(/```[\s\S]*?```/g, (b) => b.replace(/```\w*/g, ''))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[^*])\*(?!\s)([^*]+)\*/g, '$1$2')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, '')
    .trim();
}

/** over: 직접 작성 칸처럼 사용자가 따로 준 값(제목 · 성경 범위 · 출처)이 있을 때 그것을 앞세운다 */
export async function fromMarkdown(name: string, text: string, books: BookName[], typeHint?: string, file?: File, over?: Partial<Resource> & { source?: Resource['source'] }): Promise<Candidate> {
  const { meta, body } = frontMatter(text);
  const sections: Section[] = [];
  let title = over?.title || one(meta.title);
  let cur: { title?: string; lines: string[] } = { lines: [] };
  const flush = () => {
    const t = mdText(cur.lines.join('\n'));
    if (t || cur.title) sections.push(...chunk(t || '', { title: cur.title, kind: 'section', refs: cur.title ? findMentions(cur.title, books, 5) : undefined }));
  };
  for (const line of body.split(/\r?\n/)) {
    const h = /^(#{1,3})\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      if (h[1] === '#' && !title) {
        title = mdText(h[2]);
        continue;
      }
      flush();
      cur = { title: mdText(h[2]), lines: [] };
    } else cur.lines.push(line);
  }
  flush();
  return finish(
    {
      title: title || name.replace(/\.(md|markdown|txt)$/i, ''),
      type: one(meta.type) || typeHint || 'personal',
      author: one(meta.author) ?? one(meta['저자']),
      refs: parseRefs(list(meta.refs ?? meta.scripture ?? meta['성경'] ?? meta['본문']).join(';'), books),
      tags: list(meta.tags ?? meta['태그']),
      topics: list(meta.topics ?? meta['주제']),
      biblio: meta.publisher || meta.year ? { publisher: one(meta.publisher), year: one(meta.year) } : undefined,
      source: { kind: 'file', name, size: file?.size ?? text.length, mime: 'text/markdown' },
      ...over,
    },
    sections.filter((s) => s.text || s.title),
    books,
    [],
    file,
  );
}

export async function fromText(name: string, text: string, books: BookName[], typeHint?: string, file?: File): Promise<Candidate> {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const first = lines.find((l) => l.trim())?.trim() ?? '';
  // 설교 원고: ‘본문: …’ 줄이 있을 때만 성경 연결 (추측 연결 금지)
  const refLine = /^\s*(?:본문|성경|말씀|Text)\s*[:：]\s*(.+)$/im.exec(text);
  const dateLine = /(\d{4})[-./년]\s?(\d{1,2})[-./월]\s?(\d{1,2})/.exec(text.slice(0, 600));
  const sections = chunk(text.trim(), { kind: 'text' });
  const c = await finish(
    {
      title: first.length <= 80 ? first : name.replace(/\.\w+$/, ''),
      type: typeHint || 'personal',
      refs: refLine ? parseRefs(refLine[1], books) : [],
      source: { kind: 'file', name, size: file?.size ?? text.length, mime: 'text/plain' },
      note: dateLine ? `원고에 적힌 날짜: ${dateLine[1]}-${dateLine[2].padStart(2, '0')}-${dateLine[3].padStart(2, '0')}` : undefined,
    },
    sections,
    books,
    [],
    file,
  );
  if (!refLine && typeHint === 'sermon') c.warnings.push('본문 범위가 적혀 있지 않아 성경 연결을 비워 두었습니다 (‘본문: 창 22:1–19’ 줄이 있으면 연결)');
  return c;
}

/** HTML: 스크립트·스타일·이벤트를 버리고 글자만 (화면에 HTML 을 그리지 않는다) */
export async function fromHtml(name: string, html: string, books: BookName[], typeHint?: string, file?: File, mime = 'text/html'): Promise<Candidate> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript,iframe,object,embed,template,svg,canvas,form,input,button').forEach((e) => e.remove());
  const title = doc.querySelector('title')?.textContent?.trim() || doc.querySelector('h1')?.textContent?.trim() || name.replace(/\.\w+$/, '');
  const author = doc.querySelector('meta[name="author"]')?.getAttribute('content')?.trim() || undefined;
  const sections: Section[] = [];
  let cur: { title?: string; parts: string[] } = { parts: [] };
  const flush = () => {
    const t = cur.parts.join('\n\n').trim();
    if (t || cur.title) sections.push(...chunk(t, { title: cur.title, kind: 'section' }));
  };
  const walk = (el: Element) => {
    for (const c of [...el.children]) {
      const tag = c.tagName;
      if (/^H[1-3]$/.test(tag)) {
        if (tag === 'H1' && c.textContent?.trim() === title) continue;
        flush();
        cur = { title: c.textContent?.trim().slice(0, 300), parts: [] };
      } else if (/^(P|LI|BLOCKQUOTE|PRE|H[4-6]|TD|TH|FIGCAPTION|DT|DD)$/.test(tag)) {
        const t = (c.textContent ?? '').replace(/[ \t]+/g, ' ').trim();
        if (t) cur.parts.push(tag === 'LI' ? `• ${t}` : t);
      } else walk(c);
    }
  };
  walk(doc.body);
  flush();
  if (!sections.length) sections.push(...chunk((doc.body.textContent ?? '').trim(), { kind: 'text' }));
  return finish({ title, type: typeHint || 'external', author, source: { kind: 'file', name, size: file?.size ?? html.length, mime } }, sections, books, [], file);
}

// ── JSON / Reader .js ──
type Obj = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
const arr = (v: unknown) => (Array.isArray(v) ? (v as Obj[]) : []);

/** WORBS·JudeBible Reader 투영 (JBC_PASSAGE_READER_COMMENTARY_v1 등) — 출처 ID·해시·승인·공개 상태를 그대로 보존 */
async function fromReader(o: Obj, name: string, books: BookName[]): Promise<Candidate> {
  const p = (o.passage ?? {}) as Obj;
  const book = typeof p.book === 'string' ? books.find((b) => b.id === (p.book as string).toUpperCase())?.id ?? null : null;
  const passage: ScriptureRange[] = book && Number.isInteger(p.chapter) ? [{ book, c1: p.chapter as number, ...(Number.isInteger(p.v1) ? { v1: p.v1 as number } : {}), ...(Number.isInteger(p.v2) ? { v2: p.v2 as number } : {}) }] : [];
  const sections: Section[] = [];
  const ov = Array.isArray(o.overview) ? (o.overview as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  if (ov.length) sections.push({ title: '개관', kind: 'overview', text: ov.join('\n\n'), refs: passage });
  if (s(o.centralMessage)) sections.push({ title: '중심 메시지', kind: 'overview', text: s(o.centralMessage)!, refs: passage });
  const keyVerses = Array.isArray(o.keyVerses) ? o.keyVerses : [];
  const keyRefs = dedupeRanges(keyVerses.flatMap((entry): ScriptureRange[] => {
    if (typeof entry === 'string') return parseRefs(entry, books);
    if (typeof entry !== 'number' || !Number.isInteger(entry) || entry < 1 || !passage[0]) return [];
    return [{ book: passage[0].book, c1: passage[0].c1, v1: entry }];
  }));
  if (keyRefs.length) sections.push({ title: '핵심 구절', kind: 'section', text: keyRefs.map((ref) => formatRange(ref, books)).join('\n'), refs: keyRefs });
  for (const sec of arr(o.sections)) {
    const refs: ScriptureRange[] = book && Number.isInteger(p.chapter) && Number.isInteger(sec.v1) ? [{ book, c1: p.chapter as number, v1: sec.v1 as number, ...(Number.isInteger(sec.v2) ? { v2: sec.v2 as number } : {}) }] : [];
    const paras = Array.isArray(sec.paragraphs) ? (sec.paragraphs as unknown[]).filter((x): x is string => typeof x === 'string') : s(sec.text) ? [s(sec.text)!] : [];
    sections.push({ title: s(sec.title), kind: 'section', text: paras.join('\n\n'), refs });
  }
  const cards = arr(o.lexicalCards);
  if (cards.length)
    sections.push({
      title: '원어 카드',
      kind: 'lexical',
      text: cards.map((c) => [s(c.form) ?? s(c.lemma), s(c.transliteration) && `(${s(c.transliteration)})`, s(c.gloss) && `— ${s(c.gloss)}`, s(c.morphology) && `[${s(c.morphology)}]`, Number.isInteger(c.verse) ? `${c.verse}절` : '', s(c.note) && `\n${s(c.note)}`].filter(Boolean).join(' ')).join('\n\n'),
      refs: passage,
    });
  const cautions = Array.isArray(o.cautions) ? (o.cautions as unknown[]).map((c) => (typeof c === 'string' ? c : s((c as Obj).text) ?? '')).filter(Boolean) : [];
  if (cautions.length) sections.push({ title: '해석상 주의', kind: 'caution', text: cautions.map((c) => `• ${c}`).join('\n') });
  const links = arr(o.canonicalLinks);
  if (links.length) sections.push({ title: '관련 본문', kind: 'link', text: links.map((l) => `${s(l.ref) ?? ''} — ${s(l.note) ?? ''}`).join('\n') });
  // 그 밖의 형식(인물 프로필 등): 문자열 본문을 가진 필드를 순서대로
  if (!sections.length)
    for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v.length > 40 && !/sha|path|id$|status|schema|release/i.test(k)) sections.push({ title: k, kind: 'section', text: v });
  const researchId = s(o.researchId);
  const c = await finish(
    {
      title: s(o.title) ?? researchId ?? name,
      type: 'worbs',
      refs: passage,
      crossRefs: dedupeRanges(links.flatMap((l) => parseRefs(s(l.ref) ?? '', books))),
      lemmas: cards.flatMap((x) => [s(x.lemma), s(x.form)].filter((v): v is string => !!v)),
      topics: Array.isArray(o.topics) ? o.topics.filter((topic): topic is string => typeof topic === 'string') : [],
      version: s(o.version),
      authority: {
        professionalStatus: s(o.professionalStatus),
        qualityStatus: s(o.qualityStatus),
        projectionStatus: s(o.projectionStatus),
        externalRelease: s(o.externalRelease),
      },
      // 원 프로젝트가 외부 공개를 허락하지 않은 자료는 공개 내보내기를 막는다
      rights: /NOT_AUTHORIZED|RESTRICT|PRIVATE/i.test(s(o.externalRelease) ?? '') ? 'restricted' : 'unknown',
      source: { kind: 'package', name, external: researchId ? { system: 'WORBS', id: researchId, part: passage[0] ? `${passage[0].book} ${passage[0].c1}${passage[0].v1 ? `:${passage[0].v1}` : ''}` : undefined, version: s(o.version), sourcePath: s(o.sourcePath), sourceSha256: s(o.sourceSha256) ?? s(o.sha256), schema: s(o.schema) } : undefined },
    },
    sections,
    books,
  );
  if (!researchId) c.warnings.push('연구 ID(researchId)가 없어 갱신·중복 판정이 내용 해시로만 됩니다');
  if (!passage.length) c.warnings.push('본문 범위(passage)가 없어 성경 연결을 비워 두었습니다');
  return c;
}

const BOOKCAFE_TYPE: [RegExp, string][] = [
  [/^ATLAS/, 'geography'],
  [/^(CHRONOLOGY|DAILY_LIFE|ARCHAEOLOGY|ANCIENT)/, 'history'],
];
async function fromBookCafe(lib: Obj, name: string, books: BookName[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const it of arr(lib.items)) {
    const id = s(it.id);
    const content = s(it.content) ?? s(it.summary) ?? '';
    if (!id || !content) continue;
    const c = await fromMarkdown(s(it.filename) ?? `${id}.md`, content, books, 'external');
    const prefix = (s(it.filename) ?? id).toUpperCase();
    c.resource.type = BOOKCAFE_TYPE.find(([re]) => re.test(prefix))?.[1] ?? 'external';
    c.resource.title = s(it.title) ?? c.resource.title;
    c.resource.topics = [s(it.categoryLabel), s(it.period)].filter((x): x is string => !!x);
    c.resource.rights = 'unknown';
    c.resource.source = { kind: 'package', name, external: { system: 'BookCafe', id, version: s(it.date), schema: 'library.json' } };
    c.resource.version = s(it.date);
    out.push(c);
  }
  return out;
}

/** BibleNote 서재 내보내기 / 일반 자료 JSON */
async function fromGeneric(o: Obj, name: string, books: BookName[]): Promise<Candidate> {
  const sections: Section[] = Array.isArray(o.sections)
    ? arr(o.sections).map((x) => ({ title: s(x.title), text: s(x.text) ?? '', page: Number.isInteger(x.page) ? (x.page as number) : undefined, printed: s(x.printed), kind: 'section' as const }))
    : chunk(s(o.content) ?? s(o.text) ?? s(o.body) ?? '', { kind: 'text' });
  return finish(
    {
      title: s(o.title) ?? name,
      type: s(o.type) ?? s(o.resourceType) ?? 'external',
      author: s(o.author),
      refs: typeof o.refs === 'string' ? parseRefs(o.refs, books) : Array.isArray(o.refs) ? parseRefs((o.refs as unknown[]).filter((x): x is string => typeof x === 'string').join(';'), books) : [],
      tags: Array.isArray(o.tags) ? (o.tags as unknown[]).filter((x): x is string => typeof x === 'string') : [],
      topics: Array.isArray(o.topics) ? (o.topics as unknown[]).filter((x): x is string => typeof x === 'string') : [],
      version: s(o.version),
      source: { kind: 'package', name, external: s(o.id) ? { system: s(o.system) ?? 'JSON', id: s(o.id)!, version: s(o.version) } : undefined },
    },
    sections,
    books,
  );
}

export async function fromJson(name: string, text: string, books: BookName[]): Promise<ImportResult> {
  let data: unknown;
  try {
    data = /\.js$/i.test(name) ? parseJsLiteral(text) : JSON.parse(text);
  } catch (e) {
    throw new Error(`${name}: ${/\.js$/i.test(name) ? '스크립트 형식이라 읽지 않았습니다 — 데이터 리터럴(window.X = {...})만 읽습니다' : 'JSON 을 읽을 수 없습니다'} (${(e as Error).message})`);
  }
  const o = data as Obj;
  // OCR·페이지 색인 패키지
  if (o && !Array.isArray(o) && Array.isArray(o.pages) && (s(o.schema)?.includes('ocr') || arr(o.pages).every((p) => Number.isInteger(p.page) && typeof p.text === 'string'))) {
    const f = (o.file ?? {}) as Obj;
    return {
      kind: 'ocr',
      name,
      fileSha256: s(f.sha256) ?? s(o.fileSha256),
      fileName: s(f.name) ?? s(o.fileName),
      engine: s(o.engine),
      pages: arr(o.pages).map((p) => ({ page: p.page as number, printed: s(p.printed) ?? (Number.isInteger(p.printed) ? String(p.printed) : undefined), text: s(p.text) ?? '' })),
    };
  }
  const items: Candidate[] = [];
  const list_ = Array.isArray(o) ? (o as Obj[]) : Array.isArray(o.resources) ? arr(o.resources) : null;
  if (o && !Array.isArray(o) && Array.isArray(o.items) && (s(o.libraryName) || arr(o.items).some((x) => s(x.content)))) items.push(...(await fromBookCafe(o, name, books)));
  else if (list_) for (const x of list_) items.push(await (s(x.schema)?.startsWith('JBC_') || s(x.researchId) ? fromReader(x, name, books) : fromGeneric(x, name, books)));
  else if (s(o.schema)?.startsWith('JBC_') || s(o.researchId)) items.push(await fromReader(o, name, books));
  else items.push(await fromGeneric(o, name, books));
  return { kind: 'resources', items };
}

// ── PDF (pdf.js, 필요할 때만 불러옴) ──
export async function loadPdfjs() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}
export async function openPdf(data: ArrayBuffer) {
  const pdfjs = await loadPdfjs();
  // 글꼴·스크립트 평가 끔 (문서 안의 스크립트를 실행하지 않음)
  return pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, enableXfa: false }).promise;
}
export async function fromPdf(file: File, books: BookName[], typeHint?: string, onProgress?: (n: number, total: number) => void): Promise<Candidate> {
  const buf = await file.arrayBuffer();
  const fileHash = await sha256(buf);
  const doc = await openPdf(buf.slice(0));
  const sections: Section[] = [];
  let textPages = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let t = '';
    for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) if (typeof it.str === 'string') t += it.str + (it.hasEOL ? '\n' : '');
    t = t.replace(/[ \t]+\n/g, '\n').trim();
    if (t.replace(/\s/g, '').length > 20) textPages++;
    sections.push({ page: i, kind: 'page', text: t });
    page.cleanup();
    if (i % 10 === 0) onProgress?.(i, doc.numPages);
  }
  let toc: { title: string; page: number }[] | undefined;
  try {
    const outline = await doc.getOutline();
    if (outline?.length) {
      toc = [];
      const walk = async (items: { title: string; dest: unknown; items?: unknown[] }[]) => {
        for (const it of items.slice(0, 500)) {
          try {
            const dest = typeof it.dest === 'string' ? await doc.getDestination(it.dest) : (it.dest as unknown[]);
            if (dest?.[0]) toc!.push({ title: it.title, page: (await doc.getPageIndex(dest[0] as never)) + 1 });
          } catch {
            /* 대상이 깨진 목차 항목은 건너뜀 */
          }
          if (it.items?.length) await walk(it.items as never);
        }
      };
      await walk(outline as never);
    }
  } catch {
    /* 목차 없음 */
  }
  const info = ((await doc.getMetadata().catch(() => null))?.info ?? {}) as { Title?: string; Author?: string };
  const scanned = textPages < Math.max(1, doc.numPages * 0.2);
  const c = await finish(
    {
      title: info.Title?.trim() || file.name.replace(/\.pdf$/i, ''),
      type: typeHint || 'external',
      author: info.Author?.trim() || undefined, // 파일 정보에 있을 때만
      biblio: { pages: doc.numPages, toc },
      source: { kind: 'file', name: file.name, size: file.size, mime: 'application/pdf' },
      pdf: { pages: doc.numPages, textPages },
      ocr: scanned ? 'needed' : undefined,
      file: { stored: false, fileHash },
    },
    scanned ? [] : sections,
    books,
    scanned ? ['검색 가능한 글자가 거의 없는 스캔 PDF 입니다 — OCR 이 필요합니다. 외부에서 만든 OCR·페이지 색인 패키지(JSON)를 가져와 붙일 수 있습니다'] : [],
    file,
  );
  // 스캔 PDF 도 쪽 목록은 남긴다 (본문 없이)
  if (scanned) c.resource.sections = sections.map((x) => ({ page: x.page, kind: 'page' }));
  void doc.destroy();
  return c;
}

// ── DOCX (mammoth, 필요할 때만) ──
export async function fromDocx(file: File, books: BookName[], typeHint?: string): Promise<Candidate> {
  const mammoth = (await import('mammoth')) as unknown as { convertToHtml: (i: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string; messages: { message: string }[] }> };
  const buf = await file.arrayBuffer();
  const r = await mammoth.convertToHtml({ arrayBuffer: buf });
  const c = await fromHtml(file.name, r.value, books, typeHint, file, file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  c.resource.file = { stored: false, fileHash: await sha256(buf) };
  // 설교 원고: ‘본문:’ 줄이 있을 때만 연결
  const all = c.sections.map((x) => x.text).join('\n');
  const refLine = /^\s*(?:본문|성경|말씀|Text)\s*[:：]\s*(.+)$/im.exec(all);
  if (refLine) c.resource.refs = parseRefs(refLine[1], books);
  else if (typeHint === 'sermon') c.warnings.push('본문 범위가 적혀 있지 않아 성경 연결을 비워 두었습니다');
  const date = /(\d{4})[-./년]\s?(\d{1,2})[-./월]\s?(\d{1,2})/.exec(all.slice(0, 800));
  if (date) c.resource.note = `원고에 적힌 날짜: ${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`;
  if (r.messages.length) c.warnings.push(`변환 참고: ${r.messages.slice(0, 3).map((m) => m.message).join(' / ')}`);
  return c;
}

/** 원본 파일 참조만 등록 (내용을 가져오지 않음) — 파일 이름·크기·해시만 */
export async function referenceOnly(file: File, books: BookName[], typeHint?: string): Promise<Candidate> {
  const fileHash = await sha256(await file.arrayBuffer());
  const c = await finish({ title: file.name.replace(/\.\w+$/, ''), type: typeHint || 'external', source: { kind: 'reference', name: file.name, size: file.size, mime: file.type }, file: { stored: false, fileHash } }, [], books, [], file);
  c.resource.hash = `file:${fileHash}`;
  return c;
}
export async function fromImage(file: File, books: BookName[]): Promise<Candidate> {
  const c = await referenceOnly(file, books, 'visual');
  c.resource.type = 'visual';
  return c;
}
export async function fromUrl(url: string, title: string, books: BookName[], typeHint?: string): Promise<Candidate> {
  // 주소만 기록한다 — 내용을 내려받지 않는다 (외부 전송·수집 없음)
  if (!/^https?:\/\//i.test(url)) throw new Error('http(s) 주소만 등록할 수 있습니다');
  const c = await finish({ title: title.trim() || url, type: typeHint || 'external', source: { kind: 'url', url } }, [], books);
  c.resource.hash = `url:${await sha256(url)}`;
  return c;
}
/** 발췌 붙여넣기: 책의 일부를 출처와 함께 등록 */
export async function fromExcerpt(f: { title: string; author?: string; text: string; page?: string; refs?: string; type?: string }, books: BookName[]): Promise<Candidate> {
  const page = f.page?.trim() || undefined;
  return finish({ title: f.title.trim() || '발췌', type: f.type || 'reading-note', author: f.author?.trim() || undefined, refs: f.refs ? parseRefs(f.refs, books) : [], source: { kind: 'excerpt' } }, chunk(f.text, { kind: 'text', printed: page }), books);
}

export async function importFile(file: File, books: BookName[], opts: { type?: string; mode: 'content' | 'reference' }): Promise<ImportResult> {
  const name = file.name;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (opts.mode === 'reference') return { kind: 'resources', items: [await (file.type.startsWith('image/') ? fromImage(file, books) : referenceOnly(file, books, opts.type))] };
  if (ext === 'md' || ext === 'markdown') return { kind: 'resources', items: [await fromMarkdown(name, await file.text(), books, opts.type, file)] };
  if (ext === 'txt') return { kind: 'resources', items: [await fromText(name, await file.text(), books, opts.type, file)] };
  if (ext === 'html' || ext === 'htm') return { kind: 'resources', items: [await fromHtml(name, await file.text(), books, opts.type, file)] };
  if (ext === 'json' || ext === 'js') return fromJson(name, await file.text(), books);
  if (ext === 'pdf') return { kind: 'resources', items: [await fromPdf(file, books, opts.type)] };
  if (ext === 'docx') return { kind: 'resources', items: [await fromDocx(file, books, opts.type)] };
  if (file.type.startsWith('image/')) return { kind: 'resources', items: [await fromImage(file, books)] };
  throw new Error(`${name}: 아직 지원하지 않는 형식입니다 (CSV·DOC·EPUB 등은 원본 참조 등록만 가능)`);
}
