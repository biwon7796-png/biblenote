import { useEffect, useMemo, useRef, useState } from 'react';
import type { TranslationIndex, VerseRef } from '../types';
import { parseRefs } from '../library/parse';
import { versesForRange } from '../explore/search';
import { RM, heldPack, holdPack, passagesOf, type Pack, type Request } from './index';

export interface Prepared {
  text: string;
  /** 연구 노트에 남길 요약 — 요청문 전문(개인 방법론 포함 가능)은 노트에 넣지 않는다 */
  record: string[];
  title: string;
  personal: boolean;
}
type Line = VerseRef & { text: string };
const MAX = 40;
const all = RM.catalog('biblenote');
const methods = all.filter((m) => !m.separate);
const worbs = all.find((m) => m.separate)!;
const cats = [...new Set(methods.map((m) => m.cat))];

/** 전문 연구: 유형 고르기 · 조합 · 개인 방법론. 요청문만 만들고, 복사와 답변 기록은 기존 AI 칸이 맡는다. */
export function ResearchPicker(p: {
  refs: VerseRef[];
  words: string;
  index: TranslationIndex;
  translationId: string;
  verseText: (r: VerseRef) => string | undefined;
  onReady: (r: Prepared | null) => void;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [depth, setDepth] = useState('');
  const [format, setFormat] = useState('');
  const [extra, setExtra] = useState('');
  const [more, setMore] = useState(false);
  const [refText, setRefText] = useState('');
  const [added, setAdded] = useState<Line[]>([]);
  const [refMsg, setRefMsg] = useState('');
  const [pack, setPack] = useState<Pack | null>(heldPack);
  const [packMsg, setPackMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const testaments = new Set([...p.refs, ...added].map((r) => p.index.books.find((b) => b.id === r.book)?.testament));
  const suffix = (lang?: string) => (lang === 'he' && !testaments.has('OT') ? ' (구약 본문 필요)' : lang === 'grc' && !testaments.has('NT') ? ' (신약 본문 필요)' : '');
  const usable = (k: string) => !!RM.FORMATS[k]?.save.biblenote && (!RM.FORMATS[k].needs || RM.FORMATS[k].needs!.some((id) => ids.includes(id)));
  const fmt = format && usable(format) ? format : '';

  const { state, made } = useMemo(() => {
    if (!ids.length) return { state: null, made: null };
    const refs = [...p.refs, ...added];
    const several = new Set(refs.map((r) => r.book)).size > 1;
    const line = (r: VerseRef, text: string) => `${several ? `${p.index.books.find((b) => b.id === r.book)?.name ?? r.book} ` : ''}${r.chapter}:${r.verse} ${text}`;
    const cut = (rs: VerseRef[], text: (r: VerseRef, i: number) => string) => [...rs.slice(0, MAX).map((r, i) => line(r, text(r, i))), ...(rs.length > MAX ? ['…'] : [])];
    const req: Request = {
      app: 'biblenote',
      methods: ids,
      ...(depth ? { depth } : {}),
      ...(fmt ? { format: fmt } : {}),
      extra,
      target: { passages: passagesOf(refs, p.index), text: [...cut(p.refs, (r) => p.verseText(r) ?? ''), ...cut(added, (_, i) => added[i].text)].join('\n'), translation: '개역한글판', words: p.words },
    };
    const state = RM.check(req);
    return { state, made: state.ok ? { ...RM.compose(req, pack ?? undefined), passages: req.target.passages.map((x) => x.label).join(' · ') } : null };
  }, [ids, depth, fmt, extra, added, pack, p.refs, p.words, p.index, p.verseText]);

  const text = made?.text ?? '';
  useEffect(() => {
    if (!made || !state) return p.onReady(null);
    const names = state.picked.map((m) => m.name);
    p.onReady({
      text: made.text,
      title: names.length > 1 ? `${names[0]} 외 ${names.length - 1}` : names[0],
      personal: made.personal.length > 0,
      record: [`본문: ${made.passages}`, `연구: ${names.join(' → ')}`, `깊이: ${RM.DEPTHS[state.depth].label} · 결과 형식: ${RM.FORMATS[state.format].label}`, ...(made.personal.length ? ['나의 연구 방법론을 사용함 (원문은 저장하지 않음)'] : []), ...(extra.trim() ? [`추가 지침: ${extra.trim()}`] : [])],
    });
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  const langError = !!state?.errors.some((e) => e.code.startsWith('LANG_'));
  useEffect(() => {
    if (langError) setMore(true);
  }, [langError]);

  const addRefs = async () => {
    const ranges = parseRefs(refText, p.index.books);
    const hits = (await Promise.all(ranges.map((r) => versesForRange(p.translationId, r, p.index)))).flat();
    const have = new Set([...p.refs, ...added].map((r) => `${r.book}.${r.chapter}.${r.verse}`));
    const fresh = hits.filter((h) => !have.has(`${h.book}.${h.chapter}.${h.verse}`)).map((h) => ({ book: h.book, chapter: h.chapter, verse: h.verse, text: h.text }));
    if (!fresh.length) return setRefMsg(hits.length ? '이미 들어 있는 본문입니다.' : '본문을 찾지 못했습니다. 예: 시 23:1-6');
    if (added.length + fresh.length > MAX) return setRefMsg(`함께 볼 본문은 ${MAX}절까지 더할 수 있습니다.`);
    setAdded([...added, ...fresh]);
    setRefText('');
    setRefMsg('');
  };

  /** 전체를 확인한 뒤에만 바꾼다. 잘못된 파일이면 쓰던 방법론과 고른 연구가 그대로 남는다. 내용은 기록(log)하지 않는다. */
  const load = async (f: File | undefined) => {
    if (file.current) file.current.value = '';
    if (!f) return;
    try {
      if (f.size > 3_000_000) throw Object.assign(new Error('연구 자료 파일이 너무 큽니다.'), { name: 'ResearchError' });
      const next = RM.parsePack(await f.text(), 'biblenote');
      holdPack(next);
      setPack(next);
      setPackMsg('');
    } catch (e) {
      const why = e instanceof Error && e.name === 'ResearchError' ? e.message : '연구 자료 파일을 읽지 못했습니다.';
      setPackMsg(`${why} 지금 설정은 바뀌지 않았습니다.`);
    }
  };
  const drop = () => (holdPack(null), setPack(null), setPackMsg(''));

  const options = (skip: string[]) =>
    cats.map((c) => {
      const ms = methods.filter((m) => m.cat === c && !skip.includes(m.id));
      return ms.length ? (
        <optgroup key={c} label={c}>
          {ms.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name + suffix(m.lang)}
            </option>
          ))}
        </optgroup>
      ) : null;
    });
  const picked = state?.picked ?? [];

  return (
    <div className="rp">
      {!ids.length ? (
        <select aria-label="전문 연구 유형" value="" onChange={(e) => setIds([e.target.value])}>
          <option value="" disabled>
            연구 유형 고르기
          </option>
          {options([])}
        </select>
      ) : (
        <>
          <ol className="rp-stages" aria-label="연구 순서">
            {picked.map((m) => {
              const mine = pack?.methods[m.id];
              return (
                <li key={m.id} data-method={m.id}>
                  <div className="rp-name">
                    <b>{m.name}</b>
                    {pack && <span className="xo-tag">{mine ? '나의 방법론' : '일반 방법'}</span>}
                    <span className="rx-spacer" />
                    <button type="button" className="icon-btn" aria-label={`${m.name} 빼기`} onClick={() => setIds(ids.filter((x) => x !== m.id))}>
                      ✕
                    </button>
                  </div>
                  <p>{mine?.purpose ?? m.ask}</p>
                  <p className="sm-muted">{(mine?.steps ?? m.steps ?? []).map((s) => s.replace(/^\s*\d+[).]\s*/, '')).join(' → ')}</p>
                </li>
              );
            })}
          </ol>
          {ids.length < methods.length && (
            <select aria-label="함께 할 연구 더하기" value="" onChange={(e) => setIds([...ids, e.target.value])}>
              <option value="" disabled>
                + 함께 할 연구 더하기
              </option>
              {options(ids)}
            </select>
          )}
        </>
      )}
      {!!state?.errors.length && (
        <div className="rp-stop" role="alert">
          <b>이대로는 요청문을 만들 수 없습니다</b>
          {state.errors.map((e) => (
            <p key={e.code + e.text}>{e.text}</p>
          ))}
        </div>
      )}
      {!!state?.ok && state.warnings.length > 0 && (
        <ul className="rp-warn sm-muted" aria-label="조합 안내">
          {state.warnings.map((w) => (
            <li key={w.code}>{w.text}</li>
          ))}
        </ul>
      )}
      {!!ids.length && (
        <details open={more} onToggle={(e) => setMore((e.target as HTMLDetailsElement).open)}>
          <summary>세부 설정</summary>
          <div className="rp-more">
            <label>
              연구 깊이
              <select value={depth} onChange={(e) => setDepth(e.target.value)}>
                <option value="">추천{state && RM.DEPTHS[state.depth] ? ` (${RM.DEPTHS[state.depth].label})` : ''}</option>
                {Object.entries(RM.DEPTHS).map(([k, d]) => (
                  <option key={k} value={k}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              결과 형식
              <select value={fmt} onChange={(e) => setFormat(e.target.value)}>
                <option value="">추천{state && RM.FORMATS[state.format] ? ` (${RM.FORMATS[state.format].label})` : ''}</option>
                {Object.keys(RM.FORMATS).filter(usable).map((k) => (
                  <option key={k} value={k}>
                    {RM.FORMATS[k].label}
                  </option>
                ))}
              </select>
            </label>
            <div className="lib-addref">
              <input className="rx-search" value={refText} placeholder="함께 볼 본문 (예: 시 23:1-6)" aria-label="함께 볼 본문" onChange={(e) => setRefText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void addRefs()} />
              <button type="button" className="sm-btn" disabled={!refText.trim()} onClick={() => void addRefs()}>
                더하기
              </button>
            </div>
            {refMsg && <p role="status">{refMsg}</p>}
            {added.length > 0 && (
              <p className="rp-added">
                {passagesOf(added, p.index).map((x) => x.label).join(' · ')}{' '}
                <button type="button" className="link-btn" onClick={() => setAdded([])}>
                  모두 빼기
                </button>
              </p>
            )}
            <label>
              추가 지침
              <textarea className="sm-textarea" rows={2} maxLength={1000} value={extra} onChange={(e) => setExtra(e.target.value)} />
            </label>
          </div>
        </details>
      )}
      <details>
        <summary>나의 연구 방법론{pack ? ` · ${pack.name}` : ''}</summary>
        <div className="rp-more">
          {pack && (
            <p data-testid="pack-info">
              {pack.name} {pack.version} · {Object.keys(pack.methods).length}종 사용 중. 개인 자료이며 승인된 연구가 아닙니다.
            </p>
          )}
          <p className="sm-muted">JSON 파일을 이 기기에서만 읽습니다. 저장하거나 서버로 보내지 않으며, 앱을 새로 열면 사라집니다.</p>
          {packMsg && <p role="alert">{packMsg}</p>}
          <div className="btn-row">
            <input ref={file} type="file" accept=".json,application/json" hidden aria-label="연구 방법론 파일" onChange={(e) => void load(e.target.files?.[0])} />
            <button type="button" className="sm-btn" onClick={() => file.current?.click()}>
              {pack ? '다른 파일 가져오기' : '파일 가져오기'}
            </button>
            {pack && (
              <button type="button" className="sm-btn" onClick={drop}>
                사용 안 함
              </button>
            )}
          </div>
        </div>
      </details>
      <details data-testid="worbs">
        <summary>
          {worbs.name} <span className="xo-tag">승인 연구</span>
        </summary>
        <p className="sm-muted">{worbs.ask} 다른 연구와 조합하지 않습니다.</p>
      </details>
    </div>
  );
}
