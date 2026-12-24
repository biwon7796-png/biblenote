/* 성경 주석 내보내기 (JBC → Paper Atelier) — 성경 선택 → 범위 → 포함 항목 → 형식 → 내보내기. 원본은 읽기만 한다 */
import { useEffect, useMemo, useState } from 'react';
import type { StudyNote, TranslationIndex, VerseRef } from '../types';
import type { ResourceType } from '../library/model';
import { DEFAULT_INCLUDE, manuscriptMd, type JbcInclude, type JbcScopeKind } from '../lib/jbc';
import { downloadBlob, exportFileName } from '../lib/markdown';
import { IconClose } from './Icons';

interface Props {
  index: TranslationIndex;
  current: { book: string; chapter: number; verse?: number };
  studies: StudyNote[];
  types: ResourceType[];
  refLabel: (r: VerseRef[]) => string;
  onClose: () => void;
  toast: (m: string) => void;
}
const INCLUDE_LABEL: [keyof JbcInclude, string][] = [
  ['scripture', '성경 본문'],
  ['annotations', '개인 주석 (절 필기)'],
  ['research', '연구 노트'],
  ['worbs', 'WORBS 연구 (서재 · 원본 승인 표기 그대로)'],
  ['crossReferences', '개인 관주 (관련 본문 연결)'],
  ['references', '참고문헌 · 발췌 출처'],
  ['footnotes', '각주'],
  ['originalText', '원어 본문 (구약 OSHB · 신약 TAGNT, 판본 · 라이선스 포함)'],
  ['morphology', '원어 형태 분석 (원형 · 형태 · Strong 번호)'],
  ['readingAid', '원어 읽기 도움 (한글 발음 · 학술 음역 · 한글 형태 해설 · 기본 의미)'],
];
const NEEDS_ORIG = new Set(['morphology', 'readingAid']);
const SCOPES: [JbcScopeKind, string][] = [
  ['verse', '현재 구절'],
  ['chapter', '현재 장'],
  ['range', '장절 범위'],
  ['book', '성경 한 권 전체'],
  ['notes', '고른 연구 노트'],
];

