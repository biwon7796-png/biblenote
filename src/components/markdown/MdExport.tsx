/**
 * Markdown 내보내기 창 — 자료 화면마다 같은 창을 쓴다 (개별 · 선택한 여러 자료).
 * 원본 자료는 읽기만 한다. 내려받기 · 클립보드 복사 모두 이 기기 안에서만 만든다 (네트워크 없음).
 */
import { useEffect, useRef, useState } from 'react';
import { bundle, combinedText, docText, type Bundle, type ImageMode, type MdDocOut } from '../../lib/mdExport';
import { downloadBlob } from '../../lib/markdown';
import './markdown.css';

export interface MdExportSpec {
  /** 창 제목에 보일 이름 (예: ‘아이디어 노트 3개’) */
  title: string;
  /** 파일 이름 바탕 (ASCII): idea · study · library · outline · links · sermon */
  kind: string;
  count: number;
  build: (env: { images: ImageMode; headingShift?: number }) => Promise<MdDocOut[]>;
}

const PREVIEW = 12000;
const shortData = (t: string) => t.replace(/\(data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{40,}\)/g, '(data:image… 그림이 파일 안에 들어 있음)');
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function MdExportDialog(p: { spec: MdExportSpec; onClose: () => void; toast: (t: string) => void }) {
  const { spec } = p;
  const [combine, setCombine] = useState(false);
  const [images, setImages] = useState<ImageMode>('inline');
  const [out, setOut] = useState<Bundle | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);
  useEffect(() => {
    setBusy(true);
    setErr('');
    const t0 = performance.now();
    void spec
      .build({ images, headingShift: combine && spec.count > 1 ? 1 : 0 })
      .then((docs) => {
        if (!live.current) return;
        const b = bundle(docs, { combine, kind: spec.kind, title: spec.title });
        setOut(b);
        document.documentElement.dataset.mdExportMs = String(Math.round(performance.now() - t0));
      })
      .catch((e) => live.current && setErr((e as Error).message))
      .finally(() => live.current && setBusy(false));
  }, [spec, combine, images]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p]);

  const copy = async () => {
    // 복사는 그림 데이터 없이 (붙여넣을 AI 대화창 · 문서가 무거워지지 않게) — 그림은 설명 글로
    const docs = await spec.build({ images: 'none', headingShift: spec.count > 1 ? 1 : 0 });
    const text = docs.length === 1 ? docText(docs[0]) : combinedText(docs, spec.title);
    try {
      await navigator.clipboard.writeText(text);
      p.toast(`Markdown 을 복사했습니다 (${docs.length}개${docs.some((d) => d.files.length) ? ' · 그림은 설명 글로' : ''})`);
    } catch {
      p.toast('클립보드에 쓰지 못했습니다 — 내려받기를 쓰세요');
    }
  };
  const save = () => {
    if (!out) return;
    downloadBlob(out.blob, out.filename);
    p.toast(`내보냈습니다 — ${out.filename}`);
  };

  return (
    <div className="modal-backdrop md-backdrop" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="md-dialog" role="dialog" aria-modal="true" aria-label="Markdown 내보내기">
        <div className="md-head">
          <h2>Markdown 내보내기</h2>
          <button type="button" className="icon-btn" aria-label="내보내기 닫기" onClick={p.onClose}>
            ✕
          </button>
        </div>
        <p className="md-what">
          <b>{spec.title}</b> · {spec.count}개
        </p>
        <div className="md-opts">
          {spec.count > 1 && (
            <fieldset>
              <legend>파일</legend>
              <label>
                <input type="radio" name="md-combine" checked={!combine} onChange={() => setCombine(false)} /> 자료마다 .md 파일 (ZIP 묶음)
              </label>
              <label>
                <input type="radio" name="md-combine" checked={combine} onChange={() => setCombine(true)} /> 한 파일로 합치기 (AI 에 한 번에 주기 좋음)
              </label>
            </fieldset>
          )}
          <fieldset>
            <legend>그림</legend>
            <label>
              <input type="radio" name="md-img" checked={images === 'inline'} onChange={() => setImages('inline')} /> 파일 안에 넣기 (한 파일로 어디서나 보임)
            </label>
            <label>
              <input type="radio" name="md-img" checked={images === 'files'} onChange={() => setImages('files')} /> 그림 파일 따로 (ZIP 의 images 폴더 · Obsidian · Notion 가져오기에 알맞음)
            </label>
            <label>
              <input type="radio" name="md-img" checked={images === 'none'} onChange={() => setImages('none')} /> 그림 빼기 (설명 글만)
            </label>
          </fieldset>
        </div>
        {err && (
          <p className="md-err" role="alert">
            만들지 못했습니다: {err}
          </p>
        )}
        {out && out.lost.length > 0 && (
          <div className="md-lost" role="note" aria-label="Markdown 으로 옮기지 못하는 서식">
            <b>Markdown 으로 표현할 수 없어 글자만 남는 서식</b>
            <ul>
              {out.lost.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        )}
        <label className="md-preview-label" htmlFor="md-preview">
          미리보기 {out && <span className="sheet-muted">· {out.filename} · {kb(out.blob.size)}</span>}
        </label>
        <textarea id="md-preview" className="md-preview" readOnly aria-label="내보낼 Markdown 미리보기" aria-busy={busy} value={out ? shortData(out.preview).slice(0, PREVIEW) + (out.preview.length > PREVIEW ? '\n\n… (미리보기는 앞부분만)' : '') : busy ? '만드는 중…' : ''} />
        <p className="sheet-note md-note">
          Markdown 은 자료를 다른 도구로 옮기고 다시 쓰기 위한 열린 형식입니다. 이 기기의 원본은 바뀌지 않습니다. 모든 자료를 그대로 되살리는 복원은 설정의 <b>JSON 백업</b>을 쓰세요.
        </p>
        <div className="btn-row md-actions">
          <button type="button" className="btn primary" disabled={!out || busy} onClick={save}>
            내려받기 ({out?.filename.endsWith('.zip') ? 'ZIP' : '.md'})
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void copy()}>
            Markdown 복사
          </button>
          <button type="button" className="btn" onClick={p.onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
