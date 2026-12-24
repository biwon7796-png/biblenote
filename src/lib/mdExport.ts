/**
 * 자료 유형별 Markdown 내보내기 — 아이디어 노트 · 연구 노트 · 연구 서재 텍스트 자료 · 장 개요 · 관련 본문 연결 · 설교.
 *
 * 문서 하나 = YAML 머리 정보 + `# 제목` + 본문. 머리 정보에는 외부 AI · Notion · Obsidian 이 문맥을 알 수 있게
 * 자료 유형 · 관련 성경 본문 · 태그 · 출처 · 저자/AI · 연구 날짜를 적는다.
 * 원본은 읽기만 한다 (고치거나 지우지 않음). 그림은 data: 로 파일 안에 넣거나, ZIP 의 images/ 폴더로 따로 낸다
 * — 이 기기 밖에서는 열리지 않는 blob: 주소는 내보내지 않는다.
 */
import type { StudyNote, VerseRef } from '../types';
import type { IdeaRecord } from '../ideas/model';
import { originLabel } from '../ideas/model';
import { citation, displayGroupLabel, displayGroupOf, displayTypeLabel, formatRange, ORIGIN_LABEL, RIGHTS_LABEL, type BookName, type Resource, type ResourceType, type ScriptureRange, type Section } from '../library/model';
import { relationLabel, type PassageLink } from './passageLinks';
import { STATUS_LABEL, typeLabel, type Sermon } from '../sermon/model';
import { escapeMd, exportBase, frontMatter, htmlToMarkdown, plainToMarkdown, type FmValue, type ImageOut } from './markdown';
import { makeZip } from './zip';

export type ImageMode = 'inline' | 'files' | 'none';

export interface MdDocOut {
  /** 파일 이름 바탕 (확장자 없이) */
  name: string;
  title: string;
  meta: Record<string, FmValue>;
  /** 머리 정보 · 제목을 뺀 본문 */
  body: string;
  lost: Set<string>;
  files: { name: string; data: Uint8Array }[];
  /** (target 'html') 서식 본문 — 본문의 RICH_MARK 자리에 들어간다 (정제된 HTML) */
  rich?: string[];
  /** 자료 유형 열쇠 (idea · study · library · outline · links · sermon · notes) */
  kind?: string;
}

/** Word · 인쇄용(target 'html')에서 서식 본문이 들어갈 자리 — 글자 · 숫자만이라 Markdown 변환에서 그대로 남는다 */
export const RICH_MARK = 'BNRICHBODY7F3A';

export interface ExportEnv {
  refLabel: (refs: VerseRef[]) => string;
  books: BookName[];
  images: ImageMode;
  /** 묶음 파일 안에서는 본문 제목을 한 단계 내린다 */
  headingShift?: number;
  /**
   * 'md'(기본): Stage 2 Markdown. 'html': Word · 인쇄용 — 서식 본문은 Markdown 으로 바꾸지 않고 정제된 HTML 그대로 둔다
   * (형광펜 · 글자색 · 밑줄 · 정렬 · 병합 칸이 Word · PDF 에서 살아 있게).
   */
  target?: 'md' | 'html';
  /** 설교 자료(연구 자료 목록) 포함 — 기본 포함 */
  materials?: boolean;
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
async function imageFor(id: string, mode: ImageMode): Promise<ImageOut> {
  if (mode === 'none') return { src: null };
  const { getImage, imageDataUrl } = await import('../editor/images');
  if (mode === 'inline') return { src: await imageDataUrl(id) };
  const r = await getImage(id);
  if (!r?.blob) return { src: null };
  const name = `images/${id}.${EXT[r.blob.type] ?? 'png'}`;
  return { src: name, file: { name, data: new Uint8Array(await r.blob.arrayBuffer()) } };
}

/** 제목 단계 내리기 (h1 → h2 …, 최대 h6) — Word · 인쇄 문서에서 자료 제목(h1) 아래로 */
function shiftHeadings(html: string, by: number): string {
  if (!by) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const h of [...doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6')]) {
    const n = doc.createElement(`h${Math.min(6, Number(h.tagName[1]) + by)}`);
    for (const a of [...h.attributes]) n.setAttribute(a.name, a.value);
    while (h.firstChild) n.appendChild(h.firstChild);
    h.replaceWith(n);
  }
  return doc.body.innerHTML;
}

/** 그림 빼기(Word · 인쇄): 그림 자리에 설명 글만 */
function dropImages(html: string): string {
  if (!html.includes('data-bn-image')) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const f of [...doc.body.querySelectorAll('figure[data-bn-image]')]) {
    const t = [f.getAttribute('data-title'), f.getAttribute('data-caption') || f.getAttribute('data-alt')].filter(Boolean).join(' — ');
    const p = doc.createElement('p');
    const em = doc.createElement('em');
    em.textContent = `[그림${t ? `: ${t}` : ''}]`;
    p.appendChild(em);
    f.replaceWith(p);
  }
  return doc.body.innerHTML;
}

