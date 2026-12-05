/**
 * Markdown 가져오기 — 파일(.md · .markdown · .txt) · Notion/Obsidian 내보내기 ZIP · 붙여넣은 글(AI 답변 포함)을 읽어
 * 미리보기용 초안으로 만들고, 저장할 때 기존 붙여넣기와 같은 경로(mdToHtml → prepareMedia → sanitizeRich)로 서식 문서를 만든다.
 * 위험한 HTML · 스크립트 · javascript: 링크는 남지 않는다. 외부 연구 · AI 답변에 승인 상태를 매기지 않는다.
 */
import { parseMarkdownDoc, type MdDoc } from './markdown';
import { readZip } from './zip';

export interface MdDraft {
  key: string;
  /** 파일 이름 (붙여넣기는 '') */
  file: string;
  /** 사용자가 고칠 수 있는 원문 (머리 정보 포함) */
  text: string;
  doc: MdDoc;
  include: boolean;
  /** 사용자가 고친 제목 (없으면 doc.title) */
  title?: string;
  notes: string[];
}

const MD = /\.(md|markdown|mdown|txt)$/i;
const IMG = /\.(png|jpe?g|gif|webp)$/i;
const MAX_TEXT = 5 * 1024 * 1024;
let seq = 0;
export const draftOf = (text: string, file: string, notes: string[] = []): MdDraft => ({ key: `d${++seq}`, file, text, doc: parseMarkdownDoc(text, file), include: true, notes });

const mimeOf = (n: string) => (/\.png$/i.test(n) ? 'image/png' : /\.gif$/i.test(n) ? 'image/gif' : /\.webp$/i.test(n) ? 'image/webp' : 'image/jpeg');
function toDataUrl(data: Uint8Array, mime: string): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(new Blob([data], { type: mime }));
  });
}
const resolvePath = (dir: string, rel: string) => {
  const parts = (dir ? `${dir}/${rel}` : rel).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.join('/');
};

/** 묶음 안 상대 경로 그림을 data: 로 (그림이 이 Markdown 과 함께 들어온 경우만 — 외부 주소는 그대로 두고 자동으로 받지 않는다) */
async function inlineRelativeImages(md: string, dir: string, images: Map<string, Uint8Array>): Promise<{ md: string; found: number; missing: number; ambiguous: number }> {
  let found = 0;
  let missing = 0;
  // Obsidian 그림 넣기 (![[그림.png]] · ![[그림.png|300]]) → 표준 Markdown 그림
  md = md.replace(/!\[\[([^\]|\n]+?\.(?:png|jpe?g|gif|webp|svg|avif|bmp))(?:\|[^\]\n]*)?\]\]/gi, (_m, name: string) => `![${name.replace(/^.*\//, '')}](${encodeURI(name.trim())})`);
  // 이름만으로 찾기는 이름이 하나뿐일 때만 — 다른 폴더의 같은 이름 그림은 어느 것인지 알 수 없으므로 고르지 않는다
  const byName = new Map<string, Uint8Array | null>();
  for (const [k, v] of images) {
    const b = k.replace(/^.*\//, '').normalize('NFC');
    byName.set(b, byName.has(b) ? null : v);
  }
  let ambiguous = 0;
  const re = /!\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(\s+"[^"]*")?\s*\)/g;
  const jobs: Promise<[string, string]>[] = [];
  for (const m of md.matchAll(re)) {
    const src = m[2];
    if (/^(https?:|data:)/i.test(src)) continue;
    let path: string;
    try {
      path = resolvePath(dir, decodeURIComponent(src));
    } catch {
      path = resolvePath(dir, src);
    }
    // Obsidian 은 보관함 어디에 있든 파일 이름만으로 그림을 찾는다 — 같은 경로가 없으면 이름으로 한 번 더
    const base = path.replace(/^.*\//, '').normalize('NFC');
    const data = images.get(path) ?? images.get(path.normalize('NFC')) ?? byName.get(base);
    if (!data) {
      if (byName.get(base) === null) ambiguous++;
      missing++;
      continue;
    }
    found++;
    jobs.push(toDataUrl(data, mimeOf(path)).then((u) => [m[0], `![${m[1]}](${u}${m[3] ?? ''})`]));
  }
  let out = md;
  for (const [a, b] of await Promise.all(jobs)) out = out.replace(a, b);
  return { md: out, found, missing, ambiguous };
}

/** 고른 파일들 → 초안 (ZIP 은 안의 .md 를 모두, 같은 ZIP 안 그림은 함께) */
export async function readMarkdownFiles(files: File[]): Promise<{ drafts: MdDraft[]; skipped: string[] }> {
  const drafts: MdDraft[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      try {
        const { entries, skipped: sk } = await readZip(await f.arrayBuffer());
        skipped.push(...sk.map((s) => `${f.name}: ${s}`));
        const images = new Map<string, Uint8Array>();
        for (const e of entries)
          if (IMG.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name)) {
            try {
              images.set(e.name.normalize('NFC'), await e.read());
            } catch (err) {
              skipped.push(`${f.name}: ${e.name} (${(err as Error).message})`);
            }
          }
        for (const e of entries.filter((x) => MD.test(x.name) && !/(^|\/)__MACOSX\//.test(x.name))) {
          let bytes: Uint8Array;
          try {
            bytes = await e.read();
          } catch (err) {
            skipped.push(`${f.name}: ${e.name} (${(err as Error).message})`);
            continue;
          }
          const raw = new TextDecoder().decode(bytes);
          if (raw.length > MAX_TEXT) {
            skipped.push(`${e.name} (5MB 초과)`);
            continue;
          }
          const dir = e.name.includes('/') ? e.name.slice(0, e.name.lastIndexOf('/')) : '';
          const r = await inlineRelativeImages(raw, dir, images);
          const notes = [];
          if (r.found) notes.push(`묶음 안의 그림 ${r.found}개를 함께 가져옴`);
          if (r.missing) notes.push(`그림 ${r.missing}개는 묶음 안에서 찾지 못함${r.ambiguous ? ` (같은 이름 그림이 여러 폴더에 있어 고르지 않음 ${r.ambiguous}개)` : ''}`);
          drafts.push(draftOf(r.md, e.name.normalize('NFC'), notes));
        }
        const others = entries.filter((x) => !MD.test(x.name) && !IMG.test(x.name)).length;
        if (others) skipped.push(`${f.name}: Markdown · 그림이 아닌 파일 ${others}개`);
      } catch (e) {
        skipped.push(`${f.name}: ${(e as Error).message}`);
      }
      continue;
    }
    if (!MD.test(f.name) && f.type && !/^text\//.test(f.type)) {
      skipped.push(`${f.name}: Markdown 파일이 아님`);
      continue;
    }
    if (f.size > MAX_TEXT) {
      skipped.push(`${f.name}: 5MB 초과`);
      continue;
    }
    drafts.push(draftOf(await f.text(), f.name));
  }
  return { drafts, skipped };
}

