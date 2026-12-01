import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { chapterKey, DEFAULT_SETTINGS, HIGHLIGHT_PENS, type ChapterRef, type ChapterText, type Settings, type TranslationIndex, type Underline } from './types';
import { DEFAULT_TRANSLATION, bookName, chapterLabel, flatChapters, loadChapter, loadIndex } from './data/bible';
import { loadSettings, requestPersistence, saveSettings } from './data/db';
import { runDataMigrations } from './data/migrations';
import { useChapterNotes } from './data/useChapterNotes';
import { cancelSave, flushSaves, saveLater } from './lib/util';
import type { VerseSpan } from './lib/selection';
import { Chapter } from './components/Chapter';
import { TopBar } from './components/TopBar';
import { SelectionToolbar, type DeleteKind } from './components/SelectionToolbar';
import { kindOf, mergeChanges, type Changes, type MarkKind } from './lib/marks';
import { StudyPanel } from './components/StudyPanel';
import { PenDots, Popover } from './components/Popover';
import { PrintDialog } from './components/PrintDialog';
import { PrintDocument, pageCss, type PrintOptions } from './components/PrintDocument';
import { SettingsPanel } from './components/SettingsPanel';
import { loadEditor } from './editor/load';
import { useStudyNotes, type StudyPatch } from './data/useStudyNotes';
import { colorOf as studyColor, formatRefs, isEmptyStudy, numText, versesIn, verseRuns } from './lib/refs';
import type { StudyMarks, VerseStudy } from './components/Chapter';
import type { StudyNote, ViewMode } from './types';
// 연구 모드 전용 화면은 연구 모드에 들어갈 때 불러온다 (첫 화면 용량 유지)
const ResearchList = lazy(() => import('./components/research/ResearchList').then((m) => ({ default: m.ResearchList })));
const ResearchEditor = lazy(() => import('./components/research/ResearchEditor').then((m) => ({ default: m.ResearchEditor })));
import { AnnotationCard, CurveOverlay, Resizer, SelectionBar } from './components/research/Links';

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

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [index, setIndex] = useState<TranslationIndex | null>(null);
  const [ref, setRef] = useState<ChapterRef | null>(null);
  const [text, setText] = useState<ChapterText | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [persisted, setPersisted] = useState(false);
  const notes = useChapterNotes(ref);
  const study = useStudyNotes();
  const wide = useMedia('(min-width: 1000px)');
  const [studyOverlay, setStudyOverlay] = useState(false);
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null);
  const [focusStudyId, setFocusStudyId] = useState<string | null>(null);
  const [markPop, setMarkPop] = useState<{ underline: Underline | null; highlight: Underline | null; rect: DOMRect } | null>(null);
  const [verseMenu, setVerseMenu] = useState<{ verse: number; el: HTMLElement } | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [printOpts, setPrintOpts] = useState<PrintOptions>({ paper: 'A4', from: 1, to: 999, includeNotes: true, includeStudy: true });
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
    (r: ChapterRef) => {
      flushSaves();
      window.getSelection()?.removeAllRanges();
      update({ last: { ...r, scrollY: 0 } }, true); // 장 이동은 바로 기록
      setRef(r);
    },
    [update],
  );

  // 키보드 ← → 로 장 이동 (입력 중이 아닐 때)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.body.classList.contains('modal-open')) return;
      if (e.key === 'ArrowLeft' && pos > 0) go(chapters[pos - 1]);
      if (e.key === 'ArrowRight' && pos >= 0 && pos < chapters.length - 1) go(chapters[pos + 1]);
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
  const openPrint = () => {
    flushSaves();
    setPrintOpts((o) => ({ ...o, from: verseNumbers[0] ?? 1, to: verseNumbers[verseNumbers.length - 1] ?? 1 }));
    setPrintOpen(true);
  };

  const toast = useCallback((text: string, undo?: () => void) => {
    const m = { text, undo };
    setToastMsg(m);
    window.setTimeout(() => setToastMsg((cur) => (cur === m ? null : cur)), undo ? 7000 : 3200);
  }, []);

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

  const studyVisible = wide ? s.showStudyPanel : studyOverlay;
  const toggleStudy = () => (wide ? update({ showStudyPanel: !s.showStudyPanel }) : setStudyOverlay((v) => !v));
  useEffect(() => {
    document.body.classList.toggle('sheet-open', !wide && studyOverlay);
  }, [wide, studyOverlay]);


  // ══ 연구 노트 연결 · 세 보기 모드 ═══════════════════════════════════
  const mode: ViewMode = s.viewMode ?? 'read';
  const pure = mode === 'read' && s.pureReading;
  const disp = pure ? { underline: false, highlight: false, notes: false, studyNumbers: false, brackets: false } : s.display;
  const research = mode === 'study';
  const chapterStudies = useMemo(() => study.forChapter(ref), [study, ref]);
  const numMap = useMemo(() => new Map(chapterStudies.map((n, i) => [n.id, i + 1])), [chapterStudies]);
  const refLabel = useCallback((n: StudyNote) => formatRefs(n.refs, index, { book: n.book, chapter: n.chapter }), [index]);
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
  const drag = useRef<{ from: number; base: Set<number> } | null>(null);
  const [rangeEdit, setRangeEdit] = useState<string | null>(null);
  const [focusTitle, setFocusTitle] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [listDrawer, setListDrawer] = useState(false);
  const [editorSheet, setEditorSheet] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [plusPop, setPlusPop] = useState<{ verse: number; el: HTMLElement } | null>(null);
  const [badgePop, setBadgePop] = useState<{ ids: string[]; el: HTMLElement } | null>(null);
  const [pendingScroll, setPendingScroll] = useState<string | null>(null);
  const [panelW, setPanelW] = useState(() => ({ list: 0, editor: 0 }));
  const listW = panelW.list || s.panels.list || Math.round(Math.min(380, Math.max(230, window.innerWidth * 0.2)));
  const editorW = panelW.editor || s.panels.editor || Math.round(Math.min(640, Math.max(340, window.innerWidth * 0.35)));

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
  const toggleVerse = (verse: number, shift: boolean) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (shift && anchor.current !== null) {
        const [a, b] = [Math.min(anchor.current, verse), Math.max(anchor.current, verse)];
        for (let v = a; v <= b; v++) next.add(v);
      } else if (next.has(verse)) next.delete(verse);
      else next.add(verse);
      return next;
    });
    if (!shift) anchor.current = verse;
  };
  const onVnum = (verse: number, el: HTMLElement, how: { shift: boolean; long: boolean }) => {
    if (pure) return;
    if (research || rangeEdit) return toggleVerse(verse, how.shift);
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
    if (!research && !rangeEdit) return;
    if (phase === 'start') {
      drag.current = { from: verse, base: new Set(selected) };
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
    const next = new Set(d.base);
    for (let v = Math.min(d.from, verse); v <= Math.max(d.from, verse); v++) next.add(v);
    setSelected(next);
    anchor.current = verse;
  };
  const onBadges = (ids: string[], el: HTMLElement) => {
    if (ids.length === 1) activate(ids[0]);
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

  // 주석 모드: 연결된 마지막 절 아래 한 번, 장 단위 연구는 장 머리 아래
  const annot = useMemo(() => {
    const after = new Map<number, StudyNote[]>();
    const top: StudyNote[] = [];
    if (!ref) return { after, top };
    for (const n of chapterStudies) {
      const vs = versesIn(n, ref);
      if (!vs.length) top.push(n);
      else {
        const last = Math.max(...vs);
        (after.get(last) ?? after.set(last, []).get(last)!).push(n);
      }
    }
    return { after, top };
  }, [chapterStudies, ref]);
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
    selected: research || rangeEdit ? selected : new Set(),
    showNumbers: disp.studyNumbers,
    showBrackets: disp.brackets && mode === 'study',
    showPlus: research && !pure,
    onVnum,
    onVnumDrag,
    onPlus,
    onBadges,
    afterVerse: mode === 'annotate' && !pure ? (v) => (annot.after.get(v)?.length ? <div className="annots">{annot.after.get(v)!.map(card)}</div> : null) : undefined,
    beforeVerses: mode === 'annotate' && !pure && annot.top.length ? <div className="annots annots-top">{annot.top.map(card)}</div> : undefined,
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
  const modeExtras =
    mode === 'read' ? (
      <button type="button" className={`mode-extra pure-toggle ${pure ? 'on' : ''}`} aria-pressed={pure} onClick={() => update({ pureReading: !s.pureReading }, true)} title="순수 읽기 — 개인 표시와 연구 표시를 모두 숨깁니다">
        <span className="pure-switch" aria-hidden="true" />
        {pure ? '순수 읽기 해제' : '순수 읽기'}
      </button>
    ) : mode === 'annotate' ? (
      <span className="mode-extra-group">
        <button type="button" className="mode-extra" onClick={() => setExpanded(new Set(chapterStudies.map((n) => n.id)))}>
          모두 펼치기
        </button>
        <button type="button" className="mode-extra" onClick={() => setExpanded(new Set())}>
          모두 접기
        </button>
      </span>
    ) : !wide ? (
      <button type="button" className="mode-extra" onClick={() => setListDrawer(true)}>
        연구 목록 ({chapterStudies.length})
      </button>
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
        onPrint={openPrint}
        onSettings={() => setSettingsOpen(true)}
        mode={mode}
        onMode={setMode}
        modeExtras={modeExtras}
        pure={pure}
      />
      <div
        className={`layout ${mode === 'read' && !pure && wide && studyVisible ? 'with-panel' : ''} ${research && wide ? 'research' : ''} ${pure ? 'pure' : ''}`}
        style={
          research && wide
            ? ({
                ['--rx-list' as string]: s.panels.listOpen ? `${listW}px` : '40px',
                ['--rx-editor' as string]: s.panels.editorOpen ? `${editorW}px` : '40px',
              } as React.CSSProperties)
            : undefined
        }
      >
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
        <main className="page">
          {ready && text && notes.data ? (
            <Chapter
              text={text}
              bookName={bookName(index, ref!.book)}
              unit={unit}
              underlines={shownUnderlines}
              notes={disp.notes ? notes.data.notes : []}
              collapsed={collapsed}
              focusNoteId={focusNoteId}
              fontSize={s.fontSize}
              showHint={!hasAny}
              notice={index?.copyright ?? index?.notice ?? ''}
              rootRef={rootRef}
              onMarkClick={(m, rect) => !pure && setMarkPop({ ...m, rect })}
              onVerseNumberClick={(verse, el) => setVerseMenu({ verse, el })}
              study={studyMarks}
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
        </main>
        {research && wide && (
          <div className={`rx-editor-wrap ${s.panels.editorOpen ? '' : 'folded'}`}>
            {s.panels.editorOpen ? (
              <Suspense fallback={null}>
                <Resizer side="right" width={editorW} min={320} max={Math.max(420, Math.round(window.innerWidth * 0.55))} onChange={(w) => setPanelW((x) => ({ ...x, editor: w }))} onCommit={(w) => commitPanels({ editor: w })} />
                {activeNote ? (
                  <ResearchEditor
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
                    onFullscreen={setFullscreen}
                    onCollapse={() => commitPanels({ editorOpen: false })}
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
          onFullscreen={() => {}}
          onClose={() => {
            flushSaves();
            dropIfEmpty(activeNote.id);
            if (isEmptyStudy(activeNote)) setActiveId(null);
            setEditorSheet(false);
          }}
        />
        </Suspense>
      )}
      {research && wide && !pure && <CurveOverlay activeId={activeNote && !fullscreen && s.panels.editorOpen ? activeId : null} version={`${byVerse.size}:${listW}:${editorW}:${s.panels.listOpen}:${s.panels.editorOpen}:${s.fontSize}:${chapterStudies.length}:${text?.chapter}`} />}
      {((research && selected.size > 0) || rangeNote) && (
        <SelectionBar
          count={selected.size}
          label={ref ? formatRefs(selRefs(selected), index) : ''}
          editing={rangeNote ? { num: numMap.get(rangeNote.id) ?? null, title: rangeNote.title } : null}
          onCreate={() => createStudy([...selected])}
          onDone={finishRangeEdit}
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
              <button key={id} type="button" className="badge-pop-item" style={{ ['--rc' as string]: studyColor(n) }} onClick={() => (activate(id), setBadgePop(null))}>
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
      />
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

      {settingsOpen && settings && (
        <SettingsPanel
          settings={settings}
          update={update}
          index={index}
          persisted={persisted}
          onClose={() => setSettingsOpen(false)}
          onRestored={async () => {
            const m = await runDataMigrations(settingsRef.current ?? DEFAULT_SETTINGS);
            if (m.moved) update({ last: m.settings.last, collapsedVerses: m.settings.collapsedVerses }, true);
            notes.reload();
            study.reload();
          }}
          toast={toast}
        />
      )}

      {printOpen && text && notes.data && (
        <PrintDialog
          opts={effectiveOpts}
          setOpts={setPrintOpts}
          verseNumbers={verseNumbers}
          hasStudy={chapterStudies.some((n) => n.title.trim() || n.body.trim())}
          onClose={() => setPrintOpen(false)}
          onPrint={() => window.print()}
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
      {text &&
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
            opts={printOpen ? effectiveOpts : { ...effectiveOpts, from: verseNumbers[0], to: verseNumbers[verseNumbers.length - 1] }}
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
