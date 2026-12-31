import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { backlinksOf, buildBacklinks, extractLinks, outgoing, sameVerseNotes } from './lib/knowledge';
import { createAutoLinker, linkKey, suggestDismissKey, verseDismissKey, type VerseRange } from './lib/autolink';
import { loadDismissed, saveDismissed } from './lib/autolinkStore';
import type { WikiProps } from './editor/WikiSuggest';
import type { RelatedData } from './components/research/ResearchEditor';
import { createPortal } from 'react-dom';
import { chapterKey, DEFAULT_SETTINGS, HIGHLIGHT_PENS, type AnnotWorkspacePrefs, type AnnotWsTab, type ChapterRef, type ChapterText, type Settings, type TranslationIndex, type Underline } from './types';
import { DEFAULT_TRANSLATION, bookName, chapterLabel, flatChapters, loadChapter, loadIndex } from './data/bible';
import { loadSettings, requestPersistence, saveSettings } from './data/db';
import { applyTheme, deviceTheme } from './theme';
import { runDataMigrations } from './data/migrations';
import { useChapterNotes } from './data/useChapterNotes';
import { STUDIO_URL } from './lib/studio';
import { cancelSave, flushSaves, getSaveSnapshot, saveLater, unsavedCount } from './lib/util';
import type { VerseSpan } from './lib/selection';
import { Chapter } from './components/Chapter';
import { TopBar } from './components/TopBar';
import { useSync } from './sync/useSync';
import { SelectionToolbar, type DeleteKind } from './components/SelectionToolbar';
import { kindOf, mergeChanges, type Changes, type MarkKind } from './lib/marks';
import { keepReading } from './lib/readingPos';
import { StudyPanel } from './components/StudyPanel';
import { PenDots, Popover } from './components/Popover';
import { PrintDialog } from './components/PrintDialog';
const inlineOriginal = () => import('./explore/InlineOriginal');
const InlineBar = lazy(() => inlineOriginal().then((m) => ({ default: m.InlineBar })));
const InlineVerse = lazy(() => inlineOriginal().then((m) => ({ default: m.InlineVerse })));
const JbcExportDialog = lazy(() => import('./components/JbcExportDialog').then((m) => ({ default: m.JbcExportDialog })));
import { loadPaperAtelierFonts, type PaInput } from './editorial/paperAtelier';
import { PrintDocument, pageCss, type PrintOptions } from './components/PrintDocument';
import './editorial/editorial.css';
import { SettingsPanel } from './components/SettingsPanel';
import { loadEditor } from './editor/load';
import { whenImagesReady } from './editor/images';
import { useIdeas } from './ideas/useIdeas';
import type { IdeaRecord } from './ideas/model';
import { useSermons } from './sermon/useSermons';
import { findDuplicate, pastSermons, relatedStudies, type Material, type MaterialSource, type Sermon } from './sermon/model';
import type { RefTab, WorkView } from './sermon/SermonUI';
import { InlineOptions, useInlinePref } from './explore/inlinePref';
import { ReadLayoutSwitch, ReadPagerBar, useReadPager, type ReadLayout } from './components/ReadPager';
import type { SermonPrintOpts } from './sermon/Pulpit';
import { sermonPageCss, type SermonPrintPrefs } from './sermon/print';
import { now as nowIso, uid as newId } from './lib/util';
import { useStudyNotes, type StudyPatch } from './data/useStudyNotes';
import { useMarkdownIO } from './components/markdown/useMarkdownIO';
import { colorOf as studyColor, paint, formatRefs, isEmptyStudy, numText, versesIn, verseRuns } from './lib/refs';
import type { StudyMarks, VerseStudy } from './components/Chapter';
import type { StudyNote, StudySource, ViewMode } from './types';
import { useLibrary } from './library/useLibrary';
import { applyRange, rangeOpFor, toggleOne, type RangeOp } from './lib/verseSelect';
import { citation, formatRange, rangeHitsChapter, rangeHitsVerse, rangeVersesIn, statusBadge, typeOf, type Excerpt, type Resource, type ScriptureRange } from './library/model';
import type { MentionSpan } from './library/parse';
import type { ExcerptTarget } from './library/LibraryParts';
import type { ExploreCtx } from './explore/ExplorePanel';
import { tourForMode, type TourId } from './guide/tours';
import type { TtsPrefs, TtsRequest } from './tts/TtsPlayer';
import type { VerseHit } from './explore/search';
import type { VerseRef } from './types';
import { getSection } from './library/store';
import { headingMode, headingsFor, loadLitmap, type LitmapData } from './litmap/headings';
// 연구 모드 전용 화면은 연구 모드에 들어갈 때 불러온다 (첫 화면 용량 유지)
const ResearchList = lazy(() => import('./components/research/ResearchList').then((m) => ({ default: m.ResearchList })));
const ResearchHistory = lazy(() => import('./components/research/ResearchHistory'));
// 설교 준비 모드는 그 모드에 들어갈 때 불러온다
const sermonUI = () => import('./sermon/SermonUI');
const SermonSidebar = lazy(() => sermonUI().then((m) => ({ default: m.SermonSidebar })));
const SermonWorkspace = lazy(() => sermonUI().then((m) => ({ default: m.SermonWorkspace })));
const StudyPeek = lazy(() => sermonUI().then((m) => ({ default: m.StudyPeek })));
const SermonRefPanel = lazy(() => sermonUI().then((m) => ({ default: m.SermonRefPanel })));
const pulpitMod = () => import('./sermon/Pulpit');
const PulpitView = lazy(() => pulpitMod().then((m) => ({ default: m.PulpitView })));
const SermonPrintDialog = lazy(() => pulpitMod().then((m) => ({ default: m.SermonPrintDialog })));
const SermonPrintDocument = lazy(() => pulpitMod().then((m) => ({ default: m.SermonPrintDocument })));
// 연구 서재는 열 때 불러온다
const libParts = () => import('./library/LibraryParts');
const LibraryPanel = lazy(() => import('./library/LibraryPanel').then((m) => ({ default: m.LibraryPanel })));
const ideasUI = () => import('./ideas/IdeasPanel');
const IdeasPanel = lazy(() => ideasUI().then((m) => ({ default: m.IdeasPanel })));
const IdeaPicker = lazy(() => ideasUI().then((m) => ({ default: m.IdeaPicker })));
const ResearchLibraryTab = lazy(() => libParts().then((m) => ({ default: m.ResearchLibraryTab })));
const LibraryAnnotCard = lazy(() => libParts().then((m) => ({ default: m.LibraryAnnotCard })));
const exploreMod = () => import('./explore/ExplorePanel');
const SearchPanel = lazy(() => exploreMod().then((m) => ({ default: m.SearchPanel })));
const ExploreMenu = lazy(() => exploreMod().then((m) => ({ default: m.ExploreMenu })));
const guideMod = () => import('./guide/Guide');
const Coach = lazy(() => guideMod().then((m) => ({ default: m.Coach })));
const HelpMenu = lazy(() => guideMod().then((m) => ({ default: m.HelpMenu })));
const TtsPlayer = lazy(() => import('./tts/TtsPlayer').then((m) => ({ default: m.TtsPlayer })));
const ResearchEditor = lazy(() => import('./components/research/ResearchEditor').then((m) => ({ default: m.ResearchEditor })));
import { AnnotationCard, CurveOverlay, RangeToggle, Resizer, SelectionBar } from './components/research/Links';
import { useChapterXrefs, XrefPopover } from './components/CrossRefs';
import { CommentaryCenter, CommentaryLinks, useFolded, VerseStudyIcon, type WsJump, type WsRelated, type WsResource, type WsVerseLink, type WsVerseNotes } from './components/commentary/Workspace';
import { extractSources, type SourceItem } from './editor/sourceLink';
import './styles/commentary.css';
import { createShortcuts, type Shortcuts } from './keys/engine';
import { buildCommands, EDITOR_KEYS, type KeyActions } from './keys/commands';
import './keys/keys.css';

function useMedia(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}

function useWindowWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const f = () => setW(window.innerWidth);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return w;
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [index, setIndex] = useState<TranslationIndex | null>(null);
  const [ref, setRef] = useState<ChapterRef | null>(null);
  const [text, setText] = useState<ChapterText | null>(null);
  /** 성경문학지도 대제목·소제목 (로컬 자료 · 오프라인) */
  const [litmap, setLitmap] = useState<LitmapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [persisted, setPersisted] = useState(false);
  const notes = useChapterNotes(ref);
  const study = useStudyNotes();
  const sermons = useSermons();
  const lib = useLibrary();
  const ideas = useIdeas(ref?.translationId ?? 'krv');
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [ideaFocus, setIdeaFocus] = useState<string | null>(null);
  const [ideaPick, setIdeaPick] = useState<HTMLElement | null>(null);
  const [libOpen, setLibOpen] = useState(false);
  const [libFocus, setLibFocus] = useState<string | null>(null);
  const [libSheet, setLibSheet] = useState(false);
  const [editorRev, setEditorRev] = useState(0);
  const openLibrary = (id?: string, query?: string) => (setLibFocus(id ?? null), setLibQuery(query), setLibOpen(true), setLibSheet(false));
  const wide = useMedia('(min-width: 1000px)');
  const orig = useInlinePref();
  /** 다시 열었을 때 돌아갈 자리 — 원어 줄이 늦게 들어와 본문이 길어진 뒤에 한 번 더 맞춘다 */
  const origRestore = useRef<{ key: string; y: number } | null>(null);
  /** 주석 작업실 화면 단계: 1280px 이상 3단 · 768px 이상 2단(연결 패널은 펼침 서랍) · 그 아래 화면 전환 */
  const wsDesk = useMedia('(min-width: 1280px)');
  const wsWide = useMedia('(min-width: 768px)');
  const touchPhone = useMedia('(pointer: coarse)');
  /** 아주 좁은 화면: 머리 막대의 ? 단추 대신 설정 안에서 사용 안내 */
  const narrow = useMedia('(max-width: 400px)');
  const [studyOverlay, setStudyOverlay] = useState(false);
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null);
  const [focusStudyId, setFocusStudyId] = useState<string | null>(null);
  const [markPop, setMarkPop] = useState<{ underline: Underline | null; highlight: Underline | null; rect: DOMRect } | null>(null);
  const [verseMenu, setVerseMenu] = useState<{ verse: number; el: HTMLElement } | null>(null);
  /** 성구 검색 창 (처음 검색어) · 성경 탐구 메뉴 (선택한 절·낱말) */
  const [searchQ, setSearchQ] = useState<string | null>(null);
  const [explore, setExplore] = useState<ExploreCtx | null>(null);
  const [libQuery, setLibQuery] = useState<string | undefined>(undefined);
  /** 사용 안내: 도움말 메뉴 · 진행 중인 말풍선 안내 */
  const [helpEl, setHelpEl] = useState<HTMLElement | null>(null);
  /** 말씀 듣기: 재생기 열림 · 재생 요청 */
  const [ttsOpen, setTtsOpen] = useState(false);
  const [ttsReq, setTtsReq] = useState<TtsRequest | null>(null);
  const [tour, setTour] = useState<TourId | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [jbcOpen, setJbcOpen] = useState(false);
  const [printOpts, setPrintOpts] = useState<PrintOptions>({ paper: 'A4', from: 1, to: 999, includeScripture: true, includeNotes: true, includeStudy: true, includeSources: true, design: 'PA-BS-18' });
  const [toastMsg, setToastMsg] = useState<{ text: string; undo?: () => void } | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const restoredFor = useRef<string | null>(null);

  // ── 시작: 설정 → 목차 → 마지막으로 읽던 장 ───────────────────────────
  useEffect(() => {
    void (async () => {
      try {
        let s = await loadSettings();
        const m = await runDataMigrations(s);
        if (m.moved) {
          s = m.settings;
          await saveSettings(s);
        }
        const idx = await loadIndex(s.last?.translationId ?? DEFAULT_TRANSLATION).catch(() => loadIndex(DEFAULT_TRANSLATION));
        const all = flatChapters(idx);
        const last = s.last && all.find((c) => chapterKey(c) === chapterKey(s.last!));
        if (last && s.last) origRestore.current = { key: `${last.book}.${last.chapter}`, y: s.last.scrollY };
        setSettings(s);
        setIndex(idx);
        setRef(last ?? all[0]);
        setPersisted(await requestPersistence());
      } catch (e) {
        setError(`본문을 불러오지 못했습니다. (${(e as Error).message})`);
      }
    })();
  }, []);

  useEffect(() => {
    if (!ref) return;
    let alive = true;
    setText(null);
    loadChapter(ref)
      .then((t) => alive && setText(t))
      .catch((e) => setError(`본문을 불러오지 못했습니다. (${(e as Error).message})`));
    return () => {
      alive = false;
    };
  }, [ref]);

  // 설정은 즉시 화면에 반영하고, 저장은 모아서(250ms) 한다. 장 이동처럼 중요한 변경은 바로 저장.
  const settingsRef = useRef<Settings | null>(null);
  settingsRef.current = settings;
  const update = useCallback((p: Partial<Settings>, immediate = false) => {
    const next = { ...(settingsRef.current ?? DEFAULT_SETTINGS), ...p };
    settingsRef.current = next;
    setSettings(next);
    if (immediate) {
      cancelSave('settings');
      void saveSettings(next);
    } else saveLater('settings', () => saveSettings(settingsRef.current!), 250);
  }, []);

  // 읽기 테마: 이 기기의 표시 설정을 따른다 (첫 화면은 index.html 이 localStorage 사본으로 먼저 적용)
  const themeId = settings ? deviceTheme(settings.theme) : null;
  useEffect(() => {
    if (themeId) applyTheme(themeId);
  }, [themeId]);

  // ── 스크롤 위치 기억·복원 ───────────────────────────────────────────
  const ready = !!(text && notes.data && settings);
  const key = ref ? chapterKey(ref) : '';
  useLayoutEffect(() => {
    if (!ready || restoredFor.current === key) return;
    restoredFor.current = key;
    const y = settings!.last && chapterKey(settings!.last) === key ? settings!.last.scrollY : 0;
    const go = () => window.scrollTo(0, y);
    go();
    void document.fonts?.ready.then(() => requestAnimationFrame(go));
  }, [ready, key, settings]);
  useEffect(() => {
    if (!ref) return;
    const onScroll = () => {
      if (restoredFor.current !== key) return;
      update({ last: { ...ref, scrollY: Math.round(window.scrollY) } });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [ref, key, update]);

  const chapters = useMemo(() => (index ? flatChapters(index) : []), [index]);
  const pos = chapters.findIndex((c) => ref && chapterKey(c) === key);
  const go = useCallback(
    (r: ChapterRef, scrollY = 0) => {
      flushSaves();
      window.getSelection()?.removeAllRanges();
      update({ last: { ...r, scrollY } }, true); // 장 이동은 바로 기록
      setRef(r);
    },
    [update],
  );

  // 키보드 ← → 로 장 이동 (입력 중이 아닐 때) — 여러 단 읽기에서는 먼저 페이지를 넘기고, 끝 페이지에서 장을 넘긴다
  const pagerRef = useRef<ReturnType<typeof useReadPager> | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.body.classList.contains('modal-open') || document.querySelector('[aria-modal="true"]')) return; // 덮인 본문은 움직이지 않는다
      const pg = pagerRef.current?.on ? pagerRef.current : null;
      const back = e.key === 'ArrowLeft' || (pg && e.key === 'PageUp');
      const fwd = e.key === 'ArrowRight' || (pg && e.key === 'PageDown');
      if (pg && (back || fwd)) e.preventDefault();
      if (back) {
        if (pg?.prev()) return;
        if (pos > 0) (pg?.enterAtEnd(), go(chapters[pos - 1]));
      }
      if (fwd) {
        if (pg?.next()) return;
        if (pos >= 0 && pos < chapters.length - 1) go(chapters[pos + 1]);
      }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [chapters, pos, go]);

  // ── 인쇄 ────────────────────────────────────────────────────────────
  const label = ref ? chapterLabel(index, ref) : '';
  const unit = ref?.book === 'PSA' ? '편' : '장';
  const verseNumbers = useMemo(() => text?.verses.map((v) => v.v) ?? [], [text]);
  const effectiveOpts = useMemo<PrintOptions>(
    () => ({
      ...printOpts,
      from: Math.max(printOpts.from, verseNumbers[0] ?? 1),
      to: Math.min(printOpts.to, verseNumbers[verseNumbers.length - 1] ?? 1),
    }),
    [printOpts, verseNumbers],
  );
  useEffect(() => {
    let el = document.getElementById('page-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'page-style';
      document.head.append(el);
    }
    el.textContent = pageCss(effectiveOpts.paper, label);
  }, [effectiveOpts.paper, label]);
  // 화면 지면도 출력과 같은 서체로 (받지 못하면 기존 서체로 계속)
  const modernPage = !!settings && Object.values(settings.editorialDesign ?? { read: 'PA-BS-18' }).includes('PA-BS-18');
  useEffect(() => { if (modernPage) void loadPaperAtelierFonts().catch(() => {}); }, [modernPage]);
  const openPrint = () => {
    flushSaves();
    const activeMode = settingsRef.current?.viewMode === 'study' || settingsRef.current?.viewMode === 'annotate' ? 'study' : 'read';
    setPrintOpts((o) => ({ ...o, design: settingsRef.current?.editorialDesign?.[activeMode] ?? 'PA-BS-18', from: verseNumbers[0] ?? 1, to: verseNumbers[verseNumbers.length - 1] ?? 1 }));
    setPrintOpen(true);
  };

  const toast = useCallback((text: string, undo?: () => void) => {
    const m = { text, undo };
    setToastMsg(m);
    window.setTimeout(() => setToastMsg((cur) => (cur === m ? null : cur)), undo ? 7000 : 3200);
  }, []);

  // ── 개인 클라우드 동기화 (로그인한 경우에만 · 이 기기 저장이 언제나 먼저) ──
  const sync = useSync({
    flush: flushSaves,
    onApplied: () => {
      notes.reload();
      study.reload();
      sermons.reload();
      setEditorRev((x) => x + 1);
    },
    onIdeasApplied: () => void ideas.reloadFromSync().catch(console.warn),
    toast,
  });

  // ── 필기 동작 ──────────────────────────────────────────────────────
  const s = settings ?? DEFAULT_SETTINGS;
  const collapsed = useMemo(
    () => new Set(s.collapsedVerses.filter((k) => k.startsWith(`${key}:`)).map((k) => Number(k.split(':').pop()))),
    [s.collapsedVerses, key],
  );
  const expandVerse = (verse: number) => {
    const k = `${key}:${verse}`;
    if (s.collapsedVerses.includes(k)) update({ collapsedVerses: s.collapsedVerses.filter((x) => x !== k) });
  };
  /** 밑줄에 연결된 필기는 밑줄과 같은 색으로 시작한다 */
  const newNote = (verse: number, link: Pick<Underline, 'id' | 'color'> | null = null) => {
    expandVerse(verse);
    setFocusNoteId(notes.addNote(verse, link?.color ?? s.noteColor, link?.id ?? null).id);
  };
  /** 마지막으로 고른 색 기억 (밑줄·형광펜 따로, 기존 설정 저장 방식 그대로) */
  const rememberColor = (kind: MarkKind, color: string) => {
    if (kind === 'underline' && s.underlineColor !== color) update({ underlineColor: color }, true);
    if (kind === 'highlight' && s.highlightColor !== color) update({ highlightColor: color }, true);
  };
  const penOf = (kind: MarkKind) => (kind === 'underline' ? s.underlineColor : s.highlightColor);
  const onPaint = (kind: MarkKind, spans: VerseSpan[], color = penOf(kind)) => {
    rememberColor(kind, color);
    return notes.paint(kind, spans, color).targets;
  };
  const onUnderlineAndNote = (spans: VerseSpan[]) => {
    const created = onPaint('underline', spans);
    const last = created[created.length - 1];
    newNote(last.verse, last);
  };
  /** 지운 뒤 ‘실행 취소’ 를 띄운다 (필기가 함께 지워질 수 있는 동작 모두) */
  const withUndo = (label: string, run: () => Changes) => {
    const inv = run();
    if (!inv.putUl.length && !inv.delUl.length && !inv.putNotes.length && !inv.delNotes.length) return;
    toast(label, () => {
      notes.apply(inv);
      setToastMsg(null);
    });
  };
  const onDelete = (what: DeleteKind, spans: VerseSpan[]) => {
    const data = notes.data;
    if (!data) return;
    if (what === 'underline') withUndo('밑줄을 지웠습니다', () => notes.erase('underline', spans));
    else if (what === 'highlight') withUndo('형광펜을 지웠습니다', () => notes.erase('highlight', spans));
    else if (what === 'underline+notes') {
      const ids = data.underlines
        .filter((u) => kindOf(u) === 'underline' && spans.some((sp) => sp.verse === u.verse && u.start < sp.end && u.end > sp.start))
        .map((u) => u.id);
      withUndo('밑줄과 연결 필기를 지웠습니다', () => notes.deleteUnderlinesWithNotes(ids));
    } else {
      const verses = [...new Set(spans.map((sp) => sp.verse))];
      withUndo(verses.length === 1 ? `${verses[0]}절의 표시와 필기를 지웠습니다` : `${verses.length}개 절의 표시와 필기를 지웠습니다`, () =>
        verses.map((v) => notes.clearVerse(v, { underline: true, highlight: true, notes: true })).reduce(mergeChanges),
      );
    }
  };
  const onNoteOnly = (spans: VerseSpan[]) => newNote(spans[spans.length - 1].verse);
  const clearFocus = useCallback(() => setFocusNoteId(null), []);
  const clearStudyFocus = useCallback(() => setFocusStudyId(null), []);

  // 읽기 모드는 본문에 집중하는 공간 — 연구 노트 패널은 기본으로 닫아 두고, 위쪽 ‘연구 노트’ 단추를 누를 때만 연다.
  // (예전 설정값 showStudyPanel 은 지우지 않고 두되, 열 때마다 새로 정한다. 연구 노트 자료는 그대로)
  // 이 창(탭)에서 연 상태는 새로고침해도 유지하고, 새로 열면 닫힌 상태로 시작한다
  const [studyWide, setStudyWide] = useState(() => { try { return sessionStorage.getItem('bn-study-panel') === '1'; } catch { return false; } });
  useEffect(() => { try { sessionStorage.setItem('bn-study-panel', studyWide ? '1' : '0'); } catch { /* 저장 못 해도 화면은 그대로 */ } }, [studyWide]);
  const studyVisible = wide ? studyWide : studyOverlay;
  const toggleStudy = () => (wide ? setStudyWide((v) => !v) : setStudyOverlay((v) => !v));
  useEffect(() => {
    document.body.classList.toggle('sheet-open', !wide && studyOverlay);
  }, [wide, studyOverlay]);


  // ══ 연구 노트 연결 · 세 보기 모드 ═══════════════════════════════════
  const mode: ViewMode = s.viewMode ?? 'read';
  const pure = mode === 'read' && s.pureReading;
  /** 성경 읽기 배치 — 1단(기본·스크롤) · 2단 · 3단 · 한 장 맞춤. 데스크톱 읽기 모드에서만 (휴대폰·다른 모드는 기존 그대로) */
  const readLayout: ReadLayout = s.readLayout ?? 'scroll';
  const pager = useReadPager({ rootRef, layout: readLayout, active: mode === 'read' && wide && ready, fontSize: s.fontSize, lineHeight: s.lineHeight, chapterKey: key });
  pagerRef.current = pager;
  const disp = pure ? { underline: false, highlight: false, notes: false, studyNumbers: false, brackets: false, xrefs: false } : s.display;
  // 원어 보기 — 성경 읽기 · 연구 모드의 본문에서만, 켰을 때만 자료를 읽는다
  const origShow = (mode === 'read' || mode === 'study') && !pure;
  const origOn = origShow && orig.pref.on;
  const litMode = headingMode(s.literaryHeadings);
  useEffect(() => {
    if (litMode !== 'none' && !litmap) void loadLitmap().then((d) => d && setLitmap(d));
  }, [litMode, litmap]);
  const litHeadings = useMemo(() => (text ? headingsFor(litmap, text.book, text.chapter, litMode) : undefined), [litmap, text, litMode]);
  const research = mode === 'study';
  const sermonMode = mode === 'sermon';
  /** 절 번호로 여러 절을 고르는 모드 */
  const selectMode = research || sermonMode;
  const chapterStudies = useMemo(() => study.forChapter(ref), [study, ref]);
  const numMap = useMemo(() => new Map(chapterStudies.map((n, i) => [n.id, i + 1])), [chapterStudies]);
  // 본문 관주 (BN-PCR-001) — 순수 읽기·설정 끄기에서는 받지도 그리지도 않는다
  const xrefOn = disp.xrefs !== false;
  const xrefResearch = useMemo(() => chapterStudies.filter((n) => (n.refs?.length ?? 0) > 1).map((n) => ({ noteId: n.id, refs: n.refs ?? [] })), [chapterStudies]);
  const xr = useChapterXrefs({ book: ref?.book, chapter: ref?.chapter, verses: verseNumbers, research: xrefResearch, enabled: xrefOn });
  const [xrefPop, setXrefPop] = useState<{ verse: number; el: HTMLElement } | null>(null);
  const [xrefReturn, setXrefReturn] = useState<{ chapter: ChapterRef; verse: number; scrollY: number } | null>(null);
  useEffect(() => setXrefPop(null), [key, xrefOn]);
  const refLabel = useCallback((n: StudyNote) => formatRefs(n.refs, index, { book: n.book, chapter: n.chapter }), [index]);
  const paInput = useMemo<PaInput | null>(
    () => (printOpen && text && ref && notes.data
      ? { text, bookName: bookName(index, ref.book), unit, notice: index?.copyright ?? index?.notice ?? '', notes: notes.data.notes, underlines: notes.data.underlines, studyNotes: chapterStudies, opts: effectiveOpts, refLabel }
      : null),
    [printOpen, text, ref, notes.data, index, unit, chapterStudies, effectiveOpts, refLabel],
  );
  const byVerse = useMemo(() => {
    const m = new Map<number, VerseStudy[]>();
    if (!ref || pure) return m;
    chapterStudies.forEach((n, i) => {
      for (const [a, b] of verseRuns(versesIn(n, ref))) {
        for (let v = a; v <= b; v++) {
          const list = m.get(v) ?? m.set(v, []).get(v)!;
          list.push({ id: n.id, num: i + 1, color: studyColor(n), start: v === a, end: v === b });
        }
      }
    });
    return m;
  }, [chapterStudies, ref, pure]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const activeNote = activeId ? study.byId.get(activeId) ?? null : null;
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const anchor = useRef<number | null>(null);
  const drag = useRef<{ from: number; base: Set<number>; op: RangeOp } | null>(null);
  const [rangeEdit, setRangeEdit] = useState<string | null>(null);
  const [focusTitle, setFocusTitle] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [listDrawer, setListDrawer] = useState(false);
  const [editorSheet, setEditorSheet] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [plusPop, setPlusPop] = useState<{ verse: number; el: HTMLElement } | null>(null);
  const [badgePop, setBadgePop] = useState<{ ids: string[]; el: HTMLElement } | null>(null);
  const [pendingScroll, setPendingScroll] = useState<string | null>(null);
  const [panelW, setPanelW] = useState(() => ({ list: 0, editor: 0, ctx: 0 }));
  const listW = panelW.list || s.panels.list || Math.round(Math.min(380, Math.max(230, window.innerWidth * 0.2)));
  const editorW = panelW.editor || s.panels.editor || Math.round(Math.min(640, Math.max(340, window.innerWidth * 0.35)));
  // 연구 정보 패널: 넓은 화면은 옆 단(열림 기억), 자리가 없으면 겹침, 휴대폰은 아래 시트
  const vw = useWindowWidth();
  const ctxWant = Math.max(240, Math.min(420, panelW.ctx || s.panels.ctx || 280));
  const ctxRoom = !wide ? vw - 400 : fullscreen ? vw - 480 : vw - (s.panels.listOpen ? listW : 40) - editorW - 320;
  const ctxMode = !wide && vw < 700 ? 'sheet' : ctxRoom >= 240 ? 'side' : 'drawer';
  const ctxW = ctxMode === 'side' ? Math.min(ctxWant, ctxRoom) : ctxWant;
  const ctxKeep = wide && ctxMode === 'side';
  const [ctxTemp, setCtxTemp] = useState(false);
  const ctxOpen = ctxKeep ? !!s.panels.ctxOpen : ctxTemp;
  const ctxCol = research && ctxKeep && ctxOpen && !fullscreen ? ctxW : 0;
  const ctxBack = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    ctxBack.current?.();
    ctxBack.current = null;
  }, [ctxOpen]);
  useEffect(() => setCtxTemp(false), [activeId, ctxMode, mode]);

  // 연구 모드에 들어오면 편집기 모듈을 미리 불러 둔다 (새 노트에서 제목 → Enter → 본문이 바로 이어지도록)
  useEffect(() => {
    if (research) {
      void loadEditor();
      void import('./components/research/ResearchEditor');
    }
  }, [research]);

  // 장을 옮기면 선택·범위 수정은 그 장에만 해당하므로 비운다
  useEffect(() => {
    setSelected(new Set());
    anchor.current = null;
    setRangeEdit(null);
    setPlusPop(null);
    setBadgePop(null);
  }, [key]);

  /** 빈 연구 노트(제목·내용·태그 없음)는 떠날 때 지워 쌓이지 않게 한다 */
  const dropIfEmpty = useCallback(
    (id: string | null) => {
      const n = id ? study.byId.get(id) : null;
      if (n && isEmptyStudy(n)) study.remove(n.id);
    },
    [study],
  );
  const scrollToNote = useCallback(
    (n: StudyNote) => {
      if (!ref) return;
      const vs = versesIn(n, ref);
      if (!vs.length) {
        const other = n.refs?.[0] ?? (n.chapterKey !== chapterKey(ref) ? { book: n.book, chapter: n.chapter } : null);
        if (other) {
          setPendingScroll(n.id);
          go({ translationId: n.translationId, book: other.book, chapter: other.chapter });
        }
        return;
      }
      document.getElementById(`v${Math.min(...vs)}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
    [ref, go],
  );
  const activate = useCallback(
    (id: string, opts: { scroll?: boolean; title?: boolean } = {}) => {
      if (activeId && activeId !== id) dropIfEmpty(activeId);
      setActiveId(id);
      setFocusTitle(!!opts.title);
      if (!wide) setEditorSheet(true);
      if (mode !== 'study') update({ viewMode: 'study' }, true);
      const n = study.byId.get(id);
      if (opts.scroll && n) scrollToNote(n);
    },
    [activeId, dropIfEmpty, wide, mode, update, study, scrollToNote],
  );
  // 다른 장의 연구를 고른 경우: 그 장이 열린 뒤 연결 절로 이동
  useEffect(() => {
    if (!pendingScroll || !ready) return;
    const n = study.byId.get(pendingScroll);
    setPendingScroll(null);
    if (n && ref) {
      const vs = versesIn(n, ref);
      if (vs.length) requestAnimationFrame(() => document.getElementById(`v${Math.min(...vs)}`)?.scrollIntoView({ block: 'center' }));
    }
  }, [pendingScroll, ready, study, ref]);

  const setMode = (m: ViewMode) => {
    if (m === mode) return;
    if (m !== 'study') {
      dropIfEmpty(activeId);
      setRangeEdit(null);
      setSelected(new Set());
      setFullscreen(false);
      setEditorSheet(false);
      setListDrawer(false);
    }
    if (m !== 'sermon') {
      setSermonDrawer(false);
      setSermonSheet(false);
      setPeek(null);
    }
    update({ viewMode: m }, true);
  };
  const createStudy = (verses: number[]) => {
    if (!ref) return;
    const n = study.add(ref, { refs: verses.map((v) => ({ book: ref.book, chapter: ref.chapter, verse: v })), chapterNotes: chapterStudies });
    setSelected(new Set());
    anchor.current = null;
    activate(n.id, { title: true });
  };
  const onPlus = (verse: number, el: HTMLElement) => {
    if (rangeEdit) return;
    if (!selected.size) createStudy([verse]);
    else if (selected.has(verse)) createStudy([...selected]);
    else setPlusPop({ verse, el });
  };
  /** 모바일 등 Shift 가 없을 때: ‘범위’ 를 켜면 다음 누름이 Shift+클릭과 같다 */
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [rangeMode, setRangeMode] = useState(false);
  useEffect(() => {
    if (!selected.size && !rangeEdit) setRangeMode(false);
  }, [selected.size, rangeEdit]);
  const toggleVerse = (verse: number, shift: boolean) => {
    const from = anchor.current; // 상태 갱신은 나중에 돌므로 기준 절을 지금 잡아 둔다
    const asRange = (shift || rangeMode) && from !== null;
    setSelected((cur) => (asRange ? applyRange(cur, from, verse, rangeOpFor(cur, verse)) : toggleOne(cur, verse)));
    if (rangeMode) setRangeMode(false);
    // 범위 조작 뒤에도 기준 절은 그 대상 절로 (이어서 범위를 늘리거나 줄일 수 있게)
    anchor.current = verse;
  };
  const onVnum = (verse: number, el: HTMLElement, how: { shift: boolean; long: boolean }) => {
    if (pure) return;
    if (selectMode || rangeEdit) return toggleVerse(verse, how.shift);
    if (how.long) {
      // 읽기·주석 모드에서 길게 누르면 연구 모드의 여러 절 선택으로
      setMode('study');
      setSelected(new Set([verse]));
      anchor.current = verse;
      return;
    }
    setVerseMenu({ verse, el });
  };
  const onVnumDrag = (verse: number, phase: 'start' | 'over') => {
    if (!selectMode && !rangeEdit) return;
    if (phase === 'start') {
      // 절 줄은 다시 그려지지 않을 수 있어(메모) 이 함수가 예전 선택을 볼 수 있다 → 늘 최신 선택을 참조
      const cur = selectedRef.current;
      drag.current = { from: verse, base: new Set(cur), op: rangeOpFor(cur, verse) };
      const up = () => {
        drag.current = null;
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointerup', up);
      return;
    }
    const d = drag.current;
    if (!d || d.from === verse) return;
    window.getSelection()?.removeAllRanges();
    setSelected(applyRange(d.base, d.from, verse, d.op));
    anchor.current = verse;
  };
  const onBadges = (ids: string[], el: HTMLElement) => {
    if (ids.length === 1) (sermonMode ? openPeek(ids[0]) : activate(ids[0]));
    else setBadgePop({ ids, el });
  };
  const selRefs = (vs: Iterable<number>) => (ref ? [...vs].map((v) => ({ book: ref.book, chapter: ref.chapter, verse: v })) : []);
  const startRangeEdit = (n: StudyNote) => {
    if (!ref) return;
    if (n.id !== activeId) activate(n.id);
    else if (mode !== 'study') update({ viewMode: 'study' }, true);
    setRangeEdit(n.id);
    setSelected(new Set(versesIn(n, ref)));
    setEditorSheet(false);
    setListDrawer(false);
  };
  const finishRangeEdit = () => {
    const n = rangeEdit ? study.byId.get(rangeEdit) : null;
    if (n && ref) {
      const prev = n.refs;
      const keep = (n.refs ?? []).filter((r) => !(r.book === ref.book && r.chapter === ref.chapter));
      study.update(n.id, { refs: [...keep, ...selRefs(selected)] }, { immediate: true });
      toast(`연결 범위: ${formatRefs([...keep, ...selRefs(selected)], index, { book: n.book, chapter: n.chapter }) || '장 단위 연구'}`, () => {
        study.update(n.id, { refs: prev ?? [] }, { immediate: true });
        setToastMsg(null);
      });
    }
    setRangeEdit(null);
    setSelected(new Set());
    if (!wide && n) setEditorSheet(true);
  };
  const unlinkStudy = (n: StudyNote) => {
    const prev = n.refs ?? [];
    study.update(n.id, { refs: [] }, { immediate: true });
    toast('본문 연결을 해제했습니다 (연구 노트는 남아 있습니다)', () => {
      study.update(n.id, { refs: prev }, { immediate: true });
      setToastMsg(null);
    });
  };
  const deleteStudy = (n: StudyNote) => {
    const removed = study.remove(n.id);
    if (activeId === n.id) {
      setActiveId(null);
      setEditorSheet(false);
      setFullscreen(false);
    }
    if (removed && !isEmptyStudy(removed))
      toast(`‘${removed.title.trim() || '제목 없음'}’ 연구 노트를 삭제했습니다`, () => {
        study.restore(removed);
        setToastMsg(null);
      });
  };
  const studyPatch = (id: string) => (patch: StudyPatch, immediate?: boolean) => study.update(id, patch, { immediate: !!immediate });
  const bibleKey = useCallback(
    (n: StudyNote) => {
      const r = n.refs?.[0] ?? { book: n.book, chapter: n.chapter, verse: 0 };
      const b = index?.books.findIndex((x) => x.id === r.book) ?? 0;
      return b * 1e6 + r.chapter * 1e3 + r.verse;
    },
    [index],
  );
  const commitPanels = (p: Partial<Settings['panels']>) => update({ panels: { ...s.panels, ...p } }, true);
  const ctxPanel = {
    open: ctxOpen,
    mode: ctxMode,
    width: ctxW,
    onOpen: (on: boolean) => {
      ctxBack.current = keepReading();
      if (ctxKeep) commitPanels({ ctxOpen: on });
      else setCtxTemp(on);
    },
    onWidth: (w: number, done: boolean) => (setPanelW((x) => ({ ...x, ctx: w })), done && commitPanels({ ctx: w })),
  } as const;

  // ══ 주석 모드 3단 연구 작업실 (BN-COMMENTARY-WORKSPACE-01) ════════════
  // 성경 본문(왼쪽 · 기존 화면) / 개인 주석 · 연구(가운데) / 연구 연결(오른쪽). 화면 설정만 이 기기에 기억하고, 연구 자료는 읽기만 한다.
  const aw: AnnotWorkspacePrefs = s.annotWs ?? {};
  const setAw = useCallback((p: Partial<AnnotWorkspacePrefs>) => update({ annotWs: { ...(settingsRef.current?.annotWs ?? {}), ...p } }, true), [update]);
  const wsTier: 'desk' | 'tablet' | 'phone' = wsDesk ? 'desk' : wsWide ? 'tablet' : 'phone';
  // 넓은 화면은 언제나 3단 작업실로 연다 — 인라인 보기 선택은 이 탭에서만 유지(예전에 저장된 inline 값은 따르지 않는다).
  // 좁은 창이라도 터치 기기가 아니면(데스크톱 창을 반으로 줄인 경우) 작업실을 기본으로, 휴대폰은 기존 인라인 그대로.
  const [wsInlineWide, setWsInlineWide] = useState(() => { try { return sessionStorage.getItem('bn-annot-inline') === '1'; } catch { return false; } });
  const wsPhoneView = aw.phone ?? (touchPhone ? 'inline' : 'workspace');
  const wsOn = mode === 'annotate' && !pure && (wsTier === 'phone' ? wsPhoneView === 'workspace' : !wsInlineWide);
  const wsTab: AnnotWsTab = aw.tab ?? 'core';
  const [wsFocus, setWsFocus] = useState<number[]>([]);
  const [wsStudyId, setWsStudyId] = useState<string | null>(null);
  const [wsTag, setWsTag] = useState<string | null>(null);
  const [wsJump, setWsJump] = useState<WsJump | null>(null);
  const [wsZen, setWsZen] = useState(false);
  const [wsScreen, setWsScreenState] = useState<'bible' | 'center' | 'links'>('bible');
  const [wsLinksSheet, setWsLinksSheet] = useState(false);
  const [wsNoteFocus, setWsNoteFocus] = useState<string | null>(null);
  const [wsW, setWsW] = useState({ center: 0, right: 0 });
  type WsLoc = { studyId: string | null; tag: string | null; chapter: ChapterRef; focus: number[] };
  const [wsHist, setWsHist] = useState<{ stack: WsLoc[]; i: number }>({ stack: [], i: -1 });
  const wsPending = useRef<{ key: string; focus: number[] } | null>(null);
  const wsBibleY = useRef(0);
  const jumpN = useRef(0);
  const wsDoJump = useCallback((j: Omit<WsJump, 'n'>) => setWsJump({ ...j, n: ++jumpN.current }), []);
  const wsCenterW = wsW.center || aw.center || Math.round(Math.min(640, Math.max(380, window.innerWidth * 0.34)));
  const wsRightW = wsW.right || aw.right || 300;
  const wsRightOpen = aw.rightOpen !== false;
  // 장을 옮기면 범위는 그 장의 것만 — 다른 장의 연구로 이동한 경우는 그 연구 범위를 다시 잡는다
  useEffect(() => {
    const p = wsPending.current;
    wsPending.current = null;
    setWsFocus(p && p.key === key ? p.focus : []);
  }, [key]);
  useEffect(() => {
    if (!wsOn) setWsZen(false);
  }, [wsOn]);
  /** 휴대폰 화면 전환 · 집중 읽기: 본문을 숨기는 동안 읽던 위치를 기억했다가 돌아오면 되돌린다 */
  const setWsScreen = (to: 'bible' | 'center' | 'links') => {
    if (to === wsScreen) return;
    if (wsScreen === 'bible') wsBibleY.current = window.scrollY;
    setWsScreenState(to);
    if (to === 'bible') requestAnimationFrame(() => window.scrollTo(0, wsBibleY.current));
  };
  const setZen = (on: boolean) => {
    if (on && !wsZen) wsBibleY.current = window.scrollY;
    setWsZen(on);
    if (!on && wsZen) requestAnimationFrame(() => window.scrollTo(0, wsBibleY.current));
  };
  const wsVersesOf = useCallback((n: StudyNote) => (ref ? versesIn(n, ref) : []), [ref]);
  const wsScrollVerse = (v: number | undefined) => {
    if (v == null || (wsTier === 'phone' && wsScreen !== 'bible')) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(`v${v}`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > window.innerHeight - 20) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
  const wsLoc = (): WsLoc | null => (ref ? { studyId: wsStudyId, tag: wsTag, chapter: ref, focus: wsFocus } : null);
  const wsPush = (next: WsLoc) =>
    setWsHist((h) => {
      const cur = wsLoc();
      const stack = h.stack.slice(0, h.i + 1);
      if (!stack.length && cur) stack.push(cur);
      const last = stack[stack.length - 1];
      if (last && last.studyId === next.studyId && last.tag === next.tag && chapterKey(last.chapter) === chapterKey(next.chapter) && last.focus.join() === next.focus.join()) return { stack, i: stack.length - 1 };
      stack.push(next);
      return { stack: stack.slice(-60), i: Math.min(stack.length, 60) - 1 };
    });
  const wsApply = (l: WsLoc) => {
    setWsStudyId(l.studyId);
    setWsTag(l.tag);
    if (l.studyId) wsDoJump({ to: 'tab' });
    if (chapterKey(l.chapter) !== key) {
      wsPending.current = { key: chapterKey(l.chapter), focus: l.focus };
      go(l.chapter);
    } else {
      setWsFocus(l.focus);
      wsScrollVerse(l.focus[0]);
    }
  };
  const wsBack = () => {
    if (wsHist.i <= 0) return;
    const l = wsHist.stack[wsHist.i - 1];
    setWsHist((h) => ({ ...h, i: h.i - 1 }));
    wsApply(l);
  };
  const wsForward = () => {
    if (wsHist.i >= wsHist.stack.length - 1) return;
    const l = wsHist.stack[wsHist.i + 1];
    setWsHist((h) => ({ ...h, i: h.i + 1 }));
    wsApply(l);
  };
  /** 연구 열기 (기존 연구 id 로만) — 다른 장의 연구면 그 장으로 옮겨 연결 범위를 강조한다 */
  const wsOpenStudy = (id: string): boolean => {
    const n = study.byId.get(id);
    if (!n || !ref) return false;
    const here = versesIn(n, ref);
    let chapter: ChapterRef = ref;
    let focus = here;
    if (!here.length && n.chapterKey !== key) {
      const r0 = n.refs?.[0];
      chapter = { translationId: n.translationId, book: r0?.book ?? n.book, chapter: r0?.chapter ?? n.chapter };
      focus = (n.refs ?? []).filter((r) => r.book === chapter.book && r.chapter === chapter.chapter).map((r) => r.verse);
    }
    const next: WsLoc = { studyId: id, tag: null, chapter, focus };
    wsPush(next);
    if (wsTab === 'personal') setAw({ tab: 'core' });
    wsApply(next);
    if (wsTier === 'phone') setWsScreen('center');
    setWsLinksSheet(false);
    return true;
  };
  const wsVerse = (v: number) => {
    if (!ref) return;
    const hits = chapterStudies.filter((n) => !isEmptyStudy(n) && versesIn(n, ref).includes(v));
    if (hits.length === 1) return void wsOpenStudy(hits[0].id);
    const next: WsLoc = { studyId: null, tag: null, chapter: ref, focus: [v] };
    wsPush(next);
    wsApply(next);
    if (wsTier === 'phone') setWsScreen('center');
  };
  const wsShowTag = (t: string) => {
    if (!ref) return;
    const next: WsLoc = { studyId: null, tag: t, chapter: ref, focus: wsFocus };
    wsPush(next);
    wsApply(next);
    if (wsTier === 'phone') setWsScreen('center');
    setWsLinksSheet(false);
  };
  const wsTabTo = (t: AnnotWsTab) => {
    setAw({ tab: t });
    if (wsStudyId) wsDoJump({ to: 'tab' });
  };
  const wsAddNote = (verse: number) => {
    const n = notes.addNote(verse, s.noteColor, null);
    setWsNoteFocus(n.id);
  };

  // 주석 모드: 연결된 마지막 절 아래 한 번, 장 단위 연구는 장 머리 아래
  const af = s.annotFilter ?? 'all';
  const showPersonal = af === 'all' || af === 'personal';
  const libChapter = useMemo(() => (ref && mode === 'annotate' ? lib.forChapter(ref.book, ref.chapter).linked : []), [lib, ref, mode]);
  const annotLib = useMemo(() => {
    const after = new Map<number, Resource[]>();
    const top: Resource[] = [];
    if (!ref) return { after, top };
    const show = (r: Resource) => af === 'all' || af === 'library' || af === `type:${r.type}` || af === `res:${r.id}`;
    for (const r of libChapter.filter(show)) {
      // 연결 범위가 이 장에서 끝나는 절 아래 (장·책 전체 연결은 장 머리)
      const rs = [...r.refs, ...r.sections.flatMap((x) => x.refs ?? [])].filter((x) => rangeHitsChapter(x, ref.book, ref.chapter));
      const end = Math.max(...rs.map((x) => rangeVersesIn(x, ref.chapter)[1]));
      if (!Number.isFinite(end)) top.push(r);
      else (after.get(end) ?? after.set(end, []).get(end)!).push(r);
    }
    return { after, top };
  }, [libChapter, ref, af]);
  const annot = useMemo(() => {
    const after = new Map<number, StudyNote[]>();
    const top: StudyNote[] = [];
    if (!ref || !showPersonal) return { after, top };
    for (const n of chapterStudies) {
      const vs = versesIn(n, ref);
      if (!vs.length) top.push(n);
      else {
        const last = Math.max(...vs);
        (after.get(last) ?? after.set(last, []).get(last)!).push(n);
      }
    }
    return { after, top };
  }, [chapterStudies, ref, showPersonal]);
  const libCard = (r: Resource) => (
    <Suspense key={`lib:${r.id}`} fallback={null}>
      <LibraryAnnotCard
        r={r}
        types={lib.types}
        books={index?.books ?? []}
        book={ref!.book}
        chapter={ref!.chapter}
        open={expanded.has(`lib:${r.id}`)}
        onToggle={() => setExpanded((cur) => { const x = new Set(cur); const k = `lib:${r.id}`; if (x.has(k)) x.delete(k); else x.add(k); return x; })}
        onOpen={() => openLibrary(r.id)}
      />
    </Suspense>
  );
  const card = (n: StudyNote) => (
    <AnnotationCard
      key={n.id}
      note={n}
      num={numMap.get(n.id) ?? null}
      color={studyColor(n)}
      refLabel={refLabel(n)}
      open={expanded.has(n.id)}
      onToggle={() => setExpanded((cur) => { const x = new Set(cur); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}
      onEdit={() => activate(n.id)}
    />
  );
  const studyMarks: StudyMarks = {
    mode,
    byVerse: disp.studyNumbers || disp.brackets ? byVerse : new Map(),
    activeId: research ? activeId : null,
    selected: selectMode || rangeEdit ? selected : wsOn ? new Set(wsFocus) : new Set(),
    showNumbers: disp.studyNumbers,
    showBrackets: disp.brackets && mode === 'study',
    showPlus: research && !pure,
    onVnum,
    onVnumDrag,
    onPlus,
    onBadges: wsOn
      ? (ids, el) => {
          const v = Number((el.closest('.verse') as HTMLElement | null)?.dataset.verse);
          if (ids.length === 1 || !v) wsOpenStudy(ids[0]);
          else wsVerse(v);
        }
      : onBadges,
    verseIcon: wsOn ? (v) => (byVerse.get(v)?.length ? <VerseStudyIcon verse={v} count={byVerse.get(v)!.length} on={wsFocus.includes(v)} onClick={wsVerse} /> : null) : undefined,
    afterVerse:
      mode === 'annotate' && !pure && !wsOn
        ? (v) => (annot.after.get(v)?.length || annotLib.after.get(v)?.length ? <div className="annots">{(annot.after.get(v) ?? []).map(card)}{(annotLib.after.get(v) ?? []).map(libCard)}</div> : null)
        : undefined,
    beforeVerses: mode === 'annotate' && !pure && !wsOn && (annot.top.length || annotLib.top.length) ? <div className="annots annots-top">{annot.top.map(card)}{annotLib.top.map(libCard)}</div> : undefined,
  };
  const shownUnderlines = useMemo(
    () => (notes.data?.underlines ?? []).filter((u) => (kindOf(u) === 'highlight' ? disp.highlight : disp.underline)),
    [notes.data, disp.highlight, disp.underline],
  );
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (fullscreen) setFullscreen(false);
      else if (rangeEdit) {
        setRangeEdit(null);
        setSelected(new Set());
      } else if (selected.size && !document.querySelector('.popover')) setSelected(new Set());
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [fullscreen, rangeEdit, selected.size]);
  useEffect(() => {
    document.body.classList.toggle('rx-sheet-open', !wide && research && (editorSheet || listDrawer));
    document.body.classList.toggle('pure-reading', pure);
  }, [wide, research, editorSheet, listDrawer, pure]);
  const rangeNote = rangeEdit ? study.byId.get(rangeEdit) ?? null : null;


  // ══ 설교 준비 모드 ════════════════════════════════════════════════
  const activeSermon = s.activeSermonId ? sermons.byId.get(s.activeSermonId) ?? null : null;
  /** 작성 화면 구성은 설정에 기억한다 (예전 설정: 목록 접힘 = 2단) */
  const sermonView: WorkView = s.sermonPanels.view ?? (s.sermonPanels.listOpen ? 'three' : 'two');
  const smBase = sermonView === 'focus' ? s.sermonPanels.prev ?? (s.sermonPanels.listOpen ? 'three' : 'two') : sermonView;
  const smListOpen = smBase === 'three' || smBase === 'refs';
  const smRefTab: RefTab = s.sermonPanels.ref ?? 'studies';
  const pageScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    // 성경을 다시 펴면 감추기 전 읽던 자리로
    if (sermonView === 'refs' || pageScroll.current == null) return;
    const y = pageScroll.current;
    pageScroll.current = null;
    window.scrollTo(0, y);
  }, [sermonView]);
  const [sermonDrawer, setSermonDrawer] = useState(false);
  const [sermonSheet, setSermonSheet] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const [smStudyId, setSmStudyId] = useState<string | null>(null);
  const smPrevTab = useRef<RefTab>('studies');
  const [pulpitOpen, setPulpitOpen] = useState(false);
  const [sermonPrintOpen, setSermonPrintOpen] = useState(false);
  const [sermonPrinting, setSermonPrinting] = useState<SermonPrintOpts | null>(null);
  const [pendingVerse, setPendingVerse] = useState<{ key: string; verse: number } | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [historyReturn, setHistoryReturn] = useState<{ chapter: ChapterRef; scrollY: number } | null>(null);
  const historyScroll = useRef(0);
  const [sermonW, setSermonW] = useState({ list: 0, work: 0 });
  const smListW = sermonW.list || s.sermonPanels.list || Math.round(Math.max(250, window.innerWidth * 0.3));
  const smWorkW = sermonW.work || s.sermonPanels.work || Math.round(Math.max(380, window.innerWidth * 0.4));
  const refsLabel = useCallback((r: Sermon['mainRefs']) => formatRefs(r, index), [index]);
  const related = useMemo(() => (activeSermon && study.all ? relatedStudies(activeSermon, study.all) : []), [activeSermon, study.all]);
  /** 왼쪽 연구 목록: 지금 펴 둔 장의 연구 + 설교 본문과 관련된 연구 (읽기만) */
  const smStudies = useMemo(() => {
    if (!sermonMode) return [];
    const out = new Map<string, { id: string; title: string; label: string; num: string; why: string }>();
    const add = (n: StudyNote, why: string) => !out.has(n.id) && out.set(n.id, { id: n.id, title: n.title, label: refLabel(n), num: numText(numMap.get(n.id) ?? null), why });
    for (const n of chapterStudies) add(n, '이 장');
    for (const r of related) add(r.note, r.why === 'overlap' ? '주본문' : r.why === 'chapter' ? '같은 장' : '관련 본문');
    return [...out.values()];
  }, [sermonMode, chapterStudies, related, numMap, refLabel]);
  const past = useMemo(() => (activeSermon && sermons.all ? pastSermons(activeSermon, sermons.all) : []), [activeSermon, sermons.all]);
  /** 연결된 지식: 링크 · 역링크 · 같은 구절 — 저장 없이 그때그때 계산 (제목은 지금 제목으로 풀어서 이름을 바꿔도 따라간다) */
  const backlinkMap = useMemo(() => buildBacklinks(study.all ?? []), [study.all]);
  // 자동 연결 (비파괴 · 로컬 계산): 노트 본문은 읽기만 한다. 입력이 멈춘 뒤(0.6초)에만 다시 계산하고, 고친 노트만 다시 분석한다
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [verseFinder, setVerseFinder] = useState<((t: string) => VerseRange[]) | null>(null);
  // 주석 작업실: 원고 속 성경 인용 위치 (화면에서만 연결로 보여 줌 — 원고는 그대로)
  const [refSpans, setRefSpans] = useState<((t: string) => MentionSpan[]) | null>(null);
  useEffect(() => {
    void loadDismissed().then(setDismissed);
  }, []);
  useEffect(() => {
    const books = index?.books;
    if (!books?.length) return;
    let alive = true;
    void import('./library/parse').then((m) => {
      if (!alive) return;
      setVerseFinder(() => (t: string) => m.findMentions(t, books, 20));
      setRefSpans(() => (t: string) => m.findMentionSpans(t, books));
    });
    return () => {
      alive = false;
    };
  }, [index]);
  const autoLinker = useMemo(() => createAutoLinker(verseFinder ?? undefined, extractLinks), [verseFinder]);
  const [autoNotes, setAutoNotes] = useState<StudyNote[]>([]);
  useEffect(() => {
    const t = window.setTimeout(() => setAutoNotes(study.all ?? []), autoNotes.length ? 600 : 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study.all]);
  const autoGraph = useMemo(() => autoLinker(autoNotes, dismissed), [autoLinker, autoNotes, dismissed]);
  const openVerseRange = useCallback((r: ScriptureRange) => ref && go({ translationId: ref.translationId, book: r.book, chapter: r.c1 ?? 1 }), [ref, go]);
  const persistDismissed = (next: Set<string>) => {
    setDismissed(next);
    void saveDismissed(next).catch(() => toast('자동 연결 해제를 저장하지 못했습니다'));
  };
  const dismissAuto = (key: string) => persistDismissed(new Set([...dismissed, key]));
  const restoreAuto = (id: string) => persistDismissed(new Set([...dismissed].filter((k) => !k.startsWith(`${id}>`))));
  const relatedOf = useCallback(
    (n: StudyNote): RelatedData => {
      const titleOf = (id: string) => study.byId.get(id)?.title ?? '';
      const out = outgoing(n, (a) => a.kind === 'study' && study.byId.has(a.id));
      return {
        backlinks: backlinksOf(backlinkMap, { kind: 'study', id: n.id }).map((b) => ({ id: b.from, title: titleOf(b.from) })),
        outgoing: [...out.live, ...out.broken].map((l) => ({ id: l.id, title: study.byId.get(l.id)?.title ?? l.text, broken: !study.byId.has(l.id) })),
        sameVerse: sameVerseNotes(n, study.all ?? []).map((x) => ({ id: x.id, title: x.title ?? '' })),
        auto: (() => {
          const a = autoGraph.of(n.id);
          const manualBack = new Set(backlinksOf(backlinkMap, { kind: 'study', id: n.id }).map((b) => b.from));
          const live = (id: string) => study.byId.has(id);
          return {
            links: a.links.filter(live).map((id) => ({ id, title: titleOf(id), key: linkKey(n.id, id) })),
            referrers: autoGraph.referrers(n.id).filter((id) => live(id) && !manualBack.has(id)).map((id) => ({ id, title: titleOf(id) })),
            suggest: a.suggest.map((s) => ({ title: s.title, key: suggestDismissKey(n.id, s.title), notes: s.ids.filter(live).map((id) => ({ id, title: titleOf(id) })) })),
            verses: a.verses.map((r) => ({ label: formatRange(r, index?.books ?? []), key: verseDismissKey(n.id, r), range: r })),
            hidden: [...dismissed].filter((k) => k.startsWith(`${n.id}>`)).length,
          };
        })(),
      };
    },
    [backlinkMap, study.all, study.byId, autoGraph, dismissed, index],
  );
  const wikiFor = useCallback(
    (n: StudyNote): WikiProps => ({
      targets: (study.all ?? []).filter((x) => x.id !== n.id).map((x) => ({ id: x.id, title: x.title })),
      open: (id) => {
        if (!study.byId.has(id)) return false;
        activate(id, { scroll: true });
        return true;
      },
    }),
    [study.all, study.byId, activate],
  );
  // ── 주석 작업실: 가운데 · 오른쪽 자료 (기존 엔진 결과를 모아 보여 줄 뿐 — 저장 없음) ──
  const wsOpen = wsOn && wsStudyId ? study.byId.get(wsStudyId) ?? null : null;
  const wsShort = (b: string) => index?.books.find((x) => x.id === b)?.short ?? b;
  const wsRefsOf = (vs: number[]) => (ref ? vs.map((v) => ({ book: ref.book, chapter: ref.chapter, verse: v })) : []);
  const wsRangeLabel = wsFocus.length ? formatRefs(wsRefsOf(wsFocus), index) : null;
  /** 기존 ‘주석 표시’ 고르기를 작업실에도 그대로 적용 (모두 · 개인 연구만 · 서재 자료만 · 유형 · 자료 · 모두 숨기기) */
  const wsShowStudies = af === 'all' || af === 'personal';
  const wsList = useMemo(() => {
    if (!wsOn || !ref) return [];
    if (wsTag) return (study.all ?? []).filter((n) => n.tags?.includes(wsTag) && !isEmptyStudy(n)).sort((a, b) => bibleKey(a) - bibleKey(b));
    if (!wsShowStudies) return [];
    const live = chapterStudies.filter((n) => !isEmptyStudy(n));
    return wsFocus.length ? live.filter((n) => versesIn(n, ref).some((v) => wsFocus.includes(v))) : live;
  }, [wsOn, ref, wsTag, study.all, chapterStudies, wsFocus, bibleKey, wsShowStudies]);
  const wsPersonal = useMemo((): WsVerseNotes[] => {
    if (!wsOn || !ref || !text || !notes.data) return [];
    const all = notes.data.notes;
    const vs = wsFocus.length ? [...wsFocus].sort((a, b) => a - b) : [...new Set(all.map((n) => n.verse))].sort((a, b) => a - b);
    return vs.map((v) => {
      const t = text.verses.find((x) => x.v === v)?.t ?? '';
      return { verse: v, label: `${wsShort(ref.book)} ${ref.chapter}:${v}`, text: t.length > 64 ? `${t.slice(0, 63)}…` : t, notes: all.filter((n) => n.verse === v).sort((a, b) => a.order - b.order) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsOn, ref, text, notes.data, wsFocus, index]);
  const wsResources = useMemo((): WsResource[] => {
    if (!wsOn || !ref) return [];
    const books = index?.books ?? [];
    return lib
      .forChapter(ref.book, ref.chapter)
      .linked.filter((r) => {
        if (!(af === 'all' || af === 'library' || af === `type:${r.type}` || af === `res:${r.id}`)) return false;
        if (!wsFocus.length) return true;
        const rs = [...r.refs, ...r.sections.flatMap((x) => x.refs ?? [])];
        return rs.some((x) => wsFocus.some((v) => rangeHitsVerse(x, ref.book, ref.chapter, v)));
      })
      .map((r) => ({
        id: r.id,
        title: r.title,
        typeLabel: typeOf(lib.types, r.type).label,
        worbs: typeOf(lib.types, r.type).group === 'worbs',
        badge: statusBadge(r),
        rangeLabel: r.refs.filter((x) => rangeHitsChapter(x, ref.book, ref.chapter)).map((x) => formatRange(x, books)).join(', ') || '이 장',
      }));
  }, [wsOn, ref, lib, wsFocus, index, af]);
  const wsLinks = useMemo(() => {
    const empty = { related: [] as WsRelated[], backlinks: [] as WsRelated[], verses: [] as WsVerseLink[], personal: [] as WsVerseLink[], sources: [] as SourceItem[] };
    if (!wsOn || !ref) return empty;
    const books = index?.books ?? [];
    const out = { ...empty, related: [] as WsRelated[], backlinks: [] as WsRelated[], verses: [] as WsVerseLink[], personal: [] as WsVerseLink[] };
    const n = wsOpen;
    const item = (id: string, why: string, into: Map<string, WsRelated>) => {
      const x = study.byId.get(id);
      if (!x || (n && id === n.id)) return;
      const it = into.get(id) ?? into.set(id, { id, title: x.title.trim(), ref: refLabel(x), reasons: [] }).get(id)!;
      if (!it.reasons.includes(why)) it.reasons.push(why);
    };
    if (n) {
      const r = relatedOf(n);
      const rel = new Map<string, WsRelated>();
      const back = new Map<string, WsRelated>();
      for (const l of r.outgoing) if (!l.broken) item(l.id, '원고의 연구 링크', rel);
      for (const l of r.auto?.links ?? []) item(l.id, '원고에서 이 연구 제목을 언급', rel);
      for (const sg of r.auto?.suggest ?? []) for (const x of sg.notes) item(x.id, `같은 제목 후보 ‘${sg.title}’`, rel);
      const key3 = (v: VerseRef) => `${v.book}.${v.chapter}.${v.verse}`;
      const mine = new Set((n.refs ?? []).map(key3));
      for (const x of r.sameVerse) {
        const shared = (study.byId.get(x.id)?.refs ?? []).filter((v) => mine.has(key3(v)));
        item(x.id, `같은 본문 ${formatRefs(shared, index)}`, rel);
      }
      // 공통 주제어 두 개 이상 (기존 태그 그대로 비교 — 새 분류를 만들지 않는다)
      const tags = new Set(n.tags ?? []);
      if (tags.size >= 2)
        for (const x of study.all ?? []) {
          if (x.id === n.id || isEmptyStudy(x)) continue;
          const common = (x.tags ?? []).filter((t) => tags.has(t));
          if (common.length >= 2) item(x.id, `공통 주제어 ${common.join(', ')}`, rel);
        }
      for (const b of r.backlinks) item(b.id, '이 연구를 연구 링크로 가리킴', back);
      for (const b of r.auto?.referrers ?? []) item(b.id, '원고에서 이 연구 제목을 언급', back);
      const order = (a: WsRelated, b: WsRelated) => b.reasons.length - a.reasons.length || bibleKey(study.byId.get(a.id)!) - bibleKey(study.byId.get(b.id)!);
      out.related = [...rel.values()].sort(order);
      out.backlinks = [...back.values()].sort(order);
      out.sources = extractSources(n.rich);
      for (const v of r.auto?.verses ?? []) out.verses.push({ key: `m:${v.key}`, label: v.label, range: v.range, reason: '원고에서 언급', group: 'text' });
    }
    const vf = n ? wsVersesOf(n) : wsFocus;
    const seen = new Set(out.verses.map((v) => v.label));
    for (const v of [...vf].sort((a, b) => a - b).slice(0, 12)) {
      const here = `${ref.chapter}:${v}`;
      for (const it of xr.itemsFor(v)) {
        const label = formatRange(it.range, books);
        if (it.kinds.includes('personal') || it.kinds.includes('reverse')) {
          const kind = it.kinds.includes('personal') ? '개인 관주' : '역관주';
          out.personal.push({ key: `p:${v}:${label}`, label, range: it.range, reason: `${here}의 ${kind}${it.reason ? ` — ${it.reason}` : ''}`, group: 'personal' });
        }
        if ((it.kinds.includes('base') || it.kinds.includes('research')) && !seen.has(label) && out.verses.length < 80) {
          seen.add(label);
          out.verses.push({ key: `x:${v}:${label}`, label, range: it.range, reason: `${here}의 ${it.kinds.includes('research') ? '연구 관주' : '공개 관주'}`, group: 'xref' });
        }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsOn, ref, wsOpen, wsFocus, relatedOf, study.byId, study.all, xr.itemsFor, index]);
  const [wsFolded, wsFold] = useFolded(aw.folded, (v) => setAw({ folded: v }));
  const wsGoRange = (r: ScriptureRange) => {
    if (!ref || r.c1 == null) return;
    const loc = wsLoc();
    if (loc) wsPush(loc);
    const target = { translationId: ref.translationId, book: r.book, chapter: r.c1 };
    const focus = r.c1 === (r.c2 ?? r.c1) && r.v1 != null ? Array.from({ length: Math.max(1, (r.v2 ?? r.v1) - r.v1 + 1) }, (_, i) => r.v1! + i).slice(0, 60) : [];
    const next: WsLoc = { studyId: wsStudyId, tag: wsTag, chapter: target, focus };
    wsPush(next);
    if (wsTier === 'phone') setWsScreen('bible');
    if (chapterKey(target) !== key) {
      wsPending.current = { key: chapterKey(target), focus };
      setPendingVerse(focus.length ? { key: chapterKey(target), verse: focus[0] } : null);
      go(target);
    } else {
      setWsFocus(focus);
      wsScrollVerse(focus[0]);
    }
  };
  const wsEditXref = () => {
    const v = (wsOpen ? wsVersesOf(wsOpen) : wsFocus)[0];
    if (v == null) return;
    if (wsTier === 'phone') setWsScreen('bible');
    requestAnimationFrame(() => {
      const el = (document.querySelector(`[data-xref-verse="${v}"]`) as HTMLElement | null) ?? document.getElementById(`v${v}`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        setXrefPop({ verse: v, el });
      }
    });
  };
  const usedIn = useCallback((studyId: string) => (sermons.all ?? []).filter((x) => x.materials.some((m) => m.source?.kind === 'study' && m.source.studyId === studyId)), [sermons.all]);
  useEffect(() => {
    if (sermonMode) void sermonUI(); // 작업실 화면을 미리
    if (sermonMode) void loadEditor();
  }, [sermonMode]);
  // 다른 장의 주본문으로 이동한 뒤 그 절로
  useEffect(() => {
    if (!pendingVerse || !ready || pendingVerse.key !== key) return;
    const v = pendingVerse.verse;
    setPendingVerse(null);
    // 장 스크롤 복원(글꼴 로드 뒤 한 번 더)이 끝난 다음에 절로 옮겨야 덮어쓰이지 않는다
    const to = () => requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`v${v}`)?.scrollIntoView({ block: 'center' })));
    to();
    void document.fonts?.ready.then(to);
  }, [pendingVerse, ready, key]);
  const openSermon = (id: string) => {
    if (mode !== 'sermon') setMode('sermon');
    update({ activeSermonId: id }, true);
    setSermonDrawer(false);
    if (!wide) setSermonSheet(true);
  };
  const newSermon = () => {
    if (!ref) return;
    const sm = sermons.add({ translationId: ref.translationId, mainRefs: selected.size ? selRefs(selected) : [] });
    setSelected(new Set());
    openSermon(sm.id);
  };
  const goRefs = (r: Sermon['mainRefs']) => {
    if (!ref || !r.length) return;
    const first = r[0];
    const target = { translationId: ref.translationId, book: first.book, chapter: first.chapter };
    if (chapterKey(target) !== key) go(target);
    setPendingVerse({ key: chapterKey(target), verse: first.verse });
    if (!wide) setSermonSheet(false);
  };
  const showHistory = !pure && mode !== 'sermon';
  const historyOpen = showHistory && historyFor === key;
  const toggleHistory = () => {
    if (!historyOpen) historyScroll.current = window.scrollY;
    setHistoryFor(historyOpen ? null : key);
  };
  /**
   * 브랜드 영역 → 기본 홈 = 마지막으로 읽던 장의 성경 읽기 (BRAND-HOME-NAVIGATION-01).
   * 페이지를 새로 열지 않고 화면 상태만 되돌린다. 대기 중인 입력은 먼저 저장하고, 저장에 실패한 입력은 메모리에 남아 자동으로 다시 시도한다.
   * 본문을 가려 둔 화면에서 올 때는 가리기 전 읽던 자리로 돌아간다.
   */
  const goHome = () => {
    flushSaves();
    let y: number | null = null;
    if (wsOn && (wsZen || (wsTier === 'phone' && wsScreen !== 'bible'))) y = wsBibleY.current;
    else if (sermonMode && sermonView === 'refs') y = pageScroll.current;
    else if (historyOpen) y = historyScroll.current;
    if (sermonMode) pageScroll.current = null;
    if (wsOn) {
      setWsScreenState('bible');
      setWsZen(false);
      setWsLinksSheet(false);
    }
    setHistoryFor(null);
    setLibOpen(false);
    setLibSheet(false);
    setIdeasOpen(false);
    setSearchQ(null);
    setExplore(null);
    setStudyWide(false);
    setStudyOverlay(false);
    setMode('read');
    if (y != null) requestAnimationFrame(() => window.scrollTo(0, y));
  };
  const goHistoryVerse = (target: VerseRef) => {
    if (!ref) return;
    setHistoryReturn({ chapter: ref, scrollY: historyScroll.current });
    setHistoryFor(null);
    goRefs([target]);
  };
  const returnToHistoryLocation = () => {
    if (!historyReturn) return;
    const { chapter, scrollY } = historyReturn;
    setHistoryReturn(null);
    setHistoryFor(null);
    setPendingVerse(null);
    if (chapterKey(chapter) === key) window.scrollTo(0, scrollY);
    else go(chapter, scrollY);
  };
  const addMaterial = (m: Omit<Material, 'id' | 'createdAt'>) => {
    if (!activeSermon) return toast('먼저 설교를 고르거나 새로 만드세요');
    if (m.source && findDuplicate(activeSermon, m.source)) return toast('이미 담은 자료입니다');
    sermons.update(activeSermon.id, (x) => ({ materials: [...x.materials, { ...m, id: newId(), createdAt: nowIso() }] }), { immediate: true });
    toast(`설교 자료에 담았습니다 — ${m.title}`);
  };
  const addStudyMaterial = (n: StudyNote) =>
    addMaterial({ type: 'text', title: n.title.trim() || '제목 없는 연구', excerpt: n.body, note: '', source: { kind: 'study', studyId: n.id, title: n.title, refs: n.refs ?? [], at: nowIso() } });
  const addVerseMaterial = () => {
    if (!text || !selected.size) return;
    const vs = [...selected].sort((a, b) => a - b);
    addMaterial({
      type: 'verse',
      title: formatRefs(selRefs(vs), index),
      excerpt: vs.map((v) => `${v} ${text.verses.find((x) => x.v === v)?.t ?? ''}`).join('\n'),
      note: '',
      source: { kind: 'verse', refs: selRefs(vs) },
    });
    setSelected(new Set());
  };
  /** 설교 작업실에서 주소로 고른 절 (예: ‘요 3:16-18; 롬 5:8’) — 본문을 고르지 못하는 휴대폰 작업실에서도 쓸 수 있게 */
  const resolveSermonRefs = async (q: string): Promise<{ book: string; chapter: number; verse: number; text: string }[]> => {
    if (!ref || !index) return [];
    // 서재 · 탐구 기능의 기존 주소 해석기를 그대로 쓴다 (설교 작업실을 열 때만 불러옴)
    const [{ parseRefs }, { versesForRange }] = await Promise.all([import('./library/parse'), import('./explore/search')]);
    const out: { book: string; chapter: number; verse: number; text: string }[] = [];
    for (const r of parseRefs(q, index.books)) {
      if (r.c1 == null) continue; // 책 전체는 설교 본문으로 너무 넓다 — 장 이상을 적게 한다
      for (const h of await versesForRange(ref.translationId, r, index, 200 - out.length)) {
        if (!out.some((x) => x.book === h.book && x.chapter === h.chapter && x.verse === h.verse)) out.push({ book: h.book, chapter: h.chapter, verse: h.verse, text: h.text });
      }
      if (out.length >= 200) break;
    }
    return out;
  };
  // Markdown 가져오기 · 내보내기 (로컬 변환만 — 외부 서비스 호출 없음)
  const md = useMarkdownIO({ index, chapter: ref, chapterLabel: label, refsLabel, resolveRefs: resolveSermonRefs, ideas, study, lib, sermons: sermons.all, translationId: ref?.translationId, toast });
  const addVerseHitsMaterial = (hits: { book: string; chapter: number; verse: number; text: string }[]) => {
    const refs = hits.map(({ book, chapter, verse }) => ({ book, chapter, verse }));
    const oneChapter = hits.every((h) => h.book === hits[0].book && h.chapter === hits[0].chapter);
    addMaterial({
      type: 'verse',
      title: formatRefs(refs, index),
      excerpt: hits.map((h) => `${oneChapter ? h.verse : `${h.chapter}:${h.verse}`} ${h.text}`).join('\n'),
      note: '',
      source: { kind: 'verse', refs },
    });
  };
  const sameRef = (a: VerseRef, b: VerseRef) => a.book === b.book && a.chapter === b.chapter && a.verse === b.verse;
  // ── 연구 서재 발췌 → 개인 연구 · 설교 자료 · 클립보드 (원문 인용과 출처를 함께, 원본은 그대로) ──
  const escH = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const quoteHtml = (ex: Excerpt) => `<blockquote dir="auto">${ex.text.split(/\n{2,}/).map((x) => `<p dir="auto">${escH(x)}</p>`).join('')}</blockquote><p dir="auto">— ${escH(citation(ex.resource, ex))}</p>`;
  const sourceOf = (ex: Excerpt): StudySource => ({ resourceId: ex.resource.id, title: ex.resource.title, author: ex.resource.author, edition: ex.resource.biblio?.edition, publisher: ex.resource.biblio?.publisher, year: ex.resource.biblio?.year, page: ex.page, printed: ex.printed, locator: ex.locator, text: ex.text.slice(0, 20000), at: nowIso() });
  /** 발췌의 성경 범위 중 지금 장의 절들 (장·책 전체 연결이면 장 단위 연구로) */
  const versesFor = (rs: ScriptureRange[]) => {
    if (!ref || !text) return [];
    const maxV = text.verses[text.verses.length - 1]?.v ?? 0;
    const out = new Set<number>();
    for (const r of rs) {
      if (!rangeHitsChapter(r, ref.book, ref.chapter) || r.c1 == null) continue;
      const [a, b] = rangeVersesIn(r, ref.chapter);
      if (a === 1 && b === Infinity) continue;
      for (let v = a; v <= Math.min(b, maxV); v++) out.add(v);
    }
    return [...out].sort((a, b) => a - b);
  };
  const materialTypeFor = (r: Resource): Material['type'] => {
    const g = typeOf(lib.types, r.type).group;
    return g === 'lang' ? 'original' : g === 'history' ? 'history' : g === 'theology' || g === 'paper' ? 'theology' : g === 'sermon' ? 'sermon' : r.type === 'illustration' ? 'illustration' : g === 'worbs' || g === 'commentary' ? 'text' : 'memo';
  };
  const onExcerpt = async (target: ExcerptTarget, ex: Excerpt) => {
    const cite = citation(ex.resource, ex);
    if (target === 'copy') {
      try {
        await navigator.clipboard.writeText(`“${ex.text}”\n— ${cite}`);
        toast('출처와 함께 복사했습니다');
      } catch {
        toast('복사할 수 없습니다 — 브라우저가 클립보드를 막았습니다');
      }
      return;
    }
    if (target === 'sermon') {
      if (!activeSermon) return toast('설교 준비 모드에서 설교를 먼저 여세요');
      const where = [ex.locator, ex.page ? (ex.printed ? `${ex.printed}쪽` : `PDF ${ex.page}쪽`) : ''].filter(Boolean).join(' · ');
      addMaterial({ type: materialTypeFor(ex.resource), title: `${ex.resource.title}${where ? ` · ${where}` : ''}`, excerpt: ex.text, note: `출처: ${cite}`, source: { kind: 'library', resourceId: ex.resource.id, title: ex.resource.title, locator: where || undefined, at: nowIso() } });
      return;
    }
    if (target === 'study-append') {
      const n = activeNote;
      if (!n) return toast('연구 모드에서 연구 노트를 먼저 여세요');
      flushSaves();
      const base = n.rich ?? n.body.split('\n').map((l) => `<p dir="auto">${escH(l)}</p>`).join('');
      study.update(n.id, { rich: base + quoteHtml(ex), body: [n.body, `“${ex.text}”`, `— ${cite}`].filter(Boolean).join('\n'), sources: [...(n.sources ?? []), sourceOf(ex)] }, { immediate: true });
      setEditorRev((x) => x + 1);
      return toast('열린 연구 노트에 원문 인용으로 더했습니다');
    }
    if (!ref) return;
    const vs = versesFor(ex.refs);
    const n = study.add(ref, { refs: vs.map((v) => ({ book: ref.book, chapter: ref.chapter, verse: v })), title: `${ex.resource.title} — 발췌`, chapterNotes: chapterStudies });
    study.update(n.id, { rich: `${quoteHtml(ex)}<p dir="auto"></p>`, body: `“${ex.text}”\n— ${cite}`, sources: [sourceOf(ex)] }, { immediate: true });
    setLibOpen(false);
    setLibSheet(false);
    activate(n.id, { scroll: true });
    toast('발췌로 새 연구 노트를 만들었습니다 — 인용 아래에 개인 해설을 이어 쓰세요');
  };
  const libUsage = (id: string) => ({
    studies: (study.all ?? []).filter((n) => n.sources?.some((x) => x.resourceId === id)).length,
    sermons: (sermons.all ?? []).filter((x) => x.materials.some((m) => m.source?.kind === 'library' && m.source.resourceId === id)).length,
  });
  // ── 성경 탐구: 성구 검색 · 탐구 메뉴 (사용자가 누를 때만 동작, 외부로 자동 전송 없음) ──
  const closeExplore = () => (setSearchQ(null), setExplore(null));
  const goVerse = (r: VerseRef) => (closeExplore(), goRefs([r]));
  /** 아이디어 노트 열기 (특정 노트로) — 연구 서재와 같은 전체 화면이라 서재는 닫는다 */
  const openIdea = (id?: string) => (setIdeaFocus(id ?? null), setLibOpen(false), setIdeasOpen(true));
  /** 아이디어 노트 → 설교 자료함 (원본은 그대로, 발췌는 자료에서 따로 고칠 수 있다) */
  const addIdeaMaterial = (r: IdeaRecord) =>
    addMaterial({
      type: 'memo',
      title: r.title.trim() || '제목 없는 아이디어',
      excerpt: r.body,
      note: [r.author, r.source].filter(Boolean).length ? `출처: ${[r.author, r.source].filter(Boolean).join(' · ')}` : '',
      source: { kind: 'idea', ideaId: r.id, title: r.title, at: nowIso() },
    });
  const verseTextOf = (r: VerseRef) => (text && ref && r.book === ref.book && r.chapter === ref.chapter ? text.verses.find((v) => v.v === r.verse)?.t : undefined);
  /** 여러 절로 새 연구 노트 (첫 절의 장에 둔다). extra: 미리 채울 본문·태그 */
  const studyFromRefs = (refs: VerseRef[], extra?: { html: string; plain: string; title: string; tags: string[] }) => {
    if (!ref || !refs.length) return;
    closeExplore();
    const first = refs[0];
    const home = { translationId: ref.translationId, book: first.book, chapter: first.chapter };
    const n = study.add(home, { refs, title: extra?.title, chapterNotes: (study.all ?? []).filter((x) => x.chapterKey === chapterKey(home)) });
    if (extra) study.update(n.id, { rich: extra.html, body: extra.plain, tags: extra.tags }, { immediate: true });
    setSelected(new Set());
    anchor.current = null;
    if (chapterKey(home) !== key) go(home);
    activate(n.id, { scroll: true, title: !extra });
    toast(extra ? '연구 노트에 기록했습니다' : `새 연구 노트 — ${formatRefs(refs, index)}`);
  };
  const versesMaterial = (items: { book: string; chapter: number; verse: number; text?: string }[]) => {
    if (!items.length) return;
    const refs = items.map((h) => ({ book: h.book, chapter: h.chapter, verse: h.verse }));
    addMaterial({ type: 'verse', title: formatRefs(refs, index), excerpt: items.map((h) => `${h.chapter}:${h.verse} ${h.text ?? ''}`.trim()).join('\n'), note: '', source: { kind: 'verse', refs } });
  };
  /** 개인 주제 성구사전 — 서재의 ‘주제 성구’ 자료 하나에 성구를 모은다 (내가 만든 자료, 외부 데이터 아님) */
  const addTopic = async (topic: string, refs: VerseRef[]) => {
    const title = `주제 성구 · ${topic}`;
    const ranges: ScriptureRange[] = refs.map((r) => ({ book: r.book, c1: r.chapter, v1: r.verse, c2: r.chapter, v2: r.verse }));
    const same = (a: ScriptureRange, b: ScriptureRange) => a.book === b.book && a.c1 === b.c1 && a.v1 === b.v1;
    const old = (lib.all ?? []).find((r) => r.type === 'topic-verses' && r.title === title);
    if (old) {
      const add = ranges.filter((x) => !old.refs.some((y) => same(x, y)));
      if (!add.length) return toast('이미 이 주제에 있는 성구입니다');
      await lib.update(old.id, { refs: [...old.refs, ...add], topics: [...new Set([...old.topics, topic])] });
      return toast(`‘${topic}’ 주제에 성구 ${add.length}개를 더했습니다`);
    }
    const t = nowIso();
    const resource: Resource = {
      id: newId(), title, type: 'topic-verses', source: { kind: 'manual' }, refs: ranges, crossRefs: [], mentions: [], topics: [topic], tags: ['주제 성구'], langs: ['ko'], lemmas: [],
      sections: [{ title: topic, kind: 'text' }], chars: 0, hash: '', rights: 'private', importedAt: t, updatedAt: t,
    };
    await lib.save({ resource, sections: [{ title: topic, kind: 'text', text: `${topic} — 개인 주제 성구 모음` }], warnings: [] }, { storeFile: false });
    toast(`새 주제 ‘${topic}’ 에 성구 ${ranges.length}개를 담았습니다 (연구 서재 · 주제 성구)`);
  };
  // ── 사용 안내 ──
  const guide = s.guide ?? DEFAULT_SETTINGS.guide;
  /** 이 기기에서 자동 안내 끄기 (자동 시험·키오스크용 — 저장된 설정은 그대로) */
  const deviceNoAuto = (() => {
    try {
      return localStorage.getItem('biblenote:guide-auto') === 'off';
    } catch {
      return false;
    }
  })();
  const guideTour: TourId = libOpen ? 'library' : searchQ !== null || explore ? 'search' : tourForMode(mode);
  const finishTour = (id: TourId) => {
    setTour(null);
    // 처음 안내는 성경 읽기 화면 안내를 겸한다
    const seen = new Set([...guide.seen, id, ...(id === 'welcome' ? ['read'] : [])]);
    update({ guide: { ...guide, seen: [...seen] } }, true);
  };
  const anyModal = settingsOpen || printOpen || sermonPrintOpen || pulpitOpen;
  useEffect(() => {
    if (!settings || !text || tour || helpEl || !guide.auto || deviceNoAuto || pure || anyModal) return;
    const next: TourId | null = !guide.seen.includes('welcome') ? 'welcome' : !guide.seen.includes(guideTour) ? guideTour : null;
    if (!next || (next === 'sermon' && !activeSermon)) return;
    const t = window.setTimeout(() => setTour(next), 700);
    return () => window.clearTimeout(t);
  }, [settings, text, tour, helpEl, guide, deviceNoAuto, pure, anyModal, guideTour, activeSermon]);
  // Ctrl/⌘ + K: 성구 검색
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.isComposing && (e.key.toLowerCase() === 'k' || (e.code === 'KeyK' && !/^[a-z]$/i.test(e.key)))) {
        e.preventDefault();
        setExplore(null);
        setSearchQ((q) => q ?? '');
      }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  // ── 홈 · 단축키 · 명령 팔레트 (공통 UX 표준) ──
  const saveAll = () => {
    flushSaves();
    const until = Date.now() + 5000;
    const wait = () => {
      if (getSaveSnapshot().state === 'error') return toast('저장하지 못했습니다. 입력한 내용은 화면에 남아 있습니다.');
      if (!unsavedCount()) return toast('이 기기에 저장했습니다');
      if (Date.now() < until) window.setTimeout(wait, 60);
    };
    window.setTimeout(wait, 0);
  };
  /** Jude Studio 홈으로 (JUDE-STUDIO-FINAL-INTEGRATION-01). 입력이 모두 저장된 뒤에만 떠나고, 저장하지 못하면 이 화면에 남는다. */
  const goStudio = () => {
    flushSaves();
    const until = Date.now() + 5000;
    const wait = () => {
      if (getSaveSnapshot().state === 'error' || (unsavedCount() && Date.now() >= until)) return toast('저장하지 못한 입력이 있어 이동하지 않았습니다. 입력한 내용은 화면에 남아 있습니다.');
      if (!unsavedCount()) return window.location.assign(STUDIO_URL);
      window.setTimeout(wait, 60);
    };
    window.setTimeout(wait, 0);
  };
  const keysRef = useRef<Shortcuts | null>(null);
  const keyActions = useRef<KeyActions | null>(null);
  keyActions.current = {
    ready: !!(settings && text),
    mode,
    covered: libOpen || ideasOpen,
    hasPrev: pos > 0,
    hasNext: pos >= 0 && pos < chapters.length - 1,
    canLink: xrefOn && selected.size === 1,
    home: goHome,
    studio: goStudio,
    search: () => (setExplore(null), setSearchQ((x) => x ?? '')),
    save: saveAll,
    print: sermonMode && activeSermon ? () => (flushSaves(), setSermonPrintOpen(true)) : openPrint,
    newStudy: () => (selected.size ? createStudy([...selected]) : ref && activate(study.add(ref, { chapterNotes: chapterStudies }).id, { title: true })),
    prev: () => pos > 0 && go(chapters[pos - 1]),
    next: () => pos >= 0 && pos < chapters.length - 1 && go(chapters[pos + 1]),
    setMode: (m) => (setIdeasOpen(false), setLibOpen(false), setMode(m)),
    library: () => (libOpen ? setLibOpen(false) : (setIdeasOpen(false), openLibrary())),
    ideas: () => (ideasOpen ? setIdeasOpen(false) : openIdea()),
    link: () => {
      const v = [...selected][0];
      const el = (document.querySelector(`[data-xref-verse="${v}"]`) as HTMLElement | null) ?? document.getElementById(`v${v}`);
      if (el) setXrefPop({ verse: v, el });
    },
    settings: () => setSettingsOpen(true),
    help: () => keysRef.current?.openHelp(),
    palette: () => keysRef.current?.openPalette(),
  };
  const settingsReady = !!settings;
  useEffect(() => {
    if (!settingsReady) return;
    const k = createShortcuts({
      appName: 'BibleNote',
      commands: buildCommands(() => keyActions.current!),
      load: () => settingsRef.current?.shortcuts,
      save: (v) => update({ shortcuts: v }, true),
      isModal: () => !!document.querySelector('.modal-backdrop, .pulpit, .bn-lightbox, .bn-mmd-back, .xs, .gd-bubble'),
      reserved: EDITOR_KEYS,
    });
    keysRef.current = k;
    return () => {
      k.destroy();
      keysRef.current = null;
    };
  }, [settingsReady, update]);
  /**
   * 대한성서공회 공식 성경 플랫폼 — 다른 번역본은 공식 사이트에서 읽는다 (본문을 가져오거나 저장하지 않음).
   * 장 단위 직접 연결 주소 규칙은 이 개발 환경에서 사이트에 접속할 수 없어 확인하지 못했다 → 공식 첫 화면을 열고 성경 주소를 복사한다.
   */
  // ── 말씀 듣기 ──
  const ttsPrefs: TtsPrefs = { rate: 1, numbers: false, continuous: true, repeat: false, ...(s.tts as Partial<TtsPrefs> | undefined) };
  const listen = (from: number, to?: number, kind: TtsRequest['kind'] = 'chapter', only?: number[]) => {
    // iOS Safari 등은 사용자가 누른 그 순간에 시작한 음성만 허락한다 → 누를 때 소리 없는 빈 발화로 음성 엔진을 깨워 둔다
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
    setTtsOpen(true);
    setTtsReq((r) => ({ seq: (r?.seq ?? 0) + 1, from, to, kind, only }));
  };
  const listenChapter = () => {
    if (!text) return;
    const first = text.verses[0]?.v ?? 1;
    // 이 장에서 듣다 멈춘 곳이 있으면 거기부터
    const last = ttsPrefs.last && ttsPrefs.last.key === key ? ttsPrefs.last.verse : null;
    listen(last && last > first ? last : first);
    if (last && last > first) toast(`${last}절부터 이어 듣습니다 — 처음부터는 재생기의 ‘다시 시작’`);
  };
  useEffect(() => {
    document.body.classList.toggle('tts-open', ttsOpen);
    return () => document.body.classList.remove('tts-open');
  }, [ttsOpen]);
  const openBsk = () => {
    if (!ref) return;
    const where = `${bookName(index, ref.book)} ${ref.chapter}${unit}`;
    window.open('https://bible.bskorea.or.kr/', '_blank', 'noopener,noreferrer');
    navigator.clipboard?.writeText(where).then(
      () => toast(`대한성서공회 성경 플랫폼을 열었습니다 — ‘${where}’ 를 복사했으니 검색 창에 붙여 넣으세요`),
      () => toast(`대한성서공회 성경 플랫폼을 열었습니다 — ‘${where}’ 를 찾아 읽으세요`),
    );
  };
  /** 넓은 연구 화면: 선택 막대를 (화면이 아닌) 본문 단 가운데에 두어 왼쪽 절 번호 줄과 오른쪽 + 단추 줄을 가리지 않는다 */
  const [selBarBox, setSelBarBox] = useState<React.CSSProperties | null>(null);
  const barShown = (research && selected.size > 0) || !!rangeNote;
  useLayoutEffect(() => {
    if (!barShown || !wide || !research) return setSelBarBox(null);
    const place = () => {
      const r = rootRef.current?.getBoundingClientRect();
      if (!r || r.width < 360) return setSelBarBox(null);
      setSelBarBox({ left: Math.round(r.left + r.width / 2), maxWidth: Math.round(r.width - 2 * 72) });
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [barShown, wide, research, listW, editorW, ctxCol, s.panels.listOpen, s.panels.editorOpen]);
  const exploreSelected = () => ref && selected.size > 0 && setExplore({ refs: selRefs([...selected].sort((a, b) => a - b)) });
  const selRanges: ScriptureRange[] = ref ? verseRuns([...selected].sort((a, b) => a - b)).map(([a, b]) => ({ book: ref.book, c1: ref.chapter, v1: a, ...(b !== a ? { v2: b } : {}) })) : [];
  const exCtx = { hasSermon: !!activeSermon, hasActiveStudy: mode === 'study' && !!activeNote, onExcerpt: (t: ExcerptTarget, ex: Excerpt) => void onExcerpt(t, ex) };
  // 설교 주본문의 장들에 연결된 서재 자료
  const libForSermon = useMemo(() => {
    if (!activeSermon?.mainRefs.length) return [];
    const chs = [...new Set(activeSermon.mainRefs.map((r) => `${r.book}:${r.chapter}`))];
    const seen = new Map<string, Resource>();
    for (const c of chs) {
      const [b, n] = c.split(':');
      for (const r of lib.forChapter(b, Number(n)).linked) seen.set(r.id, r);
    }
    return [...seen.values()].map((r) => ({ id: r.id, title: r.title, label: `${typeOf(lib.types, r.type).label} · ${r.author ?? '저자 미확인'}`, added: activeSermon.materials.some((m) => m.source?.kind === 'library' && m.source.resourceId === r.id) }));
  }, [activeSermon, lib]);
  const addLibraryToSermon = async (id: string) => {
    const r = lib.byId.get(id);
    if (!r || !activeSermon) return;
    const first = activeSermon.mainRefs[0];
    const i = Math.max(0, r.sections.findIndex((x) => x.refs?.some((y) => first && rangeHitsChapter(y, first.book, first.chapter))));
    const sec = r.sections.length ? await getSection(r.id, i) : undefined;
    await onExcerpt('sermon', { resource: r, text: (sec?.text ?? r.title).slice(0, 4000), page: sec?.page, printed: sec?.printed, locator: sec?.title, refs: r.refs });
  };
  const has = (src: MaterialSource) => !!activeSermon && !!findDuplicate(activeSermon, src);
  const deleteSermonAt = (id: string) => {
    const removed = sermons.remove(id);
    if (s.activeSermonId === id) update({ activeSermonId: null }, true);
    if (removed)
      toast(`‘${removed.title || '제목 없는 설교'}’ 설교를 삭제했습니다 (연구 노트는 그대로)`, () => {
        sermons.restore(removed);
        setToastMsg(null);
      });
  };
  const exportAt = (kind: 'txt' | 'html' | 'md') => {
    if (!activeSermon) return;
    if (kind === 'md') {
      flushSaves();
      md.exportSermons([sermons.byId.get(activeSermon.id) ?? activeSermon]);
      return;
    }
    void pulpitMod().then((m) => m.exportSermon(activeSermon, refsLabel, kind));
  };
  // 설교 인쇄: 인쇄 영역에 설교 문서를 그린 뒤 브라우저 인쇄
  useEffect(() => {
    if (!sermonPrinting) return;
    // 설교 인쇄 용지·여백·쪽 번호 (장 인쇄용 @page 보다 뒤에 두어 덮어쓴다 — 인쇄가 끝나면 걷는다)
    const st = document.createElement('style');
    st.id = 'sermon-page-style';
    st.textContent = `${sermonPageCss(sermonPrinting)} @page { @top-right { content: none; } ${sermonPrinting.pageNum ? '' : '@bottom-center { content: none; }'} }`;
    document.head.append(st);
    const done = () => setSermonPrinting(null);
    window.addEventListener('afterprint', done);
    let live = true;
    // 글꼴(히브리어·헬라어·고른 한글 글꼴)이 준비된 뒤 인쇄
    // 원고 속 그림도 그려진 뒤에
    const t = window.setTimeout(() => void document.fonts.ready.then(() => whenImagesReady(document.getElementById('print-root'))).then(() => live && window.print()), 300);
    return () => {
      live = false;
      window.clearTimeout(t);
      window.removeEventListener('afterprint', done);
      st.remove();
    };
  }, [sermonPrinting]);
  const commitSermonPanels = (p: Partial<Settings['sermonPanels']>) => update({ sermonPanels: { ...s.sermonPanels, ...p } }, true);
  /** 화면 구성 바꾸기 — 편집기는 그대로 두고(같은 자리에서 칸만 바뀐다) 가운데 성경을 감출 때는 읽던 자리를 기억해 둔다 */
  const setSermonView = (v: WorkView) => {
    if (v === sermonView) return;
    const hidesPage = v === 'refs';
    const hadPage = sermonView !== 'refs';
    if (hidesPage && hadPage) pageScroll.current = window.scrollY;
    if (v === 'focus') commitSermonPanels({ view: 'focus', prev: smBase });
    else commitSermonPanels({ view: v, listOpen: v === 'three' || v === 'refs' });
  };
  /** 연구 노트 열람: 넓은 화면에서는 왼쪽 패널에 전문으로 (작성기는 그대로 — 커서·내용 유지), 좁은 화면은 기존 열람 창 */
  const openPeek = (id: string) => {
    if (!(sermonMode && wide) || !activeSermon) return setPeek(id);
    setSmStudyId(id);
    if (smRefTab !== 'study') smPrevTab.current = smRefTab;
    commitSermonPanels(smListOpen ? { ref: 'study' } : { ref: 'study', view: sermonView === 'focus' ? 'three' : sermonView === 'two' ? 'three' : sermonView, listOpen: true });
  };
  const studyPeek = (peek: string, inline: boolean) => (
    <StudyPeek
            note={study.byId.get(peek) ?? null}
            missingId={study.byId.get(peek) ? null : peek}
            num={numMap.get(peek) ?? null}
            label={study.byId.get(peek) ? refLabel(study.byId.get(peek)!) : ''}
            usedIn={usedIn(peek)}
            canAdd={!!activeSermon && !!study.byId.get(peek)}
            added={has({ kind: 'study', studyId: peek, title: '', refs: [], at: '' })}
            onAdd={() => {
              const n = study.byId.get(peek);
              if (n) addStudyMaterial(n);
            }}
            onOpenResearch={() => {
              const id = peek;
              if (inline) (setSmStudyId(null), commitSermonPanels({ ref: smPrevTab.current }));
              else setPeek(null);
              setSermonSheet(false);
              if (study.byId.get(id)) activate(id, { scroll: true });
            }}
            onClose={() => (inline ? (setSmStudyId(null), commitSermonPanels({ ref: smPrevTab.current })) : setPeek(null))}
            inline={inline}
          />
  );
  /** 자료 패널 접기·펼치기 (3단 ↔ 2단, 자료+작성 → 성경+작성) */
  const foldSermonList = () => setSermonView('two');
  const workspace = (overlay: boolean) =>
    activeSermon ? (
      <SermonWorkspace
        sermon={activeSermon}
        update={(patch, immediate) => sermons.update(activeSermon.id, patch, { immediate: !!immediate })}
        refLabel={refsLabel}
        studyById={(id) => study.byId.get(id)}
        studyNum={(id) => numMap.get(id) ?? null}
        savedAt={sermons.savedAt}
        selectionCount={selected.size}
        selectionLabel={formatRefs(selRefs(selected), index)}
        view={overlay ? 'three' : sermonView}
        setView={setSermonView}
        overlay={overlay}
        onGoMain={() => goRefs(activeSermon.mainRefs)}
        onGoRefs={goRefs}
        onSetMain={() => (sermons.update(activeSermon.id, { mainRefs: selRefs(selected) }, { immediate: true }), setSelected(new Set()))}
        onAddRelated={() => (sermons.update(activeSermon.id, (x) => ({ relatedRefs: [...x.relatedRefs, ...selRefs(selected)] }), { immediate: true }), setSelected(new Set()))}
        onAddSelection={addVerseMaterial}
        resolveRefs={resolveSermonRefs}
        onSetMainRefs={(r) => (sermons.update(activeSermon.id, { mainRefs: r }, { immediate: true }), toast(`주본문을 ${refsLabel(r)} (으)로 정했습니다`))}
        onAddRelatedRefs={(r) => {
          const fresh = r.filter((x) => !activeSermon.relatedRefs.some((y) => sameRef(x, y)));
          if (!fresh.length) return toast('이미 관련 본문에 있습니다');
          sermons.update(activeSermon.id, (x) => ({ relatedRefs: [...x.relatedRefs, ...fresh] }), { immediate: true });
          toast(`관련 본문에 더했습니다 — ${refsLabel(fresh)}`);
        }}
        onAddVerseHits={addVerseHitsMaterial}
        onAddIdea={(el) => setIdeaPick(el)}
        onOpenIdea={openIdea}
        onPeekStudy={openPeek}
        onPrint={() => setSermonPrintOpen(true)}
        onPulpit={() => (flushSaves(), setPulpitOpen(true))}
        onDuplicate={() => {
          const c = sermons.duplicate(activeSermon.id);
          if (c) (openSermon(c.id), toast('복제했습니다 — 원래 설교는 그대로입니다'));
        }}
        onDelete={() => deleteSermonAt(activeSermon.id)}
        onExport={exportAt}
        onClose={overlay ? () => (flushSaves(), setSermonSheet(false)) : undefined}
        toast={toast}
        onOpenResource={openLibrary}
        resourceLive={(id) => lib.byId.has(id)}
      />
    ) : (
      <div className="sm-work sm-empty">
        <p>왼쪽에서 설교를 고르거나 ‘+ 새 설교 준비’ 로 시작하세요.</p>
        <p>가운데 본문에서 절 번호를 눌러 여러 절을 고른 뒤 새 설교를 만들면 그 절이 주본문이 됩니다.</p>
      </div>
    );
  const sidebar = (onClose?: () => void) => (
    <SermonSidebar
      sermons={sermons.all ?? []}
      active={activeSermon}
      refLabel={refsLabel}
      related={related}
      past={past}
      studyLabel={refLabel}
      hasStudy={(id) => has({ kind: 'study', studyId: id, title: '', refs: [], at: '' })}
      hasSermon={(id) => has({ kind: 'sermon', sermonId: id, title: '', at: '' })}
      onSelect={openSermon}
      onNew={newSermon}
      onDuplicate={(id) => {
        const c = sermons.duplicate(id);
        if (c) openSermon(c.id);
      }}
      onDelete={deleteSermonAt}
      onFavorite={(id) => sermons.update(id, (x) => ({ favorite: !x.favorite }), { immediate: true })}
      onAddStudy={addStudyMaterial}
      onAddSermon={(x) =>
        addMaterial({ type: 'sermon', title: x.title || '제목 없는 설교', excerpt: x.manuscript.body.slice(0, 20000), note: '', source: { kind: 'sermon', sermonId: x.id, title: x.title, at: nowIso() } })
      }
      onPeekStudy={openPeek}
      onClose={onClose}
      library={libForSermon}
      onAddLibrary={(id) => void addLibraryToSermon(id)}
      onOpenLibrary={openLibrary}
      onExport={(ss) => (flushSaves(), md.exportSermons(ss.map((x) => sermons.byId.get(x.id) ?? x)))}
    />
  );

  const modeExtras =
    mode === 'read' ? (
      <button type="button" className={`mode-extra pure-toggle ${pure ? 'on' : ''}`} aria-pressed={pure} onClick={() => update({ pureReading: !s.pureReading }, true)} title="순수 읽기 — 개인 표시와 연구 표시를 모두 숨깁니다">
        <span className="pure-switch" aria-hidden="true" />
        {pure ? '순수 읽기 해제' : '순수 읽기'}
      </button>
    ) : mode === 'annotate' ? (
      <span className="mode-extra-group">
        <button
          type="button"
          className={`mode-extra ws-toggle ${wsOn ? 'on' : ''}`}
          data-testid="ws-toggle"
          aria-pressed={wsOn}
          title={wsOn ? '기존 인라인 주석 보기로' : '성경 · 주석 · 연구 연결 3단 작업실로'}
          onClick={() => {
            setWsZen(false);
            if (wsTier === 'phone') return setAw({ phone: wsOn ? 'inline' : 'workspace' });
            try { sessionStorage.setItem('bn-annot-inline', wsOn ? '1' : '0'); } catch { /* 저장 불가 — 이번 화면만 */ }
            setWsInlineWide(wsOn);
          }}
        >
          {wsOn ? '인라인 보기' : '연구 작업실'}
        </button>
        {!wsOn && (
          <>
            <button type="button" className="mode-extra" onClick={() => setExpanded(new Set([...chapterStudies.map((n) => n.id), ...libChapter.map((r) => `lib:${r.id}`)]))}>
              모두 펼치기
            </button>
            <button type="button" className="mode-extra" onClick={() => setExpanded(new Set())}>
              모두 접기
            </button>
          </>
        )}
        <select className="mode-extra annot-filter" aria-label="주석 표시" value={af} onChange={(e) => update({ annotFilter: e.target.value }, true)}>
          <option value="all">모두 표시</option>
          <option value="personal">개인 연구만</option>
          <option value="library">전문·서재 자료만</option>
          {[...new Set(libChapter.map((r) => r.type))].map((t) => (
            <option key={t} value={`type:${t}`}>
              유형: {typeOf(lib.types, t).label}
            </option>
          ))}
          {libChapter.map((r) => (
            <option key={r.id} value={`res:${r.id}`}>
              자료: {r.title.slice(0, 24)}
            </option>
          ))}
          <option value="none">모두 숨기기</option>
        </select>
      </span>
    ) : mode === 'sermon' ? (
      !wide ? (
        <span className="mode-extra-group">
          <button type="button" className="mode-extra" aria-label="설교 목록" onClick={() => setSermonDrawer(true)}>
            목록
          </button>
          <button type="button" className="mode-extra" aria-label="설교 작업실 열기" disabled={!activeSermon} onClick={() => setSermonSheet(true)}>
            작업실
          </button>
        </span>
      ) : null
    ) : !wide ? (
      <span className="mode-extra-group">
        <button type="button" className="mode-extra" onClick={() => setListDrawer(true)}>
          연구 목록 ({chapterStudies.length})
        </button>
        <button type="button" className="mode-extra" aria-label="이 장의 연구 자료" onClick={() => setLibSheet(true)}>
          자료
        </button>
      </span>
    ) : null;

  const hasAny = !!notes.data && (notes.data.notes.length > 0 || notes.data.underlines.length > 0);

  if (error) return <div className="fatal">{error}</div>;

  return (
    <div className="app" style={{ ['--fs' as string]: `${s.fontSize}px`, ['--lh' as string]: s.lineHeight }}>
      <TopBar
        index={index}
        current={ref}
        label={label}
        prev={pos > 0 ? chapters[pos - 1] : null}
        next={pos >= 0 && pos < chapters.length - 1 ? chapters[pos + 1] : null}
        go={go}
        settings={s}
        update={update}
        studyOpen={studyVisible}
        onToggleStudy={toggleStudy}
        onPrint={sermonMode && activeSermon ? () => (flushSaves(), setSermonPrintOpen(true)) : openPrint}
        onSettings={() => setSettingsOpen(true)}
        mode={mode}
        onMode={setMode}
        onHome={goHome}
        modeExtras={modeExtras}
        pure={pure}
        onLibrary={() => (libOpen ? setLibOpen(false) : (setIdeasOpen(false), openLibrary()))}
        libraryOpen={libOpen}
        onIdeas={() => (ideasOpen ? setIdeasOpen(false) : openIdea())}
        ideasOpen={ideasOpen}
        onSearch={(q) => (setExplore(null), setSearchQ(q))}
        onHelp={(el) => setHelpEl(helpEl ? null : el)}
        helpOpen={!!helpEl}
        syncStatus={sync.status}
      />
      <div
        className={`layout ${mode === 'read' && !pure && wide && studyVisible ? 'with-panel' : ''} ${research && wide ? 'research' : ''} ${sermonMode && wide ? `research sermon sm-${sermonView}` : ''} ${pure ? 'pure' : ''} ${wsOn ? `annot-ws ws-${wsTier} ws-screen-${wsScreen} ${wsZen ? 'ws-zen' : ''} ${wsRightOpen ? '' : 'ws-right-folded'}` : ''}`}
        data-editorial-design={s.editorialDesign?.[mode === 'study' || mode === 'annotate' ? 'study' : 'read'] ?? 'PA-BS-18'}
        style={
          wsOn
            ? ({ ['--ws-center' as string]: `${wsCenterW}px`, ['--ws-right' as string]: wsRightOpen ? `${wsRightW}px` : '40px' } as React.CSSProperties)
            : research && wide
            ? ({
                ['--rx-list' as string]: s.panels.listOpen ? `${listW}px` : '40px',
                ['--rx-editor' as string]: s.panels.editorOpen ? `${editorW + ctxCol}px` : '40px',
              } as React.CSSProperties)
            : sermonMode && wide
              ? ({
                  ['--rx-list' as string]: smListOpen ? `${smListW}px` : '40px',
                  ['--rx-editor' as string]: `${smWorkW}px`,
                } as React.CSSProperties)
              : undefined
        }
      >
        {sermonMode && wide && (
          <aside className={`rx-list sm-side-wrap ${smListOpen ? '' : 'folded'}`} aria-label="설교 목록 · 자료">
            {smListOpen ? (
              <Suspense fallback={null}>
                <SermonRefPanel
                  sermon={activeSermon}
                  tab={smRefTab}
                  setTab={(t) => commitSermonPanels({ ref: t })}
                  list={sidebar(foldSermonList)}
                  refLabel={refsLabel}
                  onPeekStudy={openPeek}
                  onOpenResource={openLibrary}
                  onOpenIdea={openIdea}
                  onFold={foldSermonList}
                  studies={smStudies}
                  study={smStudyId ? studyPeek(smStudyId, true) : undefined}
                />
                <Resizer side="left" width={smListW} min={220} max={Math.max(460, Math.round(window.innerWidth * 0.45))} onChange={(w) => setSermonW((x) => ({ ...x, list: w }))} onCommit={(w) => commitSermonPanels({ list: w })} />
              </Suspense>
            ) : (
              <button type="button" className="rx-rail" aria-label="설교 목록 펼치기" title="설교 목록·자료 펼치기" onClick={() => setSermonView('three')}>
                <span>설교 목록 · 자료 ›</span>
              </button>
            )}
          </aside>
        )}
        {research && wide && (
          <aside className={`rx-list ${s.panels.listOpen ? '' : 'folded'}`} aria-label="연구 노트 목록">
            {s.panels.listOpen ? (
              <Suspense fallback={null}>
                <ResearchList
                  chapterNotes={chapterStudies}
                  allNotes={study.all ?? []}
                  numOf={(id) => numMap.get(id) ?? null}
                  refLabel={refLabel}
                  bibleKey={bibleKey}
                  activeId={activeId}
                  chapterLabel={label}
                  onSelect={(n) => activate(n.id, { scroll: true })}
                  onAdd={() => (selected.size ? createStudy([...selected]) : ref && activate(study.add(ref, { chapterNotes: chapterStudies }).id, { title: true }))}
                  onEditRange={startRangeEdit}
                  onUnlink={unlinkStudy}
                  onDelete={deleteStudy}
                  onCollapse={() => commitPanels({ listOpen: false })}
                  onExport={(ns) => md.exportStudies(ns)}
                  onImport={() => md.openImport('study')}
                />
                <Resizer side="left" width={listW} min={200} max={460} onChange={(w) => setPanelW((x) => ({ ...x, list: w }))} onCommit={(w) => commitPanels({ list: w })} />
              </Suspense>
            ) : (
              <button type="button" className="rx-rail" aria-label="연구 목록 펼치기" title="연구 목록 펼치기" onClick={() => commitPanels({ listOpen: true })}>
                <span>연구 목록 ›</span>
              </button>
            )}
          </aside>
        )}
        {wsOn && wsTier === 'phone' && (
          <div className="ws-switch" role="tablist" aria-label="주석 작업실 화면">
            {(
              [
                ['bible', '성경'],
                ['center', '주석 · 연구'],
                ['links', '연결'],
              ] as const
            ).map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={wsScreen === k} className={wsScreen === k ? 'on' : ''} data-ws-screen={k} onClick={() => setWsScreen(k)}>
                {t}
              </button>
            ))}
          </div>
        )}
        <main className="page">
          {ready && text && notes.data ? (
            <Chapter
              design={s.editorialDesign?.[mode === 'study' || mode === 'annotate' ? 'study' : 'read'] ?? 'PA-BS-18'}
              text={text}
              bookName={bookName(index, ref!.book)}
              unit={unit}
              underlines={shownUnderlines}
              notes={disp.notes ? notes.data.notes : []}
              collapsed={collapsed}
              focusNoteId={focusNoteId}
              fontSize={s.fontSize}
              showHint={!hasAny}
              headings={litHeadings}
              notice={index?.copyright ?? index?.notice ?? ''}
              headExtra={
                <>
                  <button type="button" className="ch-listen" onClick={listenChapter} title="이 장을 음성으로 듣기 (기기·브라우저 음성)">
                    ▶ 말씀 듣기
                  </button>
                  {mode === 'read' && wide && <ReadLayoutSwitch layout={readLayout} onChange={(l) => update({ readLayout: l }, true)} />}
                  {!pure && (
                    <button type="button" className="ch-other" onClick={openBsk} title="대한성서공회 성경 플랫폼에서 다른 번역본 보기 (새 창 · 성경 주소 복사)">
                      다른 번역본 ↗
                    </button>
                  )}
                  {origShow && <InlineOptions {...orig} />}
                  {origOn && ref && text.book === ref.book && text.chapter === ref.chapter && (
                    <Suspense fallback={null}>
                      <InlineBar key={key} book={ref.book} chapter={ref.chapter} verses={verseNumbers} pref={orig.pref} restore={origRestore} />
                    </Suspense>
                  )}
                  {showHistory && ref && <div className="research-history">
                    <button type="button" className="rh-trigger" aria-expanded={historyOpen} aria-controls="research-history-content" onClick={toggleHistory}>연구 기록</button>
                    {historyReturn && <button type="button" className="rh-trigger" onClick={returnToHistoryLocation}>이전 연구 위치로 돌아가기</button>}
                    <div id="research-history-content" hidden={!historyOpen}>
                      {historyOpen && <Suspense fallback={<p role="status">연구 기록 불러오는 중…</p>}>
                        <ResearchHistory key={key} chapter={ref} label={label} index={index} verses={text.verses.map((v) => v.v)}
                          notes={chapterStudies.filter((note) => !isEmptyStudy(note))} resources={lib.forChapter(ref.book, ref.chapter).linked}
                          notesForChapter={study.forChapter} noteById={(id) => study.byId.get(id)} lib={lib} selection={selRanges} onVerse={goHistoryVerse}
                          onLibrary={(q) => openLibrary(undefined, q)} toast={toast}
                          onExportOutline={(r) => md.exportResources([r])}
                          onExportLinks={(links, title) => md.exportLinks(links, title, (id) => study.byId.get(id)?.title)}
                          onNote={(note, fromConnection) => {
                            if (fromConnection) setHistoryReturn({ chapter: ref, scrollY: historyScroll.current });
                            setHistoryFor(null);
                            activate(note.id, { scroll: true });
                          }}
                          onResource={(id) => openLibrary(id)} />
                      </Suspense>}
                    </div>
                  </div>}
                </>
              }
              rootRef={rootRef}
              xrefs={xrefOn ? { counts: xr.counts, open: xrefPop?.verse ?? null, onOpen: (verse, el) => setXrefPop((cur) => (cur?.verse === verse ? null : { verse, el })) } : undefined}
              onMarkClick={(m, rect) => !pure && setMarkPop({ ...m, rect })}
              onVerseNumberClick={(verse, el) => setVerseMenu({ verse, el })}
              study={studyMarks}
              underVerse={origOn ? (v) => <Suspense fallback={null}><InlineVerse book={text.book} chapter={text.chapter} verse={v} pref={orig.pref} /></Suspense> : undefined}
              onNoteChange={notes.updateNote}
              onNoteDelete={notes.deleteNote}
              onToggleCollapse={(verse) => {
                const k = `${key}:${verse}`;
                update({
                  collapsedVerses: s.collapsedVerses.includes(k) ? s.collapsedVerses.filter((x) => x !== k) : [...s.collapsedVerses, k],
                });
              }}
              onFocusHandled={clearFocus}
              footer={
                <footer className="ch-foot">
                  {pos > 0 && (
                    <button type="button" className="link-btn" onClick={() => go(chapters[pos - 1])}>
                      ‹ {chapterLabel(index, chapters[pos - 1])}
                    </button>
                  )}
                  <span />
                  {pos < chapters.length - 1 && (
                    <button type="button" className="link-btn" onClick={() => go(chapters[pos + 1])}>
                      {chapterLabel(index, chapters[pos + 1])} ›
                    </button>
                  )}
                </footer>
              }
            />
          ) : (
            <div className="loading" aria-busy="true" />
          )}
          {pager.on && (
            <ReadPagerBar
              pager={pager}
              layout={readLayout}
              onLayout={(l) => update({ readLayout: l }, true)}
              prevLabel={pos > 0 ? chapterLabel(index, chapters[pos - 1]) : null}
              nextLabel={pos >= 0 && pos < chapters.length - 1 ? chapterLabel(index, chapters[pos + 1]) : null}
              onPrevChapter={() => go(chapters[pos - 1])}
              onNextChapter={() => go(chapters[pos + 1])}
              fontSize={s.fontSize}
              lineHeight={s.lineHeight}
              onFont={(fontSize) => update({ fontSize })}
              onLine={(lineHeight) => update({ lineHeight })}
            />
          )}
        </main>
        {wsOn && ref && (
          <aside className="ws-center-wrap" aria-label="개인 주석 · 연구">
            {wsTier !== 'phone' && !wsZen && (
              <Resizer side="right" width={wsCenterW} min={340} max={Math.max(420, Math.round(window.innerWidth * 0.55))} onChange={(w) => setWsW((x) => ({ ...x, center: w }))} onCommit={(w) => setAw({ center: w })} />
            )}
            <CommentaryCenter
              heading={label}
              rangeLabel={wsRangeLabel}
              onClearRange={wsFocus.length ? () => (setWsFocus([]), setWsStudyId(null), setWsTag(null)) : undefined}
              tab={wsTab}
              onTab={wsTabTo}
              listTitle={wsTag ? `주제어 ‘${wsTag}’ 연구` : wsRangeLabel ? `${wsRangeLabel}에 연결된 연구` : `${label}의 연구`}
              studies={wsList}
              onClearList={wsTag ? () => setWsTag(null) : undefined}
              open={wsOpen}
              numOf={(id) => numMap.get(id) ?? null}
              colorOf={studyColor}
              refLabel={refLabel}
              onOpen={(id) => void wsOpenStudy(id)}
              onCloseStudy={() => setWsStudyId(null)}
              canBack={wsHist.i > 0}
              canForward={wsHist.i < wsHist.stack.length - 1}
              onBack={wsBack}
              onForward={wsForward}
              onEdit={(id) => (setWsZen(false), activate(id, { scroll: true }))}
              onRangeClick={(n) => {
                const vs = wsVersesOf(n);
                if (!vs.length) return void wsOpenStudy(n.id);
                setWsFocus(vs);
                if (wsTier === 'phone') setWsScreen('bible');
                if (wsZen) setZen(false);
                wsScrollVerse(vs[0]);
              }}
              personal={wsPersonal}
              personalScope={wsRangeLabel ?? `${label} 전체`}
              underlines={notes.data?.underlines ?? []}
              fontSize={s.fontSize}
              onNoteChange={notes.updateNote}
              onNoteDelete={notes.deleteNote}
              onAddNote={wsAddNote}
              focusNoteId={wsNoteFocus}
              onFocusHandled={() => setWsNoteFocus(null)}
              resources={wsResources}
              onOpenResource={(id) => openLibrary(id)}
              readerFs={aw.readerFs ?? 16}
              onReaderFs={(px) => setAw({ readerFs: px })}
              zen={wsZen}
              onZen={setZen}
              jump={wsJump}
              onWikiLink={wsOpenStudy}
              onObsidian={(n) => md.saveObsidian({ study: n })}
              onObsidianNotes={ref && notes.data?.notes.length ? () => md.saveObsidian({ notes: { book: ref.book, chapter: ref.chapter } }) : undefined}
              findRefs={refSpans}
              onVerseRef={wsGoRange}
              onShowLinks={wsTier === 'tablet' ? () => setWsLinksSheet((x) => !x) : wsTier === 'desk' && !wsRightOpen ? () => setAw({ rightOpen: true }) : undefined}
              linksOpen={wsTier === 'tablet' ? wsLinksSheet : wsRightOpen}
              filterNote={wsShowStudies ? undefined : af === 'none' ? '‘주석 표시’ 가 ‘모두 숨기기’ 입니다. 위 표시 고르기에서 바꿀 수 있습니다.' : '‘주석 표시’ 에서 개인 연구를 숨겼습니다. 서재 · 전문 자료만 보입니다.'}
            />
          </aside>
        )}
        {wsOn && ref && !wsZen && (wsTier === 'phone' || (wsTier === 'tablet' ? wsLinksSheet : wsRightOpen)) && (
          <aside className={`ws-links-wrap ${wsTier === 'tablet' ? 'ws-sheet' : ''}`} aria-label="연구 연결">
            {wsTier === 'desk' && <Resizer side="right" width={wsRightW} min={240} max={480} onChange={(w) => setWsW((x) => ({ ...x, right: w }))} onCommit={(w) => setAw({ right: w })} />}
            <CommentaryLinks
              open={wsOpen}
              related={wsLinks.related}
              backlinks={wsLinks.backlinks}
              verses={wsLinks.verses}
              personalXrefs={wsLinks.personal}
              xrefVerseLabel={(() => {
                const v = (wsOpen ? wsVersesOf(wsOpen) : wsFocus)[0];
                return v == null ? null : `${ref.chapter}:${v}`;
              })()}
              onEditXref={wsEditXref}
              sources={wsLinks.sources}
              libSources={wsOpen?.sources ?? []}
              resourceLive={(id) => lib.byId.has(id)}
              tags={wsOpen?.tags ?? []}
              activeTag={wsTag}
              folded={wsFolded}
              onFold={wsFold}
              onOpenStudy={(id) => void wsOpenStudy(id)}
              onGoRange={wsGoRange}
              onJumpSource={(x) => {
                if (wsTier === 'phone') setWsScreen('center');
                setWsLinksSheet(false);
                wsDoJump(x.href ? { to: 'href', value: x.href, alt: x.label } : { to: 'text', value: x.label });
              }}
              onOpenResource={(id) => openLibrary(id)}
              onTag={wsShowTag}
              onClose={wsTier === 'desk' ? () => setAw({ rightOpen: false }) : wsTier === 'tablet' ? () => setWsLinksSheet(false) : undefined}
            />
          </aside>
        )}
        {wsOn && ref && !wsZen && wsTier === 'desk' && !wsRightOpen && (
          <aside className="ws-links-wrap folded">
            <button type="button" className="rx-rail" aria-label="연구 연결 펼치기" title="연구 연결 펼치기" onClick={() => setAw({ rightOpen: true })}>
              <span>‹ 연구 연결</span>
            </button>
          </aside>
        )}
        {research && wide && (
          <div className={`rx-editor-wrap tabbed ${s.panels.editorOpen ? '' : 'folded'}`}>
            {s.panels.editorOpen ? (
              <Suspense fallback={null}>
                <Resizer side="right" width={editorW} min={320} max={Math.max(420, Math.round(window.innerWidth * 0.55))} onChange={(w) => setPanelW((x) => ({ ...x, editor: w }))} onCommit={(w) => commitPanels({ editor: w })} />
                <div className="rx-tabs" role="tablist" aria-label="오른쪽 패널">
                  <button type="button" role="tab" className={`rx-tab ${s.rightTab !== 'library' ? 'on' : ''}`} aria-selected={s.rightTab !== 'library'} data-tab="mine" onClick={() => update({ rightTab: 'mine' }, true)}>
                    내 연구
                  </button>
                  <button type="button" role="tab" className={`rx-tab ${s.rightTab === 'library' ? 'on' : ''}`} aria-selected={s.rightTab === 'library'} data-tab="library" onClick={() => update({ rightTab: 'library' }, true)}>
                    연구 자료 {ref ? `(${lib.forChapter(ref.book, ref.chapter).linked.length})` : ''}
                  </button>
                </div>
                {s.rightTab === 'library' && ref ? (
                  <ResearchLibraryTab {...exCtx} lib={lib} books={index?.books ?? []} book={ref.book} chapter={ref.chapter} chapterLabel={label} onOpenLibrary={openLibrary} />
                ) : activeNote ? (
                  <ResearchEditor
                    ctx={ctxPanel}
                    key={`${activeNote.id}:${editorRev}`}
                    note={activeNote}
                    num={numMap.get(activeNote.id) ?? null}
                    color={studyColor(activeNote)}
                    refLabel={refLabel(activeNote)}
                    fullscreen={fullscreen}
                    overlay={false}
                    editingRange={rangeEdit === activeNote.id}
                    focusTitle={focusTitle}
                    onFocusHandled={() => setFocusTitle(false)}
                    onChange={studyPatch(activeNote.id)}
                    onRefsClick={() => scrollToNote(activeNote)}
                    onEditRange={() => (rangeEdit === activeNote.id ? finishRangeEdit() : startRangeEdit(activeNote))}
                    onUnlink={() => unlinkStudy(activeNote)}
                    onDelete={() => deleteStudy(activeNote)}
                    onObsidian={() => md.saveObsidian({ study: activeNote })}
                    onFullscreen={setFullscreen}
                    onCollapse={() => commitPanels({ editorOpen: false })}
                    usedIn={usedIn(activeNote.id)}
                    onOpenSermon={openSermon}
                    sources={activeNote.sources}
                    resourceLive={(id) => lib.byId.has(id)}
                    onOpenResource={openLibrary}
                    wiki={wikiFor(activeNote)}
                    related={relatedOf(activeNote)}
                    onOpenNote={(id) => activate(id, { scroll: true })}
                    onAutoDismiss={dismissAuto}
                    onAutoRestore={() => restoreAuto(activeNote.id)}
                    onOpenVerse={openVerseRange}
                  />
                ) : (
                  <div className="rx-editor rx-editor-empty">
                    <p>왼쪽 목록이나 본문의 연구 번호를 눌러 연구 노트를 여세요.</p>
                    <p>절 옆 <b>+</b> 를 누르거나 절 번호를 눌러 여러 절을 고른 뒤 새 연구 노트를 만들 수 있습니다. (Shift+클릭: 연속 범위)</p>
                  </div>
                )}
              </Suspense>
            ) : (
              <button type="button" className="rx-rail" aria-label="연구 편집기 펼치기" title="편집기 펼치기" onClick={() => commitPanels({ editorOpen: true })}>
                <span>‹ 연구 노트</span>
              </button>
            )}
          </div>
        )}
        {sermonMode && wide && (
          <div className={`rx-editor-wrap sm-work-wrap ${sermonView === 'focus' ? 'focus' : ''}`}>
            <Suspense fallback={<div className="sm-work sm-empty" aria-busy="true" />}>
              {(sermonView === 'three' || sermonView === 'two') && (
                <Resizer side="right" width={smWorkW} min={360} max={Math.max(480, Math.round(window.innerWidth * 0.6))} onChange={(w) => setSermonW((x) => ({ ...x, work: w }))} onCommit={(w) => commitSermonPanels({ work: w })} />
              )}
              {workspace(false)}
            </Suspense>
          </div>
        )}
        {mode === 'read' && !pure && studyVisible && notes.data && (
          <StudyPanel
            label={label}
            notes={chapterStudies}
            overlay={!wide}
            onClose={toggleStudy}
            onAdd={(title) => study.add(ref!, { title, chapterNotes: chapterStudies })}
            onChange={(id, patch) => study.update(id, patch)}
            onDelete={(id) => void study.remove(id)}
            focusId={focusStudyId}
            setFocusId={setFocusStudyId}
            onFocusHandled={clearStudyFocus}
          />
        )}
      </div>

      {research && !wide && listDrawer && (
        <div className="modal-backdrop light rx-drawer-backdrop" onClick={(e) => e.target === e.currentTarget && setListDrawer(false)}>
          <aside className="rx-list overlay" aria-label="연구 노트 목록">
            <Suspense fallback={null}>
            <ResearchList
              chapterNotes={chapterStudies}
              allNotes={study.all ?? []}
              numOf={(id) => numMap.get(id) ?? null}
              refLabel={refLabel}
              bibleKey={bibleKey}
              activeId={activeId}
              chapterLabel={label}
              onSelect={(n) => {
                setListDrawer(false);
                activate(n.id, { scroll: true });
              }}
              onAdd={() => {
                setListDrawer(false);
                if (selected.size) createStudy([...selected]);
                else if (ref) activate(study.add(ref, { chapterNotes: chapterStudies }).id, { title: true });
              }}
              onEditRange={startRangeEdit}
              onUnlink={unlinkStudy}
              onExport={(ns) => (setListDrawer(false), md.exportStudies(ns))}
              onImport={() => (setListDrawer(false), md.openImport('study'))}
              onDelete={deleteStudy}
              onClose={() => setListDrawer(false)}
            />
            </Suspense>
          </aside>
        </div>
      )}
      {research && !wide && editorSheet && activeNote && (
        <Suspense fallback={null}>
        <ResearchEditor
          ctx={ctxPanel}
          note={activeNote}
          num={numMap.get(activeNote.id) ?? null}
          color={studyColor(activeNote)}
          refLabel={refLabel(activeNote)}
          fullscreen={false}
          overlay
          editingRange={rangeEdit === activeNote.id}
          focusTitle={focusTitle}
          onFocusHandled={() => setFocusTitle(false)}
          onChange={studyPatch(activeNote.id)}
          onRefsClick={() => {
            setEditorSheet(false);
            scrollToNote(activeNote);
          }}
          onEditRange={() => startRangeEdit(activeNote)}
          onUnlink={() => unlinkStudy(activeNote)}
          onDelete={() => deleteStudy(activeNote)}
          onObsidian={() => md.saveObsidian({ study: activeNote })}
          onFullscreen={() => {}}
          key={`${activeNote.id}:${editorRev}`}
          sources={activeNote.sources}
          resourceLive={(id) => lib.byId.has(id)}
          onOpenResource={openLibrary}
          wiki={wikiFor(activeNote)}
          related={relatedOf(activeNote)}
          onOpenNote={(id) => activate(id, { scroll: true })}
          onAutoDismiss={dismissAuto}
          onAutoRestore={() => restoreAuto(activeNote.id)}
          onOpenVerse={openVerseRange}
          usedIn={usedIn(activeNote.id)}
          onOpenSermon={(id) => (setEditorSheet(false), openSermon(id))}
          onClose={() => {
            flushSaves();
            dropIfEmpty(activeNote.id);
            if (isEmptyStudy(activeNote)) setActiveId(null);
            setEditorSheet(false);
          }}
        />
        </Suspense>
      )}
      {sermonMode && !wide && sermonDrawer && (
        <div className="modal-backdrop light rx-drawer-backdrop" onClick={(e) => e.target === e.currentTarget && setSermonDrawer(false)}>
          <aside className="rx-list overlay sm-side-wrap" aria-label="설교 목록">
            <Suspense fallback={null}>{sidebar(() => setSermonDrawer(false))}</Suspense>
          </aside>
        </div>
      )}
      {sermonMode && !wide && sermonSheet && activeSermon && <Suspense fallback={null}>{workspace(true)}</Suspense>}
      {sermonMode && selected.size > 0 && !(sermonSheet && !wide) && (
        <div className="sel-bar sm-sel-bar" role="region" aria-label="선택한 절">
          <span className="sel-bar-info">
            <b>{selected.size}개 절</b> {formatRefs(selRefs(selected), index)}
          </span>
          {activeSermon ? (
            <>
              <button type="button" className="btn primary" onClick={addVerseMaterial}>
                설교 자료에 담기
              </button>
              <button type="button" className="btn" onClick={() => (sermons.update(activeSermon.id, { mainRefs: selRefs(selected) }, { immediate: true }), setSelected(new Set()), toast('주본문으로 지정했습니다'))}>
                주본문으로
              </button>
              <button type="button" className="btn" onClick={() => (sermons.update(activeSermon.id, (x) => ({ relatedRefs: [...x.relatedRefs, ...selRefs(selected)] }), { immediate: true }), setSelected(new Set()), toast('관련 본문에 더했습니다'))}>
                관련 본문 +
              </button>
            </>
          ) : (
            <button type="button" className="btn primary" onClick={newSermon}>
              + 이 본문으로 새 설교
            </button>
          )}
          <button type="button" className="btn" onClick={exploreSelected} title="성경 탐구 — 성구 검색·원어·구글·AI 질문·예술·역사">
            탐구
          </button>
          <RangeToggle on={rangeMode} toggle={() => setRangeMode(!rangeMode)} />
          <button type="button" className="btn" onClick={() => (setSelected(new Set()), (anchor.current = null))}>
            선택 해제
          </button>
        </div>
      )}
      {peek && <Suspense fallback={null}>{studyPeek(peek, false)}</Suspense>}
      {pulpitOpen && activeSermon && (
        <Suspense fallback={<div className="pulpit" aria-busy="true" />}>
          <PulpitView sermon={activeSermon} refLabel={refsLabel} onSave={(pulpit) => sermons.update(activeSermon.id, { pulpit })} onClose={() => setPulpitOpen(false)} />
        </Suspense>
      )}
      {sermonPrintOpen && activeSermon && (
        <Suspense fallback={null}>
          <SermonPrintDialog
            sermon={activeSermon}
            refLabel={refsLabel}
            initial={s.sermonPrint as Partial<SermonPrintPrefs> | undefined}
            onPrint={(o) => {
              flushSaves();
              setSermonPrintOpen(false);
              // 마지막 인쇄 설정 기억 (출력 범위 선택은 매번 새로)
              const { part: _p, materials: _m, refs: _r, ...prefs } = o;
              update({ sermonPrint: prefs as unknown as Record<string, unknown> }, true);
              setSermonPrinting(o);
            }}
            onExport={exportAt}
            onClose={() => setSermonPrintOpen(false)}
          />
        </Suspense>
      )}
      {helpEl && (
        <Popover anchor={helpEl} onClose={() => setHelpEl(null)} align="end" className="rx-menu gd-pop">
          <Suspense fallback={null}>
            <HelpMenu
              current={guideTour}
              auto={guide.auto}
              onStart={(id) => (setHelpEl(null), setTour(id))}
              onAuto={(on) => (update({ guide: { ...guide, auto: on } }, true), toast(on ? '처음 여는 화면에서 안내를 보여 줍니다' : '자동 안내를 껐습니다 — ? 단추에서 언제든 볼 수 있습니다'))}
              onReset={() => (update({ guide: { auto: guide.auto, seen: [] } }, true), setHelpEl(null), toast('안내 기록을 지웠습니다 — 연구·설교·서재 기록은 그대로입니다'))}
              onClose={() => setHelpEl(null)}
            />
          </Suspense>
        </Popover>
      )}
      {tour && (
        <Suspense fallback={null}>
          <Coach key={tour} tour={tour} onDone={() => finishTour(tour)} />
        </Suspense>
      )}
      {searchQ !== null && index && ref && (
        <Suspense fallback={null}>
          <SearchPanel
            index={index}
            translationId={ref.translationId}
            initial={searchQ}
            hasSermon={!!activeSermon}
            onClose={() => setSearchQ(null)}
            onGo={goVerse}
            onToStudy={(refs) => studyFromRefs(refs)}
            onToSermon={(hits: VerseHit[]) => versesMaterial(hits)}
            toast={toast}
          />
        </Suspense>
      )}
      {ttsOpen && ref && (
        <Suspense fallback={null}>
          <TtsPlayer
            chapterKey={key}
            // 다음 장을 불러오는 동안에도 재생기를 유지한다 (이 장 본문이 오기 전에는 null)
            text={text && text.book === ref.book && text.chapter === ref.chapter ? text : null}
            chapterLabel={label}
            verseLabel={(v) => formatRefs(selRefs([v]), index)}
            prefs={ttsPrefs}
            // 같은 순간 여러 번 저장해도(속도 바꾼 직후 위치 저장 등) 앞의 변경이 지워지지 않게 최신 설정에 합친다
            save={(patch) => update({ tts: { ...ttsPrefs, ...(settingsRef.current?.tts as Partial<TtsPrefs> | undefined), ...patch } as unknown as Record<string, unknown> })}
            request={ttsReq}
            onAdvance={() => {
              if (pos < 0 || pos >= chapters.length - 1) return false;
              go(chapters[pos + 1]);
              return true;
            }}
            onClose={() => (setTtsOpen(false), setTtsReq(null))}
            toast={toast}
          />
        </Suspense>
      )}
      {explore && index && ref && (
        <Suspense fallback={null}>
          <ExploreMenu
            ctx={explore}
            index={index}
            translationId={ref.translationId}
            verseText={verseTextOf}
            library={lib.all ?? []}
            hasSermon={!!activeSermon}
            onClose={() => setExplore(null)}
            onSearch={(q) => (setExplore(null), setSearchQ(q))}
            onOpenLibrary={(q) => (setExplore(null), openLibrary(undefined, q))}
            onOpenResource={(id) => (setExplore(null), openLibrary(id))}
            onGo={goVerse}
            onRecord={studyFromRefs}
            onSermon={(refs) => versesMaterial(refs.map((r) => ({ ...r, text: verseTextOf(r) })))}
            onAddTopic={(t, refs) => void addTopic(t, refs)}
            toast={toast}
          />
        </Suspense>
      )}
      {ideasOpen && (
        <Suspense fallback={<div className="lib" aria-busy="true" />}>
          <IdeasPanel
            store={ideas}
            cloudSync={sync.ideaAvailable && !!sync.state?.scopes.idea && !!sync.session}
            refLabel={refsLabel}
            resolveRefs={resolveSermonRefs}
            focusId={ideaFocus}
            onGo={(r) => (setIdeasOpen(false), goVerse(r))}
            sermonTitle={activeSermon ? activeSermon.title || '제목 없는 설교' : null}
            onAddToSermon={addIdeaMaterial}
            onClose={() => setIdeasOpen(false)}
            toast={toast}
            onExport={(ids) => md.exportIdeas(ids)}
            onImport={() => md.openImport('idea')}
          />
        </Suspense>
      )}
      {ideaPick && (
        <Suspense fallback={null}>
          <IdeaPicker store={ideas} anchor={ideaPick} refLabel={refsLabel} onClose={() => setIdeaPick(null)} onPick={(h) => void ideas.get(h.id).then((r) => r && addIdeaMaterial(r))} />
        </Suspense>
      )}
      {libOpen && (
        <Suspense fallback={<div className="lib" aria-busy="true" />}>
          <LibraryPanel {...exCtx} lib={lib} books={index?.books ?? []} selection={selRanges} focusId={libFocus} initialQuery={libQuery} usage={libUsage} onClose={() => setLibOpen(false)} toast={toast}
            onMdExport={(rs) => md.exportResources(rs)} onMdImport={() => md.openImport('library')} />
        </Suspense>
      )}
      {md.element}
      {research && !wide && libSheet && ref && (
        <div className="lib-sheet" role="dialog" aria-label="이 장의 연구 자료">
          <button type="button" className="icon-btn lib-sheet-close" aria-label="연구 자료 닫기" onClick={() => setLibSheet(false)}>
            ✕
          </button>
          <Suspense fallback={null}>
            <ResearchLibraryTab {...exCtx} lib={lib} books={index?.books ?? []} book={ref.book} chapter={ref.chapter} chapterLabel={label} onOpenLibrary={openLibrary} />
          </Suspense>
        </div>
      )}
      {research && wide && !pure && <CurveOverlay activeId={activeNote && !fullscreen && s.panels.editorOpen ? activeId : null} color={activeNote ? paint(studyColor(activeNote)) : undefined} version={`${byVerse.size}:${listW}:${editorW}:${s.panels.listOpen}:${s.panels.editorOpen}:${s.fontSize}:${chapterStudies.length}:${text?.chapter}`} />}
      {((research && selected.size > 0) || rangeNote) && (
        <SelectionBar
          style={selBarBox ?? undefined}
          count={selected.size}
          label={ref ? formatRefs(selRefs(selected), index) : ''}
          editing={rangeNote ? { num: numMap.get(rangeNote.id) ?? null, title: rangeNote.title } : null}
          onCreate={() => createStudy([...selected])}
          onDone={finishRangeEdit}
          range={{ on: rangeMode, toggle: () => setRangeMode(!rangeMode) }}
          onExplore={exploreSelected}
          onListen={() => {
            const vs = [...selected].sort((a, b) => a - b);
            if (vs.length) listen(vs[0], vs[vs.length - 1], 'range', vs);
          }}
          onClear={() => {
            setSelected(new Set());
            anchor.current = null;
            if (rangeEdit) {
              setRangeEdit(null);
              if (!wide) setEditorSheet(true);
            }
          }}
        />
      )}
      {plusPop && ref && (
        <Popover anchor={plusPop.el} onClose={() => setPlusPop(null)} align="end" className="rx-menu plus-pop">
          <p className="plus-pop-q">어느 범위로 연구 노트를 만들까요?</p>
          <button type="button" onClick={() => (createStudy([...selected]), setPlusPop(null))}>
            선택한 {selected.size}개 절 · {formatRefs(selRefs(selected), index)}
          </button>
          <button type="button" onClick={() => (createStudy([plusPop.verse]), setPlusPop(null))}>
            이 절만 · {formatRefs(selRefs([plusPop.verse]), index)}
          </button>
          <button type="button" onClick={() => (createStudy([...new Set([...selected, plusPop.verse])]), setPlusPop(null))}>
            선택 + 이 절 · {formatRefs(selRefs(new Set([...selected, plusPop.verse])), index)}
          </button>
        </Popover>
      )}
      {badgePop && (
        <Popover anchor={badgePop.el} onClose={() => setBadgePop(null)} align="start" className="rx-menu badge-pop">
          <p className="plus-pop-q">이 절에 연결된 연구 {badgePop.ids.length}개</p>
          {badgePop.ids.map((id) => {
            const n = study.byId.get(id);
            if (!n) return null;
            return (
              <button key={id} type="button" className="badge-pop-item" style={{ ['--rc' as string]: paint(studyColor(n)) }} onClick={() => (sermonMode ? openPeek(id) : activate(id), setBadgePop(null))}>
                <span className="rx-num">{numText(numMap.get(id))}</span> {n.title.trim() || '제목 없음'} <span className="rx-item-ref">{refLabel(n)}</span>
              </button>
            );
          })}
        </Popover>
      )}

      {!pure && (
      <SelectionToolbar
        rootRef={rootRef}
        underlineColor={s.underlineColor}
        highlightColor={s.highlightColor}
        noteColor={s.noteColor}
        underlines={notes.data?.underlines ?? []}
        notes={notes.data?.notes ?? []}
        onPaint={onPaint}
        onUnderlineAndNote={onUnderlineAndNote}
        onNote={onNoteOnly}
        onDelete={onDelete}
        onListen={(spans) => {
          const vs = [...new Set(spans.map((x) => x.verse))].sort((a, b) => a - b);
          if (vs.length) listen(vs[0], vs[vs.length - 1], 'range');
        }}
        onExplore={(spans) => {
          if (!ref || !spans.length) return;
          const vs = [...new Set(spans.map((x) => x.verse))].sort((a, b) => a - b);
          setSearchQ(null);
          setExplore({ refs: selRefs(vs), words: spans.map((x) => x.quote).join(' ').replace(/\s+/g, ' ').trim() });
        }}
      />
      )}

      {xrefPop && xrefOn && ref && index && (
        <XrefPopover
          translationId={ref.translationId}
          book={ref.book}
          chapter={ref.chapter}
          verse={xrefPop.verse}
          marker={xrefPop.el}
          items={xr.itemsFor(xrefPop.verse)}
          links={xr.links}
          books={index.books}
          onGo={(r) => {
            // 이동 전 읽던 자리를 기억 → ‘돌아가기’ 로 그대로 복원
            setXrefReturn({ chapter: ref, verse: xrefPop.verse, scrollY: window.scrollY });
            setXrefPop(null);
            goVerse({ book: r.book, chapter: r.c1 ?? 1, verse: r.v1 ?? 1 });
          }}
          onExplore={() => (setXrefPop(null), setExplore({ refs: [{ book: ref.book, chapter: ref.chapter, verse: xrefPop.verse }] }))}
          onOpenNote={(id) => (setXrefPop(null), activate(id, { scroll: true }))}
          onClose={() => setXrefPop(null)}
        />
      )}
      {xrefReturn && (
        <div className="xref-return" role="status">
          <button
            type="button"
            className="xref-return-go"
            data-testid="xref-return"
            onClick={() => {
              const { chapter, scrollY } = xrefReturn;
              setXrefReturn(null);
              setPendingVerse(null);
              if (chapterKey(chapter) === key) window.scrollTo(0, scrollY);
              else go(chapter, scrollY);
            }}
          >
            ↩ {index ? formatRange({ book: xrefReturn.chapter.book, c1: xrefReturn.chapter.chapter, v1: xrefReturn.verse }, index.books) : '이전 위치'}(으)로 돌아가기
          </button>
          <button type="button" className="xref-return-x" aria-label="돌아가기 닫기" onClick={() => setXrefReturn(null)}>
            ×
          </button>
        </div>
      )}
      {markPop && notes.data && (() => {
        const live = (m: Underline | null) => (m ? notes.data!.underlines.find((u) => u.id === m.id) ?? null : null);
        const ul = live(markPop.underline);
        const hl = live(markPop.highlight);
        const linked = ul ? notes.data!.notes.filter((n) => n.underlineId === ul.id && n.text.trim()).length : 0;
        const close = () => setMarkPop(null);
        return (
          <Popover anchor={markPop.rect} onClose={close} className="mini-pop mark-pop">
            {ul && (
              <div className="mark-row">
                <span className="mark-label">밑줄</span>
                <PenDots
                  label="밑줄 색 바꾸기"
                  value={ul.color}
                  onPick={(hex) => {
                    notes.recolorMark(ul.id, hex);
                    rememberColor('underline', hex);
                  }}
                />
                <span className="mini-sep" />
                <button type="button" className="link-btn" onClick={() => { newNote(ul.verse, ul); close(); }}>
                  필기
                </button>
                <button type="button" className="link-btn danger" onClick={() => { withUndo('밑줄을 지웠습니다', () => notes.deleteUnderline(ul.id)); close(); }}>
                  밑줄 지우기
                </button>
              </div>
            )}
            {hl && (
              <div className="mark-row">
                <span className="mark-label">형광펜</span>
                <PenDots
                  label="형광펜 색 바꾸기"
                  pens={HIGHLIGHT_PENS}
                  highlight
                  value={hl.color}
                  onPick={(hex) => {
                    notes.recolorMark(hl.id, hex);
                    rememberColor('highlight', hex);
                  }}
                />
                <span className="mini-sep" />
                <button type="button" className="link-btn danger" onClick={() => { withUndo('형광펜을 지웠습니다', () => notes.deleteUnderline(hl.id)); close(); }}>
                  형광펜 지우기
                </button>
              </div>
            )}
            {ul && linked > 0 && (
              <div className="mark-row mark-row-end">
                <button
                  type="button"
                  className="link-btn danger"
                  onClick={() => { withUndo(`밑줄과 연결 필기 ${linked}개를 지웠습니다`, () => notes.deleteUnderlinesWithNotes([ul.id])); close(); }}
                >
                  밑줄과 연결 필기 {linked}개 지우기
                </button>
              </div>
            )}
          </Popover>
        );
      })()}

      {verseMenu && text && (
        <Popover anchor={verseMenu.el} onClose={() => setVerseMenu(null)} align="start" className="mini-pop verse-pop">
          <span className="mini-ref">{verseMenu.verse}절</span>
          <button type="button" className="link-btn" onClick={() => { newNote(verseMenu.verse); setVerseMenu(null); }}>
            필기 쓰기
          </button>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              const t = text.verses.find((v) => v.v === verseMenu.verse)!.t;
              onPaint('underline', [{ verse: verseMenu.verse, start: 0, end: t.length, quote: t }]);
              setVerseMenu(null);
            }}
          >
            절 전체 밑줄
          </button>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              const t = text.verses.find((v) => v.v === verseMenu.verse)!.t;
              onPaint('highlight', [{ verse: verseMenu.verse, start: 0, end: t.length, quote: t }]);
              setVerseMenu(null);
            }}
          >
            절 전체 형광펜
          </button>
          <button type="button" className="link-btn" onClick={() => { const v = verseMenu.verse; setVerseMenu(null); createStudy([v]); }}>
            + 연구 노트
          </button>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              const v = verseMenu.verse;
              setVerseMenu(null);
              setMode('study');
              setSelected(new Set([v]));
              anchor.current = v;
            }}
          >
            여러 절 선택
          </button>
          <button type="button" className="link-btn" onClick={() => { const v = verseMenu.verse; setVerseMenu(null); listen(v); }}>
            여기부터 듣기
          </button>
          <button type="button" className="link-btn" onClick={() => { const v = verseMenu.verse; setVerseMenu(null); listen(v, v, 'range'); }}>
            이 절만 듣기
          </button>
          <button type="button" className="link-btn" onClick={() => { const v = verseMenu.verse; setVerseMenu(null); setSearchQ(null); setExplore({ refs: selRefs([v]) }); }}>
            탐구
          </button>
          {notes.data && (() => {
            const v = verseMenu.verse;
            const uls = notes.data.underlines.filter((u) => u.verse === v);
            const hasUl = uls.some((u) => kindOf(u) === 'underline');
            const hasHl = uls.some((u) => kindOf(u) === 'highlight');
            const vNotes = notes.data.notes.filter((n) => n.verse === v && n.text.trim());
            const linked = vNotes.filter((n) => n.underlineId && uls.some((u) => u.id === n.underlineId));
            if (!hasUl && !hasHl && !vNotes.length) return null;
            const run = (label: string, fn: () => Changes) => () => {
              withUndo(label, fn);
              setVerseMenu(null);
            };
            return (
              <div className="verse-del" role="group" aria-label={`${v}절 지우기`}>
                <span className="mini-ref">지우기</span>
                {hasUl && <button type="button" className="link-btn" onClick={run(`${v}절 밑줄을 지웠습니다`, () => notes.clearVerse(v, { underline: true }))}>밑줄만</button>}
                {hasHl && <button type="button" className="link-btn" onClick={run(`${v}절 형광펜을 지웠습니다`, () => notes.clearVerse(v, { highlight: true }))}>형광펜만</button>}
                {vNotes.length > 0 && (
                  <button type="button" className="link-btn" onClick={run(`${v}절 필기 ${vNotes.length}개를 지웠습니다`, () => notes.deleteNotes(vNotes.map((n) => n.id)))}>
                    필기만
                  </button>
                )}
                {linked.length > 0 && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={run(`${v}절 밑줄과 연결 필기를 지웠습니다`, () => notes.deleteUnderlinesWithNotes(uls.filter((u) => kindOf(u) === 'underline').map((u) => u.id)))}
                  >
                    밑줄+연결 필기
                  </button>
                )}
                <button type="button" className="link-btn danger" onClick={run(`${v}절의 표시와 필기를 모두 지웠습니다`, () => notes.clearVerse(v, { underline: true, highlight: true, notes: true }))}>
                  모두
                </button>
              </div>
            );
          })()}
        </Popover>
      )}

      {jbcOpen && index && ref && (
        <Suspense fallback={null}>
          <JbcExportDialog
            index={index}
            current={{ book: ref.book, chapter: ref.chapter, verse: selected.size ? Math.min(...selected) : undefined }}
            studies={study.all ?? []}
            types={lib.types}
            refLabel={refsLabel}
            onClose={() => setJbcOpen(false)}
            toast={toast}
          />
        </Suspense>
      )}
      {settingsOpen && settings && (
        <SettingsPanel
          onStudio={goStudio}
          onExportAll={() => (flushSaves(), setSettingsOpen(false), md.openCenter())}
          onExportJbc={() => (flushSaves(), setSettingsOpen(false), setJbcOpen(true))}
          settings={settings}
          update={update}
          index={index}
          persisted={persisted}
          onClose={() => setSettingsOpen(false)}
          onHelp={
            narrow
              ? () => {
                  setSettingsOpen(false);
                  setHelpEl(document.querySelector<HTMLElement>('button[aria-label="설정"]'));
                }
              : undefined
          }
          onRestored={async () => {
            const m = await runDataMigrations(settingsRef.current ?? DEFAULT_SETTINGS);
            if (m.moved) update({ last: m.settings.last, collapsedVerses: m.settings.collapsedVerses }, true);
            notes.reload();
            study.reload();
            sermons.reload();
            lib.reload();
            void ideas.reload();
          }}
          toast={toast}
          sync={sync}
          shortcuts={keysRef.current}
        />
      )}

      {printOpen && text && notes.data && paInput && (
        <PrintDialog
          opts={effectiveOpts}
          setOpts={setPrintOpts}
          verseNumbers={verseNumbers}
          hasStudy={chapterStudies.some((n) => n.title.trim() || n.body.trim())}
          onClose={() => setPrintOpen(false)}
          onPrint={() => void whenImagesReady(document.getElementById('print-root')).then(() => window.print())}
          paperAtelier={paInput}
        >
          <PrintDocument
            text={text}
            bookName={bookName(index, ref!.book)}
            unit={unit}
            notice={index?.copyright ?? index?.notice ?? ''}
            underlines={notes.data.underlines}
            notes={notes.data.notes}
            studyNotes={chapterStudies}
            refLabel={refLabel}
            opts={effectiveOpts}
          />
        </PrintDialog>
      )}

      {/* 실제 인쇄용 문서 — 화면에는 보이지 않고 인쇄할 때만 나타난다 (Ctrl+P 포함) */}
      {sermonPrinting && activeSermon
        ? createPortal(
            <Suspense fallback={null}>
              <SermonPrintDocument sermon={activeSermon} refLabel={refsLabel} opts={sermonPrinting} />
            </Suspense>,
            document.getElementById('print-root')!,
          )
        : text &&
        notes.data &&
        createPortal(
          <PrintDocument
            text={text}
            bookName={bookName(index, ref!.book)}
            unit={unit}
            notice={index?.copyright ?? index?.notice ?? ''}
            underlines={notes.data.underlines}
            notes={notes.data.notes}
            studyNotes={chapterStudies}
            refLabel={refLabel}
            opts={printOpen ? effectiveOpts : { ...effectiveOpts, includeScripture: true, from: verseNumbers[0], to: verseNumbers[verseNumbers.length - 1] }}
          />,
          document.getElementById('print-root')!,
        )}

      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg.text}
          {toastMsg.undo && (
            <button type="button" className="toast-undo" onClick={toastMsg.undo}>
              실행 취소
            </button>
          )}
        </div>
      )}
    </div>
  );
}
