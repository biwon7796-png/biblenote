import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { chapterKey, DEFAULT_SETTINGS, type ChapterRef, type ChapterText, type Settings, type TranslationIndex, type Underline } from './types';
import { DEFAULT_TRANSLATION, bookName, chapterLabel, flatChapters, loadChapter, loadIndex } from './data/bible';
import { loadSettings, requestPersistence, saveSettings } from './data/db';
import { runDataMigrations } from './data/migrations';
import { useChapterNotes } from './data/useChapterNotes';
import { cancelSave, flushSaves, saveLater } from './lib/util';
import type { VerseSpan } from './lib/selection';
import { Chapter } from './components/Chapter';
import { TopBar } from './components/TopBar';
import { SelectionToolbar } from './components/SelectionToolbar';
import { StudyPanel } from './components/StudyPanel';
import { PenDots, Popover } from './components/Popover';
import { PrintDialog } from './components/PrintDialog';
import { PrintDocument, pageCss, type PrintOptions } from './components/PrintDocument';
import { SettingsPanel } from './components/SettingsPanel';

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
  const wide = useMedia('(min-width: 1000px)');
  const [studyOverlay, setStudyOverlay] = useState(false);
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null);
  const [focusStudyId, setFocusStudyId] = useState<string | null>(null);
  const [ulPop, setUlPop] = useState<{ u: Underline; rect: DOMRect } | null>(null);
  const [verseMenu, setVerseMenu] = useState<{ verse: number; el: HTMLElement } | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [printOpts, setPrintOpts] = useState<PrintOptions>({ paper: 'A4', from: 1, to: 999, includeNotes: true, includeStudy: true });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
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

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.setTimeout(() => setToastMsg((cur) => (cur === m ? null : cur)), 3200);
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
  const newNote = (verse: number, underlineId: string | null = null) => {
    expandVerse(verse);
    setFocusNoteId(notes.addNote(verse, s.noteColor, underlineId).id);
  };
  const onUnderline = (spans: VerseSpan[]) => notes.addUnderlines(spans, s.underlineColor);
  const onUnderlineAndNote = (spans: VerseSpan[]) => {
    const created = notes.addUnderlines(spans, s.underlineColor);
    const last = created[created.length - 1];
    newNote(last.verse, last.id);
  };
  const onNoteOnly = (spans: VerseSpan[]) => newNote(spans[spans.length - 1].verse);
  const clearFocus = useCallback(() => setFocusNoteId(null), []);
  const clearStudyFocus = useCallback(() => setFocusStudyId(null), []);

  const studyVisible = wide ? s.showStudyPanel : studyOverlay;
  const toggleStudy = () => (wide ? update({ showStudyPanel: !s.showStudyPanel }) : setStudyOverlay((v) => !v));
  useEffect(() => {
    document.body.classList.toggle('sheet-open', !wide && studyOverlay);
  }, [wide, studyOverlay]);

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
      />
      <div className={`layout ${wide && studyVisible ? 'with-panel' : ''}`}>
        <main className="page">
          {ready && text && notes.data ? (
            <Chapter
              text={text}
              bookName={bookName(index, ref!.book)}
              unit={unit}
              underlines={notes.data.underlines}
              notes={notes.data.notes}
              collapsed={collapsed}
              focusNoteId={focusNoteId}
              fontSize={s.fontSize}
              showHint={!hasAny}
              notice={index?.copyright ?? index?.notice ?? ''}
              rootRef={rootRef}
              onUnderlineClick={(u, rect) => setUlPop({ u, rect })}
              onVerseNumberClick={(verse, el) => setVerseMenu({ verse, el })}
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
        {studyVisible && notes.data && (
          <StudyPanel
            label={label}
            notes={notes.data.studyNotes}
            overlay={!wide}
            onClose={toggleStudy}
            onAdd={notes.addStudyNote}
            onChange={notes.updateStudyNote}
            onDelete={notes.deleteStudyNote}
            focusId={focusStudyId}
            setFocusId={setFocusStudyId}
            onFocusHandled={clearStudyFocus}
          />
        )}
      </div>

      <SelectionToolbar
        rootRef={rootRef}
        underlineColor={s.underlineColor}
        noteColor={s.noteColor}
        onUnderline={onUnderline}
        onUnderlineAndNote={onUnderlineAndNote}
        onNote={onNoteOnly}
      />

      {ulPop && (
        <Popover anchor={ulPop.rect} onClose={() => setUlPop(null)} className="mini-pop">
          <PenDots
            label="밑줄 색 바꾸기"
            value={notes.data?.underlines.find((u) => u.id === ulPop.u.id)?.color ?? ulPop.u.color}
            onPick={(hex) => notes.updateUnderline(ulPop.u.id, { color: hex })}
          />
          <span className="mini-sep" />
          <button type="button" className="link-btn" onClick={() => { newNote(ulPop.u.verse, ulPop.u.id); setUlPop(null); }}>
            필기
          </button>
          <button type="button" className="link-btn danger" onClick={() => { notes.deleteUnderline(ulPop.u.id); setUlPop(null); }}>
            밑줄 지우기
          </button>
        </Popover>
      )}

      {verseMenu && text && (
        <Popover anchor={verseMenu.el} onClose={() => setVerseMenu(null)} align="start" className="mini-pop">
          <span className="mini-ref">{verseMenu.verse}절</span>
          <button type="button" className="link-btn" onClick={() => { newNote(verseMenu.verse); setVerseMenu(null); }}>
            필기 쓰기
          </button>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              const t = text.verses.find((v) => v.v === verseMenu.verse)!.t;
              notes.addUnderlines([{ verse: verseMenu.verse, start: 0, end: t.length, quote: t }], s.underlineColor);
              setVerseMenu(null);
            }}
          >
            절 전체 밑줄
          </button>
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
          }}
          toast={toast}
        />
      )}

      {printOpen && text && notes.data && (
        <PrintDialog
          opts={effectiveOpts}
          setOpts={setPrintOpts}
          verseNumbers={verseNumbers}
          hasStudy={notes.data.studyNotes.some((n) => n.title.trim() || n.body.trim())}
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
            studyNotes={notes.data.studyNotes}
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
            studyNotes={notes.data.studyNotes}
            opts={printOpen ? effectiveOpts : { ...effectiveOpts, from: verseNumbers[0], to: verseNumbers[verseNumbers.length - 1] }}
          />,
          document.getElementById('print-root')!,
        )}

      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
