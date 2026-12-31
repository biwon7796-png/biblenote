import { useEffect, useRef, useState } from 'react';
import type { Settings, TranslationIndex } from '../types';
import { downloadBackup, restoreBackup } from '../data/backup';
import { getAll } from '../data/db';
import { imageStats } from '../editor/images';
import { IconClose } from './Icons';
import { SyncSection } from './SyncSection';
import type { SyncApi } from '../sync/useSync';
import type { Shortcuts } from '../keys/engine';
import { THEMES, deviceTheme } from '../theme';
import { STUDIO_URL } from '../lib/studio';
import { HEADING_MODES, LITMAP_ATTRIBUTION, LITMAP_SUPPORT, headingMode } from '../litmap/headings';
import { EDITORIAL_DESIGNS, type EditorialDesign } from '../editorial/design';

interface Props {
  /** 좁은 화면(머리 막대에 ? 단추가 없을 때): 사용 안내 메뉴 열기 */
  onHelp?: () => void;
  /** Jude Studio 홈으로 (대기 중인 저장을 마친 뒤 이동) */
  onStudio: () => void;
  settings: Settings;
  update: (p: Partial<Settings>, immediate?: boolean) => void;
  index: TranslationIndex | null;
  persisted: boolean;
  onClose: () => void;
  onRestored: () => void;
  toast: (msg: string) => void;
  sync?: SyncApi;
  /** 통합 내보내기 · 출력 (Markdown · Word · 인쇄/PDF) */
  onExportAll?: () => void;
  /** 성경 주석 내보내기 (JBC → Paper Atelier) */
  onExportJbc?: () => void;
  shortcuts?: Shortcuts | null;
}

