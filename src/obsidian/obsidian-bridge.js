/* JUDE-STUDIO-OBSIDIAN-BRIDGE-01 — shared core (BibleNote · DeepReading · Paper Atelier).
   The same file is copied byte for byte into the three apps; tests compare its SHA-256. No dependencies, no network.
   Input : a payload an app builds from its existing Markdown export (see docs/obsidian/BRIDGE-SPEC-1.0.md).
   Output: one Markdown note in the user's vault, placed by rule and linked to notes that already exist.
   Rules : app data is only read. Vault files are never deleted, moved or renamed, and no folder is ever created.
           A file that was edited in Obsidian is never overwritten. The vault's own contract comes first: '# title', then
           a ```yaml block with its existing keys, then file names like GEN_001_001_003_…_CANDIDATE_YYYYMMDD. Keys the vault
           does not have yet sit under bridge_candidate_fields. Everything is saved as CANDIDATE; approval is copied, never
           raised. A wikilink is not a KG relation, and a link found by this module is only a suggestion. */
(function(root){
'use strict';
const SPEC='1.0',PREV='previous_version',CONFLICT='conflict',CURRENT='current',CANDIDATE='concept_candidate';
const enc=new TextEncoder();
const arr=x=>Array.isArray(x)?x:[];
const str=x=>x==null?'':String(x);
class BridgeError extends Error{constructor(code,message,cause){super(message);this.name='BridgeError';this.code=code;if(cause)this.cause=cause}}
async function sha256(data){const u=typeof data==='string'?enc.encode(data):data;return [...new Uint8Array(await root.crypto.subtle.digest('SHA-256',u))].map(b=>b.toString(16).padStart(2,'0')).join('')}

/* ---------- names and paths ---------- */
const RESERVED=/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
/* characters Windows forbids, plus the ones that break [[links]] (# ^ [ ] |), control and bidi control characters */
function safeName(s,fallback='제목 없음',max=80){
 let t=str(s).normalize('NFC').replace(/[\\/:*?"<>|#^[\]\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\.{2,}/g,' ').replace(/\s+/g,' ').trim();
 t=[...t].slice(0,max).join('').replace(/^[.\s]+/,'').replace(/[.\s]+$/,'');
 if(!t)t=fallback;
 return RESERVED.test(t)?'_'+t:t}
/* a path is accepted only if every segment is already a safe name: no '..', no absolute path, no hidden folder */
function checkPath(p){const segs=str(p).split('/');
 if(!segs.length||segs.some(s=>!s||s==='.'||s==='..'||s.startsWith('.')||/[\\:*?"<>|\u0000-\u001f]/.test(s)||/[. ]$/.test(s)||RESERVED.test(s)))throw new BridgeError('PATH','안전하지 않은 저장 경로입니다: '+p);
 return segs}
/* comparison key: Unicode form, case, spaces, _ - · and quotes do not make a different name */
const nameKey=s=>str(s).normalize('NFC').toLowerCase().replace(/[\s_\-·‐-―'"‘’“”「」『』《》〈〉()]/g,'');
/* Hebrew and Greek are compared without points and accents. The text itself is never changed. */
const wordKey=s=>str(s).normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05c7\u1fbd-\u1fc1]/g,'').replace(/ς/g,'σ').toLowerCase().trim();
const originalWords=text=>{const out=[],seen=new Set();for(const m of str(text).matchAll(/[\u0590-\u05ff\ufb1d-\ufb4f]+|[\u0370-\u03ff\u1f00-\u1fff][\u0370-\u03ff\u1f00-\u1fff\u0300-\u036f]*/g)){const k=wordKey(m[0]);if([...k].length<2||seen.has(k))continue;seen.add(k);out.push(m[0]);if(out.length>=40)break}return out};

/* ---------- note head: '# title' + ```yaml block (the vault's existing form) ---------- */
const EXTRA='bridge_candidate_fields';
const q=v=>JSON.stringify(str(v).normalize('NFC')).replace(/\u2028|\u2029/g,' ');
function yaml(meta,pad=''){const L=[];for(const [k,v] of Object.entries(meta)){
  if(Array.isArray(v)){if(!v.length)L.push(pad+k+': []');else L.push(pad+k+':',...v.map(x=>pad+'  - '+q(x)))}
  else if(v&&typeof v==='object')L.push(pad+k+':',yaml(v,pad+'  '));
  else L.push(pad+k+':'+(v==null||v===''?'':' '+(typeof v==='number'||typeof v==='boolean'||/^[A-Z][A-Z_]*$/.test(v)&&!/^(YES|NO|ON|OFF|TRUE|FALSE|NULL|Y|N)$/.test(v)?String(v):q(v))))}
 return L.join('\n')}
function unq(s){s=s.trim();if(/^".*"$/.test(s)){try{return JSON.parse(s)}catch{return s.slice(1,-1)}}if(/^'.*'$/.test(s))return s.slice(1,-1).replace(/''/g,"'");return s}
/* reads the head of any vault note: the first ```yaml block near the top, or front matter. Nested keys are read flat.
   partial: the text is only the start of a longer file, so the end of the block may be missing. */
function readMeta(text,partial){const t=str(text).replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');let a,e;
 if(t.startsWith('---\n')){a=4;e=t.indexOf('\n---',3)}else{const m=/^```ya?ml[ \t]*\n/m.exec(t);if(!m||t.slice(0,m.index).split('\n').length>40)return null;a=m.index+m[0].length;e=t.indexOf('\n```',a-1)}
 if(e<0){if(!partial)return null;e=t.lastIndexOf('\n')}
 const out={};let key=null;for(const line of t.slice(a,Math.max(a,e)).split('\n')){const item=/^\s*-\s+(.*)$/.exec(line);if(item&&key){(Array.isArray(out[key])?out[key]:(out[key]=[])).push(unq(item[1]));continue}
  const m=/^\s*([^\s:#-][^:]*):(?:\s+(.*))?$/.exec(line);if(!m)continue;key=m[1].trim();const v=(m[2]||'').trim();
  if(v.startsWith('[')&&v.endsWith(']'))out[key]=v.slice(1,-1).split(',').map(unq).filter(Boolean);else out[key]=v?unq(v):''}
 return out}
/* the note carries the hash of its own text, so an edit made in Obsidian is seen on the next save */
const SEAL=/^ {2}note_sha256:(?: "[0-9a-f]{64}")?$/m,OPEN='  note_sha256:';
const plainText=t=>str(t).replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');
async function seal(text){return text.replace(SEAL,OPEN+' "'+await sha256(text)+'"')}
async function untouched(text){const t=plainText(text),m=SEAL.exec(t);if(!m)return false;return m[0]===OPEN+' "'+await sha256(t.replace(SEAL,OPEN))+'"'}

/* ---------- payload ---------- */
const APPS=Object.freeze({BibleNote:'bible',DeepReading:'reading','Paper Atelier':'publishing'});
function checkPayload(p){
 if(!p||!APPS[p.app])throw new BridgeError('PAYLOAD','원본 앱을 알 수 없습니다.');
 if(!/^[a-z]+\/[^\s"\\]{1,120}$/.test(str(p.id)))throw new BridgeError('PAYLOAD','연구 고유 ID가 올바르지 않습니다.');
 if(typeof p.body!=='string'||!p.body.trim())throw new BridgeError('EMPTY','저장할 내용이 없습니다.');
 return p}
/* pastoral and counselling material is never saved by a plain click: the user has to confirm that one item */
const SENSITIVE=/상담|심방|목양\s*(일지|기록)|목회\s*(일지|기록|수첩)|교인\s*(명부|정보|기록)|성도\s*(명부|정보|기록)|기도\s*제목|고해|counsel|pastoral\s*(care|record)|confidential|비공개|대외비/i;
const PRIVATE=[[/\b\d{6}\s?-\s?[1-4]\d{6}\b/,'주민등록번호 모양의 숫자'],[/\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b/,'휴대전화 번호 모양의 숫자']];
function sensitive(p){const why=[];for(const [label,v] of [['제목',[p.title]],['주제어',[...arr(p.tags),...arr(p.topics)]],['유형',[p.type]]])for(const x of v){const m=SENSITIVE.exec(str(x));if(m)why.push(label+'에 ‘'+m[0]+'’')}
 for(const m of str(p.body).matchAll(/^#{1,6}\s+(.*)$/gm)){const s=SENSITIVE.exec(m[1]);if(s){why.push('본문 제목에 ‘'+s[0]+'’');break}}
 for(const [re,l] of PRIVATE)if(re.test(str(p.body)))why.push('본문에 '+l);
 return [...new Set(why)]}
async function sourceHash(p){const files=[];for(const f of arr(p.files))files.push([f.name,await sha256(f.data)]);
 return sha256(JSON.stringify([p.app,p.id,p.title,p.author||'',arr(p.passages).map(x=>x.label),arr(p.related),p.type||'',p.created||'',arr(p.sources),p.verification||'',p.ai||'',arr(p.topics),arr(p.tags),p.area||'',p.group||'',Object.entries(p.extra||{}).filter(([,v])=>v!=null&&v!=='').sort((a,b)=>a[0]<b[0]?-1:1),arr(p.links).filter(l=>l.by==='user').map(l=>l.name),p.body.replace(/\r\n?/g,'\n'),files]))}

/* ---------- vault (a directory handle from showDirectoryPicker) ---------- */
const missing=e=>e&&(e.name==='NotFoundError'||e.name==='TypeMismatchError');
function fsError(e,what){if(e instanceof BridgeError)return e;const n=e&&e.name;
 if(n==='NotAllowedError'||n==='SecurityError')return new BridgeError('PERMISSION','보관함 폴더에 쓸 권한이 없습니다. 다시 저장을 눌러 허용해 주세요.',e);
 if(n==='QuotaExceededError')return new BridgeError('SPACE','디스크 공간이 부족해 저장하지 못했습니다.',e);
 if(n==='NoModificationAllowedError')return new BridgeError('LOCKED','다른 프로그램이 파일을 쓰고 있습니다. 잠시 뒤 다시 저장해 주세요. ('+what+')',e);
 if(n==='NotFoundError')return new BridgeError('GONE','보관함 폴더나 파일을 찾지 못했습니다. 드라이브가 연결되어 있는지 확인해 주세요. ('+what+')',e);
 return new BridgeError('WRITE','저장하지 못했습니다: '+what+(e&&e.message?' — '+e.message:''),e)}
async function dirAt(rootDir,segs){let d=rootDir;for(const s of segs)d=await d.getDirectoryHandle(s);return d}
async function isVault(dir){try{await dir.getDirectoryHandle('.obsidian');return true}catch(e){if(missing(e))return false;throw fsError(e,'.obsidian')}}
/* every folder and file name; for notes also the front matter. cache: Map path → {m,s,meta} keeps later scans short. */
async function scan(rootDir,{cache=new Map(),onProgress=()=>{}}={}){
 const dirs=[],files=[],notes=[],next=new Map(),jobs=[];
 const walk=async(dir,path)=>{for await(const [name,h] of dir.entries()){if(name.startsWith('.'))continue;const p=path?path+'/'+name:name;
   if(h.kind==='directory'){dirs.push(p);await walk(h,p)}else{files.push(p);if(/\.md$/i.test(name))jobs.push([p,h])}}};
 try{await walk(rootDir,'')}catch(e){throw fsError(e,'보관함 읽기')}
 let at=0,done=0;const unread=[];
 const work=async()=>{while(at<jobs.length){const [path,h]=jobs[at++];let meta=null;
   try{const f=await h.getFile(),old=cache.get(path);if(old&&old.m===f.lastModified&&old.s===f.size)meta=old.meta;else{const head=readMeta(await f.slice(0,16384).text(),f.size>16384);meta=head&&pick(head)}
    next.set(path,{m:f.lastModified,s:f.size,meta})}catch{unread.push(path)}
   notes.push({path,name:path.replace(/^.*\//,'').replace(/\.md$/i,''),meta});if(++done%50===0)onProgress(done,jobs.length)}};
 await Promise.all(Array.from({length:12},work));notes.sort((a,b)=>a.path<b.path?-1:1);
 return {dirs,files,notes,cache:next,unread}}
const pick=m=>{const o={};for(const k of ['source_id','bridge_role','source_sha256','title','aliases','passage','passage_keys'])if(m[k]!=null&&m[k]!=='')o[k]=m[k];return o};
async function readText(rootDir,path){const segs=checkPath(path),name=segs.pop();const d=await dirAt(rootDir,segs);return (await (await d.getFileHandle(name)).getFile()).text()}
/* expect: null = the file must not exist yet; text = it must still hold exactly this text. Read back after writing. */
async function writeFile(rootDir,path,data,expect){const segs=checkPath(path),name=segs.pop();
 try{const d=await dirAt(rootDir,segs);let h=null;try{h=await d.getFileHandle(name)}catch(e){if(!missing(e))throw e}
  if(expect===null&&h)throw new BridgeError('EXISTS','같은 이름의 파일이 방금 생겼습니다. 다시 저장해 주세요: '+path);
  if(typeof expect==='string'){if(!h||await (await h.getFile()).text()!==expect)throw new BridgeError('CHANGED','저장하는 동안 Obsidian에서 파일이 바뀌었습니다. 덮어쓰지 않았습니다. 다시 저장해 주세요: '+path)}
  const made=!h;h=h||await d.getFileHandle(name,{create:true});
  try{const w=await h.createWritable();try{await w.write(data);await w.close()}catch(e){try{await w.abort()}catch{}throw e}}
  catch(e){/* only the empty file this call has just made is taken back */if(made)try{if((await h.getFile()).size===0)await d.removeEntry(name)}catch{}throw e}
  const back=new Uint8Array(await (await h.getFile()).arrayBuffer()),want=typeof data==='string'?enc.encode(data):data;
  if(back.length!==want.length||back.some((b,i)=>b!==want[i]))throw new BridgeError('VERIFY','저장한 파일이 원본과 다릅니다: '+path)
 }catch(e){throw fsError(e,path)}}

/* ---------- placement and names: existing folders only ---------- */
const bare=d=>nameKey(d.replace(/^.*\//,'').replace(/^\d+[_\-. ]+/,''));
const pad=(n,w)=>String(n).padStart(w,'0');
const LABEL=Object.freeze({BibleNote:'BIBLENOTE',DeepReading:'DEEPREADING','Paper Atelier':'PAPER_ATELIER'});
const part=(s,max)=>safeName(s,'',max).replace(/[\s_]+/g,'_').replace(/^_+|_+$/g,'');
/* 02_연구물 holds research; 03_산출물 is for approved outputs, so nothing is placed there. A Bible book goes into its own
   folder when the vault has one. Field, author and kind are in the name and the head, not in new folders. */
function place(p,vault,now=new Date().toISOString()){const research=vault.dirs.find(d=>!d.includes('/')&&bare(d)===nameKey('연구물'));
 if(!research)throw new BridgeError('NOFOLDER','보관함에서 ‘연구물’ 폴더(예: 02_연구물)를 찾지 못했습니다. 폴더를 새로 만들지 않고 멈췄습니다. 고른 보관함이 맞는지 확인해 주세요.');
 let dir=research;const r=arr(p.passages)[0];
 if(r){const kids=vault.dirs.filter(d=>d.startsWith(research+'/')&&!d.slice(research.length+1).includes('/'));
  dir=kids.find(d=>bare(d)===nameKey(r.name))||kids.filter(d=>d.slice(research.length+1).normalize('NFC').startsWith(r.name+'_')).sort((a,b)=>a.length-b.length)[0]||research}
 const day=(/^\d{4}-\d{2}-\d{2}/.exec(str(p.created))||[now.slice(0,10)])[0].replace(/-/g,'');
 const name=[r&&[r.book,pad(r.chapter,3),...(r.v1?[pad(r.v1,3),pad(r.v2||r.v1,3)]:[])].join('_'),LABEL[p.app],!r&&part(p.group,20),!r&&part(p.author,24),part(p.title,60)||'제목_없음','CANDIDATE',day].filter(Boolean).join('_');
 return {dir,name,research}}
/* pictures: the folder set in Obsidian if it exists, otherwise beside the note */
async function pictureFolder(rootDir,vault,dir){try{const c=JSON.parse(await (await (await (await rootDir.getDirectoryHandle('.obsidian')).getFileHandle('app.json')).getFile()).text()),a=str(c.attachmentFolderPath);
  if(a&&a!=='/'&&!a.startsWith('.')&&vault.dirs.includes(a))return a}catch{}return dir}
function freeName(files,dir,name){/* never an existing name, whatever its case */const used=new Set(files.filter(f=>f.toLowerCase().startsWith(dir.toLowerCase()+'/')).map(f=>f.normalize('NFC').toLowerCase()));
 for(let n=1;;n++){const p=dir+'/'+name+(n>1?'_'+n:'')+'.md';if(!used.has(p.normalize('NFC').toLowerCase()))return p}}

/* ---------- wiki links ---------- */
const linkTo=(vault,path,label)=>{const base=path.replace(/^.*\//,'').replace(/\.md$/i,''),same=vault.notes.filter(n=>nameKey(n.name)===nameKey(base)).length>1;const target=same?path.replace(/\.md$/i,''):base;
 const l=str(label).replace(/[[\]|\n]/g,' ').trim();return '[['+target+(l&&l!==target?'|'+l:'')+']]'};
const BOOKS=['Genesis','Exodus','Leviticus','Numbers','Deuteronomy','Joshua','Judges','Ruth','1 Samuel','2 Samuel','1 Kings','2 Kings','1 Chronicles','2 Chronicles','Ezra','Nehemiah','Esther','Job','Psalms','Proverbs','Ecclesiastes','Song of Songs','Isaiah','Jeremiah','Lamentations','Ezekiel','Daniel','Hosea','Joel','Amos','Obadiah','Jonah','Micah','Nahum','Habakkuk','Zephaniah','Haggai','Zechariah','Malachi','Matthew','Mark','Luke','John','Acts','Romans','1 Corinthians','2 Corinthians','Galatians','Ephesians','Philippians','Colossians','1 Thessalonians','2 Thessalonians','1 Timothy','2 Timothy','Titus','Philemon','Hebrews','James','1 Peter','2 Peter','1 John','2 John','3 John','Jude','Revelation'];
const CODES='GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
const bookCode=s=>{const k=s.trim().toLowerCase().replace(/^psalm$/,'psalms'),i=BOOKS.findIndex(b=>b.toLowerCase()===k);return i>=0?CODES[i]:CODES.includes(k.toUpperCase())?k.toUpperCase():''};
/* "Genesis 1:1–2:3", "GEN 1:1-5": the passage key of the vault's own research notes, one span for each chapter */
function headSpans(v){const m=/^\s*((?:[1-3]\s?)?[A-Za-z][A-Za-z ]*?)\s+(\d+)(?::(\d+))?(?:\s*[-–—]\s*(?:(\d+):)?(\d+))?\s*$/.exec(str(v));if(!m)return [];const b=bookCode(m[1])||bookCode(m[1].replace(/^([1-3])\s?/,'$1 '));if(!b)return [];
 const c1=+m[2],v1=+m[3]||1,c2=m[4]?+m[4]:m[3]||!m[5]?c1:+m[5],v2=m[5]&&(m[3]||m[4])?+m[5]:m[3]?v1:999;if(c2<c1||c2-c1>150)return [];
 return Array.from({length:c2-c1+1},(_,i)=>[b,c1+i,i?1:v1,c1+i===c2?v2:999])}
/* BOOK_ccc_vvv_vvv_… (WORBS file names) and passage_keys "GEN.1.1-3" written by this module */
function spansOf(n){const out=[],w=/^([1-3]?[A-Z]{2,3})_(\d{2,3})_(\d{2,3})_(\d{2,3})(?=_|$)/.exec(n.name);if(w)out.push([w[1],+w[2],+w[3],+w[4]]);
 for(const k of [].concat(n.meta&&n.meta.passage_keys||[])){const m=/^([1-3]?[A-Z]{2,3})\.(\d+)(?:\.(\d+)(?:-(\d+))?)?$/.exec(k);if(m)out.push([m[1],+m[2],m[3]?+m[3]:1,m[3]?+(m[4]||m[3]):999])}
 if(!out.length)for(const v of [].concat(n.meta&&n.meta.passage||[]))out.push(...headSpans(v));return out}
const spanOf=r=>[r.book,r.chapter,r.v1||1,r.v1?(r.v2||r.v1):999];
const passageKey=r=>r.book+'.'+r.chapter+(r.v1?'.'+r.v1+(r.v2&&r.v2!==r.v1?'-'+r.v2:''):'');
function findNote(vault,name,skip){const k=nameKey(name);if(!k)return null;const live=vault.notes.filter(n=>n.path!==skip&&!['previous_version','conflict'].includes(n.meta&&n.meta.bridge_role));
 const real=live.filter(n=>!(n.meta&&n.meta.bridge_role===CANDIDATE)),by=l=>l.find(n=>nameKey(n.name)===k)||l.find(n=>[].concat(n.meta&&n.meta.aliases||[]).some(a=>nameKey(a)===k))||l.find(n=>n.meta&&n.meta.title&&nameKey(n.meta.title)===k);
 return by(real)||by(live)||null}
function resolveLinks(p,vault,self){const user=[],suggested=[],folders=[],missingUser=[],seen=new Set([self]);
 const add=(list,n,label,why)=>{if(seen.has(n.path))return;seen.add(n.path);list.push({path:n.path,label,why})};
 const wanted=[...arr(p.links)].sort((a,b)=>(a.by==='user'?0:1)-(b.by==='user'?0:1));
 for(const l of wanted){const byId=l.id&&vault.notes.find(n=>n.meta&&n.meta.source_id===l.id&&n.meta.bridge_role===CURRENT),n=byId||findNote(vault,l.name,self);
  if(n)add(l.by==='user'?user:suggested,n,l.name,l.why||(l.by==='user'?'원본에서 사용자가 지정':'AI·자동 제안'));
  else{const f=vault.dirs.find(d=>nameKey(d.replace(/^.*\//,''))===nameKey(l.name));if(f){if(!folders.includes(f))folders.push(f)}else if(l.by==='user'&&!l.id)missingUser.push(l)}}
 for(const r of arr(p.passages)){const [b,c,s,e]=spanOf(r);for(const n of vault.notes){if(suggested.length>=30)break;if([PREV,CONFLICT].includes(n.meta&&n.meta.bridge_role))continue;if(spansOf(n).some(x=>x[0]===b&&x[1]===c&&x[2]<=e&&x[3]>=s))add(suggested,n,'','같은 본문 '+r.label)}}
 for(const w of originalWords(p.body)){const k=wordKey(w);const n=vault.notes.find(n=>n.name.split(/[\s_()\-,]+/).concat([].concat(n.meta&&n.meta.aliases||[])).some(x=>wordKey(x)===k));if(n)add(suggested,n,w,'원어 낱말이 같음')}
 return {user,suggested,folders,missing:missingUser}}

/* ---------- note text ---------- */
const uniq=a=>[...new Set(a.filter(Boolean))];
function compose(p,vault,links,o){const list=l=>l.length?l.map(x=>'- '+linkTo(vault,x.path,x.label)+' — '+x.why):['- 없음'];const one=s=>str(s).replace(/\s+/g,' ').trim();
 const labels=arr(p.passages).map(r=>r.label);
 /* existing keys: SOURCE_NOTE_TEMPLATE and the WORBS research notes. source_id is the app's record, not a WORBS research_id. */
 const head={source_id:p.id,title:one(p.title),author_or_org:p.author||'',source_type:p.app+' · '+(p.type||'연구'),locator:[p.location,p.url].filter(Boolean).join(' · '),edition_or_version:o.version,retrieved_at:o.now,license_or_rights:p.rights||'UNVERIFIED',scope:p.scope||'개인 연구',
  certainty:p.certainty||'UNVERIFIED',canonical_key_candidates:[],passage:labels.join('; '),related_passages:uniq([...labels,...arr(p.related)]),related_entities:uniq(arr(p.links).filter(l=>l.concept).map(l=>l.name)),unresolved:arr(p.unresolved),
  status:'CANDIDATE',derivation:'JUDE_STUDIO_OBSIDIAN_BRIDGE',registry_pointer_change:'NONE',external_release:'NOT_AUTHORIZED',
  [EXTRA]:{source_app:p.app,bridge_role:o.role,source_sha256:o.hash,passage_keys:arr(p.passages).map(passageKey),created_at:p.created||'',updated_at:p.updated||'',source_references:arr(p.sources),source_approval_status:p.verification||'원본에 표기 없음',ai_generated:p.ai||'원본에 표시 없음',topics:uniq([...arr(p.topics),...arr(p.tags)]),original_words:originalWords(p.body),...(p.extra||{}),bridge_spec:SPEC}};
 const L=['# '+one(p.title),'','```yaml',yaml(head),OPEN,'```',''];
 if(o.role===CONFLICT)L.push('> [!warning] 충돌로 따로 보존한 후보','> '+linkTo(vault,o.of)+' 문서를 Obsidian에서 직접 고친 기록이 있어 덮어쓰지 않았습니다. 두 문서를 비교해 직접 합쳐 주세요.','');
 L.push(p.body.replace(/\r\n?/g,'\n').replace(/^\n+|\s+$/g,''),'','## 지식 연결','','### 원본에서 지정한 연결','',...list(links.user),'','### 제안 연결 (후보 · 미승인)','',...list(links.suggested));
 if(links.folders.length)L.push('','### 같은 이름의 기존 폴더','',...links.folders.map(f=>'- `'+f+'`'));
 L.push('','위 링크는 탐색용 위키링크이며 KG relation이나 승인된 지식 관계가 아닙니다. 원본은 '+p.app+'에 있습니다.','');
 return L.join('\n')}
function conceptNote(l,p,now){const t=str(p.title).replace(/\s+/g,' ');return '# '+l.name+'\n\n```yaml\n'+yaml({source_id:'',title:l.name,source_type:(l.kind||'주제')+' 연구 후보',retrieved_at:now,certainty:'UNVERIFIED',canonical_key_candidates:[],related_passages:[],related_entities:[],unresolved:['설명과 출처가 아직 없음'],status:'CANDIDATE',derivation:'JUDE_STUDIO_OBSIDIAN_BRIDGE',registry_pointer_change:'NONE',external_release:'NOT_AUTHORIZED',
  [EXTRA]:{source_app:p.app,bridge_role:CANDIDATE,aliases:[l.name],first_source:p.id}})+'\n```\n\n'+p.app+' 연구 「'+t+'」에 사용자가 붙인 '+(l.kind||'주제')+'에서 만든 연구 후보입니다. 정본 개념 문서가 아닙니다. 관련 연구는 백링크에서 볼 수 있습니다.\n'}

/* ---------- save ---------- */
/* returns {status:'created'|'updated'|'unchanged'|'conflict', path, …}. Never deletes or moves. */
async function save(rootDir,payload,{vault,now=new Date().toISOString(),allowSensitive=false}={}){
 const p={...checkPayload(payload),extra:{...(payload.extra||{})}};const why=sensitive(p);
 if(why.length&&!allowSensitive)throw Object.assign(new BridgeError('SENSITIVE','목회·상담 기록일 수 있어 저장하지 않았습니다 ('+why.join(', ')+').'),{why});
 vault=vault||await scan(rootDir);
 const same=vault.notes.filter(n=>n.meta&&n.meta.source_id===p.id);const mains=same.filter(n=>n.meta.bridge_role===CURRENT);const main=mains[0]||null;
 const known=vault.notes.map(n=>n.path);let text=null;
 if(main){try{text=await readText(rootDir,main.path)}catch(e){throw fsError(e,main.path)}
  const old=readMeta(text)||{};for(const k of arr(p.keep))if((p.extra[k]==null||p.extra[k]==='')&&old[k])p.extra[k]=old[k]}
 const hash=await sourceHash(p),links=resolveLinks(p,vault,main&&main.path);
 const base={hash,links,duplicates:mains.slice(1).map(n=>n.path),created:[],unread:vault.unread};
 const track=(path,meta)=>{vault.files.push(path);if(/\.md$/i.test(path))vault.notes.push({path,name:path.replace(/^.*\//,'').replace(/\.md$/i,''),meta})};
 const oldMeta=main&&(readMeta(text)||{});
 if(main&&oldMeta.source_sha256===hash)return {...base,status:'unchanged',path:main.path,edited:!await untouched(text)};
 const edited=main?!await untouched(text):false;
 if(edited){const c=same.find(n=>n.meta.bridge_role===CONFLICT&&n.meta.source_sha256===hash);if(c)return {...base,status:'unchanged',path:c.path,main:main.path,edited:true,conflictKept:true}}
 const spot=place(p,vault,now);
 /* pictures first, named by content: the same picture is stored once */
 const dir=main?main.path.replace(/\/?[^/]*$/,''):spot.dir;
 const picDir=arr(p.files).length?await pictureFolder(rootDir,vault,dir):dir;
 let body=p.body;for(const f of arr(p.files)){const ext=/\.(png|jpe?g|webp|gif)$/i.exec(f.name);if(!ext)throw new BridgeError('FILE','지원하지 않는 첨부 형식입니다: '+f.name);
  const h=await sha256(f.data),name=LABEL[p.app]+'_'+h.slice(0,24)+ext[0].toLowerCase(),path=picDir+'/'+name;
  if(!vault.files.includes(path)){await writeFile(rootDir,path,f.data,null);track(path);base.created.push(path)}
  body=body.split(']('+f.name+')').join(']('+name+')')}
 p.body=body;
 const conceptsWritten=[];
 for(const l of links.missing.filter(l=>l.concept).slice(0,12)){const path=spot.research+'/'+part(l.name,60)+'_CONCEPT_CANDIDATE.md';
  if(!nameKey(l.name)||known.some(k=>k.toLowerCase()===path.toLowerCase()))continue;
  await writeFile(rootDir,path,conceptNote(l,p,now),null);track(path,{bridge_role:CANDIDATE,aliases:[l.name],title:l.name});links.user.push({path,label:l.name,why:'새로 만든 연구 후보'});conceptsWritten.push(path);base.created.push(path)}
 const write=async(path,o,expect)=>{const t=await seal(compose(p,vault,links,{...o,now,hash}));await writeFile(rootDir,path,t,expect);return t};
 const ver=Number(oldMeta&&oldMeta.edition_or_version)||1,metaFor=role=>({source_id:p.id,bridge_role:role,source_sha256:hash,title:p.title,passage_keys:arr(p.passages).map(passageKey)});
 if(!main){if(vault.unread.some(u=>nameKey(u.replace(/^.*\//,'')).startsWith(nameKey(spot.name))))throw new BridgeError('UNREAD','같은 이름의 문서를 읽지 못했습니다. 드라이브 동기화가 끝난 뒤 다시 저장해 주세요.');
  const path=freeName(vault.files,spot.dir,spot.name);await write(path,{role:CURRENT,version:1},null);track(path,metaFor(CURRENT));return {...base,status:'created',path,version:1,concepts:conceptsWritten}}
 const stem=main.path.replace(/\.md$/i,''),leaf=stem.replace(/^.*\//,'');
 if(edited){const next=Math.max(ver,...same.map(n=>Number(/_CONFLICT_CANDIDATE_v(\d+)$/.exec(n.name)?.[1])||0))+1,path=freeName(vault.files,dir,leaf+'_CONFLICT_CANDIDATE_v'+next);
  await write(path,{role:CONFLICT,version:next,of:main.path},null);track(path,metaFor(CONFLICT));return {...base,status:'conflict',path,main:main.path,version:next,concepts:conceptsWritten}}
 /* unedited note, changed source: keep the old text as its own file, then replace */
 const old=freeName(vault.files,dir,leaf+'_PREVIOUS_v'+ver);
 const kept=await seal(plainText(text).replace(SEAL,OPEN).replace(/^ {2}bridge_role: .*$/m,'  bridge_role: "'+PREV+'"'));
 await writeFile(rootDir,old,kept,null);track(old,{source_id:p.id,bridge_role:PREV});base.created.push(old);
 await write(main.path,{role:CURRENT,version:ver+1},text);main.meta=metaFor(CURRENT);
 return {...base,status:'updated',path:main.path,previous:old,version:ver+1,concepts:conceptsWritten}}

/* a single .md for browsers without folder access: same note, no vault links */
async function standalone(payload,now=new Date().toISOString()){const p=checkPayload(payload),vault={dirs:[],files:[],notes:[]},links={user:[],suggested:[],folders:[],missing:[]};
 return seal(compose(p,vault,links,{role:CURRENT,version:1,now,hash:await sourceHash(p)}))}
const openUri=(vaultName,path)=>'obsidian://open?vault='+encodeURIComponent(vaultName)+'&file='+encodeURIComponent(path.replace(/\.md$/i,''));
const api={SPEC,BridgeError,sha256,safeName,checkPath,nameKey,wordKey,originalWords,yaml,readMeta,seal,untouched,sensitive,sourceHash,isVault,scan,place,save,standalone,openUri,passageKey};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JudeObsidian=api;
})(typeof globalThis!=='undefined'?globalThis:this);
