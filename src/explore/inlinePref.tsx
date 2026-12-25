/**
 * 원어 보기 켬 · 끔 (BN-INLINE-ORIGINAL-LANGUAGE-READER-01) — 본문 위의 작은 단추 셋.
 * 표시 설정이라 이 기기의 localStorage 에만 둔다(연구 기록 · 동기화 자료와 무관). 자료와 화면은 켰을 때만 InlineOriginal 묶음에서 읽는다.
 */
import { useEffect, useState } from 'react';

const KEY = 'biblenote:orig-inline';
export type InlinePref = { on: boolean; ko: boolean; translit: boolean };

export function useInlinePref() {
  const [pref, set] = useState<InlinePref>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      return { on: v?.on === true, ko: v?.ko === true, translit: v?.translit === true };
    } catch {
      return { on: false, ko: false, translit: false };
    }
  });
  const toggle = (k: keyof InlinePref) => {
    const n = { ...pref, [k]: !pref[k] };
    set(n);
    try {
      localStorage.setItem(KEY, JSON.stringify(n));
    } catch {
      /* 저장할 수 없으면 이번 화면에서만 */
    }
  };
  return { pref, toggle };
}

/** 여러 단 읽기(ReadPager)는 창 크기가 바뀔 때 단을 다시 짠다 — 원어 줄이 생기거나 없어질 때도 같은 길로 알린다 */
export const relayoutPages = () => document.querySelector('.chapter.paged') && window.dispatchEvent(new Event('resize'));

const ITEMS = [
  ['on', '원어 보기', '각 절 아래에 히브리어 · 헬라어 본문 보기'],
  ['ko', '한글 발음', '원어 아래에 한글 발음(근사 표기) 보기'],
  ['translit', '학술 음역', '원어 아래에 학술 음역 보기'],
] as const;

export function InlineOptions({ pref, toggle }: ReturnType<typeof useInlinePref>) {
  useEffect(() => {
    const t = requestAnimationFrame(relayoutPages);
    return () => cancelAnimationFrame(t);
  }, [pref]);
  return (
    <span className="io-opts" role="group" aria-label="원어 표시">
      {ITEMS.filter(([k]) => k === 'on' || pref.on).map(([k, name, title]) => (
        <button key={k} type="button" className={`io-opt ${pref[k] ? 'on' : ''}`} data-io={k} aria-pressed={pref[k]} title={title} onClick={() => toggle(k)}>
          {name}
        </button>
      ))}
    </span>
  );
}
