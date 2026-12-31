/* 합성 자료: 태그 · 백링크 · 자동 연결 · 활용된 설교가 많은 연구 하나와 긴 본문 */
const NOW = '2026-12-01T00:00:00.000Z';
const lnk = (id, t) => `<a data-bn="study/${id}">${t}</a>`;
const note = (id, title, rich, extra = {}) => ({ id, translationId: 'krv', book: 'JHN', chapter: 8, chapterKey: 'krv:JHN:8', createdAt: NOW, updatedAt: NOW, title, body: rich.replace(/<[^>]+>/g, ' '), rich, order: 0, refs: [{ book: 'JHN', chapter: 8, verse: 31, to: 36 }], ...extra });
const MAIN = '율법과 자유 — 하나님의 말씀과 인간의 참된 자유';
const R1 = '마음에 기록된 율법 — 새 언약과 인간의 내적 재창조';
const LONG = Array.from({ length: 24 }, (_, i) => `<h2>${i + 1}. 단락 제목</h2><p>본문 단락 ${i + 1}. 진리를 알지니 진리가 너희를 자유롭게 하리라 하신 말씀을 문맥 안에서 살핀다. 자유는 방종이 아니라 아들 안에서 누리는 관계의 회복이며, 율법은 그 길을 가리키는 등불로 남는다. 히브리어 תּוֹרָה 와 헬라어 ἐλευθερία 를 함께 읽는다.</p>`).join('');
const SEED = [
  note('cf-main', MAIN, `<p>율법과 자유를 묵상한다. 창세기 2:16-17, 시편 119:44-45, 예레미야 31:33, 로마서 8:2-4, 갈라디아서 5:13-14 를 함께 읽는다. ${R1} 과 이어서 본다.</p>${LONG}`, { tags: ['율법', '자유', '창조신학', '새 언약', '요한복음'], order: 0 }),
  note('cf-r1', R1, '<p>새 언약</p>', { order: 1 }),
  ...Array.from({ length: 7 }, (_, i) => note(`cf-b${i}`, `관련 연구 ${i + 1}`, `<p>${lnk('cf-main', MAIN)} 를 참조한다.</p>`, { order: 2 + i })),
];
const dump = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { r.result.close(); res(JSON.stringify(q.result.sort((a, b) => (a.id < b.id ? -1 : 1)))); }; }; }));
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
async function openNote(p, id) {
  const list = p.locator('.mode-extra', { hasText: '연구 목록' });
  if (!(await p.locator('.rx-item').count()) && (await list.count())) await list.click();
  await p.click(`.rx-item[data-rx="${id}"] .rx-item-main`);
  await p.waitForSelector(`.rx-editor[data-rx-editor="${id}"] .ProseMirror`);
  await p.waitForTimeout(400);
}
/** 자료를 넣고 요한복음 8장 연구 모드에서 노트를 연다 */
async function open(p, url, seed, id) {
  await p.goto(url); await ready(p);
  await p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction(['studyNotes', 'meta'], 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); const m = tx.objectStore('meta'); const g = m.get('settings'); g.onsuccess = () => m.put({ key: 'settings', value: { ...(g.result?.value ?? {}), last: { translationId: 'krv', book: 'JHN', chapter: 8, scrollY: 0 }, viewMode: 'study', guide: { auto: false, seen: [] } } }); tx.oncomplete = () => { r.result.close(); res(); }; }; }), seed);
  await p.reload(); await ready(p);
  await p.waitForFunction(() => document.querySelector('.ch-num')?.textContent === '8');
  await openNote(p, id);
}
module.exports = { SEED, MAIN, note, dump, open, openNote, ready };
