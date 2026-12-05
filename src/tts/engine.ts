/**
 * 말씀 듣기 — 브라우저 표준 Web Speech API(SpeechSynthesis)만 쓴다. 외부 서버·유료 API·비공식 TTS 접속 없음.
 *
 * 음성은 기기·브라우저가 실제로 알려 주는 목록(getVoices)만 쓴다. 브라우저 이름으로 ‘자연 음성이 있다’ 고 단정하지 않는다.
 *  - localService = true  → 기기 내장 음성 (오프라인에서도 낭독 가능)
 *  - localService = false → 온라인 음성 (인터넷 필요, 읽을 본문이 음성 서비스 제공자에게 전송될 수 있음)
 * 성별은 API가 알려 주지 않으므로 공식 음성 목록과 일치할 때만 표시한다.
 */
export interface VoiceInfo {
  id: string;
  name: string;
  lang: string;
  local: boolean;
  gender: '여성' | '남성' | null;
  /** 추천 점수 (높을수록 먼저) */
  score: number;
  voice: SpeechSynthesisVoice;
}

// Microsoft의 Windows 및 Azure 공개 음성 목록에 있는 한국어 모델만 사용한다.
const MICROSOFT_GENDER = new Map<string, NonNullable<VoiceInfo['gender']>>([
  ['sunhi', '여성'], ['injoon', '남성'], ['hyunsu', '남성'], ['jimin', '여성'],
  ['seohyeon', '여성'], ['bongjin', '남성'], ['gookmin', '남성'], ['yujin', '여성'],
  ['heami', '여성'], ['soonbok', '여성'], ['haena', '여성'],
]);

const microsoftName = /^Microsoft\s+([a-z]+)(?:\s+(?:Online\s+)?\(Natural\))?(?:\s+[-–]\s+Korean\s+\((?:Korea|Korean)\))?$/i;
const modelId = /^ko-KR-([a-z]+?)(?:MultilingualNeural|Neural|:DragonHDLatestNeural|:MAI-Voice-2)$/i;

function knownGender(voice: SpeechSynthesisVoice): VoiceInfo['gender'] {
  const model = microsoftName.exec(voice.name)?.[1] ?? modelId.exec(voice.name)?.[1] ?? modelId.exec(voice.voiceURI)?.[1];
  return model ? MICROSOFT_GENDER.get(model.toLowerCase()) ?? null : null;
}

export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/** 목록이 처음 나타나거나 갱신될 때마다 알린다. 처음 빈 목록은 최대 3초 기다린다. */
export function watchVoices(onChange: (voices: VoiceInfo[]) => void): () => void {
  const synth = window.speechSynthesis;
  let reported = false;
  const read = (force = false) => {
    const voices = synth.getVoices();
    if (!reported && !force && !voices.length) return;
    reported = true;
    onChange(toInfo(voices));
  };
  const changed = () => read();
  synth.addEventListener('voiceschanged', changed);
  read();
  const timer = window.setTimeout(() => { if (!reported) read(true); }, 3000);
  return () => {
    window.clearTimeout(timer);
    synth.removeEventListener('voiceschanged', changed);
  };
}

