/**
 * Markdown 입출력 연결 — 앱이 이미 가진 저장소(아이디어 · 연구 노트 · 서재 · 설교)를 그대로 쓰고,
 * 가져오기 · 내보내기 창 두 개를 띄운다. 각 화면은 이 훅이 돌려주는 함수만 부른다.
 */
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import type { ChapterRef, StudyNote, TranslationIndex, VerseRef } from '../../types';
import type { IdeaStore } from '../../ideas/useIdeas';
import type { StudyStore } from '../../data/useStudyNotes';
import type { LibraryStore } from '../../library/useLibrary';
import type { Resource } from '../../library/model';
import type { PassageLink } from '../../lib/passageLinks';
import type { Sermon } from '../../sermon/model';
import type { MdDocOut } from '../../lib/mdExport';
import type { MdDraft } from '../../lib/mdImport';
import type { BuildEnv, MdExportSpec } from './MdExport';
import type { MdSaveOpts, MdTarget } from './MdImport';
import type { VerseBlock } from '../../lib/docModel';
import type { BinderItem } from '../export/binder';

const MdExportDialog = lazy(() => import('./MdExport').then((m) => ({ default: m.MdExportDialog })));
const MdImportDialog = lazy(() => import('./MdImport').then((m) => ({ default: m.MdImportDialog })));
const ExportCenter = lazy(() => import('../export/ExportCenter').then((m) => ({ default: m.ExportCenter })));
/** 나눠 만들기 [from, to) */
const slice = <T,>(xs: T[], o: BuildEnv) => (o.from != null ? xs.slice(o.from, o.to) : xs);

type Hit = VerseRef & { text: string };
export interface MarkdownIODeps {
  index: TranslationIndex | null;
  chapter: ChapterRef | null;
  chapterLabel: string;
  refsLabel: (refs: VerseRef[]) => string;
  resolveRefs: (q: string) => Promise<Hit[]>;
  ideas: IdeaStore;
  study: StudyStore;
  lib: LibraryStore;
  /** 통합 내보내기 · 개인 필기용 (없으면 그 항목만 빠짐) */
  sermons?: Sermon[] | null;
  translationId?: string;
  toast: (t: string) => void;
}

const AI_TAG = 'AI 답변(검증 필요)';
const fp = (title: string, text: string) => `${title.trim().toLowerCase()}\u0000${text.replace(/\s+/g, ' ').trim().slice(0, 140).toLowerCase()}`;

