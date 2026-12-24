/* JUDE-STUDIO-OBSIDIAN-BRIDGE-01 — shared window for 「Obsidian 저장」 (same file in the three apps).
   First use: pick the vault folder once. After that: 저장 → 분류 → 연결 → 완료, with no folder or tag to enter.
   The folder handle stays in this browser (IndexedDB). Nothing is sent anywhere. */
(function(root){
'use strict';
const B=root.JudeObsidian,cfg={db:'jude-obsidian',store:'h',key:'vault',accent:'#5b4b8a',/* same rule as the apps' other downloads: 제목_유형.확장자 */fileName:p=>B.safeName(String(p.title).replace(/\s*[\\/:*?"<>|]+\s*/g,'_')).replace(/_{2,}/g,'_').replace(/^[_ .]+|[_ .]+$/g,'')+'_Obsidian.md'};
const configure=o=>Object.assign(cfg,o);
const supported=()=>typeof root.showDirectoryPicker==='function';
/* ---------- what this browser remembers: the folder handle and a scan cache ---------- */
const db=()=>new Promise((res,rej)=>{const r=root.indexedDB.open(cfg.db,1);r.onupgradeneeded=()=>r.result.createObjectStore(cfg.store);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function put(k,v){const d=await db();try{await new Promise((res,rej)=>{const t=d.transaction(cfg.store,'readwrite');v===undefined?t.objectStore(cfg.store).delete(k):t.objectStore(cfg.store).put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error)})}finally{d.close()}}
async function get(k){try{const d=await db();try{return await new Promise(res=>{const r=d.transaction(cfg.store).objectStore(cfg.store).get(k);r.onsuccess=()=>res(r.result||null);r.onerror=()=>res(null)})}finally{d.close()}}catch{return null}}
/* ---------- window ---------- */
const CSS=`.jo-dlg{border:0;border-radius:14px;padding:0;width:min(520px,calc(100vw - 28px));max-height:min(86vh,760px);color:#23262d;background:#fff;box-shadow:0 18px 60px #0004;font-family:inherit;font-size:15px;line-height:1.6;word-break:keep-all}
.jo-dlg:focus{outline:0}.jo-dlg::backdrop{background:#1c1f2a73}.jo-in{padding:22px 22px 18px}.jo-dlg h2{font-size:18px;margin:0 32px 10px 0;line-height:1.4;color:inherit}.jo-dlg h3{font-size:14px;margin:16px 0 4px;color:inherit}.jo-dlg p{margin:6px 0}
.jo-x{position:absolute;top:10px;right:10px;width:44px;height:44px;border:0;background:none;font-size:17px;color:#666b78;cursor:pointer}
.jo-path{background:#f4f4f7;border-radius:8px;padding:9px 12px;overflow-wrap:anywhere;font-size:14px}.jo-dlg ul{margin:4px 0;padding-left:18px}.jo-dlg li{margin:3px 0;overflow-wrap:anywhere}.jo-muted{color:#666b78;font-size:13.5px}
.jo-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.jo-b{min-height:44px;padding:9px 16px;border-radius:9px;border:1px solid #cfd2dc;background:#fff;color:#23262d;font:inherit;font-weight:600;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.jo-b.pri{background:var(--jo);border-color:var(--jo);color:#fff}.jo-b:disabled{opacity:.55;cursor:default}.jo-link{border:0;background:none;padding:10px 0;color:#666b78;font:inherit;font-size:13.5px;text-decoration:underline;cursor:pointer;min-height:44px}
.jo-err{background:#fdf0ee;color:#8f2415;border-radius:8px;padding:9px 12px;overflow-wrap:anywhere}.jo-warn{background:#fdf6e4;color:#6d4a00;border-radius:8px;padding:9px 12px;overflow-wrap:anywhere}.jo-dlg a:focus-visible,.jo-dlg button:focus-visible{outline:2px solid var(--jo);outline-offset:2px}.jo-item+.jo-item{border-top:1px solid #e6e7ec;margin-top:12px;padding-top:12px}`;
const el=(t,c,x)=>{const n=root.document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n};
let dlg=null,box=null,busy=false;
function show(title,nodes,actions=[]){if(!dlg){const st=el('style');st.textContent=CSS;root.document.head.append(st);dlg=el('dialog','jo-dlg');dlg.tabIndex=-1;dlg.setAttribute('aria-labelledby','jo-title');dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault()});root.document.body.append(dlg);
  /* app shortcuts must not react to keys typed in this window */dlg.addEventListener('keydown',e=>e.stopPropagation())}
 dlg.style.setProperty('--jo',cfg.accent);box=el('div','jo-in');const h=el('h2',null,title);h.id='jo-title';box.append(h,...nodes);if(actions.length){const a=el('div','jo-act');a.append(...actions);box.append(a)}
 if(!busy){const x=el('button','jo-x','✕');x.type='button';x.setAttribute('aria-label','닫기');x.onclick=close;box.append(x)}
 dlg.replaceChildren(box);if(!dlg.open)dlg.showModal();dlg.focus({preventScroll:true})}
const close=()=>{if(dlg&&dlg.open)dlg.close()};
const button=(label,run,c='')=>{const b=el('button','jo-b '+c,label);b.type='button';b.onclick=run;return b};
const link=(label,run)=>{const b=el('button','jo-link',label);b.type='button';b.onclick=run;return b};
const note=(t,c='jo-muted')=>el('p',c,t);
const progress=t=>{const p=el('p',null,t);p.setAttribute('role','status');show('Obsidian에 저장하는 중',[p]);return x=>{p.textContent=x}};
const reason=e=>e&&e.name==='BridgeError'?e.message:'저장하지 못했습니다'+(e&&e.message?': '+e.message:'.');

/* ---------- vault folder ---------- */
async function choose(next){let h;try{h=await root.showDirectoryPicker({id:'jude-obsidian',mode:'readwrite'})}catch(e){if(e.name==='AbortError')return;return failed(e,next)}
 try{if(!await B.isVault(h)){const use=async()=>{await remember(h);next()};
   return show('Obsidian 보관함이 아닌 것 같습니다',[note('‘'+h.name+'’ 폴더에는 Obsidian 설정 폴더(.obsidian)가 없습니다. 보관함의 맨 위 폴더를 골라야 문서 연결과 ‘Obsidian에서 열기’가 바르게 작동합니다.','')],[button('다시 고르기',()=>choose(next),'pri'),button('이 폴더 그대로 사용',use)])}
  /* the browser never tells the drive, so the person confirms once which copy this is */
  show('이 보관함이 맞습니까',[note('고른 보관함: ‘'+h.name+'’','jo-path'),note('이 화면은 드라이브 문자를 알 수 없습니다. 같은 이름의 Google Drive 사본이 아니라 실제로 사용하는 보관함인지 확인해 주세요.','')],[button('이 보관함에 저장',async()=>{await remember(h);next()},'pri'),button('다시 고르기',()=>choose(next))])
 }catch(e){return failed(e,next)}}
async function remember(h){await put(cfg.key,h);await put(cfg.key+'-scan',undefined)}
function first(next){show('Obsidian 보관함 연결',[note('처음 한 번만 Obsidian 보관함 폴더를 고릅니다. 이후에는 단추 한 번으로 자동 분류해 저장합니다.',''),note('보관함의 맨 위 폴더를 고르고, 브라우저가 물으면 ‘변경사항 저장’을 허용해 주세요. 원본은 이 앱에 그대로 남습니다.')],[button('보관함 폴더 고르기',()=>choose(next),'pri'),button('취소',close)])}
async function permit(h,next){const o={mode:'readwrite'};try{if(!h.queryPermission||await h.queryPermission(o)==='granted')return true;if(await h.requestPermission(o)==='granted')return true}catch(e){if(!['SecurityError','NotAllowedError'].includes(e.name))throw e}
 show('보관함 사용 허용',[note('브라우저가 ‘'+h.name+'’ 폴더에 저장할 권한을 다시 묻습니다. 허용하면 이어서 저장합니다.','')],[button('허용하고 저장',async()=>{try{if(await h.requestPermission(o)==='granted')next();else show('저장하지 않았습니다',[note('폴더 사용을 허용하지 않아 저장하지 않았습니다. 원본은 그대로입니다.','jo-err')],[button('닫기',close)])}catch(e){failed(e,next)}},'pri'),link('다른 보관함 고르기',()=>choose(next))]);return false}
function failed(e,next){busy=false;show('저장하지 못했습니다',[note(reason(e),'jo-err'),note('앱의 원본은 바뀌지 않았습니다.')],[button('다시 저장',next,'pri'),button('닫기',close),...(['GONE','PERMISSION','NOFOLDER'].includes(e&&e.code)?[link('보관함 다시 고르기',()=>choose(next))]:[])])}

/* ---------- browsers without folder access (mobile, Firefox, Safari) ---------- */
function fallback(build){const st=note('');st.setAttribute('role','status');const get=async()=>{try{const list=[await build()];let kept=0;for(const p of list){const why=B.sensitive(p);if(why.length&&!root.confirm('목회·상담 기록일 수 있습니다 ('+why.join(', ')+').\n‘'+p.title+'’ 파일을 만들까요?'))continue;
    const a=el('a');a.href=URL.createObjectURL(new Blob([await B.standalone(p)],{type:'text/markdown'}));a.download=cfg.fileName(p);root.document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);kept++}
   st.textContent=kept?'Markdown 파일을 내려받았습니다. Obsidian 보관함에 옮겨 넣어 주세요.':'만든 파일이 없습니다.'}catch(e){st.textContent=reason(e)}};
 show('이 브라우저에서는 바로 저장할 수 없습니다',[note('보관함 폴더에 바로 저장하려면 컴퓨터의 Chrome 또는 Edge에서 열어 주세요. 여기서는 같은 형식의 Markdown 파일을 내려받을 수 있습니다. 자동 분류와 위키 연결은 되지 않습니다.',''),st],[button('Markdown 내려받기',get,'pri'),button('닫기',close)])}

/* ---------- save ---------- */
const STATE={created:'새로 저장했습니다',updated:'바뀐 내용으로 갱신했습니다',unchanged:'이미 같은 내용이 저장되어 있습니다',conflict:'새 판을 따로 보존했습니다'};
function resultNode(r,vaultName){const d=el('div','jo-item');d.dataset.status=r.status;d.append(el('p',null,STATE[r.status]+'.'),el('p','jo-path',vaultName+' / '+r.path.split('/').join(' / ')));
 if(r.status==='conflict')d.append(note('Obsidian에서 직접 고친 문서('+r.main+')는 덮어쓰지 않았습니다. 두 문서를 비교해 주세요.','jo-warn'));
 if(r.status==='updated')d.append(note('이전 내용은 ‘'+r.previous.replace(/^.*\//,'')+'’에 보존했습니다.'));
 if(r.conflictKept)d.append(note('직접 고친 문서와 새 판이 이미 따로 보존되어 있습니다.'));else if(r.status==='unchanged'&&r.edited)d.append(note('Obsidian에서 직접 고친 내용은 그대로 두었습니다.'));
 if(r.duplicates.length)d.append(note('같은 연구 ID의 문서가 더 있습니다: '+r.duplicates.join(', '),'jo-warn'));
 const uri=p=>{const a=el('a',null);a.href=B.openUri(vaultName,p);return a};
 const list=(t,l)=>{if(!l.length)return;d.append(el('h3',null,t));const u=el('ul');for(const x of l.slice(0,8)){const li=el('li'),a=uri(x.path);a.textContent=x.path.replace(/^.*\//,'').replace(/\.md$/,'');li.append(a,' — '+x.why);u.append(li)}if(l.length>8)u.append(el('li','jo-muted','외 '+(l.length-8)+'개'));d.append(u)};
 list('관련 위키',r.links.user);list('제안 연결 (후보 · 미승인)',r.links.suggested);if(!r.links.user.length&&!r.links.suggested.length)d.append(note('연결할 기존 위키 문서를 찾지 못했습니다.'));
 const a=uri(r.path);a.className='jo-b'+' pri';a.textContent='Obsidian에서 열기';const act=el('div','jo-act');act.append(a);d.append(act);return d}
/* one record at a time: there is no bulk transfer. build: async () => payload; more: [{label, run: async rootDir => payload|null}] shown on the result */
async function save(build,{more=[]}={}){if(busy)return;const again=()=>save(build,{more});
 if(!supported())return fallback(build);
 const h=await get(cfg.key);if(!h)return first(again);
 try{if(!await permit(h,again))return;
  busy=true;const say=progress('보관함을 확인하고 있습니다…');
  const run=async()=>{const p=await build(),vault=await B.scan(h,{cache:new Map(await get(cfg.key+'-scan')||[]),onProgress:(a,b)=>say('기존 위키 문서를 확인하고 있습니다… '+a+' / '+b)});put(cfg.key+'-scan',[...vault.cache]).catch(()=>{});
   say('분류하고 연결하는 중…');try{return {vault,done:await B.save(h,p,{vault})}}catch(e){if(e.code==='SENSITIVE')return {vault,held:[p,e]};throw e}};
  const r=await(root.navigator.locks?root.navigator.locks.request('jude-obsidian-save',run):run());busy=false;finish(h,r,again,more)
 }catch(e){failed(e,again)}}
function finish(h,r,again,more){const body=[];
 if(r.done)body.push(resultNode(r.done,h.name));
 if(r.held){const [p,e]=r.held;const act=el('div','jo-act');act.append(button('확인했습니다. 이 자료만 저장',async()=>{busy=true;progress('저장하는 중…');try{const done=await B.save(h,p,{vault:r.vault,allowSensitive:true});busy=false;finish(h,{vault:r.vault,done},again,[])}catch(e2){failed(e2,again)}}));
  body.push(note(e.message,'jo-warn'),note('저장해도 되는 자료인지 직접 확인한 경우에만 눌러 주세요. 다음에도 매번 다시 묻습니다.'),act)}
 if(r.vault.unread.length)body.push(note('읽지 못한 문서 '+r.vault.unread.length+'개는 연결 대상에서 빠졌습니다.'));
 const extra=r.done?more.map(m=>button(m.label,async()=>{try{const p=await m.run(h);if(p)save(()=>p,{more})}catch(e){if(e.name!=='AbortError')failed(e,again)}})):[];
 show(r.done?'저장 완료':'저장하지 않았습니다',body,[...extra,button('닫기',close),link('보관함 바꾸기',()=>choose(again))])}
const api={configure,supported,save,close,forget:()=>remember(undefined)};
root.JudeObsidianUI=api;
})(typeof globalThis!=='undefined'?globalThis:this);
