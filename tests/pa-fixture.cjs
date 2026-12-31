/* 출력 검증용 합성 연구 자료 (실제 사용자 연구 아님). 겹친 서식 · 표 · 긴 글 · 원어 · 특수 기호를 한 번씩 담는다. */
const now = '2026-12-31T00:00:00.000Z';
const base = { translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: now, updatedAt: now };
const HEB = ['בְּרֵאשִׁית', 'בָּרָא', 'אֱלֹהִים', 'הַשָּׁמַיִם', 'וּבְתוֹרָתֶךָ', 'מֶלֶךְ', 'יִשְׂרָאֵ֑ל'];
const GRK = ['Ἐν', 'ἀρχῇ', 'ἦν', 'ὁ', 'λόγος', 'ᾧ', 'ῥῆμα'];
const LONG = Array.from({ length: 60 }, (_, i) => `장문 ${i + 1}번째 문장은 창 1:${(i % 31) + 1}의 창조 기사를 차례로 살피며 빠진 글이 없는지 확인한다.`).join(' ');
const rich = [
  '<h2>핵심 연구</h2>',
  `<p>${HEB[0]} · ${GRK.slice(0, 2).join(' ')} · 한글 혼용</p>`,
  `<p>히브리어 ${HEB.join(' ')} 다음에 숫자 12와 한글이 이어지고, 헬라어 ${GRK.join(' ')} 다음에 34절이 이어진다.</p>`,
  '<p>앞 <strong>굵게 <em>겹친 기울임</em></strong> <em>기울임 </em>뒤 <u data-color="#B83232">붉은 밑줄</u> <mark data-color="#FBE38E">노란 형광</mark> <span style="color: #305EA8">파란 글자</span> H<sub>2</sub>O x<sup>2</sup></p>',
  '<p>기호 보존: 별표 * 하나, ** 둘, 역슬래시 \\ 그리고 {heb|괄호} [^가짜각주] 17*–38* 끝</p>',
  '<blockquote><p>“태초에 하나님이 천지를 창조하시니라” (창 1:1)</p><p>연구 인용문 둘째 문단</p></blockquote>',
  '<ul><li><p>목록 하나</p></li><li><p>목록 둘</p><ul><li><p>안쪽 목록</p></li></ul></li></ul>',
  '<ol start="3"><li><p>세 번째부터</p></li><li><p>네 번째</p></li></ol>',
  '<ol><li><p>차례 하나</p></li><li><p>차례 둘</p></li></ol>',
  '<table><tbody><tr><th>낱말</th><th>뜻</th><th>절</th></tr>' + Array.from({ length: 14 }, (_, i) => `<tr><td>${HEB[i % 7]}</td><td>표 칸 내용 ${i + 1}</td><td>1:${i + 1}</td></tr>`).join('') + '<tr><td colspan="2">병합된 칸</td><td>끝</td></tr></tbody></table>',
  '<h2>더 깊은 연구</h2>', `<p>${LONG}</p>`, '<hr>', '<p>첫 줄<br>둘째 줄</p>',
  '<p style="text-align: center">가운데 문단</p>', '<pre><code>code  line * 1\nline [^a] 2</code></pre>',
].join('');
module.exports = {
  HEB, GRK, LONG,
  studyNotes: [
    { ...base, id: 'editorial-proof', title: '창조 본문 연구', body: '긴 연구 본문', rich, order: 1, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], sources: [
      { resourceId: 'synthetic', title: '합성 연구 자료', author: 'QA', page: 12, text: '테스트 발췌', at: now },
      { resourceId: 'synthetic', title: '합성 연구 자료', author: 'QA', page: 12, locator: '둘째 단락', text: '테스트 발췌 2', at: now }] },
    { ...base, id: 'plain/한글 id', title: '서식 없는 옛 노트', body: '첫 줄 * 별표\n둘째 줄\n\n넷째 줄', order: 2 },
  ],
  underlines: [
    { ...base, id: 'u1', verse: 1, start: 0, end: 7, quote: '태초에 하나님', color: '#B83232' },
    { ...base, id: 'h1', verse: 2, start: 2, end: 12, quote: '', color: '#FBE7A1', kind: 'highlight' }],
  notes: [{ ...base, id: 'n1', verse: 1, underlineId: 'u1', text: '연결된 필기\n둘째 줄 필기', color: '#B83232', order: 1 }],
  /** 페이지 안에서 실행: IndexedDB 에 넣고 끝나면 돌아온다 */
  seed: (d) => new Promise((done, fail) => {
    const req = indexedDB.open('bible-study-notes');
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['studyNotes', 'underlines', 'notes'], 'readwrite');
      for (const k of ['studyNotes', 'underlines', 'notes']) for (const r of d[k]) tx.objectStore(k).put(r);
      tx.oncomplete = () => { db.close(); done(); };
      tx.onerror = () => fail(tx.error);
    };
  }),
};