export function useMarkdownIO(d: MarkdownIODeps) {
  const [exp, setExp] = useState<MdExportSpec | null>(null);
  const [imp, setImp] = useState<{ initial: MdTarget } | null>(null);
  const [center, setCenter] = useState(false);
  const books = d.index?.books ?? [];

  const env = useCallback((o: BuildEnv) => ({ refLabel: d.refsLabel, books, images: o.images, headingShift: o.headingShift, target: o.target, materials: o.materials }), [d.refsLabel, books]);
  const mod = () => import('../../lib/mdExport');

  // 성경 본문 글 — 번역본 이용 조건 확인 (저작재산권 만료 · 공개 본문만 문서에 넣는다)
  const rights = `${d.index?.rights ?? ''} ${d.index?.copyright ?? ''}`;
  const verseOk = /만료|public domain|퍼블릭 도메인/i.test(rights);
  const verseSpec = useMemo(
    () => ({
      verses: async (labels: string[]): Promise<VerseBlock[]> => {
        const out: VerseBlock[] = [];
        for (const label of labels) {
          let hits: Hit[] = [];
          try {
            hits = await d.resolveRefs(label);
          } catch {
            /* 읽지 못한 주소는 건너뛴다 */
          }
          if (!hits.length) continue;
          const multi = new Set(hits.map((h) => `${h.book}:${h.chapter}`)).size > 1;
          out.push({ label, verses: hits.slice(0, 40).map((h) => ({ v: h.verse, c: multi ? h.chapter : undefined, t: h.text })), more: Math.max(0, hits.length - 40) || undefined });
        }
        return out;
      },
      verseNotice: d.index?.copyright ?? d.index?.fullName ?? '',
      verseBlocked: verseOk ? undefined : '이 번역본은 이용 조건을 확인하지 못해 본문 글을 문서에 넣지 않습니다 (성경 주소는 그대로 적음).',
    }),
    [d, verseOk],
  );
  const chLabel = useCallback(
    (book: string, chapter: number) => `${books.find((b) => b.id === book)?.name ?? book} ${chapter}${book === 'PSA' ? '편' : '장'}`,
    [books],
  );

  const api = useMemo(
    () => ({
      exportIdeas(ids: string[], label?: string) {
        setExp({
          ...verseSpec,
          title: label ?? (ids.length === 1 ? '아이디어 노트' : `아이디어 노트 ${ids.length}개`),
          kind: 'ideas',
          count: ids.length,
          build: async (o) => {
            const m = await mod();
            const out: MdDocOut[] = [];
            for (const id of slice(ids, o)) {
              await d.ideas.flush(id).catch(() => {});
              const r = await d.ideas.peek(id);
              if (r) out.push(await m.ideaDoc(r, env(o)));
            }
            return out;
          },
        });
      },
      exportStudies(notes: StudyNote[], label?: string) {
        setExp({
          ...verseSpec,
          title: label ?? (notes.length === 1 ? notes[0].title.trim() || '연구 노트' : `연구 노트 ${notes.length}개`),
          kind: 'study',
          count: notes.length,
          build: async (o) => {
            const m = await mod();
            const out: MdDocOut[] = [];
            for (const n of slice(notes, o)) {
              const cur = d.study.byId.get(n.id) ?? n;
              const home = d.index ? `${d.index.books.find((b) => b.id === cur.book)?.name ?? cur.book} ${cur.chapter}장` : `${cur.book} ${cur.chapter}`;
              out.push(await m.studyDoc(cur, env(o), home));
            }
            return out;
          },
        });
      },
      exportResources(rs: Resource[], label?: string) {
        setExp({
          ...verseSpec,
          title: label ?? (rs.length === 1 ? rs[0].title : `연구 서재 자료 ${rs.length}개`),
          kind: rs.length === 1 && rs[0].origin ? 'outline' : 'library',
          count: rs.length,
          build: async (o) => {
            const m = await mod();
            const out: MdDocOut[] = [];
            for (const r of slice(rs, o)) {
              const secs = await d.lib.sections(r.id);
              // 직접 쓴 장 개요와 전문 장 개요(개관 · 단위 구성)는 개요 형식으로, 나머지는 서재 자료 형식으로
              out.push(r.origin || secs.some((s) => s.kind === 'overview') && secs.some((s) => s.title === '핵심 구절') ? m.outlineDoc(r, secs, d.lib.types, env(o)) : m.libraryDoc(r, secs, d.lib.types, env(o)));
            }
            return out;
          },
        });
      },
      exportLinks(links: PassageLink[], title: string, noteTitle: (id: string) => string | undefined) {
        setExp({
          ...verseSpec,
          title,
          kind: 'links',
          count: 1,
          build: async (o) => [(await mod()).linksDoc(links, title, env(o), noteTitle)],
        });
      },
      exportSermons(ss: Sermon[], label?: string) {
        setExp({
          ...verseSpec,
          title: label ?? (ss.length === 1 ? ss[0].title || '설교' : `설교 ${ss.length}개`),
          kind: 'sermon',
          count: ss.length,
          build: async (o) => {
            const m = await mod();
            return Promise.all(slice(ss, o).map((s) => m.sermonDoc(s, env(o))));
          },
        });
      },
      /** 「Obsidian 저장」 — 한 번에 한 건만 (원본은 읽기만 한다) */
      saveObsidian(target: { study: StudyNote } | { notes: { book: string; chapter: number } }) {
        void (async () => {
          const o = await import('../../obsidian/bibleNote');
          const e = env({ images: 'files' });
          o.bridgeUI().configure({ accent: '#a01c1c' });
          await o.bridgeUI().save(async () => {
            if ('study' in target) {
              const n = d.study.byId.get(target.study.id) ?? target.study;
              const links = await import('../../lib/passageLinks').then((m) => m.getAllLinks());
              return o.studyPayload(n, e, chLabel(n.book, n.chapter), links, (id) => d.study.byId.get(id)?.title);
            }
            // 필기는 통합 내보내기와 같은 모으기를 쓴다
            const { book, chapter } = target.notes;
            const translationId = d.translationId ?? 'krv';
            const [{ getAll }, { collect }] = await Promise.all([import('../../data/db'), import('../export/binder')]);
            const rec = await getAll();
            const it = collect({ books, translationId, underlines: rec.underlines, notes: rec.notes, study: [], ideas: [], resources: [], links: [], sermons: [], chLabel, isOutline: () => false }).items.find((x) => x.id === `notes:${book}:${chapter}`);
            if (!it) throw new Error('이 장에는 저장할 개인 필기가 없습니다');
            const x = it.data as { verses: import('../../lib/mdExport').NotesVerse[]; created?: string; updated?: string };
            return o.notesPayload({ book, chapter, label: chLabel(book, chapter), translationId, translation: d.index?.name ?? '', ...x }, e);
          });
        })().catch((e) => d.toast(e instanceof Error ? e.message : 'Obsidian 저장을 열지 못했습니다'));
      },
      openImport(initial: MdTarget) {
        setImp({ initial });
      },
      /** 통합 내보내기 · 출력 (범위 고르기 → 같은 내보내기 창) */
      openCenter() {
        setCenter(true);
      },
      /** 고른 자료 묶음(서로 다른 유형 섞임) → 내보내기 창 */
      exportItems(items: BinderItem[], title: string) {
        setExp({
          ...verseSpec,
          title,
          kind: 'binder',
          count: items.length,
          build: async (o) => {
            const m = await mod();
            const out: MdDocOut[] = [];
            for (const it of slice(items, o)) {
              const e = env(o);
              if (it.kind === 'idea') {
                // 읽기만 — 편집 중인 노트는 화면의 최신 내용 그대로 (저장은 편집기의 저장 타이머가 한다)
                const r = await d.ideas.peek(it.id);
                if (r) out.push(await m.ideaDoc(r, e));
              } else if (it.kind === 'study') {
                const cur = d.study.byId.get(it.id) ?? (it.data as StudyNote);
                out.push(await m.studyDoc(cur, e, chLabel(cur.book, cur.chapter)));
              } else if (it.kind === 'library' || it.kind === 'outline') {
                const r = it.data as Resource;
                const secs = await d.lib.sections(r.id);
                // 직접 쓴 장 개요와 전문 장 개요(개관 · 단위 구성)는 개요 형식으로 (exportResources 와 같은 규칙)
                const asOutline = it.kind === 'outline' || (secs.some((x) => x.kind === 'overview') && secs.some((x) => x.title === '핵심 구절'));
                out.push(asOutline ? m.outlineDoc(r, secs, d.lib.types, e) : m.libraryDoc(r, secs, d.lib.types, e));
              } else if (it.kind === 'links') {
                out.push({ ...m.linksDoc(it.data as PassageLink[], it.title, e, (id) => d.study.byId.get(id)?.title), name: `passage-links-${it.id.replace(/[^A-Za-z0-9]+/g, '-')}` });
              } else if (it.kind === 'sermon') out.push(await m.sermonDoc(it.data as Sermon, e));
              else if (it.kind === 'notes') {
                const x = it.data as { book: string; chapter: number; verses: import('../../lib/mdExport').NotesVerse[]; created?: string; updated?: string };
                // 절 본문 글은 ‘성경 본문 글 넣기’ 를 고른 경우에만 (이용 조건을 확인한 번역본만)
                let verses = x.verses;
                if (o.verseText && verseOk) {
                  try {
                    const { loadChapter } = await import('../../data/bible');
                    const ch = await loadChapter({ translationId: d.translationId ?? 'krv', book: x.book, chapter: x.chapter });
                    verses = verses.map((v) => ({ ...v, text: ch.verses.find((t) => t.v === v.v)?.t }));
                  } catch {
                    /* 본문을 읽지 못하면 필기만 */
                  }
                }
                out.push(m.notesDoc({ label: chLabel(x.book, x.chapter), key: it.id, translation: d.index?.name ?? '', verses, notice: d.index?.copyright, created: x.created, updated: x.updated }, e));
              }
            }
            return out;
          },
        });
      },
    }),
    [d, env, verseSpec, chLabel, verseOk],
  );

  // ── 가져오기: 중복 판정 · 저장 ──
  // 비교용 지문은 자료가 바뀔 때만 한 번 만든다 (초안 수백 개 × 자료 수천 개를 화면을 그릴 때마다 다시 계산하지 않게)
  const prints = useMemo(() => {
    if (!imp) return null;
    return {
      idea: new Set((d.ideas.heads ?? []).map((h) => fp(h.title, h.snippet))),
      ideaIds: new Set((d.ideas.heads ?? []).map((h) => h.id)),
      study: new Set((d.study.all ?? []).filter((n) => n.title.trim()).map((n) => `${n.title.trim()}\u0000${fp('', n.body).slice(1, 40)}`)),
      lib: new Set((d.lib.all ?? []).filter((r) => r.source.kind === 'file' && r.source.mime === 'text/markdown').map((r) => r.title)),
    };
  }, [imp, d.ideas.heads, d.study.all, d.lib.all]);
  const duplicate = useCallback(
    (target: MdTarget, x: MdDraft): string | null => {
      if (!prints) return null;
      const o = x.doc.origin;
      const title = (x.title ?? x.doc.title).trim();
      const plain = x.doc.body.replace(/[#>*_`|[\]()-]/g, ' ');
      if (target === 'idea') {
        if (o?.kind === 'idea' && prints.ideaIds.has(o.id)) return '이 기기에 이미 있는 아이디어 노트에서 내보낸 자료입니다 (가져오면 사본이 하나 더 생김)';
        if (prints.idea.has(fp(title, plain))) return '제목과 내용이 같은 아이디어 노트가 이미 있습니다';
      }
      if (target === 'study') {
        if (o?.kind === 'study' && d.study.byId.has(o.id)) return '이 기기에 이미 있는 연구 노트에서 내보낸 자료입니다 (가져오면 사본이 하나 더 생김)';
        if (title && prints.study.has(`${title}\u0000${fp('', plain).slice(1, 40)}`)) return '제목과 내용이 같은 연구 노트가 이미 있습니다';
      }
      if (target === 'library') {
        if (o && d.lib.byId.has(o.id)) return '이 기기 서재에 이미 있는 자료에서 내보낸 것입니다 (가져오면 사본이 하나 더 생김)';
        if (title && prints.lib.has(title)) return '같은 제목의 Markdown 자료가 서재에 이미 있습니다';
      }
      return null;
    },
    [prints, d.study.byId, d.lib.byId],
  );

  const resolve = useCallback(
    async (xs: string[]): Promise<VerseRef[]> => {
      const out: VerseRef[] = [];
      for (const q of xs) {
        try {
          for (const h of await d.resolveRefs(q)) if (!out.some((r) => r.book === h.book && r.chapter === h.chapter && r.verse === h.verse)) out.push({ book: h.book, chapter: h.chapter, verse: h.verse });
        } catch {
          /* 읽지 못한 주소는 건너뛴다 */
        }
      }
      return out;
    },
    [d],
  );

  const save = useCallback(
    async (target: MdTarget, drafts: MdDraft[], o: MdSaveOpts) => {
      const [{ markdownToRich }, { fmList, fmOne }, { cleanUrl, ORIGINS }] = await Promise.all([import('../../lib/mdImport'), import('../../lib/markdown'), import('../../ideas/model')]);
      const notes = new Set<string>();
      let saved = 0;
      // 아이디어는 변환을 모두 마친 뒤 한 번에 추가한다 — 한 건마다 화면 전체를 다시 그리지 않게 (수백 개 가져오기)
      const ideaBatch: Parameters<typeof d.ideas.add>[0][] = [];
      for (const x of drafts) {
        const m = x.doc.meta;
        const title = x.doc.title;
        const tags = fmList(m.tags);
        if (o.kind === 'ai' && !tags.includes(AI_TAG)) tags.push(AI_TAG);
        const scripture = fmList(m.scripture ?? m['성경'] ?? m['본문']);
        if (target === 'library') {
          const { fromMarkdown } = await import('../../library/importers');
          const text = x.text;
          const c = await fromMarkdown(x.file || `${title}.md`, text, books, 'personal');
          const orig = fmOne(m.original_type);
          const known = orig && d.lib.types.some((t) => t.key === orig) && !['worbs', 'bics', 'book-profile', 'judaica'].includes(orig);
          // 가져온 글은 ‘가져온 자료’ — 승인 · 권위 정보는 붙이지 않는다 (front matter 에 적혀 있어도)
          c.resource = { ...c.resource, title, type: known ? orig : 'personal', tags: [...new Set([...c.resource.tags, ...tags])], authority: undefined, origin: undefined, rights: 'private' };
          if (o.kind === 'ai') c.resource.note = [c.resource.note, `AI 답변${o.aiName ? ` (${o.aiName})` : ''} — 검증되지 않은 참고 자료`].filter(Boolean).join('\n');
          c.resource.id = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
          await d.lib.save(c, { storeFile: false });
          c.warnings.forEach((w) => notes.add(w));
          saved++;
          continue;
        }
        const conv = await markdownToRich(x.doc.body);
        conv.notes.forEach((n) => notes.add(n));
        const refs = await resolve(scripture);
        if (scripture.length && !refs.length) notes.add(`성경 주소를 읽지 못함: ${scripture.join('; ')}`);
        if (target === 'idea') {
          const originRaw = fmOne(m.origin);
          const origin = o.kind === 'ai' ? 'ai' : ORIGINS.find((x) => x.key === originRaw || x.label === originRaw)?.key;
          const links = fmList(m.links).flatMap((l) => {
            const mm = /^(.*?)\s*<([^>]+)>$/.exec(l);
            const url = cleanUrl(mm ? mm[2] : l);
            return url ? [{ url, ...(mm?.[1] ? { title: mm[1].slice(0, 200) } : {}) }] : [];
          });
          const date = fmOne(m.date) ?? fmOne(m.studied);
          ideaBatch.push({
            title,
            tags,
            refs,
            links,
            origin,
            author: o.kind === 'ai' ? o.aiName || fmOne(m.author) : fmOne(m.author),
            source: fmOne(m.source) ?? fmOne(m.citation) ?? (x.file ? x.file.replace(/^.*\//, '').replace(/\s+[0-9a-f]{32}(?=\.\w+$)/i, '') : undefined),
            studiedAt: date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : undefined,
            body: conv.plain,
            rich: conv.rich,
          });
          saved++;
          continue;
        }
        // 연구 노트: 성경 본문이 없으면 지금 장
        if (!d.chapter) throw new Error('연구 노트를 둘 장이 없습니다');
        const n = d.study.add(d.chapter, { refs, title, chapterNotes: d.study.forChapter(d.chapter) });
        d.study.update(n.id, { rich: conv.rich, body: conv.plain, tags }, { immediate: true });
        saved++;
      }
      if (ideaBatch.length) {
        const added = ideaBatch.map((init) => d.ideas.add(init));
        await Promise.all(added.map((r) => d.ideas.flush(r.id)));
      }
      return { saved, notes: [...notes] };
    },
    [d, books, resolve],
  );

  const element = (
    <>
      {exp && (
        <Suspense fallback={null}>
          <MdExportDialog spec={exp} onClose={() => setExp(null)} toast={d.toast} />
        </Suspense>
      )}
      {center && (
        <Suspense fallback={null}>
          <ExportCenter
            index={d.index}
            translationId={d.translationId ?? d.chapter?.translationId ?? 'krv'}
            study={d.study.all ?? []}
            lib={d.lib}
            sermons={d.sermons ?? []}
            chLabel={chLabel}
            onClose={() => setCenter(false)}
            onNext={(items, title) => {
              setCenter(false);
              api.exportItems(items, title);
            }}
          />
        </Suspense>
      )}
      {imp && (
        <Suspense fallback={null}>
          <MdImportDialog targets={['idea', 'study', 'library']} initial={imp.initial} studyHome={d.chapterLabel} duplicate={duplicate} save={save} onClose={() => setImp(null)} toast={d.toast} />
        </Suspense>
      )}
    </>
  );
  return { ...api, element };
}
export type MarkdownIO = ReturnType<typeof useMarkdownIO>;
