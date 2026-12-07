import { useMemo } from 'react';
import { extractSources, safeHref, webSearchUrl, type SourceItem } from '../../editor/sourceLink';

const KIND: Record<SourceItem['kind'], string> = { url: '웹', doi: 'DOI', isbn: 'ISBN', ref: '출처' };

/**
 * 출처 목록 (BN-ASL-001) — 노트 본문에서 찾은 외부 링크·DOI·ISBN 과 ‘출처/참고 문헌’ 항목.
 * 본문에서 매번 다시 찾으므로 따로 저장하는 것이 없다 (저장·동기화·백업은 본문 그대로).
 * 링크가 없는 출처는 이름만 두고 ‘링크 미확인’ 과 검색 링크를 보인다 — 주소를 지어내지 않는다.
 */
export default function WebSources({ rich, onLink }: { rich?: string; onLink?: (label: string, href: string) => boolean }) {
  const items = useMemo(() => extractSources(rich), [rich]);
  if (!items.length) return null;
  const unverified = items.filter((x) => !x.href).length;
  // 링크 없는 출처에 사용자가 직접 URL 을 넣는다 — 본문의 그 글자에 링크를 건다 (http/https 만)
  const enter = (label: string) => {
    const url = window.prompt(`‘${label.slice(0, 60)}’ 의 링크 주소 (https://…)`, 'https://');
    if (url === null || !url.trim() || url.trim() === 'https://') return;
    if (!safeHref(url)) return window.alert('http:// 또는 https:// 로 시작하는 주소만 넣을 수 있습니다.');
    if (!onLink?.(label, url.trim())) window.alert('본문에서 이 출처 글자를 찾지 못했습니다. 본문에서 글자를 선택한 뒤 링크 단추로 넣어 주세요.');
  };
  return (
    <details className="rx-websrc" data-testid="web-sources">
      <summary>
        출처 <span className="rx-count">{items.length}</span>
        {unverified > 0 && <span className="rx-websrc-warn"> · 링크 미확인 {unverified}</span>}
      </summary>
      <ul>
        {items.map((x, i) => (
          <li key={i} className={x.href ? '' : 'unverified'} data-kind={x.kind}>
            <span className="rx-websrc-kind">{KIND[x.kind]}</span>
            {x.href ? (
              <a href={x.href} target="_blank" rel="noopener noreferrer nofollow" title={x.kind === 'isbn' ? 'ISBN 으로 도서 검색' : x.href}>
                {x.label}
              </a>
            ) : (
              <>
                <span className="rx-websrc-label">{x.label}</span>
                <span className="rx-websrc-badge">링크 미확인</span>
                <a className="rx-websrc-search" href={webSearchUrl(x.label)} target="_blank" rel="noopener noreferrer nofollow" aria-label={`‘${x.label.slice(0, 40)}’ 검색`}>
                  검색
                </a>
                {onLink && (
                  <button type="button" className="rx-websrc-enter" data-testid="web-source-enter" onClick={() => enter(x.label)}>
                    링크 입력
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
