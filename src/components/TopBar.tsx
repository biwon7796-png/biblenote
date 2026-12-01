import { useState } from 'react';
import { HIGHLIGHT_PENS, type ChapterRef, type Settings, type TranslationIndex } from '../types';
import { IconChevron, IconNext, IconPrev, IconPrint, IconSettings, IconStudy } from './Icons';
import { PenDots, Popover } from './Popover';

interface Props {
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
}

export function TopBar(p: Props) {
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [pen, setPen] = useState<HTMLElement | null>(null);
  const [book, setBook] = useState<string | null>(null);
  const [view, setView] = useState<'books' | 'chapters'>('chapters');
  const selBook = p.index?.books.find((b) => b.id === (book ?? p.current?.book));

  return (
    <header className="topbar">
      <div className="tb-inner">
        <div className="tb-brand" role="img" aria-label="BibleNote 바이블노트">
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
          {p.label} <IconChevron />
        </button>
        <nav className="tb-nav" aria-label="장 이동">
          <button type="button" className="icon-btn" aria-label="이전 장" disabled={!p.prev} onClick={() => p.prev && p.go(p.prev)}>
            <IconPrev />
          </button>
          <button type="button" className="icon-btn" aria-label="다음 장" disabled={!p.next} onClick={() => p.next && p.go(p.next)}>
            <IconNext />
          </button>
        </nav>
        <div className="tb-tools">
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
          <button type="button" className="icon-btn" aria-label="출력" title="출력 · PDF" onClick={p.onPrint}>
            <IconPrint />
          </button>
          <button type="button" className="icon-btn" aria-label="설정" title="설정" onClick={p.onSettings}>
            <IconSettings />
          </button>
        </div>
      </div>

      {picker && p.index && (
        <Popover anchor={picker} onClose={() => setPicker(null)} align="start" closeOnScroll={false} className="picker">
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
