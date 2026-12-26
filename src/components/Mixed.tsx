import { hasHebrew, hebrewPieces, textDir } from '../lib/bidi';

/** 서식 없는 글: 한글 문장 속 히브리어를 따로 떼어 보여 준다 (lib/bidi.ts — 글자는 그대로) */
export function Mixed({ text }: { text: string }) {
  if (!hasHebrew(text) || textDir(text) === 'rtl') return <>{text}</>;
  let last = 0;
  const out: React.ReactNode[] = [];
  for (const q of hebrewPieces([text])[0]) {
    out.push(text.slice(last, q.from), <bdi key={q.from} className="he" dir="rtl">{text.slice(q.from, q.to)}</bdi>);
    last = q.to;
  }
  return <>{out}{text.slice(last)}</>;
}
