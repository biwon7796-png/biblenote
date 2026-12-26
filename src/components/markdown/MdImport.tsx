/**
 * Markdown 가져오기 창 — 파일 · ZIP(Notion · Obsidian 내보내기) · 붙여넣은 글(AI 답변 포함).
 * 미리보기 → 제목 · 원문 고치기 → 고른 것만 새 자료로 저장. 기존 자료를 덮어쓰지 않는다 (같은 것이 있으면 알리고 기본으로 빼 둔다).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { draftOf, previewHtml, readMarkdownFiles, type MdDraft } from '../../lib/mdImport';
import { fmList, fmOne, parseMarkdownDoc } from '../../lib/markdown';
import { bidiHtml } from '../../lib/bidi';
import '../../editor/rich.css';
import './markdown.css';

export type MdTarget = 'idea' | 'study' | 'library';
export const TARGET_LABEL: Record<MdTarget, string> = { idea: '아이디어 노트', study: '연구 노트', library: '연구 서재' };
export type PasteKind = 'plain' | 'ai' | 'notion';
export interface MdSaveOpts {
  kind: PasteKind;
  aiName: string;
}

export interface MdImportProps {
  targets: MdTarget[];
  initial: MdTarget;
  /** 연구 노트: 성경 본문 정보가 없는 글을 둘 장 (예: 창세기 22장) */
  studyHome?: string;
  duplicate: (target: MdTarget, d: MdDraft) => string | null;
  save: (target: MdTarget, drafts: MdDraft[], opts: MdSaveOpts) => Promise<{ saved: number; notes: string[] }>;
  onClose: () => void;
  toast: (t: string) => void;
}

