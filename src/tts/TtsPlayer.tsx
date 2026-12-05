import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChapterText } from '../types';
import { chunks, pickVoice, recommended, speakOnce, speakText, ttsSupported, watchVoices, type VoiceInfo } from './engine';
import './tts.css';

/** 저장되는 말씀 듣기 설정 (settings.tts) — 성경 본문·연구 기록과 별개 */
export interface TtsPrefs {
  voice?: string;
  rate: number;
  numbers: boolean;
  continuous: boolean;
  repeat: boolean;
  /** 마지막으로 듣던 곳 */
  last?: { key: string; verse: number };
}
export const DEFAULT_TTS: TtsPrefs = { rate: 1, numbers: false, continuous: true, repeat: false };
export interface TtsRequest {
  seq: number;
  from: number;
  to?: number;
  /** range: 고른 절만 (반복은 이 범위) · chapter: 장 끝까지 (연속 재생이면 다음 장) */
  kind: 'chapter' | 'range';
  /** 떨어진 절을 고른 경우 그 절들만 (예: 2·3·7절) */
  only?: number[];
}

const RATES = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
const SLEEP = [
  ['', '끔'],
  ['15', '15분'],
  ['30', '30분'],
  ['60', '60분'],
  ['chapter', '이 장 끝까지'],
] as const;
const SAMPLE = '태초에 하나님이 천지를 창조하시니라. 하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니.';
const ONLINE_NOTICE = '온라인 음성을 사용하면 읽는 성경 본문이 음성 서비스 제공자에게 전송될 수 있습니다.';
// 동의는 현재 페이지에서만 사용하고, 기존 음성 설정에는 음성 ID만 저장한다.
let consentedVoice: string | undefined;
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/**
 * 컴팩트 음성 재생기 (화면 아래). 재생 상태는 화면에만 — 낭독 강조는 저장하지 않는다.
 * 일시정지는 브라우저마다 pause()/resume() 동작이 달라(특히 안드로이드) ‘그 절에서 멈추고, 이어 들으면 그 절 처음부터’ 로 한다.
 */
