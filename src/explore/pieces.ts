import type { JbcOriginalVerse } from '../lib/originalText';

/** 화면 낱말 — 이어 붙이면 읽기용 본문(originalPlain)과 글자 하나까지 같다 */
export function pieces(v: JbcOriginalVerse): { t: string; gap: boolean }[] {
  let prev = '';
  return (v.words ?? []).map((x) => {
    let t = x.w.replace(v.corpus === 'tagnt' ? /[/¶]/g : /\//g, '').replace(/\s+/g, ' ').trim();
    if (x.flag === 'q') t = `[${t}]`;
    const gap = !!prev && !prev.endsWith('־');
    prev = t;
    return { t, gap };
  });
}
