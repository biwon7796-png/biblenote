// 기존 시험(사용 안내 이전에 쓴 시험)은 새 프로필로 시작하므로 처음 사용 안내가 자동으로 뜬다.
// 그 시험들이 안내 말풍선과 부딪히지 않도록, 이 파일을 불러오면 모든 브라우저 문맥에서
// ‘이 기기에서 자동 안내 끄기’(localStorage biblenote:guide-auto=off)를 켠다. 앱의 저장 설정은 건드리지 않는다.
// 사용 안내 자체는 tests/guide.cjs 가 검증한다.
const pw = require('playwright');
const off = () => {
  try {
    localStorage.setItem('biblenote:guide-auto', 'off');
  } catch {
    /* 저장소 없음 */
  }
};
const c = pw.chromium;
if (!c.__noGuide) {
  c.__noGuide = true;
  const launch = c.launch.bind(c);
  c.launch = async (...a) => {
    const b = await launch(...a);
    const nc = b.newContext.bind(b);
    b.newContext = async (...o) => {
      const ctx = await nc(...o);
      await ctx.addInitScript(off);
      return ctx;
    };
    const np = b.newPage.bind(b);
    b.newPage = async (...o) => {
      const pg = await np(...o);
      await pg.context().addInitScript(off);
      return pg;
    };
    return b;
  };
  const lpc = c.launchPersistentContext.bind(c);
  c.launchPersistentContext = async (...a) => {
    const ctx = await lpc(...a);
    await ctx.addInitScript(off);
    return ctx;
  };
}
module.exports = {};
