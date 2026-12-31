/** 연구 정보 패널(태그 · 연결 · 출처)이 닫혀 있으면 연다 */
exports.openCtx = async (p, scope = '.rx-editor') => {
  const b = p.locator(`${scope} [data-testid="rx-ctx"]`);
  await b.waitFor();
  if ((await b.getAttribute('aria-expanded')) === 'false') await b.click();
};
