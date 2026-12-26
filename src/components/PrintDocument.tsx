import { useEffect } from 'react';
import type { ChapterText, StudyNote, Underline, VerseNote } from '../types';
import { segmentVerse } from '../lib/segments';
import { shortQuote } from './Chapter';
import { richForPrint } from '../editor/format';
import { Mixed } from './Mixed';
import { bidiHtml } from '../lib/bidi';
import '../editor/rich.css';

export type Paper = 'A4' | 'A5';
export interface PrintOptions {
  paper: Paper;
  from: number;
  to: number;
  includeNotes: boolean;
  includeStudy: boolean;
}

/** 용지 규격(mm)과 여백 — 화면 미리보기와 실제 인쇄(@page)가 같은 값을 쓴다 */
export const PAPER = {
  A4: { w: 210, h: 297, m: { top: 22, right: 20, bottom: 24, left: 22 } },
  A5: { w: 148, h: 210, m: { top: 16, right: 14, bottom: 18, left: 15 } },
} as const;

export function pageCss(paper: Paper, title: string) {
  const { w, h, m } = PAPER[paper];
  const esc = title.replace(/["\\]/g, '');
  return `@page { size: ${w}mm ${h}mm; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
  @bottom-center { content: counter(page); font-family: 'Noto Serif KR', serif; font-size: 8pt; color: #8a8174; }
  @top-right { content: "${esc}"; font-family: 'Noto Serif KR', serif; font-size: 7.5pt; color: #a39a8c; letter-spacing: .08em; } }`;
}

interface Props {
  text: ChapterText;
  bookName: string;
  unit: string;
  notice: string;
  underlines: Underline[];
  notes: VerseNote[];
  studyNotes: StudyNote[];
  opts: PrintOptions;
  /** 연구 노트의 연결 범위 표기 (예: 렘 18:2–4) */
  refLabel?: (n: StudyNote) => string;
}

export function PrintDocument({ text, bookName, unit, notice, underlines, notes, studyNotes, opts, refLabel }: Props) {
  // 서식 노트에 쓴 글꼴(@font-face)을 인쇄 전에 불러 둔다
  useEffect(() => {
    if (opts.includeStudy && studyNotes.some((n) => n.rich)) void import('../editor/fonts').then((f) => studyNotes.forEach((n) => f.loadFontsIn(n.rich)));
  }, [opts.includeStudy, studyNotes]);
  const verses = text.verses.filter((v) => v.v >= opts.from && v.v <= opts.to);
  const whole = opts.from <= text.verses[0]?.v && opts.to >= text.verses[text.verses.length - 1]?.v;
  const study = [...studyNotes].filter((n) => n.title.trim() || n.body.trim()).sort((a, b) => a.order - b.order);
  return (
    <div className={`pd pd-${opts.paper}`} lang="ko">
      <header className="pd-head">
        <span className="pd-book">{bookName}</span>
        <span className="pd-num">{text.chapter}</span>
        <span className="pd-unit">{unit}</span>
        {!whole && (
          <span className="pd-range">
            {opts.from}–{opts.to}절
          </span>
        )}
        {notice && <span className="pd-notice">{notice}</span>}
      </header>
      {text.superscription && whole && <p className="pd-super">{text.superscription}</p>}
      {verses.map((v) => {
        const uls = underlines.filter((u) => u.verse === v.v);
        const ns = opts.includeNotes
          ? notes.filter((n) => n.verse === v.v && n.text.trim()).sort((a, b) => a.order - b.order)
          : [];
        return (
          <section key={v.v} className="pd-verse">
            <p className="pd-line">
              <span className="pd-vn">{v.v}</span>
              {segmentVerse(v.t, uls).map((s) =>
                s.underline || s.highlight ? (
                  <span
                    key={s.start}
                    className={`${s.underline ? 'pd-ul' : ''}${s.highlight ? ' pd-hl' : ''}`.trim()}
                    style={{ ['--ul' as string]: s.underline?.color, ['--hl' as string]: s.highlight?.color }}
                  >
                    {s.text}
                  </span>
                ) : (
                  <span key={s.start}>{s.text}</span>
                ),
              )}
            </p>
            {ns.map((n) => {
              const q = n.underlineId ? underlines.find((u) => u.id === n.underlineId)?.quote : null;
              return (
                <p key={n.id} className="pd-note" style={{ color: n.color }}>
                  {q && <span className="pd-quote">{shortQuote(q)}</span>}
                  {n.text.trim()}
                </p>
              );
            })}
          </section>
        );
      })}
      {opts.includeStudy && study.length > 0 && (
        <section className="pd-study">
          <h2 className="pd-study-h">연구 노트</h2>
          {study.map((n) => {
            const rich = richForPrint(n.rich);
            return (
              <div key={n.id} className="pd-study-entry">
                {(n.title.trim() || n.refs?.length) && (
                  <h3>
                    {n.title.trim()}
                    {n.refs?.length && refLabel ? <span className="pd-study-ref"> ({refLabel(n)})</span> : null}
                  </h3>
                )}
                {rich ? <div className="rt" dangerouslySetInnerHTML={{ __html: bidiHtml(rich) }} /> : n.body.trim() && <p><Mixed text={n.body.trim()} /></p>}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