/**
 * minLevel: target 'html'(Word · 인쇄)에서 서식 본문의 가장 큰 제목이 놓일 단계 — 자료 제목(h1) 바로 아래 본문이면 2,
 * 설교 ‘원고’(h2) 아래면 3. 제목 단계가 건너뛰지 않게(h1 → h3) 본문의 가장 큰 제목을 그 단계로 맞춘다.
 */
async function richBody(rich: string | undefined, plain: string, env: ExportEnv, minLevel = 2): Promise<MdResultX> {
  if (rich && rich.replace(/<[^>]*>/g, '').trim() + (rich.includes('data-bn-image') ? 'x' : '')) {
    const { sanitizeRich } = await import('../editor/format');
    if (env.target === 'html') {
      const clean = sanitizeRich(rich);
      const top = Math.min(9, ...[...clean.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1])));
      let html = shiftHeadings(clean, top < 9 ? Math.max(0, minLevel - top) : 0);
      if (env.images === 'none') html = dropImages(html);
      return { md: RICH_MARK, lost: new Set<string>(), files: [], rich: [html] };
    }
    return htmlToMarkdown(sanitizeRich(rich), { image: (id) => imageFor(id, env.images), headingShift: env.headingShift });
  }
  return { md: plainToMarkdown(plain), lost: new Set<string>(), files: [] };
}
type MdResultX = { md: string; lost: Set<string>; files: { name: string; data: Uint8Array }[]; rich?: string[] };
const verseRanges = (refs: VerseRef[], env: ExportEnv) => {
  // 이어진 절은 한 범위로 (창세기 22:1–3), 나머지는 따로
  const out: VerseRef[][] = [];
  for (const r of refs) {
    const g = out[out.length - 1];
    const last = g?.[g.length - 1];
    if (last && last.book === r.book && last.chapter === r.chapter && r.verse === last.verse + 1) g.push(r);
    else out.push([r]);
  }
  return out.map((g) => env.refLabel(g));
};
const rangeLabels = (rs: ScriptureRange[], env: ExportEnv) => rs.map((r) => formatRange(r, env.books));
const day = (iso?: string) => (iso ? iso.slice(0, 10) : undefined);

// ── 유형별 ───────────────────────────────────────────────────────

export async function ideaDoc(r: IdeaRecord, env: ExportEnv): Promise<MdDocOut> {
  const b = await richBody(r.rich, r.body, env, 2);
  return {
    name: exportBase(r.title, '아이디어노트'),
    title: r.title || '제목 없는 아이디어 노트',
    meta: {
      title: r.title || '제목 없는 아이디어 노트',
      type: '아이디어 노트',
      scripture: verseRanges(r.refs, env),
      tags: r.tags,
      origin: originLabel(r.origin) || undefined,
      author: r.author,
      source: r.source,
      date: r.studiedAt,
      links: r.links.map((l) => (l.title ? `${l.title} <${l.url}>` : l.url)),
      created: day(r.createdAt),
      updated: day(r.updatedAt),
      biblenote: `idea/${r.id}`,
    },
    body: b.md,
    lost: b.lost,
    files: b.files,
    rich: b.rich,
    kind: 'idea',
  };
}

export async function studyDoc(n: StudyNote, env: ExportEnv, chapterLabel: string): Promise<MdDocOut> {
  const b = await richBody(n.rich, n.body, env, 2);
  const sources = (n.sources ?? []).map((s) => [s.author, `『${s.title}』`, s.publisher, s.year, s.page ? `${s.page}쪽` : ''].filter(Boolean).join(', '));
  return {
    name: exportBase(n.title, '연구노트'),
    title: n.title.trim() || '제목 없는 연구 노트',
    meta: {
      title: n.title.trim() || '제목 없는 연구 노트',
      type: '연구 노트',
      scripture: n.refs?.length ? verseRanges(n.refs, env) : [chapterLabel],
      tags: n.tags ?? [],
      sources,
      created: day(n.createdAt),
      updated: day(n.updatedAt),
      biblenote: `study/${n.id}`,
    },
    body: b.md,
    lost: b.lost,
    files: b.files,
    rich: b.rich,
    kind: 'study',
  };
}