const DANGER = /<\s*(script|iframe|object|embed|style|form)\b|\son[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i;
/** 미리보기용 HTML (그림은 자리 표시로 — 실제 그림 저장은 저장할 때만) */
export async function previewHtml(body: string): Promise<{ html: string; notes: string[] }> {
  const [{ mdToHtml }, { sanitizeRich }] = await Promise.all([import('../editor/paste'), import('../editor/format')]);
  const notes: string[] = [];
  if (DANGER.test(body)) notes.push('위험한 HTML · 스크립트 · 링크는 빼고 가져옵니다');
  if (/^\s{0,3}#{4,6}\s/m.test(body)) notes.push('4단계 이하 제목은 3단계 제목으로 바뀝니다');
  const html = mdToHtml(body);
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let imgs = 0;
  let ext = 0;
  for (const img of [...doc.querySelectorAll('img')]) {
    const src = img.getAttribute('src') ?? '';
    const p = doc.createElement('p');
    const alt = img.getAttribute('alt') || '그림';
    if (src.startsWith('data:image/')) imgs++;
    else if (/^https?:/i.test(src)) ext++;
    p.textContent = `[그림: ${alt}${/^https?:/i.test(src) ? ' · 외부 주소 — 자동으로 받지 않음' : src.startsWith('data:image/') ? '' : ' · 찾을 수 없는 주소'}]`;
    p.className = 'md-img-ph';
    img.replaceWith(p);
  }
  if (imgs) notes.push(`그림 ${imgs}개를 이 기기에 저장합니다`);
  if (ext) notes.push(`외부 그림 ${ext}개는 자리 표시만 (편집기에서 고른 뒤 ‘가져오기’)`);
  const clean = sanitizeRich(doc.body.innerHTML).replace(/<p dir="auto">\[그림: ([^<]*)\]<\/p>/g, '<p class="md-img-ph">[그림: $1]</p>');
  return { html: clean, notes };
}

/** 저장용: Markdown 본문 → 연구 노트 · 아이디어 노트 서식 문서 (기존 붙여넣기 경로 그대로 — 그림 저장 · Mermaid 그림) */
export async function markdownToRich(body: string): Promise<{ rich: string; plain: string; notes: string[] }> {
  const [{ mdToHtml }, { sanitizeRich }, { prepareMedia, htmlToPlain }] = await Promise.all([import('../editor/paste'), import('../editor/format'), import('../editor/media')]);
  const prep = await prepareMedia(mdToHtml(body), { renderMermaid: true });
  const rich = sanitizeRich(prep.html);
  return { rich, plain: htmlToPlain(rich), notes: prep.notes };
}
