/**
 * 서비스 워커가 켜지기 전에 받았거나 브라우저 메모리에서 바로 나온 글꼴은 오프라인 저장(vite.config.ts runtimeCaching)에
 * 들어가지 않아, 이어서 오프라인이 되면 빠진다. 화면에 쓴 글꼴이 저장돼 있는지 보고 없는 것만 다시 요청한다.
 */
export function keepUsedFonts() {
  const sw = navigator.serviceWorker;
  if (!sw || !('caches' in window) || !('PerformanceObserver' in window)) return;
  const seen = new Set<string>();
  const keep = async (url: string) => {
    if (navigator.onLine && !(await caches.match(url, { ignoreVary: true }))) await fetch(url);
  };
  new PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) {
      if (seen.has(name) || !/\/assets\/[^/]+\.woff2$/.test(name)) continue;
      seen.add(name);
      if (sw.controller) void keep(name).catch(() => {});
    }
  }).observe({ type: 'resource', buffered: true });
  sw.addEventListener('controllerchange', () => seen.forEach((u) => void keep(u).catch(() => {})));
}
