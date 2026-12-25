/**
 * 원어 탐구 — 고른 절의 히브리어 · 헬라어 본문과 낱말 풀이 (BN-ORIGINAL-LANGUAGE-UI-INTEGRATION-01)
 *
 * 자료와 규칙은 JBC 내보내기와 같은 것(src/lib/originalText.ts · originalReading.ts · originalMorph.ts, public/original/)을 읽기만 한다.
 * 개역한글 낱말과 짝짓지 않고, 이어지지 않은 절(hold · absent)과 없는 사전형 · 의미는 채우지 않고 그대로 알린다.
 */
import { useEffect, useState } from 'react';
import type { TranslationIndex, VerseRef } from '../types';
import { formatRefs } from '../lib/refs';
import { corpusOf, editionsOf, originalVerses, readingSystemsOf, type GlossTables, type JbcEdition, type JbcOriginalVerse, type JbcOriginalWord, type JbcReadingSystem } from '../lib/originalText';
import '../editor/orig-fonts.css';

/** 한 번에 펼치는 절 수 */
const MAX = 12;
const PREF = 'biblenote:orig-view';
type Pref = { ko: boolean; translit: boolean };
const readPref = (): Pref => {
  try {
    const v = JSON.parse(localStorage.getItem(PREF) ?? '{}');
    return { ko: v?.ko !== false, translit: v?.translit !== false };
  } catch {
    return { ko: true, translit: true };
  }
};

export type Loaded = { verses: JbcOriginalVerse[]; editions: JbcEdition[]; systems: JbcReadingSystem[]; gloss: GlossTables };

