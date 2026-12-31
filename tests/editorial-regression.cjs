/* Run existing browser regressions against this candidate's isolated preview. */
const { preview } = require('vite');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const OUT = path.resolve(__dirname, '../docs/editorial-candidate');
fs.mkdirSync(OUT, { recursive: true });
const tests = ['research.cjs'];
const results = [];
const run = (file) => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(__dirname, file)], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, APP_URL: 'http://127.0.0.1:4174/', NODE_PATH: path.resolve(__dirname, '../../BibleNote-Cloud/node_modules') },
    windowsHide: true,
  });
  let output = '';
  child.stdout.on('data', (b) => output += b);
  child.stderr.on('data', (b) => output += b);
  child.on('close', (code) => resolve({ file, code, output }));
});
(async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
  try { for (const file of tests) { const result = await run(file); results.push(result); console.log(`${file}: ${result.code}`); } }
  finally { server.httpServer.close(); }
  fs.writeFileSync(path.join(OUT, 'regression-research-rerun.json'), JSON.stringify(results, null, 2));
  if (results.some((x) => x.code !== 0)) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exitCode = 1; });
