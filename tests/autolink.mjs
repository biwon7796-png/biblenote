// 자동 연결 순수 함수 시험 (브라우저 없음):  node --experimental-strip-types tests/autolink.mjs
import assert from 'node:assert/strict';
import { createAutoLinker, buildTitleIndex, scanMentions, titleKeys, isLinkableKey, linkKey, suggestDismissKey, verseDismissKey } from '../src/lib/autolink.ts';
import { linkHtml, extractLinks } from '../src/lib/knowledge.ts';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const N = (id, title, body = '', extra = {}) => ({ id, title, body, rich: `<p>${body}</p>`, updatedAt: '2026-12-01', ...extra });
const links = (g, id) => g.of(id).links;

t('고유 제목 자동 연결 · 노트 id 로만 잇는다', () => {
  const g = createAutoLinker(undefined, extractLinks)([N('a', '요한복음 1장 로고스', '본문'), N('b', '메모', '여기서 요한복음 1장 로고스 를 다시 본다')]);
  assert.deepEqual(links(g, 'b'), ['a']);
  assert.deepEqual(links(g, 'a'), []);
});
t('자동 백링크: 이 기록을 참조한 연구', () => {
  const g = createAutoLinker(undefined, extractLinks)([N('a', '창세기 서론 연구', ''), N('b', 'x1', '창세기 서론 연구 참고'), N('c', 'x2', '창세기 서론 연구 보기')]);
  assert.deepEqual(g.referrers('a').sort(), ['b', 'c']);
});
t('같은 제목이 여럿이면 자동 확정하지 않고 관련 연구 추천', () => {
  const g = createAutoLinker(undefined, extractLinks)([N('a', '언약의 구조', ''), N('b', '언약의 구조', ''), N('c', '메모', '언약의 구조 참고')]);
  assert.deepEqual(links(g, 'c'), []);
  assert.equal(g.of('c').suggest.length, 1);
  assert.deepEqual(g.of('c').suggest[0].ids.sort(), ['a', 'b']);
});
t('수동 연구 연결이 있는 대상은 자동으로 또 잇지 않는다 (중복 없음)', () => {
  const rich = `<p>${linkHtml({ kind: 'study', id: 'a' }, '언약의 구조')} 와 다른 글</p>`;
  const g = createAutoLinker(undefined, extractLinks)([N('a', '언약의 구조', ''), { ...N('c', '메모', '언약의 구조 와 다른 글'), rich }]);
  assert.deepEqual(links(g, 'c'), []);
});
t('해제한 연결은 다시 만들지 않는다 · 해제 안 한 것은 그대로', () => {
  const notes = [N('a', '언약의 구조 연구', ''), N('d', '다른 연구 제목', ''), N('c', '메모', '언약의 구조 연구 그리고 다른 연구 제목')];
  const lk = createAutoLinker(undefined, extractLinks);
  assert.deepEqual(links(lk(notes), 'c').sort(), ['a', 'd']);
  const g = lk(notes, new Set([linkKey('c', 'a')]));
  assert.deepEqual(links(g, 'c'), ['d']);
  assert.deepEqual(g.referrers('a'), []);
  // 노트가 고쳐져도 해제는 유지
  assert.deepEqual(links(lk(notes.map((x) => (x.id === 'c' ? { ...x, body: x.body + ' 추가', updatedAt: 'later' } : x)), new Set([linkKey('c', 'a')])), 'c'), ['d']);
});
t('추천·성구도 해제 키로 숨긴다', () => {
  const v = { book: 'GEN', c1: 22, v1: 1 };
  const notes = [N('a', '언약의 구조', ''), N('b', '언약의 구조', ''), N('c', '메모', '언약의 구조 · 창 22:1')];
  const lk = createAutoLinker(() => [v], extractLinks);
  const g = lk(notes, new Set([suggestDismissKey('c', '언약의 구조'), verseDismissKey('c', v)]));
  assert.equal(g.of('c').suggest.length, 0);
  assert.equal(g.of('c').verses.length, 0);
  assert.equal(lk(notes).of('c').verses.length, 1);
});
t('제목 변경: 새 제목으로 따라가고 옛 제목 글자는 더 잇지 않음', () => {
  const lk = createAutoLinker(undefined, extractLinks);
  const body = '언약의 구조 연구 를 참고';
  assert.deepEqual(links(lk([N('a', '언약의 구조 연구', ''), N('c', '메모', body)]), 'c'), ['a']);
  assert.deepEqual(links(lk([N('a', '완전히 새 제목입니다', ''), N('c', '메모', body)]), 'c'), []);
  assert.deepEqual(links(lk([N('a', '완전히 새 제목입니다', ''), N('c', '메모', '완전히 새 제목입니다 를 참고', { updatedAt: 'x' })]), 'c'), ['a']);
});
t('대상 삭제: 연결과 역링크가 사라지고 오류 없음', () => {
  const lk = createAutoLinker(undefined, extractLinks);
  const notes = [N('a', '언약의 구조 연구', ''), N('c', '메모', '언약의 구조 연구')];
  assert.deepEqual(links(lk(notes), 'c'), ['a']);
  const g = lk([notes[1]]);
  assert.deepEqual(links(g, 'c'), []);
  assert.deepEqual(g.referrers('a'), []);
});
t('일반 단어 · 짧은 제목은 자동 연결하지 않는다', () => {
  assert.equal(isLinkableKey('하나님'), false);
  assert.equal(isLinkableKey('2024'), false);
  assert.equal(isLinkableKey('로고스 연구'), true);
  const g = createAutoLinker(undefined, extractLinks)([N('a', '하나님', ''), N('b', '은혜', ''), N('c', '메모', '하나님 은혜 하나님')]);
  assert.deepEqual(links(g, 'c'), []);
});
t('흔한 제목(전체의 30% 이상, 8개 이상 노트에 등장)은 자동 연결하지 않는다', () => {
  const notes = [N('t', '신앙 고백 요약', '')];
  for (let i = 0; i < 12; i++) notes.push(N('n' + i, '노트 ' + i, '신앙 고백 요약 이야기'));
  const g = createAutoLinker(undefined, extractLinks)(notes);
  assert.deepEqual(links(g, 'n0'), []);
  const few = createAutoLinker(undefined, extractLinks)([N('t', '신앙 고백 요약', ''), ...Array.from({ length: 3 }, (_, i) => N('m' + i, '노트 ' + i, '신앙 고백 요약'))]);
  assert.deepEqual(links(few, 'm0'), ['t']);
});
t('낱말 한가운데는 연결하지 않고, 한글 조사가 붙은 경우는 연결', () => {
  const ix = buildTitleIndex([N('a', '로고스 연구', '')]);
  assert.equal(scanMentions('나의로고스 연구', ix).size, 0);
  assert.equal(scanMentions('로고스 연구를 읽었다', ix).size, 1);
  assert.equal(scanMentions('xx 로고스 연구, 끝', ix).size, 1);
});
t('긴 제목이 우선 (겹치는 자리는 한 번만)', () => {
  const g = createAutoLinker(undefined, extractLinks)([N('a', '요한복음 개요 정리', ''), N('b', '요한복음 개요 정리 둘째', ''), N('c', '메모', '요한복음 개요 정리 둘째 를 보라')]);
  assert.deepEqual(links(g, 'c'), ['b']);
});
t('괄호 설명을 뗀 제목도 찾는다 (별칭)', () => {
  assert.deepEqual(titleKeys('요한복음 1장 연구 (로고스)'), ['요한복음 1장 연구 (로고스)', '요한복음 1장 연구']);
  const g = createAutoLinker(undefined, extractLinks)([N('a', '요한복음 1장 연구 (로고스)', ''), N('c', '메모', '요한복음 1장 연구 참고')]);
  assert.deepEqual(links(g, 'c'), ['a']);
});
t('자기 자신은 잇지 않는다', () => {
  const g = createAutoLinker(undefined, extractLinks)([N('a', '언약의 구조 연구', '언약의 구조 연구 자기 언급')]);
  assert.deepEqual(links(g, 'a'), []);
});
t('비파괴: 입력 노트를 바꾸지 않는다', () => {
  const notes = [N('a', '언약의 구조 연구', ''), N('c', '메모', '언약의 구조 연구')];
  const before = JSON.stringify(notes);
  createAutoLinker(undefined, extractLinks)(notes, new Set(['x']));
  assert.equal(JSON.stringify(notes), before);
});
t('성구 인식은 주입된 인식기로 (오프라인 · 외부 서비스 없음)', () => {
  const g = createAutoLinker((text) => (text.includes('창 1:1') ? [{ book: 'GEN', c1: 1, v1: 1 }] : []), extractLinks)([N('a', '제목 하나 둘', '창 1:1 을 본다')]);
  assert.deepEqual(g.of('a').verses, [{ book: 'GEN', c1: 1, v1: 1 }]);
});
t('성능: 연구 노트 3000개 — 전체 계산과 한 노트만 고친 재계산', () => {
  const notes = [];
  for (let i = 0; i < 3000; i++) notes.push(N('n' + i, `연구 제목 번호 ${i} ${'가나다라마바사'.slice(i % 5)}`, `본문 ${'로고스 은혜 구원 '.repeat(60)} 연구 제목 번호 ${(i * 7) % 3000} `.repeat(2)));
  const lk = createAutoLinker(undefined, extractLinks);
  let t0 = performance.now();
  const g = lk(notes);
  const full = performance.now() - t0;
  notes[5] = { ...notes[5], body: notes[5].body + ' 추가', updatedAt: 'later' };
  t0 = performance.now();
  lk(notes);
  const inc = performance.now() - t0;
  console.log(`   전체 ${full.toFixed(0)}ms · 한 노트 수정 후 ${inc.toFixed(0)}ms`);
  assert.ok(full < 6000, `전체 ${full}`);
  assert.ok(inc < 1500, `증분 ${inc}`);
  assert.ok(g.of('n0'));
});
console.log(`autolink: ${n}/17`);
process.exit(n === 17 ? 0 : 1);
