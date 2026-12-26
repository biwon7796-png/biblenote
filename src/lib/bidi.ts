/**
 * 한글 · 히브리어가 섞인 글의 방향 — 편집 · 읽기 · 가져오기 · 인쇄가 함께 쓰는 한 가지 규칙.
 *
 * 저장하는 글은 바꾸지 않는다(문단은 예전 그대로 dir="auto"). dir="auto" 는 문단의 첫 글자만 보고 방향을 정해서,
 * 히브리어로 시작한 한글 문장이 통째로 오른쪽부터가 되고 물음표 · 괄호가 반대쪽으로 갔다. 그래서 그릴 때만 다음을 정한다.
 *   1) 히브리어만 있는 문단(숫자 · 부호 포함)은 rtl, 한글 · 라틴 · 헬라어 글자가 하나라도 있으면 ltr
 *   2) ltr 문단 안의 히브리어 표현은 따로 떼어(isolate) 앞뒤의 부호 · 숫자가 딸려 가지 않게 한다
 * 글자는 하나도 더하거나 빼지 않으므로 복사한 원문도 그대로다.
 */
const HEB = '\\u0590-\\u05FF\\uFB1D-\\uFB4F';
const HAS = new RegExp(`[${HEB}]`);
/**
 * 한 표현: 낱말 사이의 공백과, 낱말에 바로 붙은 줄표 · 따옴표(תנ"ך)까지. 괄호 · 빗금 · 숫자에서 끊는다.
 * 쉼표는 양쪽이 모두 두 낱말 이상인 구절(인용한 절)이면 잇고, 낱말을 늘어놓은 것이면 끊는다.
 */
const JOIN = `(?:[ \\t\\u00A0\\u200C-\\u200F]+|[-"'’”\\u2010\\u2011])[${HEB}]+`;
const PHRASE = `[${HEB}]+(?:${JOIN})+`;
const RUN = new RegExp(`${PHRASE}(?:[,;] *${PHRASE})*|[${HEB}]+`, 'g');
/** 히브리어가 아닌 글자 (아랍 문자처럼 오른쪽부터 쓰는 다른 글자는 세지 않는다) */
const OTHER = new RegExp(`(?![${HEB}\\u0600-\\u08FF\\uFB50-\\uFEFC])\\p{L}`, 'u');

export const hasHebrew = (t: string) => HAS.test(t);
export const textDir = (t: string): 'rtl' | 'ltr' => (HAS.test(t) && !OTHER.test(t) ? 'rtl' : 'ltr');

export interface Piece { from: number; to: number; cls: string }
/**
 * ltr 문단 한 줄의 글자 조각들(서식이 달라 나뉜 글자 마디)에서 떼어 둘 자리. 한 표현이 한 마디 안이면 'he'.
 * 여러 마디에 걸치면(일부만 굵게 등) 따로 떼면 낱말 순서가 뒤집히므로, 처음과 끝에만 경계를 둔다('he-a' · 'he-z', rich.css).
 */
export function hebrewPieces(texts: string[]): Piece[][] {
  const out: Piece[][] = texts.map(() => []);
  const all = texts.join('');
  if (!HAS.test(all)) return out;
  const starts: number[] = [];
  texts.reduce((n, t) => (starts.push(n), n + t.length), 0);
  for (const m of all.matchAll(RUN)) {
    const a = m.index!;
    const z = a + m[0].length;
    texts.forEach((t, i) => {
      const from = Math.max(a, starts[i]) - starts[i];
      const to = Math.min(z, starts[i] + t.length) - starts[i];
      if (from >= to) return;
      const first = starts[i] + from === a;
      const last = starts[i] + to === z;
      if (first || last) out[i].push({ from, to, cls: first && last ? 'he' : first ? 'he-a' : 'he-z' });
    });
  }
  return out;
}

const BLOCK = /^(P|H[1-6]|LI|TD|TH|BLOCKQUOTE|DIV|ASIDE|FIGURE|FIGCAPTION|UL|OL|TABLE|THEAD|TBODY|TR|PRE|HR)$/;
/** 정제한 문서 HTML → 보여 줄 HTML. 저장하는 값에는 쓰지 않는다 (sanitizeRich 는 이 표시를 다시 걷어 낸다) */
export function bidiHtml(html: string): string {
  if (!HAS.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const flush = (run: Text[]) => {
    const parts = hebrewPieces(run.map((n) => n.data));
    run.forEach((n, i) => {
      for (const q of parts[i].reverse()) {
        const mid = n.splitText(q.from);
        mid.splitText(q.to - q.from);
        const b = doc.createElement(q.cls === 'he' ? 'bdi' : 'span');
        if (q.cls === 'he') b.setAttribute('dir', 'rtl');
        b.className = q.cls;
        mid.replaceWith(b);
        b.appendChild(mid);
      }
    });
  };
  const walk = (el: Element) => {
    // 이 블록이 직접 가진 글자(안쪽 블록은 따로), 줄바꿈에서 끊는다
    const lines: Text[][] = [[]];
    const collect = (n: Node) => {
      for (const c of [...n.childNodes]) {
        if (c.nodeType === Node.TEXT_NODE) lines[lines.length - 1].push(c as Text);
        else if (c.nodeType !== Node.ELEMENT_NODE) continue;
        else if (BLOCK.test((c as Element).tagName)) {
          lines.push([]);
          if ((c as Element).tagName !== 'PRE') walk(c as Element);
        } else if (/^(BR|IMG)$/.test((c as Element).tagName)) lines.push([]);
        else collect(c);
      }
    };
    collect(el);
    const own = lines.flat().map((n) => n.data).join('');
    if (el.getAttribute('dir') === 'auto') el.setAttribute('dir', textDir(own));
    // 문단 전체가 rtl 이면 그대로, ltr 이면 줄마다 히브리어를 뗀다 (한 줄이 히브리어뿐이어도 문단은 ltr 이므로 뗀다)
    if (textDir(own) === 'ltr') for (const l of lines) if (l.length) flush(l);
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