export function TtsPlayer(p: {
  chapterKey: string;
  /** 이 장 본문 (불러오는 중이면 null) */
  text: ChapterText | null;
  /** 책·장 이름 (예: 창세기 1장) */
  chapterLabel: string;
  /** 절 표기 (예: 창 1:3) */
  verseLabel: (v: number) => string;
  prefs: TtsPrefs;
  save: (patch: Partial<TtsPrefs>) => void;
  request: TtsRequest | null;
  /** 연속 재생: 다음 장으로 (없으면 false) */
  onAdvance: () => boolean;
  onClose: () => void;
  toast: (m: string) => void;
}) {
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [cur, setCur] = useState<number | null>(null);
  const [range, setRange] = useState<{ from: number; to: number; kind: 'chapter' | 'range'; only?: number[] } | null>(null);
  const [panel, setPanel] = useState(false);
  const [mini, setMini] = useState(false);
  const [sleep, setSleep] = useState<string>('');
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const [offView, setOffView] = useState(false);
  const run = useRef(0);
  /** 이미 처리한 재생 요청 */
  const handled = useRef(0);
  const st = useRef({ cur: null as number | null, range: null as typeof range, advancing: false, key: p.chapterKey, errors: 0 });
  // 다음 장을 불러오는 동안에는 직전 장 본문으로 화면을 그린다
  const lastText = useRef<ChapterText | null>(p.text);
  if (p.text) lastText.current = p.text;
  const text = (p.text ?? lastText.current) as ChapterText;
  const props = useRef({ ...p, text });
  props.current = { ...p, text };
  // 설정은 바꾸는 즉시 재생에 반영 (저장된 설정이 다시 그려지기 전에도)
  const prefsRef = useRef(p.prefs);
  useEffect(() => {
    prefsRef.current = { ...prefsRef.current, ...p.prefs };
  }, [p.prefs]);
  const savePrefs = useCallback((patch: Partial<TtsPrefs>) => {
    prefsRef.current = { ...prefsRef.current, ...patch };
    props.current.save(patch);
  }, []);
  const userScrollAt = useRef(0);
  const preferred = voices?.find((v) => v.id === p.prefs.voice);
  const pendingConsent = online && preferred && !preferred.local && preferred.id !== consentedVoice ? preferred : null;
  const suggested = recommended(voices ?? [], online);
  const onlineOffer = pendingConsent ?? (!p.prefs.voice && suggested && !suggested.local ? suggested : null);
  const available = voices && !pendingConsent ? pickVoice(voices, p.prefs.voice, online && p.prefs.voice === consentedVoice) : null;
  const voiceRef = useRef(available);
  // 새 추천이나 음성 목록 변경 때문에 진행 중인 낭독 음성이 바뀌지 않도록 한다.
  if (status !== 'playing' || (!online && !voiceRef.current?.local)) voiceRef.current = available;
  const voice = voiceRef.current;

  useEffect(() => {
    if (!ttsSupported()) return setVoices([]);
    const unwatch = watchVoices(setVoices);
    const on = () => setOnline(navigator.onLine);
    addEventListener('online', on);
    addEventListener('offline', on);
    return () => {
      unwatch();
      removeEventListener('online', on);
      removeEventListener('offline', on);
    };
  }, []);
  // 온라인 음성을 고른 채 오프라인이 되면 기기 내장 음성으로 바꿔 읽는다
  useEffect(() => {
    const want = voices?.find((v) => v.id === p.prefs.voice);
    if (want && !want.local && !online && voice) props.current.toast(`오프라인이라 기기 내장 음성 ‘${voice.name}’ 으로 읽습니다`);
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 현재 절 강조 · 자동 스크롤 (사용자가 직접 스크롤하는 중에는 끌고 가지 않음) ──
  useEffect(() => {
    const mark = () => (userScrollAt.current = Date.now());
    const key = (e: KeyboardEvent) => /^(Arrow|Page|Home|End| )/.test(e.key) && mark();
    addEventListener('wheel', mark, { passive: true });
    addEventListener('touchmove', mark, { passive: true });
    addEventListener('keydown', key);
    return () => {
      removeEventListener('wheel', mark);
      removeEventListener('touchmove', mark);
      removeEventListener('keydown', key);
    };
  }, []);
  const show = useCallback((v: number | null, force = false) => {
    document.querySelectorAll('.verse.tts-cur').forEach((e) => e.classList.remove('tts-cur'));
    if (v == null) return setOffView(false);
    const el = document.getElementById(`v${v}`);
    if (!el) return;
    el.classList.add('tts-cur');
    const r = el.getBoundingClientRect();
    const visible = r.top >= 70 && r.bottom <= innerHeight - 90;
    if (!visible && (force || Date.now() - userScrollAt.current > 5000)) {
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      setOffView(false);
    } else setOffView(!visible);
  }, []);
  useEffect(() => () => show(null), [show]);
  useEffect(() => {
    if (cur == null) return;
    const t = () => {
      const el = document.getElementById(`v${cur}`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      setOffView(!(r.bottom > 70 && r.top < innerHeight - 90));
    };
    addEventListener('scroll', t, { passive: true });
    return () => removeEventListener('scroll', t);
  }, [cur]);

  const stop = useCallback((msg?: string) => {
    run.current++;
    if (ttsSupported()) window.speechSynthesis.cancel();
    setStatus('idle');
    st.current.advancing = false;
    show(null);
    setCur(null);
    if (msg) props.current.toast(msg);
  }, [show]);

  /** from 절부터 range 끝까지 읽기 */
  const play = useCallback(
    async (from: number) => {
      if (!voiceRef.current) return;
      const id = ++run.current;
      window.speechSynthesis.cancel();
      const verses = props.current.text.verses;
      const rg = st.current.range!;
      setStatus('playing');
      let v = from;
      // 장 처음부터면 책·장 이름을 먼저
      if (from === verses[0]?.v && rg.kind === 'chapter') {
        const r = speakOnce(props.current.chapterLabel, voiceRef.current.voice, prefsRef.current.rate);
        await r.done;
        if (id !== run.current) return;
        await wait(300 / prefsRef.current.rate);
      }
      while (id === run.current) {
        const verse = verses.find((x) => x.v === v);
        if (!verse || v > rg.to) {
          // 범위 끝
          const pr = prefsRef.current;
          if (sleep === 'chapter') return stop('취침 타이머 — 이 장 끝에서 멈췄습니다');
          if (pr.repeat) {
            v = rg.from;
            continue;
          }
          if (rg.kind === 'chapter' && pr.continuous) {
            st.current.advancing = true;
            if (!props.current.onAdvance()) stop('성경 끝까지 읽었습니다');
            return;
          }
          return stop();
        }
        if (sleepAt && Date.now() >= sleepAt) return stop('취침 타이머 — 낭독을 멈췄습니다');
        // 떨어진 절을 고른 경우: 고르지 않은 절은 건너뜀
        if (rg.only && !rg.only.includes(v)) {
          v++;
          continue;
        }
        st.current.cur = v;
        setCur(v);
        show(v);
        props.current.save({ last: { key: props.current.chapterKey, verse: v } });
        const body = speakText(verse.t);
        const text = prefsRef.current.numbers ? `${v}절. ${body}` : body;
        let ok = true;
        for (const part of chunks(text)) {
          let tries = 0;
          for (;;) {
            const current = voiceRef.current;
            if (!current) return stop('이 환경에서 쓸 수 있는 한국어 음성을 선택한 뒤 이어 들어 주세요');
            const r = await speakOnce(part, current.voice, prefsRef.current.rate).done;
            if (id !== run.current) return;
            if (r.kind === 'end') {
              st.current.errors = 0;
              break;
            }
            if (r.kind === 'cancel') return;
            window.speechSynthesis.cancel();
            tries++;
            st.current.errors++;
            // 온라인 음성이 네트워크로 실패하면 기기 내장 음성으로 바꿔 다시
            if (r.kind === 'error' && voiceRef.current && !voiceRef.current.local && voices) {
              const local = pickVoice(voices, undefined, false);
              if (local) {
                voiceRef.current = local;
                props.current.toast(`온라인 음성을 쓸 수 없어 기기 내장 음성 ‘${local.name}’ 으로 바꿨습니다`);
                continue;
              }
            }
            if (st.current.errors >= 4) return stop(`음성 엔진이 응답하지 않아 낭독을 멈췄습니다 (${r.detail ?? r.kind}) — 다시 재생해 보세요`);
            if (tries >= 2) {
              ok = false;
              break;
            }
            await wait(400);
          }
          if (!ok) break;
        }
        if (!ok) props.current.toast(`${props.current.verseLabel(v)} 을(를) 읽지 못해 건너뜁니다`);
        await wait(380 / prefsRef.current.rate);
        v++;
      }
    },
    [show, stop, sleep, sleepAt, voices],
  );
  const playRef = useRef(play);
  playRef.current = play;

  // 새 요청 (장 듣기 · 이 절부터 · 고른 절)
  useEffect(() => {
    if (!p.request || !voices || !p.text || handled.current === p.request.seq) return;
    if (!voices.length) return;
    handled.current = p.request.seq;
    const last = p.text.verses[p.text.verses.length - 1]?.v ?? 1;
    const rg = { from: p.request.from, to: Math.min(p.request.to ?? last, last), kind: p.request.kind, only: p.request.only && p.request.only.length > 1 ? p.request.only : undefined };
    st.current.range = rg;
    setRange(rg);
    setMini(false);
    void playRef.current(rg.from);
  }, [p.request?.seq, voices, !!p.text]); // eslint-disable-line react-hooks/exhaustive-deps

  // 장이 바뀜: 연속 재생이면 새 장 처음부터, 사용자가 옮긴 것이면 멈춤
  useEffect(() => {
    if (!p.text || st.current.key === p.chapterKey) return;
    st.current.key = p.chapterKey;
    if (st.current.advancing) {
      st.current.advancing = false;
      const rg = { from: p.text.verses[0]?.v ?? 1, to: p.text.verses[p.text.verses.length - 1]?.v ?? 1, kind: 'chapter' as const };
      st.current.range = rg;
      setRange(rg);
      void playRef.current(rg.from);
    } else if (status !== 'idle') {
      stop('다른 장으로 옮겨 낭독을 멈췄습니다 — ‘말씀 듣기’ 로 이 장을 들을 수 있습니다');
      setRange(null);
    }
  }, [p.chapterKey, p.text]); // eslint-disable-line react-hooks/exhaustive-deps

  // 다른 앱으로 전환·화면 잠금 뒤 돌아왔을 때 엔진이 멈춰 있으면 그 절부터 이어 읽기
  useEffect(() => {
    const vis = () => {
      if (document.visibilityState !== 'visible' || status !== 'playing') return;
      window.setTimeout(() => {
        if (status === 'playing' && !window.speechSynthesis.speaking && st.current.cur != null) {
          props.current.toast('화면을 떠난 동안 낭독이 멈췄습니다 — 그 절부터 이어 읽습니다');
          void playRef.current(st.current.cur);
        }
      }, 600);
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [status]);

  // 취침 타이머
  useEffect(() => {
    if (!sleep || sleep === 'chapter') return setSleepAt(null);
    const at = Date.now() + Number(sleep) * 60000;
    setSleepAt(at);
    const t = window.setTimeout(() => stop('취침 타이머 — 낭독을 멈췄습니다'), Number(sleep) * 60000);
    return () => window.clearTimeout(t);
  }, [sleep, stop]);

  // 닫으면 멈춤
  useEffect(() => () => {
    run.current++;
    if (ttsSupported()) window.speechSynthesis.cancel();
  }, []);

  const pause = () => {
    run.current++;
    window.speechSynthesis.cancel();
    setStatus('paused');
  };
  const resume = () => void play(st.current.cur ?? range?.from ?? 1);
  const step = (d: number) => {
    const vs = text.verses.map((x) => x.v);
    const at = vs.indexOf(st.current.cur ?? range?.from ?? vs[0]);
    const next = vs[Math.max(0, Math.min(vs.length - 1, at + d))];
    if (range && (next < range.from || next > range.to)) setRange((r) => (r ? { ...r, from: Math.min(r.from, next), to: Math.max(r.to, next) } : r));
    if (st.current.range) st.current.range = { ...st.current.range, from: Math.min(st.current.range.from, next), to: Math.max(st.current.range.to, next) };
    st.current.cur = next;
    setCur(next);
    if (status === 'playing') void play(next);
    else show(next, true);
  };
  const restart = () => void play(range?.from ?? text.verses[0]?.v ?? 1);
  const preview = (v: VoiceInfo) => {
    if (!v.local && !window.confirm('미리 듣는 성경 예문이 음성 서비스 제공자에게 전송될 수 있습니다. 온라인으로 미리 듣겠습니까?')) return;
    if (status === 'playing') pause();
    window.speechSynthesis.cancel();
    void speakOnce(SAMPLE, v.voice, p.prefs.rate);
  };
  const choose = (v: VoiceInfo) => {
    if (!v.local && v.id !== consentedVoice) {
      if (!window.confirm(`${ONLINE_NOTICE}\n${v.name} 음성 사용에 동의하십니까?`)) return false;
      consentedVoice = v.id;
    }
    const switched = voiceRef.current?.id !== v.id;
    savePrefs({ voice: v.id });
    voiceRef.current = v;
    if (status === 'playing' && switched) void play(st.current.cur ?? 1);
    return true;
  };

  const total = range ? range.only?.length ?? range.to - range.from + 1 : 0;
  const done = range && cur != null ? (range.only ? range.only.filter((x) => x < cur).length : cur - range.from) + (status === 'idle' ? 1 : 0) : 0;
  const where = cur != null ? p.verseLabel(cur) : range ? p.verseLabel(range.from) : p.chapterLabel;

  if (voices && !voices.length) {
    return (
      <div className="tts tts-none" role="region" aria-label="말씀 듣기">
        <p>
          이 기기·브라우저에서 쓸 수 있는 <b>한국어 음성</b>이 없습니다. 기기 설정에서 한국어 음성(텍스트 음성 변환)을 설치하거나, 한국어 음성이 있는 브라우저(예: Edge·Chrome·Safari)에서 열어 주세요.
        </p>
        <button type="button" className="icon-btn" aria-label="말씀 듣기 닫기" onClick={p.onClose}>
          ✕
        </button>
      </div>
    );
  }
  if (mini) {
    return (
      <div className="tts tts-mini" role="region" aria-label="말씀 듣기 (작게)">
        <button type="button" className="tts-play" aria-label={status === 'playing' ? '일시정지' : '재생'} onClick={status === 'playing' ? pause : resume}>
          {status === 'playing' ? '❚❚' : '▶'}
        </button>
        <button type="button" className="tts-where" onClick={() => setMini(false)} title="재생기 크게">
          {where}
        </button>
      </div>
    );
  }
  return (
    <div className="tts" role="region" aria-label="말씀 듣기">
      <div className="tts-main">
        <button type="button" className="tts-btn" aria-label="이전 절" title="이전 절" onClick={() => step(-1)}>
          ⏮
        </button>
        <button type="button" className="tts-play" aria-label={status === 'playing' ? '일시정지' : status === 'paused' ? '이어 듣기' : '재생'} title={status === 'playing' ? '일시정지' : '재생'} onClick={status === 'playing' ? pause : resume} disabled={status !== 'playing' && !voice}>
          {status === 'playing' ? '❚❚' : '▶'}
        </button>
        <button type="button" className="tts-btn" aria-label="다음 절" title="다음 절" onClick={() => step(1)}>
          ⏭
        </button>
        <div className="tts-info">
          <span className="tts-where" aria-live="polite">
            {where}
            {status === 'paused' && <span className="tts-state"> · 일시정지</span>}
          </span>
          <span className="tts-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="낭독 진행">
            <span style={{ width: total ? `${(done / total) * 100}%` : 0 }} />
          </span>
          {onlineOffer && <button type="button" className="link-btn tts-offer" title={onlineOffer.name} onClick={() => {
            if (choose(onlineOffer) && status === 'idle') resume();
          }}>{pendingConsent ? '저장된 음성' : '추천 음성'} · {onlineOffer.name}</button>}
        </div>
        {offView && cur != null && (
          <button type="button" className="tts-btn tts-locate" title="낭독 위치로" aria-label="낭독 위치로" onClick={() => show(cur, true)}>
            ◎
          </button>
        )}
        <select className="tts-rate" aria-label="재생 속도" title="재생 속도" value={p.prefs.rate} onChange={(e) => (savePrefs({ rate: Number(e.target.value) }), status === 'playing' && void play(st.current.cur ?? 1))}>
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <button type="button" className={`tts-btn ${panel ? 'on' : ''}`} aria-label="음성·반복·타이머 설정" aria-expanded={panel} title="음성·반복·연속·타이머" onClick={() => setPanel(!panel)}>
          ⚙
        </button>
        <button type="button" className="tts-btn" aria-label="재생기 작게" title="작게" onClick={() => setMini(true)}>
          –
        </button>
        <button type="button" className="tts-btn" aria-label="말씀 듣기 닫기" title="닫기 (낭독 멈춤)" onClick={() => (stop(), p.onClose())}>
          ✕
        </button>
      </div>
      {!voice && !onlineOffer && !!voices?.length && <p className="tts-note tts-unavailable">
        {online ? '설정에서 온라인 음성을 선택한 뒤 재생할 수 있습니다.' : '오프라인에서 쓸 수 있는 한국어 기기 내장 음성이 없습니다.'}
      </p>}
      {panel && (
        <div className="tts-panel">
          <div className="tts-row">
            <button type="button" className="sm-btn" onClick={restart}>
              ↺ 다시 시작
            </button>
            <label className="tts-check">
              <input type="checkbox" checked={p.prefs.repeat} onChange={(e) => savePrefs({ repeat: e.target.checked })} /> {range?.kind === 'range' ? '고른 절 반복' : '이 장 반복'}
            </label>
            <label className="tts-check">
              <input type="checkbox" checked={p.prefs.continuous} onChange={(e) => savePrefs({ continuous: e.target.checked })} /> 다음 장 이어서
            </label>
            <label className="tts-check">
              <input type="checkbox" checked={p.prefs.numbers} onChange={(e) => savePrefs({ numbers: e.target.checked })} /> 절 번호 읽기
            </label>
            <label className="tts-check">
              취침 타이머
              <select aria-label="취침 타이머" value={sleep} onChange={(e) => setSleep(e.target.value)}>
                {SLEEP.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="tts-voices" role="radiogroup" aria-label="음성">
            {(voices ?? []).map((v) => (
              <div key={v.id} className={`tts-voice ${voice?.id === v.id ? 'on' : ''}`}>
                <label>
                  <input type="radio" name="tts-voice" checked={voice?.id === v.id} disabled={!v.local && !online}
                    onChange={() => choose(v)}
                    onClick={() => { if (v.local && voice?.id === v.id && p.prefs.voice !== v.id) choose(v); }} />
                  <span className="tts-vname">{v.name}</span>
                  <span className={`tts-tag ${v.local ? 'local' : 'online'}`}>{v.local ? '기기 내장 · 오프라인 가능' : '온라인 · 인터넷 필요'}</span>
                  {v.gender && <span className="tts-tag">{v.gender}</span>}
                  {suggested === v && <span className="tts-tag rec">추천</span>}
                </label>
                <button type="button" className="link-btn" onClick={() => preview(v)} disabled={!v.local && !online} aria-label={`${v.name} 미리 듣기`}>
                  미리 듣기
                </button>
              </div>
            ))}
          </div>
          <p className="tts-note">
            기기·브라우저가 제공하는 음성만 씁니다 (외부 서버 없음). 온라인 음성은 읽는 성경 본문이 음성 서비스 제공자에게 전송될 수 있고, 개인 필기·연구·설교는 읽지 않습니다. 화면을 끄거나 다른 앱으로 바꾸면 기기에 따라 낭독이 멈출 수 있습니다 — 돌아오면 그 절부터 이어 읽습니다. 음성 품질은 기기마다 다르니 미리 듣고 고르세요.
          </p>
        </div>
      )}
    </div>
  );
}
