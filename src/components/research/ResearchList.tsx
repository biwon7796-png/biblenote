import { useMemo, useState } from 'react';
import type { StudyNote } from '../../types';
import { colorOf, numText, paint } from '../../lib/refs';
import { Popover } from '../Popover';
import { SelectBar, useSelection } from '../markdown/Select';

export type ListScope = 'chapter' | 'all';
type Sort = 'bible' | 'created' | 'updated';

interface Props {
  chapterNotes: StudyNote[];
  allNotes: StudyNote[];
  numOf: (id: string) => number | null;
  refLabel: (n: StudyNote) => string;
  /** 성경 순서 정렬 키 (권 순서·장·첫 절) */
  bibleKey: (n: StudyNote) => number;
  activeId: string | null;
  chapterLabel: string;
  onSelect: (n: StudyNote) => void;
  onAdd: () => void;
  onEditRange: (n: StudyNote) => void;
  onUnlink: (n: StudyNote) => void;
  onDelete: (n: StudyNote) => void;
  onCollapse?: () => void;
  onClose?: () => void;
  /** Markdown 내보내기 (한 개 · 여러 개) · 가져오기 */
  onExport?: (notes: StudyNote[]) => void;
  onImport?: () => void;
}

const PAGE = 150; // 연구가 수천 개여도 한 번에 그리는 항목 수를 제한한다

/** 연구 모드 왼쪽: 연구 노트 목록 (현재 장 / 전체, 검색, 태그, 정렬) */
export function ResearchList(p: Props) {
  const [scope, setScope] = useState<ListScope>('chapter');
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('bible');
  const [limit, setLimit] = useState(PAGE);
  const [menu, setMenu] = useState<{ n: StudyNote; el: HTMLElement } | null>(null);
  const pick = useSelection();

  const base = scope === 'chapter' ? p.chapterNotes : p.allNotes;
  const tags = useMemo(() => [...new Set(base.flatMap((n) => n.tags ?? []))].sort((a, b) => a.localeCompare(b, 'ko')), [base]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = base.filter(
      (n) =>
        (!tag || n.tags?.includes(tag)) &&
        (!needle || n.title.toLowerCase().includes(needle) || n.body.toLowerCase().includes(needle) || n.tags?.some((t) => t.toLowerCase().includes(needle))),
    );
    if (sort === 'created') out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else if (sort === 'updated') out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    else if (scope === 'all') out.sort((a, b) => p.bibleKey(a) - p.bibleKey(b) || a.createdAt.localeCompare(b.createdAt));
    return out;
  }, [base, q, tag, sort, scope, p]);

  return (
    <div className="rx-list-inner">
      <div className="rx-list-head">
        <h2>
          연구 노트 <span className="rx-count">({base.length})</span>
        </h2>
        <button type="button" className="rx-new" onClick={p.onAdd}>
          + 새 노트
        </button>
        {p.onCollapse && (
          <button type="button" className="icon-btn rx-fold" aria-label="연구 목록 접기" title="목록 접기" onClick={p.onCollapse}>
            ‹
          </button>
        )}
        {p.onClose && (
          <button type="button" className="icon-btn rx-fold" aria-label="연구 목록 닫기" onClick={p.onClose}>
            ✕
          </button>
        )}
      </div>
      <div className="rx-filters">
        <input className="rx-search" type="search" placeholder="제목·내용·태그 검색" aria-label="연구 노트 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="rx-selects">
          <select aria-label="범위" value={scope} onChange={(e) => (setScope(e.target.value as ListScope), setLimit(PAGE))}>
            <option value="chapter">{p.chapterLabel}</option>
            <option value="all">전체 연구</option>
          </select>
          <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="bible">성경 순서</option>
            <option value="created">작성일순</option>
            <option value="updated">수정일순</option>
          </select>
        </div>
        {tags.length > 0 && (
          <div className="rx-tags" role="group" aria-label="태그로 거르기">
            {tags.map((t) => (
              <button key={t} type="button" className={`rx-tag ${tag === t ? 'on' : ''}`} aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>
                #{t}
              </button>
            ))}
          </div>
        )}
        {(p.onExport || p.onImport) && (
          <div className="md-io-row">
            {p.onExport && base.length > 0 && (
              <button type="button" className="md-io-btn" aria-pressed={pick.on} onClick={pick.on ? pick.stop : pick.start}>
                여러 개 고르기
              </button>
            )}
            {p.onImport && (
              <button type="button" className="md-io-btn" onClick={p.onImport} title="Markdown 파일 · AI 답변 · Notion/Obsidian 글을 연구 노트로">
                Markdown 가져오기
              </button>
            )}
          </div>
        )}
        {pick.on && p.onExport && (
          <SelectBar sel={pick} visible={list.slice(0, limit).map((n) => n.id)} noun="연구 노트" onExport={(ids) => p.onExport!(ids.map((id) => p.allNotes.find((n) => n.id === id) ?? base.find((n) => n.id === id)).filter((n): n is StudyNote => !!n))} />
        )}
      </div>
      <ol className="rx-items" aria-label="연구 노트 목록">
        {list.slice(0, limit).map((n) => {
          const num = scope === 'chapter' ? p.numOf(n.id) : null;
          return (
            <li key={n.id} className={`rx-item ${n.id === p.activeId ? 'on' : ''}`} style={{ ['--rc' as string]: paint(colorOf(n)) }} data-rx={n.id}>
              {pick.on && <input type="checkbox" className="md-pick-check" checked={pick.ids.has(n.id)} aria-label={`${n.title.trim() || '제목 없음'} 고르기`} onChange={() => pick.toggle(n.id)} />}
              <button type="button" className="rx-item-main" onClick={() => p.onSelect(n)}>
                <span className={`rx-num ${num ? '' : 'dot'}`} aria-hidden="true">
                  {numText(num)}
                </span>
                <span className="rx-item-text">
                  <span className="rx-item-title">{n.title.trim() || '제목 없음'}</span>
                  <span className="rx-item-ref">{p.refLabel(n)}</span>
                </span>
              </button>
              <button type="button" className="rx-item-menu" aria-label={`‘${n.title || '제목 없음'}’ 관리`} onClick={(e) => setMenu({ n, el: e.currentTarget })}>
                ⋮
              </button>
            </li>
          );
        })}
      </ol>
      {list.length === 0 && <p className="rx-empty">{q || tag ? '찾는 연구 노트가 없습니다.' : '절 옆의 + 또는 절 번호를 눌러 여러 절을 고른 뒤 연구 노트를 만드세요.'}</p>}
      {list.length > limit && (
        <button type="button" className="link-btn rx-more" onClick={() => setLimit(limit + PAGE)}>
          {list.length - limit}개 더 보기
        </button>
      )}
      {menu && (
        <Popover anchor={menu.el} onClose={() => setMenu(null)} align="end" className="rx-menu">
          <button type="button" onClick={() => (p.onSelect(menu.n), setMenu(null))}>
            열기
          </button>
          <button type="button" onClick={() => (p.onEditRange(menu.n), setMenu(null))}>
            연결 범위 수정
          </button>
          {p.onExport && (
            <button type="button" onClick={() => (p.onExport!([menu.n]), setMenu(null))}>
              Markdown 내보내기
            </button>
          )}
          {!!menu.n.refs?.length && (
            <button type="button" onClick={() => (p.onUnlink(menu.n), setMenu(null))}>
              본문 연결만 해제
            </button>
          )}
          <button type="button" className="danger" onClick={() => (p.onDelete(menu.n), setMenu(null))}>
            연구 노트 삭제
          </button>
        </Popover>
      )}
    </div>
  );
}
