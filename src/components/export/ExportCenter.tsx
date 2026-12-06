/**
 * Binder 3단계 — 통합 내보내기 · 출력: 범위(전체 · 성경책 · 장 · 태그 · 기간)와 자료 유형을 고르고,
 * 목록에서 뺄 자료를 해제한 뒤 ‘다음’ → 기존 내보내기 창(Markdown · Word · 인쇄/PDF)으로 넘긴다.
 * 이 창은 읽기만 한다 — 자료를 고치거나 지우지 않는다.
 */
import { useEffect, useMemo, useState } from 'react';
import type { StudyNote, TranslationIndex } from '../../types';
import type { LibraryStore } from '../../library/useLibrary';
import type { Sermon } from '../../sermon/model';
import { collect, inScope, KIND_LABEL, KIND_ORDER, scopeTitle, type BinderItem, type ItemKind, type Scope } from './binder';
import { PART_SIZE } from '../markdown/MdExport';
import '../markdown/markdown.css';
import './export.css';

const LIST_MAX = 400;

export function ExportCenter(p: {
  index: TranslationIndex | null;
  translationId: string;
  study: StudyNote[];
  lib: LibraryStore;
  sermons: Sermon[];
  chLabel: (book: string, chapter: number) => string;
  onClose: () => void;
  onNext: (items: BinderItem[], title: string) => void;
}) {
  const books = p.index?.books ?? [];
  const [all, setAll] = useState<BinderItem[] | null>(null);
  const [restricted, setRestricted] = useState(0);
  const [err, setErr] = useState('');
  const [scopeKind, setScopeKind] = useState<Scope['kind']>('all');
  const [book, setBook] = useState(books[0]?.id ?? 'GEN');
  const [chapter, setChapter] = useState(1);
  const [tag, setTag] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kinds, setKinds] = useState<Set<ItemKind>>(() => new Set(KIND_ORDER));
  const [off, setOff] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [{ getAll }, { getAllIdeaHeads }, { getAllLinks }] = await Promise.all([import('../../data/db'), import('../../ideas/store'), import('../../lib/passageLinks')]);
        const [rec, ideas, links] = await Promise.all([getAll(), getAllIdeaHeads(), getAllLinks()]);
        const r = collect({
          books,
          translationId: p.translationId,
          underlines: rec.underlines,
          notes: rec.notes,
          study: p.study.length ? p.study : rec.studyNotes,
          ideas,
          resources: p.lib.all ?? [],
          links,
          sermons: p.sermons.length ? p.sermons : rec.sermons,
          chLabel: p.chLabel,
          isOutline: (x) => !!x.origin,
        });
        if (!live) return;
        setAll(r.items);
        setRestricted(r.restricted);
      } catch (e) {
        if (live) setErr((e as Error).message);
      }
    })();
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p]);

  const scope: Scope = scopeKind === 'book' ? { kind: 'book', book } : scopeKind === 'chapter' ? { kind: 'chapter', book, chapter } : scopeKind === 'tag' ? { kind: 'tag', tag } : scopeKind === 'period' ? { kind: 'period', from, to } : { kind: 'all' };
  const inRange = useMemo(() => (all ?? []).filter((x) => inScope(x, scope)), [all, JSON.stringify(scope)]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => {
    const c = new Map<ItemKind, number>();
    for (const x of inRange) c.set(x.kind, (c.get(x.kind) ?? 0) + 1);
    return c;
  }, [inRange]);
  const chosen = inRange.filter((x) => kinds.has(x.kind) && !off.has(`${x.kind}/${x.id}`));
  const shown = inRange.filter((x) => kinds.has(x.kind));
  const allTags = useMemo(() => [...new Set((all ?? []).flatMap((x) => x.tags))].sort((a, b) => a.localeCompare(b, 'ko')).slice(0, 500), [all]);
  const bk = books.find((b) => b.id === book);
  const title = scopeTitle(scope, p.chLabel, (id) => books.find((b) => b.id === id)?.name ?? id);
  const toggle = (x: BinderItem) =>
    setOff((s) => {
      const n = new Set(s);
      const k = `${x.kind}/${x.id}`;
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <div className="modal-backdrop md-backdrop" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="md-dialog xc" role="dialog" aria-modal="true" aria-label="통합 내보내기">
        <div className="md-head">
          <h2>통합 내보내기 · 출력</h2>
          <button type="button" className="icon-btn" aria-label="통합 내보내기 닫기" onClick={p.onClose}>
            ✕
          </button>
        </div>
        <p className="md-what">필기 · 연구 노트 · 아이디어 · 서재 · 장 개요 · 관련 본문 연결 · 설교를 범위로 골라 Markdown · Word · 인쇄/PDF 로 냅니다. 원본은 바뀌지 않습니다.</p>
        <div className="md-opts">
          <fieldset>
            <legend>범위</legend>
            <div className="xc-scope" role="radiogroup" aria-label="내보낼 범위">
              {(
                [
                  ['all', '전체 자료'],
                  ['book', '성경책'],
                  ['chapter', '장'],
                  ['tag', '태그 · 주제'],
                  ['period', '기간'],
                ] as const
              ).map(([k, l]) => (
                <label key={k}>
                  <input type="radio" name="xc-scope" checked={scopeKind === k} onChange={() => (setScopeKind(k), setOff(new Set()))} /> {l}
                </label>
              ))}
            </div>
            {(scopeKind === 'book' || scopeKind === 'chapter') && (
              <div className="xc-row">
                <select aria-label="성경책" value={book} onChange={(e) => (setBook(e.target.value), setChapter(1))}>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {scopeKind === 'chapter' && (
                  <select aria-label="장" value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>
                    {(bk?.chapters ?? [1]).map((c) => (
                      <option key={c} value={c}>
                        {c}
                        {book === 'PSA' ? '편' : '장'}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            {scopeKind === 'tag' && (
              <div className="xc-row">
                <input aria-label="태그 · 주제" list="xc-tags" placeholder="태그 이름" value={tag} onChange={(e) => setTag(e.target.value)} />
                <datalist id="xc-tags">
                  {allTags.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
            )}
            {scopeKind === 'period' && (
              <div className="xc-row">
                <input type="date" aria-label="시작 날짜" value={from} onChange={(e) => setFrom(e.target.value)} />
                <span>~</span>
                <input type="date" aria-label="끝 날짜" value={to} onChange={(e) => setTo(e.target.value)} />
                <span className="sheet-muted">작성 · 수정 · 연구(설교) 날짜 기준</span>
              </div>
            )}
          </fieldset>
          <fieldset>
            <legend>자료 유형</legend>
            <div className="xc-types">
              {KIND_ORDER.map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={kinds.has(k)}
                    onChange={(e) =>
                      setKinds((s) => {
                        const n = new Set(s);
                        if (e.target.checked) n.add(k);
                        else n.delete(k);
                        return n;
                      })
                    }
                  />{' '}
                  {KIND_LABEL[k]} <span className="xc-n">{counts.get(k) ?? 0}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {err && (
          <p className="md-err" role="alert">
            자료를 읽지 못했습니다: {err}
          </p>
        )}
        {!all ? (
          <p className="sheet-muted" role="status">
            자료를 읽는 중…
          </p>
        ) : (
          <>
            <p className="xc-sum" role="status">
              <b>{chosen.length}개</b> 내보내기 · {title}
              {restricted > 0 && <span className="sheet-muted"> · 이용 제한 서재 자료 {restricted}개는 제외</span>}
            </p>
            {chosen.length > PART_SIZE.docx && <p className="xc-warn">자료가 많아 Word 는 {PART_SIZE.docx}개, 인쇄는 {PART_SIZE.print}개, Markdown 은 {PART_SIZE.md}개씩 여러 부로 나눠 만듭니다 (기기 메모리 보호).</p>}
            <div className="xc-list" role="group" aria-label="내보낼 자료 목록">
              {shown.slice(0, LIST_MAX).map((x) => (
                <label key={`${x.kind}/${x.id}`}>
                  <input type="checkbox" checked={!off.has(`${x.kind}/${x.id}`)} onChange={() => toggle(x)} />
                  <span className="xc-kind">{KIND_LABEL[x.kind].split(' ')[0]}</span>
                  <span>{x.title}</span>
                </label>
              ))}
              {shown.length > LIST_MAX && <p className="sheet-muted" style={{ padding: '4px 10px', margin: 0 }}>… 외 {shown.length - LIST_MAX}개 (모두 포함됨)</p>}
              {!shown.length && <p className="sheet-muted" style={{ padding: '4px 10px', margin: 0 }}>이 범위에 자료가 없습니다.</p>}
            </div>
          </>
        )}
        <p className="sheet-note md-note">문서 내보내기는 읽고 고쳐 쓰기 위한 것입니다. 모든 자료를 그대로 되살리는 복원은 설정의 <b>JSON 백업</b>을 쓰세요.</p>
        <div className="btn-row md-actions">
          <button type="button" className="btn primary" disabled={!chosen.length} onClick={() => p.onNext(chosen, title)}>
            다음: 형식 고르기 ({chosen.length}개)
          </button>
          <button type="button" className="btn" onClick={p.onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
