import { useEffect, useLayoutEffect, useRef } from 'react';
import type { StudyNote } from '../types';
import { autosize, handleIndentKey } from '../lib/util';
import { IconClose } from './Icons';

const SUGGESTED = ['본문 관찰', '문학적 구조', '단락 구분', '연구 개요', '신학적 통찰', '개인 묵상'];

interface Props {
  label: string;
  notes: StudyNote[];
  overlay: boolean;
  onClose: () => void;
  onAdd: (title?: string) => StudyNote;
  onChange: (id: string, patch: Partial<Pick<StudyNote, 'title' | 'body'>>) => void;
  onDelete: (id: string) => void;
  focusId: string | null;
  onFocusHandled: () => void;
  setFocusId: (id: string) => void;
}

export function StudyPanel(p: Props) {
  const sorted = [...p.notes].sort((a, b) => a.order - b.order);
  const used = new Set(sorted.map((n) => n.title.trim()));
  const add = (title?: string) => p.setFocusId(p.onAdd(title).id);
  return (
    <aside className={`study ${p.overlay ? 'overlay' : ''}`} aria-label="연구 노트">
      <div className="study-head">
        <div>
          <div className="study-kicker">연구 노트</div>
          <div className="study-ref">{p.label}</div>
        </div>
        <button type="button" className="icon-btn" aria-label="연구 노트 닫기" onClick={p.onClose}>
          <IconClose />
        </button>
      </div>
      {sorted.length === 0 && (
        <p className="study-empty">
          이 장을 공부하며 관찰한 것, 구조와 단락, 개요, 통찰과 묵상을 자유롭게 적어 두세요. 제목은 원하는 대로 붙이면 됩니다.
        </p>
      )}
      {sorted.map((n) => (
        <StudyEntry key={n.id} note={n} autoFocus={n.id === p.focusId} onFocusHandled={p.onFocusHandled} onChange={p.onChange} onDelete={p.onDelete} />
      ))}
      <div className="study-add">
        <button type="button" className="link-btn" onClick={() => add()}>
          + 새 연구 노트
        </button>
        <div className="study-suggest" aria-label="제목 제안">
          {SUGGESTED.filter((t) => !used.has(t)).map((t) => (
            <button key={t} type="button" className="chip" onClick={() => add(t)}>
              {t}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}

function StudyEntry({
  note,
  autoFocus,
  onFocusHandled,
  onChange,
  onDelete,
}: {
  note: StudyNote;
  autoFocus: boolean;
  onFocusHandled: () => void;
  onChange: Props['onChange'];
  onDelete: Props['onDelete'];
}) {
  const title = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => autosize(body.current), [note.body]);
  useEffect(() => {
    const r = () => autosize(body.current);
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  // 새로 만든 노트로 한 번만 커서를 옮긴다 (제목이 있으면 본문으로)
  const hadTitle = useRef(!!note.title);
  useEffect(() => {
    if (!autoFocus) return;
    (hadTitle.current ? body.current : title.current)?.focus();
    onFocusHandled();
  }, [autoFocus, onFocusHandled]);
  return (
    <section
      className="study-entry"
      data-study={note.id}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        if (!note.title.trim() && !note.body.trim()) onDelete(note.id);
      }}
    >
      <input
        ref={title}
        className="study-title"
        value={note.title}
        placeholder="제목"
        aria-label="연구 노트 제목"
        onChange={(e) => onChange(note.id, { title: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            body.current?.focus();
          }
        }}
      />
      <textarea
        ref={body}
        className="study-body"
        rows={2}
        value={note.body}
        placeholder="내용을 적으세요. Tab 키로 들여쓰기를 할 수 있습니다."
        aria-label="연구 노트 내용"
        spellCheck={false}
        onChange={(e) => onChange(note.id, { body: e.target.value })}
        onKeyDown={handleIndentKey}
      />
      <button
        type="button"
        className="link-btn danger study-del"
        onClick={() => (!note.body.trim() || confirm(`‘${note.title || '제목 없음'}’ 연구 노트를 지울까요?`)) && onDelete(note.id)}
      >
        지우기
      </button>
    </section>
  );
}
