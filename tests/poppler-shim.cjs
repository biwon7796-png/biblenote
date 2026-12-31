/* node --require ./tests/poppler-shim.cjs tests/xxx.cjs — pdfinfo · pdffonts · pdfimages · pdftotext · pdftoppm 호출을 PyMuPDF 로 돌린다 */
const cp = require('node:child_process'), path = require('node:path');
const real = cp.execFileSync;
cp.execFileSync = (cmd, args, o) => (/^pdf(info|fonts|images|totext|toppm)$/.test(cmd) ? real('python', [path.join(__dirname, 'poppler-shim.py'), cmd, ...args], o) : real(cmd, args, o));
