import { useState } from 'react';
import { HIGHLIGHT_PENS, type ChapterRef, type Settings, type TranslationIndex, type ViewMode } from '../types';
import { IconChevron, IconNext, IconPrev, IconPrint, IconSettings, IconStudy } from './Icons';
import { PenDots, Popover } from './Popover';
import { STATUS_LABEL, type SyncStatus } from '../sync/useSync';
import { SaveStatus } from './SaveStatus';

interface Props {
  /** 로고 · 앱 이름: 마지막으로 읽던 장의 성경 읽기로 */
  onHome: () => void;
  index: TranslationIndex | null;
  current: ChapterRef | null;
  label: string;
  prev: ChapterRef | null;
  next: ChapterRef | null;
  go: (r: ChapterRef) => void;
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  studyOpen: boolean;
  onToggleStudy: () => void;
  onPrint: () => void;
  onSettings: () => void;
  mode: ViewMode;
  onMode: (m: ViewMode) => void;
  /** 모드별 보조 단추 (순수 읽기, 목록, 모두 펼치기 …) */
  modeExtras?: React.ReactNode;
  pure: boolean;
  /** 연구 서재 열기 (모든 보기 모드에서) */
  onLibrary: () => void;
  libraryOpen: boolean;
  /** 아이디어 노트 열기 (본문에 묶이지 않는 연구 공간) */
  onIdeas: () => void;
  ideasOpen: boolean;
  /** 성구 검색 열기 (장 선택 창의 검색칸) */
  onSearch: (q: string) => void;
  /** 사용 안내 · 도움말 메뉴 */
  onHelp: (el: HTMLElement) => void;
  /** 개인 클라우드 동기화 상태 (로그인하지 않으면 'off' — 표시 없음) */
  syncStatus?: SyncStatus;
  helpOpen: boolean;
}

const MODES: { id: ViewMode; label: string; short: string; icon: React.ReactNode }[] = [
  {
    id: 'read',
    label: '성경 읽기',
    short: '읽기',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M3 5.5c3-1.3 6-1.3 9 .6 3-1.9 6-1.9 9-.6v13c-3-1.3-6-1.3-9 .6-3-1.9-6-1.9-9-.6z" />
        <path d="M12 6v13" />
      </svg>
    ),
  },
  {
    id: 'study',
    label: '연구 모드',
    short: '연구',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5 5" />
      </svg>
    ),
  },
  {
    id: 'annotate',
    label: '주석 모드',
    short: '주석',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20l4-1L19 8l-3-3L5 16z" />
        <path d="M14 7l3 3" />
      </svg>
    ),
  },
  {
    id: 'sermon',
    label: '설교 준비',
    short: '설교',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M4 9h16l-2 3H6z" />
        <path d="M8 12l1 8h6l1-8M12 3v6M9 6h6" />
      </svg>
    ),
  },
];

