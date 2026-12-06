// Connected Knowledge 순수 함수 시험 (브라우저 없음):
//   node --experimental-strip-types tests/knowledge.mjs
import assert from 'node:assert/strict';
import { formatAddress, parseAddress, isValidId, extractLinks, linkHtml, buildBacklinks, backlinksOf, outgoing, sameVerseNotes, resolveTitle } from '../src/lib/knowledge.ts';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const ID = '0123456789abcdef0123456789abcdef';

t('주소 왕복: bn:study/ID ↔ {kind,id}', () => {
  const a = { kind: 'study', id: ID };
  assert.equal(formatAddress(a), `bn:study/${ID}`);
  assert.deepEqual(parseAddress(`bn:study/${ID}`), a);
  assert.deepEqual(parseAddress(`study/${ID}`), a);
});
t('잘못된 주소는 null (추측하지 않음)', () => {
  for (const bad of ['', 'bn:', 'bn:study', 'bn:foo/abc', 'bn:study/', 'bn:study/a b', 'bn:study/a/b', `bn:study/${'x'.repeat(65)}`, 'javascript:alert(1)', 'https://x.y/study/abc', null, 5, undefined])
    assert.equal(parseAddress(bad), null, String(bad));
});
t('id 검증: 기존 규칙과 동일 (영숫자 _ - 1~64자)', () => {
  assert.ok(isValidId(ID) && isValidId('a-b_C9'));
  assert.ok(!isValidId('') && !isValidId('a b') && !isValidId('한글') && !isValidId('x'.repeat(65)) && !isValidId(7));
});
t('링크 추출: data-bn 만, 잘못된 값은 제외, 글자 원문 보존', () => {
  const rich = `<p>보라 ${linkHtml({ kind: 'study', id: ID }, '로고스 <연구> & 요1')} 그리고 <a data-bn="evil/zzz">x</a> <a data-bn="study/a b">y</a> <a href="https://a.b">z</a></p>`;
  const ls = extractLinks(rich);
  assert.equal(ls.length, 1);
  assert.deepEqual(ls[0], { kind: 'study', id: ID, text: '로고스 <연구> & 요1' });
});
t('동일 링크 중복은 한 번, 자기 참조 제외', () => {
  const A = { id: 'a', rich: `${linkHtml({ kind: 'study', id: 'b' }, 'B')} ${linkHtml({ kind: 'study', id: 'b' }, 'B again')} ${linkHtml({ kind: 'study', id: 'a' }, 'self')}` };
  const B = { id: 'b', rich: linkHtml({ kind: 'study', id: 'a' }, 'A') };
  const C = { id: 'c', rich: '<p>없음</p>' };
  const m = buildBacklinks([A, B, C]);
  assert.deepEqual(backlinksOf(m, { kind: 'study', id: 'b' }), [{ from: 'a', text: 'B' }]);
  assert.deepEqual(backlinksOf(m, { kind: 'study', id: 'a' }), [{ from: 'b', text: 'A' }]);
  assert.deepEqual(backlinksOf(m, { kind: 'study', id: 'c' }), []);
});
t('역링크는 제목에 무관 (제목 변경에도 유지) · 입력 불변', () => {
  const notes = [{ id: 'a', title: '옛 제목', rich: linkHtml({ kind: 'study', id: 'b' }, '옛 제목') }, { id: 'b', title: 'B' }];
  const snap = JSON.stringify(notes);
  const before = backlinksOf(buildBacklinks(notes), { kind: 'study', id: 'b' });
  notes[1].title = '새 제목';
  const after = backlinksOf(buildBacklinks(notes), { kind: 'study', id: 'b' });
  assert.deepEqual(before, after);
  notes[1].title = 'B';
  assert.equal(JSON.stringify(notes), snap);
});
t('대상 삭제: 끊어진 링크로 분류되고 저장 글자는 그대로', () => {
  const a = { id: 'a', rich: `${linkHtml({ kind: 'study', id: 'b' }, '지운 노트')} ${linkHtml({ kind: 'study', id: 'c' }, '살아있음')}` };
  const o = outgoing(a, (x) => x.id === 'c');
  assert.deepEqual(o.broken.map((l) => l.text), ['지운 노트']);
  assert.deepEqual(o.live.map((l) => l.text), ['살아있음']);
  assert.deepEqual(resolveTitle(o.broken[0], () => undefined), { text: '지운 노트', broken: true });
  assert.deepEqual(resolveTitle(o.live[0], () => '새 이름'), { text: '새 이름', broken: false });
  assert.ok(a.rich.includes('지운 노트'));
});
t('같은 구절: 절이 하나라도 겹치는 다른 노트만', () => {
  const r = (c, v) => ({ book: 'JHN', chapter: c, verse: v });
  const x = { id: 'x', refs: [r(1, 1), r(1, 2)] };
  const notes = [x, { id: 'y', refs: [r(1, 2)] }, { id: 'z', refs: [r(2, 2)] }, { id: 'w' }];
  assert.deepEqual(sameVerseNotes(x, notes).map((q) => q.id), ['y']);
  assert.deepEqual(sameVerseNotes({ id: 'w' }, notes), []);
});
t('대량: 5,000 노트 링크 계산이 빠르다', () => {
  const notes = Array.from({ length: 5000 }, (_, i) => ({ id: `n${i}`, rich: linkHtml({ kind: 'study', id: `n${(i * 7 + 1) % 5000}` }, `t${i}`) }));
  const t0 = Date.now();
  const m = buildBacklinks(notes);
  assert.ok(m.size > 0 && Date.now() - t0 < 1500);
});
console.log(`knowledge: ${n}/${n}`);
