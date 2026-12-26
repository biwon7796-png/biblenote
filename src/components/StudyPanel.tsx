import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { StudyNote } from '../types';
import { IconClose } from './Icons';
import type { RichEditorHandle } from '../editor/RichEditor';
import { sanitizeRich } from '../editor/format';
import { bidiHtml } from '../lib/bidi';
import { Mixed } from './Mixed';
import '../editor/rich.css';

// 편집기(Tiptap)는 연구 노트를 열 때 따로 불러온다 → 첫 화면(성경 본문) 로딩에는 영향 없음
const editorModule = () => import('../editor/RichEditor');
const RichEditor = lazy(() => editorModule().then((m) => ({ default: m.RichEditor })));
const RichToolbar = lazy(() => editorModule().then((m) => ({ default: m.RichToolbar })));

const SUGGESTED = ['본문 관찰', '문학적 구조', '단락 구분', '연구 개요', '신학적 통찰', '개인 묵상'];

interface Props {
  label: string;
  notes: StudyNote[];
  overlay: boolean;
  onClose: () => void;
  onAdd: (title?: string) => StudyNote;
  onChange: (id: string, patch: Partial<Pick<StudyNote, 'title' | 'body' | 'rich'>>) => void;
  onDelete: (id: string) => void;
  focusId: string | null;
  onFocusHandled: () => void;
  setFocusId: (id: string) => void;
}

export function StudyPanel(p: Props) {
  const sorted = [...p.notes].sort((a, b) => a.order - b.order);
  const used = new Set(sorted.map((n) => n.title.trim()));
  const add = (title?: string) => p.setFocusId(p.onAdd(title).id);
  // 도구 모음이 다룰 편집기 = 마지막으로 초점을 받은 노트
  const [active, setActive] = useState<Editor | null>(null);
  const release = useCallback((ed: Editor) => setActive((cur) => (cur === ed ? null : cur)), []);
  return (
    <aside className={`study ${p.overlay ? 'overlay' : ''}`} aria-label="연구 노트">
      {/* 머리와 서식 도구 모음은 위에 고정, 노트만 아래에서 스크롤 */}
      <div className={`study-top ${sorted.length > 0 ? 'with-toolbar' : ''}`}>
        <div className="study-head">
          <div>
            <div className="study-kicker">연구 노트</div>
            <div className="study-ref">{p.label}</div>
          </div>
          <button type="button" className="icon-btn" aria-label="연구 노트 닫기" onClick={p.onClose}>
            <IconClose />
          </button>
        </div>
        {sorted.length > 0 && (
          <Suspense fallback={<div className="rt-toolbar rt-toolbar-loading" aria-hidden="true" />}>
            <RichToolbar editor={active} />
          </Suspense>
        )}
      </div>
      <div className="study-scroll">
        {sorted.length === 0 && (
          <p className="study-empty">
            이 장을 공부하며 관찰한 것, 구조와 단락, 개요, 통찰과 묵상을 자유롭게 적어 두세요. 제목은 원하는 대로 붙이면 됩니다.
          </p>
        )}
        {sorted.map((n) => (
          <StudyEntry
            key={n.id}
            note={n}
            autoFocus={n.id === p.focusId}
            onFocusHandled={p.onFocusHandled}
            onChange={p.onChange}
            onDelete={p.onDelete}
            onActivate={setActive}
            onRelease={release}
          />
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
  onActivate,
  onRelease,
}: {
  note: StudyNote;
  autoFocus: boolean;
  onFocusHandled: () => void;
  onChange: Props['onChange'];
  onDelete: Props['onDelete'];
  onActivate: (ed: Editor) => void;
  onRelease: (ed: Editor) => void;
}) {
  const title = useRef<HTMLInputElement>(null);
  const body = useRef<RichEditorHandle | null>(null);
  // 새로 만든 노트로 한 번만 커서를 옮긴다 (제목이 있으면 본문으로). 편집기가 늦게 열리면 열린 뒤에 옮긴다.
  const hadTitle = useRef(!!note.title);
  const [wantBody, setWantBody] = useState(false);
  useEffect(() => {
    if (!autoFocus) return;
    if (hadTitle.current) setWantBody(true);
    else title.current?.focus();
    onFocusHandled();
  }, [autoFocus, onFocusHandled]);
  const focusBody = useCallback(() => {
    if (body.current) body.current.focus();
    else setWantBody(true);
  }, []);
  const bodyRef = useCallback(
    (h: RichEditorHandle | null) => {
      body.current = h;
      if (h && wantBody) {
        h.focus();
        setWantBody(false);
      }
    },
    [wantBody],
  );
  return (
    <section
      className="study-entry"
      data-study={note.id}
      onBlur={(e) => {
        const to = e.relatedTarget as HTMLElement | null;
        if (e.currentTarget.contains(to)) return;
        // 도구 모음·색 고르기로 옮겨 간 것은 노트를 떠난 것이 아니다
        if (to?.closest('.rt-toolbar, .rt-pop')) return;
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
            focusBody();
          }
        }}
      />
      <Suspense fallback={<ReadOnlyBody note={note} />}>
        <RichEditor
          ref={bodyRef}
          rich={note.rich}
          body={note.body}
          placeholder="내용을 적으세요. 위 도구 모음으로 글꼴·크기·색·형광펜을 바꿀 수 있고, Tab 키로 들여쓰기를 합니다."
          onChange={(patch) => onChange(note.id, patch)}
          onActivate={onActivate}
          onRelease={onRelease}
        />
      </Suspense>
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

/** 편집기를 불러오는 아주 짧은 동안 보여 줄 읽기 전용 본문 (자리 흔들림 방지) */
function ReadOnlyBody({ note }: { note: StudyNote }) {
  if (note.rich) return <div className="study-body-fallback rt" dangerouslySetInnerHTML={{ __html: bidiHtml(sanitizeRich(note.rich)) }} />;
  return <div className="study-body-fallback"><Mixed text={note.body} /></div>;
}
