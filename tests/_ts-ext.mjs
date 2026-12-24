// Node 단위 시험용: src 의 확장자 없는 상대 import('./originalReading')를 .ts 로 찾는다 (Vite 의 bundler 해석과 같게).
// 사용: node --experimental-strip-types --import ./tests/_ts-ext.mjs <시험.mjs>
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); }
  catch (e) { if (spec.startsWith('.') && !/\\.[cm]?[jt]s$/.test(spec)) return next(spec + '.ts', ctx); throw e; }
}`));