export function SettingsPanel({ settings, update, index, persisted, onClose, onRestored, toast, onHelp, onStudio, sync, onExportAll, onExportJbc, shortcuts }: Props) {
  const keysHost = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (keysHost.current && shortcuts) shortcuts.renderSettings(keysHost.current);
  }, [shortcuts]);
  const [withFiles, setWithFiles] = useState(false);
  const [withImages, setWithImages] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const [counts, setCounts] = useState<{ u: number; n: number; s: number; img: number; imgBytes: number } | null>(null);
  const refreshCounts = () =>
    void Promise.all([getAll(), imageStats().catch(() => ({ count: 0, bytes: 0 }))]).then(([d, im]) => setCounts({ u: d.underlines.length, n: d.notes.length, s: d.studyNotes.length, img: im.count, imgBytes: im.bytes }));
  useEffect(() => {
    refreshCounts();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);

  return (
    <div className="modal-backdrop light" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="설정">
        <div className="sheet-head">
          <h2>설정</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <IconClose />
          </button>
        </div>

        <section className="sheet-sec set-studio">
          <a
            className="btn"
            href={STUDIO_URL}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              onStudio();
            }}
          >
            Jude Studio 홈
          </a>
        </section>

        {onHelp && (
          <section className="sheet-sec set-help">
            <button type="button" className="btn" onClick={onHelp}>
              ? 사용 안내 · 도움말
            </button>
          </section>
        )}
        <section className="sheet-sec">
          <h3>읽기</h3>
          {(['read', 'study'] as const).map((profile) => (
            <label className="editorial-setting" key={profile}>
              <span>{profile === 'read' ? '성경 읽기 디자인' : '주석 디자인'}</span>
              <select value={settings.editorialDesign?.[profile] ?? 'PA-BS-18'} onChange={(e) => update({ editorialDesign: { read: settings.editorialDesign?.read ?? 'PA-BS-18', study: settings.editorialDesign?.study ?? 'PA-BS-18', [profile]: e.target.value as EditorialDesign } })}>
                {EDITORIAL_DESIGNS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
          ))}
          <label className="slider">
            <span>본문 크기</span>
            <input type="range" min={16} max={28} step={1} value={settings.fontSize} onChange={(e) => update({ fontSize: +e.target.value })} />
            <output>{settings.fontSize}px</output>
          </label>
          <label className="slider">
            <span>줄 간격</span>
            <input type="range" min={1.5} max={2.4} step={0.05} value={settings.lineHeight} onChange={(e) => update({ lineHeight: +e.target.value })} />
            <output>{settings.lineHeight.toFixed(2)}</output>
          </label>
          <p className="sheet-note">필기 글씨는 본문보다 한 단계 반 작게 ({Math.round(settings.fontSize * (15 / 21))}px) 맞춰집니다.</p>
          {settings.collapsedVerses.length > 0 && (
            <button type="button" className="link-btn" onClick={() => update({ collapsedVerses: [] })}>
              접어 둔 필기 모두 펼치기
            </button>
          )}
        </section>

        <section className="sheet-sec" aria-label="표시">
          <h3>표시</h3>
          <ThemePicker value={deviceTheme(settings.theme)} onPick={(theme) => update({ theme }, true)} />
          {(
            [
              ['underline', '개인 밑줄'],
              ['highlight', '개인 형광펜'],
              ['notes', '필기(메모)'],
              ['studyNumbers', '연구 번호'],
              ['brackets', '연구 연결 막대·브래킷'],
              ['xrefs', '관주 표시 (구절 끝 작은 숫자)'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" checked={settings.display[k] !== false} onChange={(e) => update({ display: { ...settings.display, [k]: e.target.checked } })} />
              {label}
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={settings.pureReading} onChange={(e) => update({ pureReading: e.target.checked, ...(e.target.checked ? { viewMode: 'read' as const } : {}) })} />
            순수 읽기 (성경 읽기 모드에서 모든 표시 숨김)
          </label>
          <p className="sheet-note sheet-muted">화면에서만 숨깁니다. 밑줄·필기·연구 노트는 그대로 저장되어 있습니다.</p>
        </section>

        <section className="sheet-sec lit-set" aria-label="문학 구조 제목">
          <h3>문학 구조 제목</h3>
          <div className="lit-modes" role="radiogroup" aria-label="본문 제목 표시">
            {HEADING_MODES.map((m) => (
              <label key={m.id} className="check">
                <input
                  type="radio"
                  name="lit-heading-mode"
                  value={m.id}
                  checked={headingMode(settings.literaryHeadings) === m.id}
                  onChange={() => update({ literaryHeadings: m.id }, true)}
                />
                {m.label}
                {m.id === 'both' && <span className="sheet-muted"> (기본)</span>}
              </label>
            ))}
          </div>
          <p className="sheet-note sheet-muted">대제목은 큰 문학 구획, 소제목은 세부 문학 단락의 시작 절 위에 붙습니다. 여러 장에 걸친 단위는 시작 절에만 제목이 있습니다. 성경 본문은 바뀌지 않습니다.</p>
          <p className="sheet-note lit-credit" data-testid="litmap-credit">
            {LITMAP_ATTRIBUTION}
            <br />
            <span className="sheet-muted">{LITMAP_SUPPORT}</span>
          </p>
        </section>

        {sync?.configured && <SyncSection sync={sync} toast={toast} />}

        <section className="sheet-sec">
          <h3>백업과 복원</h3>
          {counts && (
            <p className="sheet-note">
              저장된 자료 — 밑줄 {counts.u} · 필기 {counts.n} · 연구 노트 {counts.s}
              {counts.img > 0 && ` · 노트 그림 ${counts.img} (${counts.imgBytes >= 1048576 ? `${(counts.imgBytes / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(counts.imgBytes / 1024))}KB`})`}
              <br />
              {persisted ? '이 기기에 영구 저장 중입니다.' : '브라우저 저장소에 보관 중입니다. 정기적으로 백업해 두세요.'}
            </p>
          )}
          <div className="btn-row">
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const c = await downloadBackup(withFiles, withImages);
                toast(`백업 파일을 저장했습니다 (필기 ${c.notes}개, 밑줄 ${c.underlines}개${c.images ? `, 노트 그림 ${c.images}개` : ''}${c.library ? `, 서재 자료 ${c.library}개${withFiles ? ` · 원본 ${c.libraryFiles}개 포함` : ' · 원본 파일 제외'}` : ''})`);
              }}
            >
              JSON 백업 내려받기
            </button>
            <button type="button" className="btn" onClick={() => file.current?.click()}>
              백업에서 복원
            </button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              hidden
              data-testid="restore-input"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const r = await restoreBackup(f);
                  toast(`복원했습니다 — 새로 ${r.added}개, 갱신 ${r.updated}개, 유지 ${r.kept}개${r.images ? ` · 그림 ${r.images}개` : ''}${r.needRelink ? ` · 원본 파일이 없는 서재 자료 ${r.needRelink}개는 연구 서재에서 원본을 다시 연결하세요` : ''}`);
                  refreshCounts();
                  onRestored();
                } catch (err) {
                  toast((err as Error).message);
                }
              }}
            />
          </div>
          <label className="check sheet-check">
            <input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} /> 연구 서재의 원본 파일(PDF 등)도 백업에 넣기 <span className="sheet-muted">— 기본은 색인·연결 정보만 (개인 백업 전용, 공유 금지)</span>
          </label>
          <label className="check sheet-check">
            <input type="checkbox" checked={withImages} onChange={(e) => setWithImages(e.target.checked)} /> 연구 노트 · 설교 원고 · 아이디어 노트의 그림도 백업에 넣기 <span className="sheet-muted">— 기본 켬. 끄면 백업 파일이 작아지지만, 그 백업으로 복원한 기기에는 그림 자리만 남습니다</span>
          </label>
          <p className="sheet-note">복원은 기존 자료를 지우지 않고 합칩니다. 같은 노트는 더 최근에 고친 쪽이 남습니다.</p>
        </section>

        {onExportAll && (
          <section className="sheet-sec">
            <h3>내보내기 · 인쇄</h3>
            <p className="sheet-note">필기 · 연구 노트 · 아이디어 · 서재 · 장 개요 · 관련 본문 연결 · 설교를 전체 · 성경책 · 장 · 태그 · 기간으로 골라 Markdown · Word(.docx) · 인쇄/PDF 문서로 냅니다. 원본은 바뀌지 않습니다.</p>
            <div className="btn-row">
              <button type="button" className="btn" onClick={onExportAll}>
                통합 내보내기 · 출력
              </button>
              {onExportJbc && (
                <button type="button" className="btn" onClick={onExportJbc} data-testid="jbc-open">
                  성경 주석 내보내기 (Paper Atelier)
                </button>
              )}
            </div>
          </section>
        )}

        <section className="sheet-sec">
          <h3>본문</h3>
          <p className="sheet-note">
            <b>{index?.fullName ?? index?.name}</b>
            <br />
            {index?.copyright}
            {index?.rights && (
              <>
                <br />
                <span className="sheet-muted">{index.rights}</span>
              </>
            )}
          </p>
          {index?.verification && (
            <p className="sheet-note sheet-muted">
              {index.verification.books}권 · {index.verification.chapters.toLocaleString()}장 · {index.verification.verses.toLocaleString()}절 ·{' '}
              {index.verification.status}
              {!!index.verification.proofreadingPending && ` (대조할 구절 ${index.verification.proofreadingPending}개)`}
            </p>
          )}
        </section>

        <section className="sheet-sec keys-panel" aria-label="키보드 단축키">
          <h3>키보드 단축키</h3>
          <div ref={keysHost} />
        </section>

        <section className="sheet-sec">
          <h3>정보</h3>
          <img className="about-logo" src={`${import.meta.env.BASE_URL}icons/logo.png`} alt="" width={63} height={48} />
          <p className="sheet-note">
            <b>BibleNote</b> 바이블노트 v{__APP_VERSION__}
            <br />
            읽을수록 완성되는 나만의 성경책
            <br />
            {sync?.session ? '이 기기에 먼저 저장하고, 로그인한 계정의 개인 클라우드와 맞춥니다.' : '서버 없이 이 기기에서만 동작합니다.'}
            <br />
            글꼴: Noto Serif KR (SIL Open Font License 1.1)
          </p>
        </section>
      </div>
    </div>
  );
}

/** 설정 → 표시 → 읽기 테마: 견본 다섯 개 한 줄 (고르면 바로 적용 · 이 기기에만 저장) */
function ThemePicker({ value, onPick }: { value: string; onPick: (t: (typeof THEMES)[number]['id']) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => {
    const n = (i + THEMES.length) % THEMES.length;
    onPick(THEMES[n].id);
    refs.current[n]?.focus();
  };
  return (
    <div className="theme-pick" role="radiogroup" aria-label="읽기 테마">
      <span className="theme-legend">읽기 테마</span>
      {THEMES.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          className="theme-opt"
          data-theme-id={t.id}
          aria-checked={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          title={`${t.name} — ${t.hint}`}
          onClick={() => onPick(t.id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') (e.preventDefault(), move(i + 1));
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') (e.preventDefault(), move(i - 1));
          }}
        >
          <span className="theme-sw" style={{ background: t.bg, color: t.ink }} aria-hidden="true">
            <i>가</i>
            <b style={{ background: t.pen }} />
          </span>
          <span className="theme-name">{t.name}</span>
        </button>
      ))}
      <p className="theme-hint sheet-muted">이 기기에만 적용됩니다 · 인쇄는 언제나 흰 종이</p>
    </div>
  );
}
