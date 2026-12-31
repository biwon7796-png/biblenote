/* Control run against untouched BibleNote-Cloud build. */
const { preview } = require('vite');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const baseline = path.resolve(__dirname, '../../BibleNote-Cloud');
(async () => {
  const server = await preview({ root: baseline, preview: { host: '127.0.0.1', port: 4175, strictPort: true } });
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'research.cjs')], {
      cwd: path.resolve(__dirname, '..'), env: { ...process.env, APP_URL: 'http://127.0.0.1:4175/', NODE_PATH: path.join(baseline, 'node_modules') }, windowsHide: true,
    });
    let output = '';
    child.stdout.on('data', (b) => output += b);
    child.stderr.on('data', (b) => output += b);
    child.on('close', (code) => resolve({ code, output }));
  });
  server.httpServer.close();
  fs.writeFileSync(path.resolve(__dirname, '../docs/editorial-candidate/baseline-research.json'), JSON.stringify(result, null, 2));
  console.log(`baseline research.cjs: ${result.code}; ${result.output.match(/\d+\/\d+ 통과/)?.[0] ?? 'no summary'}`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