/** 연구 서재 텍스트 자료 — 원래 유형 · 연구 ID · 버전 · 승인 표기는 원본 그대로 적는다 (승인을 새로 매기지 않음) */
export function libraryDoc(r: Resource, sections: Section[], types: ResourceType[], env: ExportEnv): MdDocOut {
  const shift = env.headingShift ?? 0;
  const h = (n: number) => '#'.repeat(Math.min(6, n + shift));
  const body = sections
    .filter((s) => s.text?.trim() || s.title)
    .map((s) => {
      const where = [s.printed ? `${s.printed}쪽` : s.page ? `PDF ${s.page}쪽` : '', s.refs?.length ? rangeLabels(s.refs, env).join('; ') : ''].filter(Boolean).join(' · ');
      return [s.title ? `${h(2)} ${escapeMd(s.title)}` : '', where ? `*${escapeMd(where)}*` : '', plainToMarkdown(s.text ?? '')].filter(Boolean).join('\n\n');
    })
    .join('\n\n');
  const a = r.authority;
  const lost = new Set<string>();
  if (r.pdf || r.source.kind === 'file') lost.add('원본 파일의 쪽 모양 · 그림 (추출한 글자만)');
  return {
    name: exportBase(r.title, '서재자료'),
    title: r.title,
    meta: {
      title: r.title,
      type: displayTypeLabel(types, r.type),
      category: displayGroupLabel(displayGroupOf(types, r.type)),
      original_type: r.type,
      author: r.author,
      citation: citation(r),
      scripture: rangeLabels(r.refs, env),
      tags: r.tags,
      topics: r.topics,
      rights: RIGHTS_LABEL[r.rights],
      origin: r.origin ? ORIGIN_LABEL[r.origin] : r.source.external ? ORIGIN_LABEL.external : undefined,
      research_id: r.source.external?.id,
      system: r.source.external?.system,
      version: r.version ?? r.source.external?.version,
      professional_status: a?.professionalStatus,
      quality_status: a?.qualityStatus,
      url: r.source.kind === 'url' ? r.source.url : undefined,
      note: r.note,
      imported: day(r.importedAt),
      updated: day(r.updatedAt),
      biblenote: `library/${r.id}`,
    },
    body,
    lost,
    files: [],
    kind: 'library',
  };
}

/** 장 개요 · 문학 단위 (서재에 저장된 개요 자료: 개관 · 중심 메시지 · 단위 · 핵심 구절) */
export function outlineDoc(r: Resource, sections: Section[], types: ResourceType[], env: ExportEnv): MdDocOut {
  const shift = env.headingShift ?? 0;
  const h = (n: number) => '#'.repeat(Math.min(6, n + shift));
  const parts: string[] = [];
  const overview = sections.filter((s) => s.kind === 'overview');
  const keys = sections.find((s) => s.title === '핵심 구절');
  const units = sections.filter((s) => s.kind !== 'overview' && s !== keys);
  for (const s of overview) parts.push(`${h(2)} ${escapeMd(s.title === '개관' ? '장 개요' : s.title ?? '개요')}`, plainToMarkdown(s.text));
  if (units.length) {
    parts.push(`${h(2)} 문학 단위`);
    parts.push(
      units
        .map((u, i) => {
          const range = u.refs?.length ? rangeLabels(u.refs, env).join('; ') : '';
          const head = `${i + 1}. **${escapeMd(u.title ?? `단위 ${i + 1}`)}**${range ? ` (${escapeMd(range)})` : ''}`;
          return u.text?.trim() ? `${head}\n   ${plainToMarkdown(u.text).replace(/\n/g, '\n   ')}` : head;
        })
        .join('\n'),
    );
  }
  if (keys?.refs?.length) parts.push(`${h(2)} 핵심 구절`, rangeLabels(keys.refs, env).map((k) => `- ${escapeMd(k)}`).join('\n'));
  if (r.topics.length) parts.push(`${h(2)} 핵심 주제`, r.topics.map((t) => `- ${escapeMd(t)}`).join('\n'));
  if (r.note && r.origin) parts.push(`${h(2)} 참고 출처`, plainToMarkdown(r.note));
  const base = libraryDoc(r, [], types, env);
  return {
    ...base,
    name: exportBase(r.title, '설교개요'),
    meta: { ...base.meta, type: '장 개요 · 문학 단위', category: undefined, original_type: r.origin ? undefined : r.type, note: undefined, biblenote: `outline/${r.id}` },
    body: parts.join('\n\n'),
    lost: new Set(),
    kind: 'outline',
  };
}