export function TopBar(p: Props) {
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [pen, setPen] = useState<HTMLElement | null>(null);
  const [book, setBook] = useState<string | null>(null);
  const [view, setView] = useState<'books' | 'chapters'>('chapters');
  const selBook = p.index?.books.find((b) => b.id === (book ?? p.current?.book));

  return (
    <header className="topbar">
      <div className="tb-inner">
        <div
          className="tb-brand"
          role="button"
          tabIndex={0}
          aria-label="BibleNote 바이블노트 홈"
          title="홈 · 마지막으로 읽던 성경"
          onClick={p.onHome}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && (e.preventDefault(), p.onHome())}
        >
          <img className="tb-logo" src={`${import.meta.env.BASE_URL}icons/logo.png`} alt="" width={42} height={32} />
          <span className="tb-wordmark" aria-hidden="true">
            <span className="tb-name">BibleNote</span>
            <span className="tb-name-ko">바이블노트</span>
          </span>
        </div>
        <button
          type="button"
          className="tb-title"
          aria-haspopup="dialog"
          aria-expanded={!!picker}
          onClick={(e) => {
            setBook(null);
            setView('chapters');
            setPicker(picker ? null : e.currentTarget);
          }}
        >
          <span className="tb-title-text">{p.label}</span> <IconChevron />
        </button>
        <nav className="tb-nav" aria-label="장 이동">
          <button type="button" className="icon-btn" aria-label="이전 장" title="이전 장 (←)" disabled={!p.prev} onClick={() => p.prev && p.go(p.prev)}>
            <IconPrev />
          </button>
          <button type="button" className="icon-btn" aria-label="다음 장" title="다음 장 (→)" disabled={!p.next} onClick={() => p.next && p.go(p.next)}>
            <IconNext />
          </button>
        </nav>
        <div className="mode-bar">
          <div className="mode-seg" role="tablist" aria-label="보기 모드">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={p.mode === m.id}
                className={`mode-btn ${p.mode === m.id ? 'on' : ''}`}
                data-mode={m.id}
                title={m.label}
                onClick={() => p.onMode(m.id)}
              >
                {m.icon}
                <span className="mode-long">{m.label}</span>
                <span className="mode-short">{m.short}</span>
              </button>
            ))}
          </div>
          {p.modeExtras}
        </div>
        <div className="tb-tools">
          {!p.pure && (
          <button
            type="button"
            className="icon-btn pen-btn"
            aria-label="펜 선택"
            title="펜 선택"
            onClick={(e) => setPen(pen ? null : e.currentTarget)}
          >
            <span className="pen-ind">
              <span className="pen-ind-text" style={{ color: p.settings.noteColor }}>가</span>
              <span className="pen-ind-line" style={{ background: p.settings.underlineColor, boxShadow: `0 2.5px 0 1px ${p.settings.highlightColor}` }} />
            </span>
          </button>
          )}
          {!p.pure && (
          <button
            type="button"
            className={`icon-btn ${p.studyOpen ? 'active' : ''}`}
            aria-label="연구 노트"
            aria-pressed={p.studyOpen}
            title="연구 노트"
            onClick={p.onToggleStudy}
          >
            <IconStudy />
          </button>
          )}
          <button type="button" className={`icon-btn ${p.libraryOpen ? 'active' : ''}`} aria-label="연구 서재" aria-pressed={p.libraryOpen} title="연구 서재" onClick={p.onLibrary}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="M4 4.5h3.2v15H4zM8.6 4.5h3.2v15H8.6z" />
              <path d="M13.4 5.6l3-1 4.4 13.9-3 1z" />
              <path d="M4 8h3.2M8.6 8h3.2M4 16h3.2M8.6 16h3.2" />
            </svg>
          </button>
          <button type="button" className={`icon-btn ${p.ideasOpen ? 'active' : ''}`} aria-label="아이디어 노트" aria-pressed={p.ideasOpen} title="아이디어 노트" data-ideas-btn="1" onClick={p.onIdeas}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="M9 18h6M10 21h4" />
              <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" />
            </svg>
          </button>
          <SaveStatus />
          <button type="button" className="icon-btn" aria-label="출력" title="출력 · PDF" onClick={p.onPrint}>
            <IconPrint />
          </button>
          <button type="button" className={`icon-btn help-btn ${p.helpOpen ? 'active' : ''}`} aria-label="사용 안내" aria-expanded={p.helpOpen} aria-haspopup="menu" title="사용 안내 · 도움말" onClick={(e) => p.onHelp(e.currentTarget)}>
            ?
          </button>
          <button type="button" className="icon-btn sync-host" aria-label="설정" title={p.syncStatus && p.syncStatus !== 'off' ? `설정 · 클라우드: ${STATUS_LABEL[p.syncStatus]}` : '설정'} onClick={p.onSettings}>
            <IconSettings />
            {p.syncStatus && p.syncStatus !== 'off' && <span className={`sync-dot s-${p.syncStatus}`} data-testid="sync-dot" data-status={p.syncStatus} aria-label={STATUS_LABEL[p.syncStatus]} role="status" />}
          </button>
        </div>
      </div>

      {picker && p.index && (
        <Popover anchor={picker} onClose={() => setPicker(null)} align="start" closeOnScroll={false} className="picker">
          <form
            className="picker-search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
              setPicker(null);
              p.onSearch(q);
            }}
          >
            <input name="q" type="search" placeholder="성구 검색 — 낱말·문장·주소(요 3:16)" aria-label="성구 검색" />
            <button type="submit" className="link-btn">
              찾기
            </button>
          </form>
          {view === 'books' || !selBook ? (
            <div className="picker-books">
              {(['OT', 'NT'] as const).map((t) => {
                const books = p.index!.books.filter((b) => b.testament === t);
                if (!books.length) return null;
                return (
                  <div key={t} className="picker-group">
                    <div className="picker-label">{t === 'OT' ? '구약' : '신약'}</div>
                    {books.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`picker-book ${p.current?.book === b.id ? 'on' : ''}`}
                        onClick={() => {
                          setBook(b.id);
                          setView('chapters');
                        }}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="picker-chapters-view">
              <button type="button" className="picker-back" onClick={() => setView('books')} aria-label="다른 권 고르기">
                <span className="picker-back-name">{selBook.name}</span>
                <span className="picker-back-hint">다른 권 ›</span>
              </button>
              <div className="picker-chapters" aria-label={`${selBook.name} 장 선택`}>
                {selBook.chapters.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`picker-ch ${p.current?.book === selBook.id && p.current.chapter === c ? 'on' : ''}`}
                    onClick={() => {
                      p.go({ translationId: p.index!.id, book: selBook.id, chapter: c });
                      setPicker(null);
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="picker-note">{p.index.copyright ?? p.index.name}</p>
        </Popover>
      )}

      {pen && (
        <Popover anchor={pen} onClose={() => setPen(null)} align="end" className="pen-pop">
          <div className="pen-row">
            <span className="pen-label">밑줄</span>
            <PenDots label="밑줄 색" value={p.settings.underlineColor} onPick={(hex) => p.update({ underlineColor: hex })} />
          </div>
          <div className="pen-row">
            <span className="pen-label">형광펜</span>
            <PenDots label="형광펜 색" pens={HIGHLIGHT_PENS} highlight value={p.settings.highlightColor} onPick={(hex) => p.update({ highlightColor: hex })} />
          </div>
          <div className="pen-row">
            <span className="pen-label">글씨</span>
            <PenDots label="필기 글씨 색" value={p.settings.noteColor} onPick={(hex) => p.update({ noteColor: hex })} />
          </div>
        </Popover>
      )}
    </header>
  );
}
