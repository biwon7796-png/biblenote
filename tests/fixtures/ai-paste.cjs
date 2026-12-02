/* AI 연구 결과 붙여넣기 시험 자료 — 실제 ChatGPT·Claude·Gemini 클립보드를 이 환경에서 얻을 수 없어,
 * 공개적으로 알려진 각 서비스의 복사 형식(선택 복사 = HTML, 복사 단추 = Markdown 텍스트)을 본뜬 **모의 자료**다.
 * 내용은 모두 이 시험을 위해 만든 합성 연구 문서다. */

const HEB = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';

/** ChatGPT 화면에서 끌어 선택해 복사할 때와 비슷한 HTML (클래스·data 속성·의미 태그) */
const CHATGPT_HTML = `<meta charset="utf-8"><div class="markdown prose w-full break-words dark:prose-invert light" data-message-author-role="assistant">
<h2 data-start="0">창세기 1:1 원어 연구</h2>
<p data-start="20">본문은 <strong>창조의 시작</strong>을 선언하며, <em>바라(בָּרָא)</em>는 하나님만을 주어로 갖는 동사입니다.<sup>1</sup></p>
<h3>1. 형태론 분석</h3>
<div class="overflow-x-auto"><table class="min-w-full"><thead><tr><th>히브리어</th><th>음역</th><th>어근</th><th>형태</th><th>뜻</th></tr></thead><tbody>
<tr><td dir="rtl">בְּרֵאשִׁית</td><td>bᵉrēʾšît</td><td>ראשׁ</td><td>전치사 + 명사 여성 단수</td><td>처음에</td></tr>
<tr><td dir="rtl">בָּרָא</td><td>bārāʾ</td><td>ברא</td><td>칼 완료 3인칭 남성 단수</td><td>창조하였다</td></tr>
<tr><td dir="rtl">אֱלֹהִים</td><td>ʾĕlōhîm</td><td>אלה</td><td>명사 남성 복수</td><td>하나님</td></tr>
</tbody></table></div>
<h3>2. 신학적 함의</h3>
<ol><li><p>창조주와 피조물의 구별</p><ul><li>하나님은 시간 이전에 계심</li><li>무로부터의 창조(<em>creatio ex nihilo</em>) 논의</li></ul></li><li><p>언약 신앙의 출발점</p></li></ol>
<blockquote><p>“태초에 하나님이 천지를 창조하시니라” (창 1:1, 개역한글)</p></blockquote>
<hr>
<pre><code class="language-text">${HEB}
${GRK}</code></pre>
<p>참고: <a href="https://www.example.org/study?id=1" target="_blank" rel="noopener">관련 연구 자료</a> · <a href="javascript:alert(1)">나쁜 링크</a></p>
</div>`;
const CHATGPT_TEXT = '창세기 1:1 원어 연구\n본문은 창조의 시작을 선언하며…';

/** Claude ‘복사’ 단추 — Markdown 텍스트만 (HTML 없음) */
const CLAUDE_MD = `# 요한복음 1:1 헬라어 통사론

요한복음 서문은 **로고스(λόγος)**의 선재성을 선언한다. *Ἐν ἀρχῇ* 는 창세기 1:1 칠십인역을 반향한다.

## 통사 분석

| 헬라어 | 품사 | 격·수 | 기능 |
|---|---|---|---|
| Ἐν ἀρχῇ | 전치사구 | 여격 단수 | 시간 부사어 |
| ἦν | 동사 | 미완료 3단 | 계속적 존재 |
| ὁ λόγος | 관사+명사 | 주격 단수 | 주어 |

## 해석의 쟁점

1. θεὸς ἦν ὁ λόγος 의 술어 명사
   - 관사 없는 θεός 의 의미
   - Colwell 규칙 논의
2. 서문의 구조 (교차대구)

> 태초에 말씀이 계시니라 이 말씀이 하나님과 함께 계셨으니 (요 1:1, 개역한글)

---

\`\`\`
${GRK}, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν
\`\`\`

### 참고문헌

- Brown, Raymond E. *The Gospel According to John I–XII*. New York: Doubleday, 1966.
- Wallace, Daniel B. *Greek Grammar Beyond the Basics*. Grand Rapids: Zondervan, 1996, 256–270.
- [Perseus Digital Library](https://www.perseus.tufts.edu/)
`;

