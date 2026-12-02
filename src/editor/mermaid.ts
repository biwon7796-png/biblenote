/**
 * Mermaid 다이어그램 — 이 기기에서만 그린다 (외부 서버 · 유료 API 없음).
 *
 *  - 라이브러리는 처음 쓸 때만 불러온다(지연 로딩). 한 번 받은 묶음은 서비스 워커가 기기에 저장해 오프라인에서도 쓴다.
 *  - securityLevel 'strict': 글자 칸의 HTML 을 그대로 쓰지 않고, click · 링크 같은 상호작용을 끈다.
 *  - 글자는 HTML 칸(foreignObject)이 아니라 SVG 글자로 그린다 → 결과를 PNG 로 굽고(캔버스 오염 없음) 스크립트는 남지 않는다.
 *  - 다이어그램의 글자 · 연결 · 방향은 원본 코드 그대로다 — 코드를 고치거나 짐작해 만들지 않는다. 원본 코드는 그림과 함께 보존한다.
 */
import { importSvg } from './images';

const START =
  /^(graph|flowchart|sequenceDiagram|classDiagram(-v2)?|stateDiagram(-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|gitGraph|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|sankey(-beta)?|xychart(-beta)?|block(-beta)?|packet(-beta)?|kanban|architecture(-beta)?|treemap(-beta)?|radar(-beta)?|venn(-beta)?|ishikawa(-beta)?)\b/;
/** 지원 대상으로 안내하는 종류 (흐름도 · 순서도 · 계보도 · 마인드맵 · 관계도 · 타임라인 · 시퀀스) — 그 밖의 Mermaid 종류도 그려 본다 */
export const MERMAID_KINDS = ['flowchart', 'graph', 'mindmap', 'erDiagram', 'classDiagram', 'timeline', 'sequenceDiagram', 'stateDiagram'];
export const MAX_MERMAID = 20000;

/** 코드의 첫 의미 있는 줄 (머리말 --- … --- · %% 주석 · %%{init}%% 지시문 건너뜀) */
function firstLine(code: string): string {
  let s = code.replace(/\r\n?/g, '\n').trim();
  if (s.startsWith('---')) {
    const end = s.indexOf('\n---', 3);
    if (end > 0) s = s.slice(end + 4);
  }
  for (const l of s.split('\n')) {
    const t = l.trim();
    if (!t || t.startsWith('%%')) continue;
    return t;
  }
  return '';
}
/** Mermaid 코드인지 (첫 줄이 다이어그램 종류 이름) */
export function looksMermaid(code: string | null | undefined): boolean {
  if (!code || code.length > MAX_MERMAID) return false;
  return START.test(firstLine(code));
}
export const mermaidKind = (code: string) => START.exec(firstLine(code))?.[1] ?? '';

type MermaidApi = typeof import('mermaid')['default'];
let api: Promise<MermaidApi> | null = null;
function load(): Promise<MermaidApi> {
  api ??= import('mermaid')
    .then((m) => {
      const mm = m.default;
      mm.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'neutral',
        htmlLabels: false,
        flowchart: { htmlLabels: false, useMaxWidth: false },
        sequence: { useMaxWidth: false },
        // 그림은 이미지로 굽는다 — 그때도 같은 글꼴로 그려지도록 기기 글꼴만 쓴다 (웹 글꼴은 이미지 안에서 쓰이지 않음)
        fontFamily: "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans CJK KR', 'Noto Sans KR', 'Nanum Gothic', sans-serif",
        maxTextSize: MAX_MERMAID,
        suppressErrorRendering: true,
      } as Parameters<MermaidApi['initialize']>[0]);
      return mm;
    })
    .catch((e) => {
      api = null;
      throw new Error(navigator.onLine === false ? 'Mermaid 그리기 도구를 아직 이 기기에 받지 않았습니다 — 인터넷에 연결된 상태에서 한 번 쓰면 그 뒤로는 오프라인에서도 됩니다.' : `Mermaid 그리기 도구를 불러오지 못했습니다 (${(e as Error).message})`);
    });
  return api;
}

let seq = 0;
// 동시에 여러 개를 그리면 Mermaid 의 임시 요소가 섞일 수 있어 하나씩
let queue: Promise<unknown> = Promise.resolve();

/** Mermaid 코드 → SVG 문자열 (문법 오류면 사용자에게 보일 설명과 함께 실패) */
export function renderMermaidSvg(code: string): Promise<string> {
  const run = async () => {
    if (!looksMermaid(code)) throw new Error('Mermaid 다이어그램 코드가 아닙니다 (첫 줄이 flowchart · sequenceDiagram · mindmap 같은 종류 이름이어야 합니다).');
    const mm = await load();
    try {
      await mm.parse(code);
    } catch (e) {
      throw new Error(`Mermaid 코드 문법 오류 — 다이어그램을 임의로 고치거나 만들지 않았습니다.\n${String((e as Error)?.message ?? e).slice(0, 400)}`);
    }
    const id = `bn-mmd-${Date.now().toString(36)}-${++seq}`;
    try {
      const { svg } = await mm.render(id, code);
      return svg;
    } finally {
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

/** Mermaid 코드 → 저장한 이미지 정보 (+ 원본 코드) */
export async function renderMermaid(code: string) {
  const svg = await renderMermaidSvg(code);
  const r = await importSvg(svg, 'diagram');
  return { ...r, mermaid: code.trim() };
}