/** 관련 본문 연결 (여러 개를 한 문서로) */
export function linksDoc(links: PassageLink[], title: string, env: ExportEnv, noteTitle: (id: string) => string | undefined): MdDocOut {
  const body = links
    .map((l) => {
      const ends = `**${escapeMd(formatRange(l.from, env.books))}** ↔ ${l.to.map((t) => escapeMd(formatRange(t, env.books))).join('; ')}`;
      const rel = relationLabel(l.relation);
      const lines = [`- ${ends}${rel ? ` — ${escapeMd(rel)}` : ''}`];
      if (l.reason) lines.push(`  - 연결 이유: ${escapeMd(l.reason).replace(/\n+/g, ' ')}`);
      const nt = l.noteId ? noteTitle(l.noteId) : undefined;
      if (nt) lines.push(`  - 관련 연구 노트: ${escapeMd(nt)}`);
      return lines.join('\n');
    })
    .join('\n');
  const ends = [...new Set(links.flatMap((l) => [l.from, ...l.to]).map((r) => formatRange(r, env.books)))];
  return {
    name: exportBase(title, '본문연결'),
    title,
    meta: { title, type: '관련 본문 연결', scripture: ends, count: links.length, note: '연결 관계는 사용자의 연구 판단 표시입니다 (앱이 검증한 결과가 아님).', biblenote: links.length === 1 ? `xref/${links[0].id}` : undefined },
    body,
    lost: new Set(),
    files: [],
    kind: 'links',
  };
}

export async function sermonDoc(s: Sermon, env: ExportEnv): Promise<MdDocOut> {
  const shift = env.headingShift ?? 0;
  const h = (n: number) => '#'.repeat(Math.min(6, n + shift));
  const parts: string[] = [];
  if (s.message.trim()) parts.push(`${h(2)} 핵심 메시지`, plainToMarkdown(s.message));
  if (s.outline.length) {
    parts.push(`${h(2)} 개요`);
    parts.push(
      s.outline
        .map((b, i) => {
          const head = `${i + 1}. **${escapeMd([b.label, b.title].filter(Boolean).join('. ') || `구성 ${i + 1}`)}**`;
          return b.body.trim() ? `${head}\n   ${plainToMarkdown(b.body).replace(/\n/g, '\n   ')}` : head;
        })
        .join('\n'),
    );
  }
  const m = await richBody(s.manuscript.rich, s.manuscript.body, { ...env, headingShift: shift + 2 }, 3 + shift);
  if (m.md.trim()) parts.push(`${h(2)} 원고`, m.md);
  if (s.materials.length && env.materials !== false) {
    parts.push(`${h(2)} 설교 자료`);
    for (const x of s.materials) {
      const src = x.source;
      const from = !src ? '' : src.kind === 'verse' ? env.refLabel(src.refs) : src.kind === 'study' ? `연구 노트 ‘${src.title}’` : src.kind === 'library' ? `연구 서재 ‘${src.title}’${src.locator ? ` ${src.locator}` : ''}` : src.kind === 'idea' ? `아이디어 노트 ‘${src.title}’` : `설교 ‘${src.title}’`;
      parts.push(
        [`${h(3)} ${escapeMd(x.title || typeLabel(x.type))}`, `*${escapeMd([typeLabel(x.type), from ? `출처: ${from}` : ''].filter(Boolean).join(' · '))}*`, x.excerpt.trim() ? plainToMarkdown(x.excerpt).split('\n').map((l) => `> ${l}`).join('\n') : '', x.note.trim() ? `설교 활용: ${plainToMarkdown(x.note)}` : '']
          .filter(Boolean)
          .join('\n\n'),
      );
    }
  }
  return {
    name: exportBase(s.title, '설교원고'),
    title: s.title || '제목 없는 설교',
    meta: {
      title: s.title || '제목 없는 설교',
      type: '설교',
      scripture: s.mainRefs.length ? verseRanges(s.mainRefs, env) : [],
      related: verseRanges(s.relatedRefs, env),
      date: s.date || undefined,
      service: s.service,
      audience: s.audience,
      status: STATUS_LABEL[s.status],
      tags: s.tags,
      created: day(s.createdAt),
      updated: day(s.updatedAt),
      biblenote: `sermon/${s.id}`,
    },
    body: parts.join('\n\n'),
    lost: m.lost,
    files: m.files,
    rich: m.rich,
    kind: 'sermon',
  };
}

