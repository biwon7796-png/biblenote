/** 본문 속 원어 보기의 낱말 조각을 이으면 읽기용 본문과 같은가 — public/original/ 의 이어진 절 모두 */
import fs from 'node:fs';
const { originalVerses } = await import('../src/lib/originalText.ts');
const { pieces } = await import('../src/explore/pieces.ts');
let n = 0, bad = 0;
for (const c of ['oshb', 'tagnt'])
  for (const f of fs.readdirSync(new URL(`../public/original/${c}`, import.meta.url))) {
    const file = JSON.parse(fs.readFileSync(new URL(`../public/original/${c}/${f}`, import.meta.url), 'utf8'));
    const want = Object.keys(file.v).map((k) => ({ chapter: +k.split(':')[0], verse: +k.split(':')[1] }));
    for (const v of originalVerses(file, want, true)) {
      n++;
      const s = pieces(v).map((p) => (p.gap ? ' ' : '') + p.t).join('');
      if (s !== v.text || pieces(v).length !== v.words.length || pieces(v).some((p) => !p.t)) if (bad++ < 5) console.log('✗', v.book, v.chapter, v.verse, JSON.stringify(s), JSON.stringify(v.text));
    }
  }
console.log(`${bad ? '✗' : '✓'} 낱말 조각 = 읽기용 본문: ${n - bad}/${n}절`);
process.exit(bad ? 1 : 0);