/** 열 때마다 서비스 워커를 거쳐 읽는다 — 한 번 본 책은 그 뒤 오프라인에서도 열린다 (vite.config.ts 의 biblenote-original) */
export async function getOriginal(path: string) {
  const r = await fetch(`${import.meta.env.BASE_URL}original/${path}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}
export async function load(refs: VerseRef[], get: (path: string) => Promise<any> = getOriginal): Promise<Loaded> {
  const books = [...new Set(refs.map((r) => r.book))];
  const used = (['oshb', 'tagnt'] as const).filter((c) => books.some((b) => corpusOf(b) === c));
  const [index, he, grc, ...files] = await Promise.all([
    get('index.json'),
    used.includes('oshb') ? get('gloss/he.json') : undefined,
    used.includes('tagnt') ? get('gloss/grc.json') : undefined,
    ...books.map((b) => get(`${corpusOf(b)}/${b}.json`)),
  ]);
  const gloss: GlossTables = { ...(he ? { he } : {}), ...(grc ? { grc } : {}) };
  const verses = refs.map((r) => originalVerses(files[books.indexOf(r.book)], [r], true, gloss)[0]);
  return { verses, editions: editionsOf(index, used), systems: readingSystemsOf(used, gloss), gloss };
}

const LANG = { hbo: '히브리어', arc: '아람어', 'hbo+arc': '히브리어 · 아람어', grc: '헬라어' } as const;
/** 화면용 낱말 — 형태소 구분(/)과 단락 표시(¶)만 뺀다 */
const surface = (w: string) => w.replace(/[/¶]/g, '').trim();
/** OSHB lemma 칸의 마지막 조각이 낱말의 Strong 번호 (앞은 접두 형태소) */
const heKey = (x: JbcOriginalWord) => x.lemma.split('/').pop()!.trim();
const strongOf = (v: JbcOriginalVerse, x: JbcOriginalWord) => (v.corpus === 'tagnt' ? x.strong ?? '' : /^\d/.test(heKey(x)) ? `H${heKey(x).replace(/[\s+]/g, '')}` : '');
const headword = (v: JbcOriginalVerse, x: JbcOriginalWord, g: GlossTables) => (v.corpus === 'tagnt' ? x.lemma : g.he?.entries[heKey(x)]?.[0] ?? '');

/** 낱말 하나의 풀이 — 원어 탐구 목록과 본문 속 원어 보기가 함께 쓴다 */
export function WordBody({ v, x, g, pref }: { v: JbcOriginalVerse; x: JbcOriginalWord; g: GlossTables; pref: Pref }) {
  const he = v.corpus === 'oshb';
  const lang = !he ? 'grc' : x.morph.startsWith('A') ? 'arc' : 'he';
  const head = headword(v, x, g);
  const strong = strongOf(v, x);
  const ketiv = x.flag === 'k';
  return (
    <>
      <div className="xo-top">
        <bdi className="xo-orig" lang={lang} dir={he ? 'rtl' : 'ltr'}>
          {surface(x.w)}
        </bdi>
        <span className={x.gloss ? 'xo-gloss' : 'xo-none'}>{x.gloss ?? '검증된 기본 의미 없음'}</span>
        {ketiv && <span className="xo-tag">케티브(기록된 글자)</span>}
        {x.flag === 'q' && <span className="xo-tag">케레(읽는 글자)</span>}
        {x.flag === 'o' && <span className="xo-tag">THGNT와 어순 다름</span>}
      </div>
      <dl className="xo-facts">
        <dt>사전형</dt>
        <dd>
          {head ? (
            <bdi lang={lang} dir={he ? 'rtl' : 'ltr'} className="xo-lemma">
              {head}
            </bdi>
          ) : (
            <span className="xo-none">검증된 사전형 없음</span>
          )}
        </dd>
        <dt>문법</dt>
        <dd>
          {x.morphKo} <code className="xo-code">{x.morph}</code>
        </dd>
        <dt>Strong</dt>
        <dd>{strong || <span className="xo-none">번호 없음 (접두 · 접미 형태소)</span>}</dd>
        {pref.ko && (
          <>
            <dt>발음</dt>
            <dd>
              {ketiv ? <span className="xo-none">읽지 않음 — 케레로 읽음</span> : x.ko || <span className="xo-none">없음</span>}
              {x.rs === 'divine-name' && <span className="xo-tag">하나님의 이름 · 전통 독법</span>}
              {x.rs === 'verify' && <span className="xo-tag warn">확인 대상</span>}
            </dd>
          </>
        )}
        {pref.translit && (
          <>
            <dt>음역</dt>
            <dd>
              {ketiv ? <span className="xo-none">읽지 않음 — 케레로 읽음</span> : <span className="xo-tr">{x.translit || '없음'}</span>}
              {x.rs === 'verify' && !pref.ko && <span className="xo-tag warn">확인 대상</span>}
            </dd>
          </>
        )}
      </dl>
    </>
  );
}

export function Sources({ data }: { data: Loaded }) {
  return (
    <details className="xo-src">
      <summary>판본 · 출처 · 라이선스</summary>
      {data.editions.map((e) => (
        <p key={e.id}>
          <b>{e.name}</b>
          {e.version ? ` ${e.version}` : ''}
          <br />
          본문: {e.textBasis}
          <br />
          라이선스: {e.license}
          <br />
          {e.attribution}
          <br />
          바꾼 점: {e.changes}
        </p>
      ))}
      {data.systems.map((s) => (
        <p key={s.id}>
          <b>{s.name}</b>
          <br />
          {s.basis}
          {s.license ? ` · ${s.license}` : ''}
        </p>
      ))}
      <p>학술 기준 판본(BHS · NA28)과 다를 수 있습니다.</p>
    </details>
  );
}

export function OriginalView({ refs, index }: { refs: VerseRef[]; index: TranslationIndex }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [fail, setFail] = useState(false);
  const [tries, setTries] = useState(0);
  const [pref, setPref] = useState(readPref);
  const shown = refs.slice(0, MAX);
  const key = shown.map((r) => `${r.book}.${r.chapter}.${r.verse}`).join(',');
  useEffect(() => {
    let on = true;
    setData(null);
    setFail(false);
    load(shown).then(
      (d) => on && setData(d),
      () => on && setFail(true),
    );
    return () => {
      on = false;
    };
  }, [key, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (k: keyof Pref) => {
    const n = { ...pref, [k]: !pref[k] };
    setPref(n);
    try {
      localStorage.setItem(PREF, JSON.stringify(n));
    } catch {
      /* 저장할 수 없으면 이번 화면에서만 */
    }
  };

  if (fail)
    return (
      <div className="xo-msg" role="alert">
        <p>원어 자료를 읽지 못했습니다. 처음 여는 책은 인터넷 연결이 필요하고, 한 번 본 책은 오프라인에서도 열립니다.</p>
        <button type="button" className="sm-btn" onClick={() => setTries(tries + 1)}>
          다시 읽기
        </button>
      </div>
    );
  if (!data) return <p className="sm-muted" role="status">원어 자료를 읽는 중…</p>;
  const verify = data.verses.reduce((n, v) => n + (v.reading?.verify ?? 0), 0);
  const reads = data.verses.some((v) => v.status === 'ok');
  return (
    <div className="xo">
      {reads && (
        <div className="xo-opts" role="group" aria-label="원어 읽기 표시">
          <label>
            <input type="checkbox" checked={pref.ko} onChange={() => toggle('ko')} /> 한글 발음
          </label>
          <label>
            <input type="checkbox" checked={pref.translit} onChange={() => toggle('translit')} /> 학술 음역
          </label>
        </div>
      )}
      {data.verses.map((v) => (
        <section key={`${v.book}.${v.chapter}.${v.verse}`} className="xo-verse" data-status={v.status} aria-label={`${formatRefs([v], index)} 원어`}>
          <h4 className="xo-ref">
            {formatRefs([v], index)} <span>{LANG[v.language]}</span>
            {v.src && <span>원문 절 번호 {v.src.join(', ')}</span>}
          </h4>
          {v.status === 'ok' ? (
            <>
              <p className="xo-text" lang={v.corpus === 'tagnt' ? 'grc' : v.language === 'arc' ? 'arc' : 'he'} dir={v.corpus === 'tagnt' ? 'ltr' : 'rtl'}>
                {v.text}
              </p>
              {pref.ko && <p className="xo-read">{v.reading?.ko}</p>}
              {pref.translit && <p className="xo-read xo-tr">{v.reading?.translit}</p>}
              <ol className="xo-words">
                {v.words?.map((x, i) => (
                  <li key={i} className="xo-word">
                    <WordBody v={v} x={x} g={data.gloss} pref={pref} />
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="xo-hold">
              <b>{v.status === 'hold' ? 'HOLD' : '본문 없음'}</b> {v.note}
            </p>
          )}
        </section>
      ))}
      {refs.length > MAX && <p className="sm-muted">고른 {refs.length}절 가운데 앞 {MAX}절만 펼쳤습니다.</p>}
      {reads && (pref.ko || pref.translit) && (
        <p className="sm-muted">
          한글 발음은 근사 표기입니다.
          {verify > 0 && ` ‘확인 대상’ ${verify}낱말은 규칙만으로 확정되지 않아 문법서나 사전과 대조해야 합니다.`}
        </p>
      )}
      <Sources data={data} />
    </div>
  );
}
