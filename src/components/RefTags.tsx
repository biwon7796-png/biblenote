/**
 * 설교 작업실 · 아이디어 노트가 함께 쓰는 작은 입력 부품.
 *  - RefPicker: 성경 주소(예: ‘요 3:16-18; 롬 5:8’)로 절 고르기
 *  - TagField : 태그 추가 · 고치기(이름 누르기) · 빼기 — 한글 조합 중 Enter 안전
 */
import { useRef, useState } from 'react';
import type { VerseRef } from '../types';
import { Popover } from './Popover';
import './reftags.css';

export type VerseHitLite = VerseRef & { text: string };

export function RefPicker(p: { title: string; use: string; hint: string; anchor: HTMLElement; resolve: (q: string) => Promise<VerseHitLite[]>; onPick: (hits: VerseHitLite[]) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setErr('');
    try {
      const hits = await p.resolve(q);
      if (!hits.length) setErr('찾지 못했습니다. ‘요 3:16-18’ · ‘롬 5:8’ · ‘시편 23편’ 처럼 책 이름과 장(·절)을 적어 주세요.');
      else (p.onPick(hits), p.onClose());
    } catch {
      setErr('본문을 불러오지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover anchor={p.anchor} onClose={p.onClose} className="sm-pick" align="start">
      <form className="sm-pick-form" onSubmit={(e) => (e.preventDefault(), void submit())} aria-label={p.title}>
        <b className="sm-pick-title">{p.title}</b>
        <div className="sm-pick-row">
          <input autoFocus value={q} onChange={(e) => (setQ(e.target.value), setErr(''))} placeholder="예: 요 3:16-18; 롬 5:8" aria-label="성경 주소" enterKeyHint="done" />
          <button type="submit" className="sm-pick-go" disabled={!q.trim() || busy}>
            {p.use}
          </button>
        </div>
        {err && (
          <p className="sm-pick-err" role="alert">
            {err}
          </p>
        )}
        {p.hint && <p className="sm-pick-hint">{p.hint}</p>}
      </form>
    </Popover>
  );
}

export function TagField(p: { tags: string[]; onChange: (tags: string[]) => void; label: string; className?: string }) {
  const [draft, setDraft] = useState('');
  /** 고치는 중인 태그 (누르면 입력칸으로 옮겨 고친다 — 저장하면 같은 자리에) */
  const [edit, setEdit] = useState<string | null>(null);
  /** 한글 조합 중 Enter: 조합이 끝난 뒤 추가 (일부 브라우저 · 휴대폰 자판은 조합 중 Enter 한 번만 보낸다) */
  const enter = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const add = (raw = draft) => {
    const t = raw.trim().replace(/^#+/, '').trim().slice(0, 40);
    if (edit !== null) {
      // 고치기: 같은 자리에서 바꾸고, 비우면 그 태그를 뺀다 (다른 태그와 같아지면 하나로)
      const next = p.tags.flatMap((x) => (x === edit ? (t ? [t] : []) : x === t ? [] : [x]));
      if (JSON.stringify(next) !== JSON.stringify(p.tags)) p.onChange(next);
      setEdit(null);
    } else if (t && !p.tags.includes(t)) p.onChange([...p.tags, t]);
    setDraft('');
  };
  return (
    <span className={`sm-tags ${p.className ?? ''}`}>
      {p.tags.map((t) => (
        <span key={t} className={`rx-tag chip-on ${edit === t ? 'editing' : ''}`}>
          <button
            type="button"
            className="sm-tag-name"
            aria-label={`태그 ${t} 고치기`}
            title="눌러서 고치기"
            onClick={() => {
              setEdit(t);
              setDraft(t);
              input.current?.focus();
            }}
          >
            #{t}
          </button>
          <button type="button" aria-label={`태그 ${t} 빼기`} onClick={() => (edit === t && (setEdit(null), setDraft('')), p.onChange(p.tags.filter((x) => x !== t)))}>
            ×
          </button>
        </span>
      ))}
      <input
        ref={input}
        className="rx-tag-input"
        value={draft}
        placeholder={edit !== null ? '태그 고치기' : '+ 태그'}
        aria-label={edit !== null ? `태그 ${edit} 고치기` : p.label}
        enterKeyHint="done"
        maxLength={40}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && edit !== null) return (e.stopPropagation(), setEdit(null), setDraft(''));
          if (e.key !== 'Enter') return;
          e.preventDefault();
          // 조합 중 Enter 는 조합을 끝내는 데 쓰이므로, 조합이 끝난 뒤 추가한다
          if (e.nativeEvent.isComposing || e.keyCode === 229) enter.current = true;
          else add(e.currentTarget.value);
        }}
        onCompositionEnd={(e) => {
          if (!enter.current) return;
          enter.current = false;
          add(e.currentTarget.value);
        }}
        onBlur={(e) => {
          // 추가 단추를 누르러 가는 중이면 단추가 처리한다
          if ((e.relatedTarget as HTMLElement | null)?.dataset?.tagAdd) return;
          if (draft.trim() || edit !== null) add(e.currentTarget.value);
        }}
      />
      {(draft.trim() || edit !== null) && (
        <button type="button" className="sm-tag-add" data-tag-add="1" onClick={() => add()}>
          {edit !== null ? '저장' : '추가'}
        </button>
      )}
    </span>
  );
}