/** 개인 성경 필기 — 한 장의 밑줄 · 형광펜 · 필기 (본문 글은 고른 경우에만, 번역본 표기와 함께) */
export interface NotesVerse {
  v: number;
  /** 절 본문 (넣기로 한 경우만) */
  text?: string;
  marks: { quote: string; kind: 'underline' | 'highlight' }[];
  notes: { text: string; quote?: string }[];
}
export function notesDoc(o: { label: string; key: string; translation: string; verses: NotesVerse[]; notice?: string; created?: string; updated?: string }, env: ExportEnv): MdDocOut {
  const title = `${o.label} 필기`;
  const body = o.verses
    .map((x) => {
      const lines = [`**${x.v}절**${x.text ? ` ${escapeMd(x.text)}` : ''}`];
      const items: string[] = [];
      for (const m of x.marks) items.push(`- ${m.kind === 'highlight' ? '형광펜' : '밑줄'}: ‘${escapeMd(m.quote)}’`);
      for (const n of x.notes) items.push(`- 필기${n.quote ? ` (‘${escapeMd(n.quote)}’)` : ''}: ${escapeMd(n.text).replace(/\n+/g, ' / ')}`);
      return [lines.join(''), items.join('\n')].filter(Boolean).join('\n\n');
    })
    .join('\n\n');
  const withNotice = o.notice && o.verses.some((x) => x.text) ? `${body}\n\n*성경 본문: ${escapeMd(o.notice)}*` : body;
  return {
    name: exportBase(title, '개인필기'),
    title,
    meta: {
      title,
      type: '개인 성경 필기',
      scripture: [o.label],
      translation: o.translation,
      count: o.verses.length,
      created: day(o.created),
      updated: day(o.updated),
      biblenote: `notes/${o.key}`,
    },
    body: withNotice,
    lost: new Set(env.target === 'html' ? [] : ['밑줄 · 형광펜 색 (어느 글자에 그었는지는 따옴표로 남김)']),
    files: [],
    kind: 'notes',
  };
}

/** 성경 본문 글을 문서 앞에 넣기 (Markdown 용 — Word · 인쇄는 docModel.verseHtml) */
export function scriptureMd(blocks: { label: string; verses: { v: number; c?: number; t: string }[]; more?: number }[], notice: string): string {
  if (!blocks.length) return '';
  return (
    blocks.map((b) => `> **${escapeMd(b.label)}** ${b.verses.map((x) => `<sup>${x.c ? `${x.c}:` : ''}${x.v}</sup>${escapeMd(x.t)}`).join(' ')}${b.more ? ` … (${b.more}절 더 있음)` : ''}`).join('\n>\n') +
    (notice ? `\n\n*성경 본문: ${escapeMd(notice)}*` : '')
  );
}

// ── 묶기 · 파일 ─────────────────────────────────────────────────

/** 문서 하나 → Markdown 파일 내용 */
export const docText = (d: MdDocOut) => `${frontMatter({ ...d.meta, exported: new Date().toISOString().slice(0, 10) })}# ${escapeMd(d.title)}\n\n${d.body ? `${d.body}\n` : ''}`;