/** Gemini 선택 복사와 비슷한 HTML — 인라인 스타일·고정 너비·배경색·웹 글꼴이 섞임 */
const GEMINI_HTML = `<meta charset="utf-8"><div style="font-family: 'Google Sans', Roboto, Arial; font-size: 16px; color: rgb(31, 31, 31); line-height: 28px; background-color: rgb(255, 255, 255);">
<h3 style="font-size: 22px; margin: 24px 0px 12px;"><b>성경 번역 비교 (창 1:1)</b></h3>
<table style="border-collapse: collapse; width: 640px; margin: 16px 0;"><tbody>
<tr><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224); background-color: rgb(248, 249, 250);"><b>번역</b></td><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224); background-color: rgb(248, 249, 250);"><b>본문</b></td></tr>
<tr><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224);">개역한글</td><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224);">태초에 하나님이 천지를 창조하시니라</td></tr>
<tr><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224);">KJV</td><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224);">In the beginning God created the heaven and the earth.</td></tr>
<tr><td style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224);">BHS</td><td dir="rtl" style="padding: 8px 12px; border: 1px solid rgb(218, 220, 224);">${HEB} אֵת הַשָּׁמַיִם וְאֵת הָאָרֶץ</td></tr>
</tbody></table>
<p style="margin: 0 0 16px;">핵심 동사 <span style="color: rgb(184, 50, 50); font-weight: 700;">בָּרָא</span>는 <span style="background-color: rgb(251, 227, 142);">하나님만 주어로</span> 씁니다.</p>
<ul style="padding-left: 24px;"><li style="margin-bottom: 8px;">H<sub>2</sub>O 같은 아래첨자 · 각주<sup>2</sup></li></ul></div>`;
const GEMINI_TEXT = '성경 번역 비교 (창 1:1)\n번역\t본문\n개역한글\t태초에…';

/** HTML 은 있지만 표를 문단으로만 준 경우 (일부 웹·앱) — 텍스트가 Markdown 이면 Markdown 이 더 구조를 보존 */
const FLAT_HTML = '<p># 로마서 8:28 연구</p><p>| 구분 | 내용 |</p><p>|---|---|</p><p>| 본문 | 모든 것이 합력하여 선을 이루느니라 |</p>';
const FLAT_TEXT = '# 로마서 8:28 연구\n\n| 구분 | 내용 |\n|---|---|\n| 본문 | 모든 것이 합력하여 선을 이루느니라 |\n';

/** Word 표 (Office 속성) */
const WORD_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><!--StartFragment--><table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0 style='border-collapse:collapse;mso-yfti-tbllook:1184'><tr><td width=200 style='width:150.0pt;border:solid windowtext 1.0pt;background:#D9E2F3'><p class=MsoNormal><b>절<o:p></o:p></b></p></td><td width=300 style='width:225pt'><p class=MsoNormal><b>본문<o:p></o:p></b></p></td></tr><tr><td><p class=MsoNormal>시 23:1<o:p></o:p></p></td><td><p class=MsoNormal>여호와는 나의 목자시니<o:p></o:p></p></td></tr></table><!--EndFragment--></body></html>`;

/** 12열 넓은 표 · 60행 긴 표 (Markdown) */
const WIDE_MD = '| ' + Array.from({ length: 12 }, (_, i) => `열${i + 1}`).join(' | ') + ' |\n|' + ' --- |'.repeat(12) + '\n' + Array.from({ length: 3 }, (_, r) => '| ' + Array.from({ length: 12 }, (_, i) => `${r + 1}-${i + 1} 내용 בָּרָא`).join(' | ') + ' |').join('\n') + '\n';
const LONG_MD = '| 장:절 | 개역한글 | 비고 |\n|---|---|---|\n' + Array.from({ length: 60 }, (_, i) => `| 시 119:${i + 1} | 복 있는 자의 길에 관한 ${i + 1}번째 연구 행 — 긴 셀 내용이 줄바꿈되어야 한다 | ${i % 2 ? 'λόγος' : 'תּוֹרָה'} |`).join('\n') + '\n';

module.exports = { HEB, GRK, CHATGPT_HTML, CHATGPT_TEXT, CLAUDE_MD, GEMINI_HTML, GEMINI_TEXT, FLAT_HTML, FLAT_TEXT, WORD_HTML, WIDE_MD, LONG_MD };
