/* PA-PRINT-RENDERING-FIDELITY-HOTFIX-01 — one print-preparation step shared by every output path
   (design prints, binder pages, book pages, covers).
   1) Colour fidelity: every printed element keeps its background colours, gradients and background photos even when the
      browser's "background graphics" option is off (print-color-adjust: exact, prefixed and unprefixed, inherited down).
   2) Asset readiness: printing starts only after fonts, <img>, CSS background images and SVG <image> sources have loaded
      (with a time limit, and a report of anything that did not load). Nothing is rasterised: text and vectors stay vectors. */
(function(root){'use strict';
const D=root.document;
function ensureStyle(){if(!D||D.getElementById('paPrintFidelity'))return;const s=D.createElement('style');s.id='paPrintFidelity';
 s.textContent='@media print{html,body,body *,body *::before,body *::after{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color-adjust:exact!important}}';(D.head||D.documentElement).appendChild(s)}
const URL_RE=/url\(\s*(['"]?)(.*?)\1\s*\)/g;
function collect(rootEl){const urls=new Set(),imgs=[];const els=[rootEl,...rootEl.querySelectorAll('*')];
 for(const e of els){if(e.tagName==='IMG')imgs.push(e);if(e.tagName==='image'||e.tagName==='IMAGE'){const h=e.getAttribute('href')||e.getAttributeNS&&e.getAttributeNS('http://www.w3.org/1999/xlink','href');if(h)urls.add(h)}
  const bg=(e.style&&e.style.backgroundImage)||'';const cs=bg&&bg!=='none'?bg:(root.getComputedStyle?getComputedStyle(e).backgroundImage:'');if(cs&&cs!=='none'){let m;URL_RE.lastIndex=0;while((m=URL_RE.exec(cs)))if(m[2])urls.add(m[2])}}
 return {urls:[...urls],imgs}}
function loadUrl(u){return new Promise(res=>{const im=new Image();im.decoding='sync';im.onload=()=>res({u,ok:true});im.onerror=()=>res({u,ok:false});im.src=u;if(im.complete&&im.naturalWidth)res({u,ok:true})})}
/* SVG references (clip paths, masks, gradients, patterns, <use>) resolve to the FIRST element with that id in the whole page.
   A print copy sits next to hidden on-screen copies (preview, thumbnails), so its url(#id) could point into a display:none
   subtree and the clip/mask is dropped (seen: the 학술 패턴 cover's triangle band spilling over the title). Give every id that
   is referenced inside the printed tree its own name, and rewrite the references, so the print copy is self-contained. */
let SEQ=0;
function isolateIds(rootEl){if(!rootEl||!rootEl.querySelectorAll)return 0;const all=[rootEl,...rootEl.querySelectorAll('*')];const used=new Set();const REF=/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g;
 for(const e of all)for(const at of e.attributes||[]){const v=at.value;if(!v)continue;if((at.name==='href'||at.name==='xlink:href')&&v[0]==='#')used.add(v.slice(1));let m;REF.lastIndex=0;while((m=REF.exec(v)))used.add(m[1])}
 if(!used.size)return 0;const map=new Map();for(const e of all){if(e.id&&used.has(e.id)&&!map.has(e.id)){const n=e.id+'__p'+(++SEQ);map.set(e.id,n);e.id=n}}
 if(!map.size)return 0;for(const e of all)for(const at of [...(e.attributes||[])]){let v=at.value,c=false;if((at.name==='href'||at.name==='xlink:href')&&v[0]==='#'&&map.has(v.slice(1))){v='#'+map.get(v.slice(1));c=true}
  if(v.includes('url(')){const nv=v.replace(REF,(m0,id)=>map.has(id)?'url(#'+map.get(id)+')':m0);if(nv!==v){v=nv;c=true}}if(c)e.setAttribute(at.name,v)}
 return map.size}
async function ready(rootEl,{timeout=8000}={}){ensureStyle();if(!rootEl)return {ok:true,missing:[]};const isolated=isolateIds(rootEl);const {urls,imgs}=collect(rootEl);
 const jobs=[...imgs.map(i=>(i.complete&&i.naturalWidth)?Promise.resolve({u:i.currentSrc||i.src,ok:true}):new Promise(r=>{i.addEventListener('load',()=>r({u:i.src,ok:true}),{once:true});i.addEventListener('error',()=>r({u:i.src,ok:false}),{once:true})}).then(x=>i.decode?i.decode().then(()=>x,()=>x):x)),...urls.map(loadUrl)];
 const fonts=D.fonts&&D.fonts.ready?D.fonts.ready.then(()=>null):Promise.resolve();let timedOut=false;
 const all=await Promise.race([Promise.all([fonts,...jobs]),new Promise(r=>setTimeout(()=>{timedOut=true;r(null)},timeout))]);
 const res=Array.isArray(all)?all.slice(1).filter(Boolean):[];const missing=res.filter(x=>!x.ok).map(x=>String(x.u).slice(0,120));
 /* two frames for layout; a background or throttled page may never paint, so do not wait longer than 150 ms */
 await new Promise(r=>{let d=false;const f=()=>{if(!d){d=true;r()}};try{requestAnimationFrame(()=>requestAnimationFrame(f))}catch(e){}setTimeout(f,150)});return {ok:!timedOut&&!missing.length,timedOut,missing,assets:jobs.length,isolatedIds:isolated}}
/* PA-MOBILE-PDF-OUTPUT-SAFETY-01: on phones print() returns at once and 'afterprint' fires before the system has drawn anything;
   it then draws the page again for every preview and for the final file. So the print copy stays (it is invisible on screen)
   until the person touches the app again or prints something else. Computers clean up on 'afterprint' as before. */
const phone=()=>{const n=root.navigator||{},u=n.userAgent||'';return /Android|iPhone|iPad|iPod/i.test(u)||n.maxTouchPoints>1&&/X11; Linux|Macintosh/.test(u)};
const held=new Set(),TOUCH=['pointerdown','touchstart','keydown'];
function flush(){for(const t of TOUCH)root.removeEventListener(t,flush,true);const l=[...held];held.clear();for(const f of l)f()}
function release(fn){if(!phone())return fn();held.add(fn);for(const t of TOUCH)root.addEventListener(t,flush,true)}
ensureStyle();if(D&&D.readyState==='loading')D.addEventListener('DOMContentLoaded',ensureStyle);
root.NBPrintFidelity={ready,ensureStyle,isolateIds,release,flush,phone};
})(typeof window!=='undefined'?window:globalThis);