/** 여러 문서 → 한 Markdown 파일 (AI 에 한 번에 주기 좋게). 문서마다 # 제목 + 정보 목록 + 본문 (본문 제목은 한 단계 내려 둔다) */
export function combinedText(docs: MdDocOut[], title: string): string {
  const head = frontMatter({ title, type: `${docs.length}개 묶음`, exported: new Date().toISOString().slice(0, 10) });
  const one = (d: MdDocOut) => {
    const info = Object.entries(d.meta)
      .filter(([k, v]) => k !== 'title' && k !== 'biblenote' && v != null && v !== '' && !(Array.isArray(v) && !v.length))
      .map(([k, v]) => {
        const xs = (Array.isArray(v) ? v : [v]).map(String);
        // 링크는 누를 수 있게 ([제목](주소)) — 나머지는 글자 그대로
        const val = k === 'links' ? xs.map((x) => { const m = /^(.*?)\s*<(https?:[^>\s]+|mailto:[^>\s]+)>$/.exec(x) ?? /^()(https?:\S+)$/.exec(x); return m ? `[${escapeMd(m[1] || m[2])}](${m[2].replace(/[()\s]/g, encodeURIComponent)})` : escapeMd(x); }).join('; ') : escapeMd(xs.join('; '));
        return `- ${KEY_LABEL[k] ?? k}: ${val}`;
      });
    // 묶음 제목(#) 아래 자료마다 ## — 본문 제목은 한 단계씩 내려 받는다(headingShift 1) · 제목 단계가 건너뛰지 않게
    return [`## ${escapeMd(d.title)}`, info.join('\n'), d.body].filter(Boolean).join('\n\n');
  };
  return `${head}# ${escapeMd(title)}\n\n${docs.map(one).join('\n\n---\n\n')}\n`;
}
export const KEY_LABEL: Record<string, string> = {
  type: '자료 유형',
  category: '분류',
  original_type: '원래 유형',
  scripture: '관련 본문',
  related: '관련 성구',
  tags: '태그',
  topics: '주제',
  origin: '출처 구분',
  author: '저자 · AI',
  source: '출처',
  citation: '서지',
  sources: '인용 출처',
  date: '날짜',
  links: '링크',
  rights: '이용 권리',
  research_id: '연구 ID',
  system: '연구 시스템',
  version: '버전',
  professional_status: '전문 연구 상태(원본 표기)',
  quality_status: '품질 상태(원본 표기)',
  service: '예배',
  audience: '대상',
  status: '진행',
  created: '작성',
  updated: '수정',
  imported: '등록',
  count: '개수',
  note: '메모',
  url: '주소',
  translation: '번역본',
};

/** 내보내기 종류 → 파일 이름의 자료유형 (공통 파일명 규격 1.0) */
export const KIND_TYPE: Record<string, string> = { idea: '아이디어노트', ideas: '아이디어노트', binder: '바인더', study: '연구노트', library: '서재자료', outline: '설교개요', links: '본문연결', sermon: '설교원고', notes: '개인필기' };

export interface Bundle {
  blob: Blob;
  /** 내려받기 이름 (공통 파일명 규격 1.0) */
  filename: string;
  /** 미리보기 · 복사용 글 (그림은 대체 글자) */
  preview: string;
  lost: string[];
}

/**
 * 내보낼 파일 만들기.
 *  - 문서 하나 + 그림 파일 없음 → .md
 *  - 한 파일로 합치기 → .md (그림 파일이 있으면 .zip 에 함께)
 *  - 그 밖 → .zip (문서마다 .md + images/)
 */
export function bundle(docs: MdDocOut[], opts: { combine: boolean; kind: string; title: string; part?: string }): Bundle {
  const files = new Map<string, Uint8Array>();
  for (const d of docs) for (const f of d.files) files.set(f.name, f.data);
  const lost = [...new Set(docs.flatMap((d) => [...d.lost]))];
  const base = docs.length === 1 && !opts.part ? docs[0].name : exportBase(opts.title, KIND_TYPE[opts.kind] ?? '내보내기', opts.part);
  if (docs.length === 1 || opts.combine) {
    const text = docs.length === 1 ? docText(docs[0]) : combinedText(docs, opts.title);
    if (!files.size) return { blob: new Blob([text], { type: 'text/markdown;charset=utf-8' }), filename: `${base}.md`, preview: text, lost };
    const name = docs.length === 1 ? `${docs[0].name}.md` : `${exportBase(opts.title, KIND_TYPE[opts.kind] ?? '내보내기')}.md`;
    return { blob: makeZip([{ name, data: text }, ...[...files].map(([n, data]) => ({ name: n, data }))]), filename: `${base}.zip`, preview: text, lost };
  }
  const entries = docs.map((d) => ({ name: `${d.name}.md`, data: docText(d) }));
  return { blob: makeZip([...entries, ...[...files].map(([n, data]) => ({ name: n, data }))]), filename: `${base}.zip`, preview: entries.map((e) => e.data).join('\n\n'), lost };
}
