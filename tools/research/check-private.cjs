/* Looks for text of a personal research pack in this repository before anything is pushed.
   Usage: node tools/research/check-private.cjs <pack.json> [<pack.json> …] [--base origin/main] [--dir <build folder>]
   Checks every file git knows or would add, every version of every file and every message in the commits since --base,
   and the build folder if one is given. Prints where a match is, never the private text. Exit 1 on a match. */
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const args=process.argv.slice(2),opt=n=>{const i=args.indexOf(n);return i<0?null:args.splice(i,2)[1]},base=opt('--base')||'origin/main',dir=opt('--dir');
if(!args.length){console.error('pack file missing');process.exit(2)}
/* DeepReading's area names are part of its public import format, so they do not count as private text. */
const AREAS=/\b(?:overview|background|author|people|contents|concepts|topics|critique|related)\b/g;
const WIN=16,norm=s=>s.normalize('NFC').replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16))).replace(AREAS,' ').replace(/[\s"'`\\,.·・()\[\]{}:;–—-]/g,'').toLowerCase();
/* A short run of plain English ("systematic theology") is common vocabulary, not private text: it needs a longer match. */
const EN=28,ascii=s=>/^[\x00-\x7f]*$/.test(s);
const wins=new Set(),short=new Set();const walk=v=>{if(typeof v==='string'){const s=norm(v);if(s.length>=WIN)for(let i=0;i+WIN<=s.length;i++){const w=s.slice(i,i+WIN);if(!ascii(w))wins.add(w);else if(i+EN<=s.length)wins.add(s.slice(i,i+EN))}else if(s.length>=12&&!ascii(s))short.add(s)}else if(v&&typeof v==='object')Object.values(v).forEach(walk)};
for(const f of args){const p=JSON.parse(fs.readFileSync(f,'utf8'));for(const m of p.methods){const {id,name,version,...parts}=m;walk(parts)}walk(p.depths);walk(p.formats)}
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim(),git=(...a)=>execFileSync('git',a,{cwd:root,maxBuffer:1<<30});
let n=0,bad=0;const look=(where,buf)=>{if(buf.length>8e6||buf.subarray(0,4000).includes(0))return;n++;const s=norm(buf.toString('utf8'));let hit=0;for(let i=0;i+WIN<=s.length;i++)if(wins.has(s.slice(i,i+WIN))||wins.has(s.slice(i,i+EN)))hit++;for(const x of short)if(s.includes(x))hit++;if(/"format"\s*:\s*"jude-research-pack\/1"/.test(buf.toString('utf8')))hit++;if(hit){bad++;console.log('MATCH',where,hit)}};
const changed=new Set(git('diff','--name-only','-z',base).toString().split('\0').concat(git('ls-files','-z','--others','--exclude-standard').toString().split('\0')).filter(Boolean));
for(const f of changed){const p=path.join(root,f);if(fs.existsSync(p))look('file '+f,fs.readFileSync(p))}
const commits=git('rev-list',base+'..HEAD').toString().split('\n').filter(Boolean);
for(const c of commits){look('message '+c.slice(0,8),git('log','-1','--format=%B',c));for(const f of git('diff-tree','--no-commit-id','--name-only','-r','-z','--diff-filter=d',c).toString().split('\0').filter(Boolean))look('commit '+c.slice(0,8)+' '+f,git('show',c+':'+f))}
if(dir){const go=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())go(p);else if(/\.(js|css|html|json|webmanifest|txt|md|map)$/.test(e.name))look('build '+path.relative(dir,p),fs.readFileSync(p))}};go(dir)}
console.log(bad?'FAIL':'OK',n,'items,',commits.length,'commits,',wins.size,'private fragments compared');process.exit(bad?1:0);