export function MdImportDialog(p: MdImportProps) {
  const [target, setTarget] = useState<MdTarget>(p.initial);
  const [drafts, setDrafts] = useState<MdDraft[]>([]);
  const [cur, setCur] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [kind, setKind] = useState<PasteKind>('plain');
  const [aiName, setAiName] = useState('');
  const [skipped, setSkipped] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && p.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p, busy]);

  // 같은 자료가 이미 있으면 기본으로 빼 둔다 (대상이 바뀌면 다시 판정)
  const dup = p.duplicate;
  const dupOf = useMemo(() => new Map(drafts.map((d) => [d.key, dup(target, d)])), [drafts, target, dup]);
  const add = (xs: MdDraft[]) => {
    if (!xs.length) return;
    setDrafts((ds) => [...ds, ...xs.map((d) => ({ ...d, include: !p.duplicate(target, d) }))]);
    setCur((c) => c ?? xs[0].key);
    setResult(null);
  };
  const onFiles = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setBusy(true);
    try {
      const r = await readMarkdownFiles([...fs]);
      setSkipped((s) => [...s, ...r.skipped]);
      add(r.drafts);
      if (!r.drafts.length) p.toast('가져올 Markdown 을 찾지 못했습니다');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const onPaste = () => {
    const t = paste.trim();
    if (!t) return;
    add([draftOf(t, '', kind === 'ai' ? ['AI 답변 — 검증되지 않은 참고 자료로 저장합니다 (승인 표시 없음)'] : [])]);
    setPaste('');
  };
  const setDraft = (key: string, patch: Partial<MdDraft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const sel = drafts.find((d) => d.key === cur) ?? null;
  const chosen = drafts.filter((d) => d.include);

  const doSave = async () => {
    if (!chosen.length) return;
    setBusy(true);
    try {
      const r = await p.save(target, chosen.map((d) => ({ ...d, doc: { ...d.doc, title: (d.title ?? d.doc.title).trim() || d.doc.title } })), { kind, aiName: aiName.trim() });
      setResult([`${TARGET_LABEL[target]}에 ${r.saved}개를 새로 저장했습니다 — 기존 자료는 바뀌지 않았습니다`, ...r.notes]);
      p.toast(`${TARGET_LABEL[target]}에 ${r.saved}개 가져옴`);
      setDrafts((ds) => ds.filter((d) => !d.include));
      setCur(null);
    } catch (e) {
      setResult([`저장하지 못했습니다: ${(e as Error).message}`]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop md-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && p.onClose()}>
      <div className="md-dialog md-import" role="dialog" aria-modal="true" aria-label="Markdown 가져오기">
        <div className="md-head">
          <h2>Markdown 가져오기</h2>
          <button type="button" className="icon-btn" aria-label="가져오기 닫기" onClick={p.onClose} disabled={busy}>
            ✕
          </button>
        </div>
        <div className="md-import-body">
          <section className="md-in" aria-label="가져올 글">
            <div className="md-file-row">
              <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
                파일 고르기
              </button>
              <span className="sheet-muted">.md · .markdown · .txt · Notion/Obsidian 내보내기 .zip (여러 개 가능)</span>
              <input ref={fileRef} type="file" hidden multiple accept=".md,.markdown,.mdown,.txt,.zip,text/markdown,text/plain,application/zip" aria-label="Markdown 파일" onChange={(e) => void onFiles(e.target.files)} />
            </div>
            <label className="md-field">
              <span>또는 붙여넣기 — ChatGPT · Claude 같은 AI 답변, 다른 앱에서 복사한 Markdown</span>
              <textarea value={paste} rows={5} aria-label="붙여넣을 Markdown" placeholder={'# 제목\n\n본문 …'} onChange={(e) => setPaste(e.target.value)} />
            </label>
            <div className="md-paste-row">
              <select value={kind} aria-label="붙여넣은 글의 출처" onChange={(e) => setKind(e.target.value as PasteKind)}>
                <option value="plain">직접 쓴 글 · 기타</option>
                <option value="ai">AI 답변</option>
                <option value="notion">Notion · Obsidian</option>
              </select>
              {kind === 'ai' && <input value={aiName} aria-label="AI 서비스 이름" placeholder="예: ChatGPT, Claude" maxLength={60} onChange={(e) => setAiName(e.target.value)} />}
              <button type="button" className="btn" disabled={!paste.trim()} onClick={onPaste}>
                미리보기에 넣기
              </button>
            </div>
            {skipped.length > 0 && (
              <details className="md-skipped">
                <summary>가져오지 않은 항목 {skipped.length}개</summary>
                <ul>
                  {skipped.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </details>
            )}
            <ul className="md-drafts" aria-label="가져올 자료">
              {drafts.map((d) => {
                const dup = dupOf.get(d.key);
                const tags = fmList(d.doc.meta.tags);
                const refs = fmList(d.doc.meta.scripture);
                return (
                  <li key={d.key} className={`md-draft ${d.key === cur ? 'on' : ''}`} data-draft={d.doc.title}>
                    <input type="checkbox" checked={d.include} aria-label={`${d.title ?? d.doc.title} 가져오기`} onChange={(e) => setDraft(d.key, { include: e.target.checked })} />
                    <button type="button" className="md-draft-main" onClick={() => (setCur(d.key), setEditing(false))}>
                      <b>{(d.title ?? d.doc.title) || '제목 없음'}</b>
                      <span className="sheet-muted">{[d.file || '붙여넣기', fmOne(d.doc.meta.type), refs.join('; '), tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join(' · ')}</span>
                      {dup && <span className="md-dup">{dup}</span>}
                    </button>
                  </li>
                );
              })}
              {!drafts.length && <li className="md-empty">가져올 글을 고르거나 붙여 넣으면 여기에서 미리 봅니다.</li>}
            </ul>
          </section>
          <section className="md-pv" aria-label="미리보기">
            {sel ? (
              <DraftPreview key={sel.key} d={sel} editing={editing} setEditing={setEditing} onChange={(patch) => setDraft(sel.key, patch)} target={target} studyHome={p.studyHome} />
            ) : (
              <p className="md-empty">왼쪽에서 자료를 고르면 저장될 모습을 미리 봅니다.</p>
            )}
          </section>
        </div>
        {result && (
          <div className="md-result" role="status">
            {result.map((r, i) => (
              <p key={i}>{r}</p>
            ))}
          </div>
        )}
        <div className="md-foot">
          <label className="md-target">
            <span>저장할 곳</span>
            <select value={target} aria-label="저장할 곳" onChange={(e) => setTarget(e.target.value as MdTarget)}>
              {p.targets.map((t) => (
                <option key={t} value={t}>
                  {TARGET_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <span className="sheet-muted md-target-note">
            {target === 'idea' ? '성경 본문 연결 없이도 저장됩니다.' : target === 'study' ? `머리 정보에 성경 본문이 없으면 ${p.studyHome ?? '지금 장'}에 둡니다.` : '서재의 텍스트 자료로 저장합니다 (서식은 글자로).'} 새 자료로만 저장하며 기존 자료를 덮어쓰지 않습니다.
          </span>
          <button type="button" className="btn primary" disabled={!chosen.length || busy} onClick={() => void doSave()}>
            {busy ? '저장 중…' : `${chosen.length}개 가져오기`}
          </button>
        </div>
      </div>
    </div>
  );
}

function DraftPreview(p: { d: MdDraft; editing: boolean; setEditing: (v: boolean) => void; onChange: (patch: Partial<MdDraft>) => void; target: MdTarget; studyHome?: string }) {
  const { d } = p;
  const [pv, setPv] = useState<{ html: string; notes: string[] } | null>(null);
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => void previewHtml(d.doc.body).then((r) => live && setPv(r)), 150);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [d.doc.body]);
  const m = d.doc.meta;
  const rows: [string, string | undefined][] = [
    ['자료 유형', fmOne(m.type)],
    ['관련 본문', fmList(m.scripture).join('; ') || (p.target === 'study' ? `(없음 → ${p.studyHome ?? '지금 장'})` : undefined)],
    ['태그', fmList(m.tags).map((t) => `#${t}`).join(' ')],
    ['출처', fmOne(m.source) ?? fmOne(m.citation)],
    ['저자 · AI', fmOne(m.author)],
    ['날짜', fmOne(m.date)],
    ['링크', fmList(m.links).join(' · ')],
  ];
  const notes = [...d.notes, ...(pv?.notes ?? [])];
  if (d.doc.origin) notes.push(`BibleNote 에서 내보낸 자료입니다 (${d.doc.origin.kind}) — 새 자료로 저장합니다`);
  return (
    <div className="md-pv-inner">
      <label className="md-field">
        <span>제목</span>
        <input value={d.title ?? d.doc.title} aria-label="가져올 제목" maxLength={300} onChange={(e) => p.onChange({ title: e.target.value })} />
      </label>
      <dl className="md-meta">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      {notes.length > 0 && (
        <ul className="md-notes" aria-label="가져오기 안내">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      <div className="md-pv-tools">
        <button type="button" className="link-btn" aria-pressed={p.editing} onClick={() => p.setEditing(!p.editing)}>
          {p.editing ? '미리보기로' : '원문 고치기'}
        </button>
      </div>
      {p.editing ? (
        <textarea className="md-src" aria-label="가져올 Markdown 원문" value={d.text} onChange={(e) => p.onChange({ text: e.target.value, doc: parseMarkdownDoc(e.target.value, d.file) })} />
      ) : (
        <div className="md-render rt" aria-label="가져올 내용 미리보기" dangerouslySetInnerHTML={{ __html: bidiHtml(pv?.html ?? '') }} />
      )}
    </div>
  );
}