export function JbcExportDialog(p: Props) {
  const [book, setBook] = useState(p.current.book);
  const [kind, setKind] = useState<JbcScopeKind>('chapter');
  const bk = p.index.books.find((b) => b.id === book) ?? p.index.books[0];
  const [c1, setC1] = useState(p.current.chapter);
  const [v1, setV1] = useState(p.current.verse ?? 1);
  const [c2, setC2] = useState(p.current.chapter);
  const [v2, setV2] = useState<number | ''>('');
  const [inc, setInc] = useState<JbcInclude>(DEFAULT_INCLUDE);
  const [format, setFormat] = useState<'zip' | 'json' | 'md'>('zip');
  const [noteIds, setNoteIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [p]);
  const bookNotes = useMemo(() => p.studies.filter((n) => n.translationId === p.index.id && n.book === book).sort((a, b) => a.chapter - b.chapter || a.order - b.order), [p.studies, p.index.id, book]);
  const chs = bk?.chapters ?? [];
  const req = () => {
    const last = chs[chs.length - 1] ?? 1;
    const s =
      kind === 'verse' ? { from: { book, chapter: c1, verse: v1 }, to: { book, chapter: c1, verse: v1 } }
      : kind === 'chapter' ? { from: { book, chapter: c1 }, to: { book, chapter: c1 } }
      : kind === 'book' ? { from: { book, chapter: chs[0] ?? 1 }, to: { book, chapter: last } }
      : kind === 'notes' ? { from: { book, chapter: chs[0] ?? 1 }, to: { book, chapter: last } }
      : { from: { book, chapter: c1, verse: v1 }, to: { book, chapter: Math.max(c1, c2), ...(v2 === '' ? {} : { verse: v2 }) } };
    return { kind, translationId: p.index.id, ...s, noteIds: kind === 'notes' ? noteIds : undefined, include: inc, title, author };
  };
  const run = async () => {
    if (kind === 'notes' && !noteIds.length) return p.toast('내보낼 연구 노트를 고르세요');
    setBusy(true);
    try {
      const { buildJbcExport, jbcZip } = await import('../lib/jbcExport');
      const b = await buildJbcExport(req(), { index: p.index, refLabel: p.refLabel, types: p.types, appVersion: __APP_VERSION__ });
      if (b.errors.length) {
        p.toast(`검증 오류 ${b.errors.length}건 — 내보내지 않았습니다: ${b.errors[0]}`);
        return;
      }
      if (format === 'json') downloadBlob(new Blob([JSON.stringify(b.doc, null, 1)], { type: 'application/json' }), exportFileName(b.doc.title, 'JBC', 'jbc.json'));
      else if (format === 'md') downloadBlob(new Blob([manuscriptMd(b.doc)], { type: 'text/markdown' }), exportFileName(b.doc.title, '주석원고', 'md'));
      else downloadBlob(await jbcZip(b), exportFileName(b.doc.title, 'JBC', 'zip'));
      p.toast(`내보냄 — 본문 ${b.doc.scripture.length}절 · 주석 ${b.doc.annotations.length} · 연구 ${b.doc.research.length}편`);
      p.onClose();
    } catch (e) {
      p.toast(`내보내지 못했습니다: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const num = (n: number, set: (v: number) => void, label: string, max: number) => (
    <input type="number" min={1} max={max} value={n} aria-label={label} onChange={(e) => set(Math.max(1, Math.min(max, +e.target.value || 1)))} />
  );
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="jbc-dialog" role="dialog" aria-modal="true" aria-label="성경 주석 내보내기" data-testid="jbc-dialog">
        <div className="pdlg-title">
          <h2>성경 주석 내보내기</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={p.onClose}>
            <IconClose />
          </button>
        </div>
        <p className="sheet-note">Paper Atelier ‘원고로 책 만들기’ 에서 불러와 주석집으로 조판할 수 있는 JBC 패키지를 만듭니다. 원본 자료는 바뀌지 않고, 연구 내용은 요약 · 재작성 없이 그대로 옮깁니다.</p>
        <fieldset>
          <legend>① 성경</legend>
          <select aria-label="성경 권" value={book} onChange={(e) => { setBook(e.target.value); setC1(1); setC2(1); setNoteIds([]); }}>
            {p.index.books.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </fieldset>
        <fieldset>
          <legend>② 범위</legend>
          <div className="jbc-scopes">
            {SCOPES.map(([k, l]) => (
              <label key={k} className="radio"><input type="radio" name="jbc-scope" value={k} checked={kind === k} onChange={() => setKind(k)} /> {l}</label>
            ))}
          </div>
          {(kind === 'verse' || kind === 'chapter' || kind === 'range') && (
            <div className="jbc-range">
              {num(c1, setC1, '시작 장', chs.length)}장
              {kind !== 'chapter' && <>{num(v1, setV1, '시작 절', 176)}절</>}
              {kind === 'range' && (
                <>
                  <span>~</span>
                  {num(c2, setC2, '끝 장', chs.length)}장
                  <input type="number" min={1} value={v2} placeholder="끝" aria-label="끝 절" onChange={(e) => setV2(e.target.value ? Math.max(1, +e.target.value) : '')} />절
                </>
              )}
            </div>
          )}
          {kind === 'notes' && (
            <div className="jbc-notes">
              {bookNotes.length ? bookNotes.map((n) => (
                <label key={n.id} className="check">
                  <input type="checkbox" checked={noteIds.includes(n.id)} onChange={(e) => setNoteIds((x) => (e.target.checked ? [...x, n.id] : x.filter((y) => y !== n.id)))} /> {n.chapter}장 · {n.title || '제목 없는 연구 노트'}
                </label>
              )) : <p className="sheet-note">이 책에 연구 노트가 없습니다.</p>}
            </div>
          )}
        </fieldset>
        <fieldset>
          <legend>③ 포함 항목</legend>
          <div className="jbc-includes">
            {INCLUDE_LABEL.map(([k, l]) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={!!inc[k] && (!NEEDS_ORIG.has(k) || !!inc.originalText)}
                  disabled={(NEEDS_ORIG.has(k) && !inc.originalText) || ((k === 'originalText' || NEEDS_ORIG.has(k)) && !inc.scripture)}
                  onChange={(e) => setInc({ ...inc, [k]: e.target.checked })}
                />{' '}
                {l}
              </label>
            ))}
          </div>
          {inc.originalText && inc.scripture && (
            <p className="sheet-note" data-testid="jbc-orig-note">
              원어 본문은 앱 원어 자료(구약 OSHB · 신약 STEPBible TAGNT, CC BY 4.0)입니다. WORBS 전문 연구의 학술 기준 판본(BHS · NA28)과 다릅니다. 장절 대응이 확인되지 않은 절은 잇지 않고 보류로 표시하며, 사역은 넣지 않습니다. ZIP · JSON 에만 들어갑니다.
              {inc.readingAid && ' 한글 발음은 근사 표기(히브리어 교육용 · 헬라어 에라스무스식)이고, 규칙으로 정할 수 없는 낱말은 확인 대상으로 표시합니다. 하나님의 이름은 원문 YHWH 와 전통 독법을 따로 적습니다.'}
            </p>
          )}
        </fieldset>
        <fieldset>
          <legend>④ 형식</legend>
          <div className="jbc-scopes">
            <label className="radio"><input type="radio" name="jbc-fmt" checked={format === 'zip'} onChange={() => setFormat('zip')} /> 통합 ZIP 패키지 (권장)</label>
            <label className="radio"><input type="radio" name="jbc-fmt" checked={format === 'json'} onChange={() => setFormat('json')} /> JBC JSON</label>
            <label className="radio"><input type="radio" name="jbc-fmt" checked={format === 'md'} onChange={() => setFormat('md')} /> Markdown</label>
          </div>
        </fieldset>
        <details className="jbc-more">
          <summary>책 정보 (선택)</summary>
          <label>제목 <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="비우면 범위 이름으로" /></label>
          <label>저자 · 연구자 <input value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
        </details>
        <div className="btn-row">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run()} data-testid="jbc-run">{busy ? '만드는 중…' : '내보내기'}</button>
        </div>
      </div>
    </div>
  );
}