function toInfo(all: SpeechSynthesisVoice[]): VoiceInfo[] {
  return all
    .filter((v) => /^ko(\b|[-_])/i.test(v.lang))
    .map((v) => {
      const name = v.name;
      // 추천: 이름에 ‘Natural·Neural·Premium·Enhanced·Online’ 처럼 품질을 밝힌 음성 → 기기 기본(default) → 기기 내장
      // (점수는 고르는 순서일 뿐, 실제 품질은 듣고 판단한다)
      let score = 0;
      if (/natural|neural|premium|enhanced|wavenet/i.test(name)) score += 30;
      if (/online/i.test(name)) score += 10;
      if (v.default) score += 5;
      if (v.localService) score += 3;
      if (/compact|espeak/i.test(name)) score -= 20;
      return { id: v.voiceURI || name, name, lang: v.lang, local: v.localService, gender: knownGender(v), score, voice: v };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** 저장된 음성 → 지금 쓸 음성 (없거나 오프라인이면 기기 내장 한국어 음성으로 폴백) */
export function pickVoice(list: VoiceInfo[], wanted: string | undefined, online: boolean): VoiceInfo | null {
  const usable = online ? list : list.filter((v) => v.local);
  // 사용자가 고르기 전에는 기기 내장 음성부터 (본문을 밖으로 보내지 않고 오프라인에서도 되는 쪽)
  return usable.find((v) => v.id === wanted) ?? usable.find((v) => v.local) ?? null;
}

/** 실제 노출된 모델을 추천한다. Google 한국어는 별도 후보이며 자연 음성으로 분류하지 않는다. */
export function recommended(list: VoiceInfo[], online: boolean): VoiceInfo | null {
  const natural = (v: VoiceInfo) => {
    const name = microsoftName.exec(v.name)?.[1];
    if (name && MICROSOFT_GENDER.has(name.toLowerCase()) && /\(Natural\)/i.test(v.name)) return true;
    return [v.name, v.voice.voiceURI].some((value) => {
      const model = modelId.exec(value)?.[1];
      return !!model && MICROSOFT_GENDER.has(model.toLowerCase());
    });
  };
  const googleKorean = (v: VoiceInfo) => /^Google\s+(?:한국의|한국어|Korean)(?:\s*\((?:대한민국|한국|South Korea|Korea)\))?$/i.test(v.name);
  if (online) {
    const remote = list.find((v) => !v.local && natural(v)) ?? list.find((v) => !v.local && googleKorean(v));
    if (remote) return remote;
  }
  return list.find((v) => v.local && natural(v)) ?? null;
}

/**
 * 낭독용 글자: 화면의 본문은 그대로 두고, 읽을 때만 기호를 정리한다.
 *  - 괄호·따옴표 등 소리 내지 않는 기호 제거, 여러 칸 공백 정리
 *  - 절 번호 낭독을 켜면 앞에 ‘N절.’
 */
export function speakText(t: string): string {
  return t
    .replace(/[「」『』《》〈〉【】\[\]{}<>]/g, ' ')
    .replace(/[()]/g, ', ')
    .replace(/\s*,\s*,/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 긴 절을 자연스러운 단위로 나눈다 — 문장(. ? ! 다 니라 …) 끝에서 먼저, 그래도 길면 쉼표·‘~하고/~하여’ 뒤에서.
 * 브라우저 음성 엔진은 아주 긴 발화를 도중에 멈추는 일이 있어 한 덩어리를 대략 160자 안쪽으로 둔다.
 */
export function chunks(text: string, max = 160): string[] {
  const out: string[] = [];
  const sentences = text.split(/(?<=[.?!。]|니라|니이다|도다|리라|노라|하라)\s+/u).filter(Boolean);
  for (const s of sentences) {
    if (s.length <= max) {
      out.push(s);
      continue;
    }
    let rest = s;
    while (rest.length > max) {
      const head = rest.slice(0, max);
      const cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf(' 하고 '), head.lastIndexOf('며 '), head.lastIndexOf('고 '), head.lastIndexOf(' '));
      const at = cut > max * 0.4 ? cut + 1 : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/**
 * 발화 하나를 재생하고 끝나기를 기다린다. 오류·엔진 멈춤을 구분해 돌려준다.
 *  - 'end'      정상 종료
 *  - 'cancel'   사용자가 멈춤·건너뜀 (cancel())
 *  - 'error'    엔진 오류 (network·synthesis-failed 등)
 *  - 'stall'    시작하거나 끝나지 않고 멈춤 (긴 낭독 중 일부 브라우저에서) → 호출한 쪽이 다시 시도
 */
export function speakOnce(text: string, voice: SpeechSynthesisVoice | null, rate: number, onBoundary?: (charIndex: number) => void): { done: Promise<{ kind: 'end' | 'cancel' | 'error' | 'stall'; detail?: string }> } {
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice?.lang ?? 'ko-KR';
  if (voice) u.voice = voice;
  u.rate = rate;
  u.pitch = 1;
  let settled = false;
  const done = new Promise<{ kind: 'end' | 'cancel' | 'error' | 'stall'; detail?: string }>((res) => {
    const finish = (r: { kind: 'end' | 'cancel' | 'error' | 'stall'; detail?: string }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(startT);
      window.clearTimeout(endT);
      res(r);
    };
    // 예상 낭독 시간의 3배 + 여유를 넘겨도 끝나지 않으면 멈춘 것으로 본다
    const expect = (text.length * 180) / Math.max(0.5, rate) + 4000;
    let endT = 0;
    const startT = window.setTimeout(() => finish({ kind: 'stall', detail: 'no-start' }), 8000);
    u.onstart = () => {
      window.clearTimeout(startT);
      endT = window.setTimeout(() => finish({ kind: 'stall', detail: 'no-end' }), expect * 3);
    };
    u.onend = () => finish({ kind: 'end' });
    u.onerror = (e) => finish({ kind: e.error === 'canceled' || e.error === 'interrupted' ? 'cancel' : 'error', detail: e.error });
    u.onboundary = (e) => onBoundary?.(e.charIndex);
  });
  synth.speak(u);
  return { done };
}
