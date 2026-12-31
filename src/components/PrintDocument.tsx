import { useEffect } from 'react';
import type { ChapterText, StudyNote, Underline, VerseNote } from '../types';
import { segmentVerse } from '../lib/segments';
import { printContent } from '../lib/printContent';
import { shortQuote } from './Chapter';
import { richForPrint } from '../editor/format';
import { Mixed } from './Mixed';
import { bidiHtml } from '../lib/bidi';
import '../editor/rich.css';
import type { EditorialDesign } from '../editorial/design';

export type Paper = 'A4' | 'A5' | 'B5';
export interface PrintOptions {
  paper: Paper;
  from: number;
  to: number;
  /** 자동으로 넣는 성경 본문. 끄면 연구 제목·장절 참조·연구 안의 인용은 그대로 두고 본문만 뺀다 */
  includeScripture: boolean;
  includeNotes: boolean;
  includeStudy: boolean;
  includeSources?: boolean;
  design: EditorialDesign;
}

/** 용지 규격(mm)과 여백 — 화면 미리보기와 실제 인쇄(@page)가 같은 값을 쓴다 */
export const PAPER = {
  A4: { w: 210, h: 297, m: { top: 22, right: 20, bottom: 24, left: 22 } },
  A5: { w: 148, h: 210, m: { top: 16, right: 14, bottom: 18, left: 15 } },
  B5: { w: 176, h: 250, m: { top: 16, right: 14, bottom: 17, left: 19 } },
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
  const { whole, verses, notes: chosen, study, sources } = printContent(text, notes, studyNotes, opts);
  const noteLines = (v: number, label = '') =>
    chosen.filter((n) => n.verse === v).map((n) => {
      const q = n.underlineId ? underlines.find((u) => u.id === n.underlineId)?.quote : null;
      return (
        <p key={n.id} className="pd-note" style={{ color: n.color }}>
          {label && <b>{label} </b>}
          {q && <span className="pd-quote">{shortQuote(q)}</span>}
          {n.text.trim()}
        </p>
      );
    });
  return (
    <div className={`pd pd-${opts.paper} ${opts.design === 'PA-BS-18' ? 'editorial-pa-bs-18' : ''}`} data-editorial-profile="publication" data-editorial-design={opts.design} lang="ko">
      <header className="pd-head">
        <span className="pd-book">{bookName}</span>
        <span className="pd-num">{text.chapter}</span>
        <span className="pd-unit">{unit}</span>
        {!whole && (
          <span className="pd-range">
            {opts.from === opts.to ? opts.from : `${opts.from}–${opts.to}`}절
          </span>
        )}
        {notice && <span className="pd-notice">{notice}</span>}
      </header>
      {text.superscription && whole && opts.includeScripture && <p className="pd-super">{text.superscription}</p>}
      {verses.map((v) => {
        const uls = underlines.filter((u) => u.verse === v.v);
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
            {noteLines(v.v)}
          </section>
        );
      })}
      {!opts.includeScripture && [...new Set(chosen.map((n) => n.verse))].map((v) => <section key={v} className="pd-verse">{noteLines(v, `${v}절`)}</section>)}
      {study.length > 0 && (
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
      {sources.length > 0 && <section className="pd-sources">
        <h2>참고문헌 · 인용 출처</h2>
        <ol>{sources.map((s, i) => <li key={`${s.resourceId}:${i}`}>
          {[s.author, s.title, s.edition, s.publisher, s.year, s.printed ? `${s.printed}쪽` : s.page ? `PDF ${s.page}쪽` : '', s.locator].filter(Boolean).join(' · ')}
        </li>)}</ol>
      </section>}
    </div>
  );
}
