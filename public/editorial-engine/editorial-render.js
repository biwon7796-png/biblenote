/* NB-PROFESSIONAL-LAYOUT-ENGINE-01 (Track B) — DOM measurement adapter and page renderer.
   Structured document (NBEdModel) → measured units → NBEdLayout.paginate → real HTML pages with live text.
   Text is split by searching break positions and re-measuring, never by clipping. User text is inserted
   with textContent only (no HTML execution). Hebrew/Greek keep their logical Unicode order; direction is set
   with dir/unicode-bidi. */
(function(root){
'use strict';
const M=root.NBEdModel||(typeof require!=='undefined'?require('./editorial-model.js'):null);
const G=root.NBEdDiagram||(typeof require!=='undefined'?require('./editorial-diagram.js'):null);
const L=root.NBEdLayout||(typeof require!=='undefined'?require('./editorial-layout.js'):null);
const SCALE={A4:1.08,'jis-b5':1,'iso-b5':.98,A5:.92};
const FONT_PROBES=[['400 16px "Noto Serif KR"','가나다'],['600 16px "Noto Serif KR"','가'],['500 16px "Noto Sans KR"','가'],['400 16px "EB Garamond"','λόγος ἀγάπη ἐν ἀρχῇ'],['italic 400 16px "EB Garamond"','a'],['600 16px "EB Garamond"','1'],['400 16px "Noto Serif Hebrew"','בְּרֵאשִׁית ֑ ־ ׃'],['600 16px "Noto Serif Hebrew"','א']];
async function fontsReady(doc=root.document){try{await Promise.all(FONT_PROBES.map(([f,t])=>doc.fonts.load(f,t)));await doc.fonts.ready}catch(e){}}
/* PA-PROFESSIONAL-TYPESETTING-MAXQUALITY-01: the web fonts are split into unicode-range subsets, so a glyph that
   has not been seen yet falls back to another font while it loads. Measuring before that subset arrives gives
   wrong line counts (text later grows and overlaps the footnotes). Load every subset the document can use first. */
const FIXED_LABELS='차례 미주 참고문헌 약어표 성구 색인 원어 연구 확인할 점 앞 표에서 이어짐 Chapter 0123456789 ()[].,:;—–-†?/ 연구 질문 핵심 논지 신학적 통찰 적용 음역 품사 기본 뜻 사전 번호 빈도 의미 관련어 해설 표시는 원문 대조로 확인되지 않은 서지 정보입니다. 다이어그램을 그리지 못했습니다 지원하지 않는 콘텐츠 원문을 그대로 표시합니다 의미 검증 보류 — 연결 관계는 원본 확인 전입니다 그림 에서 이어짐 (계속) 이 버전에서 다루지 못하는 블록 등록된 참고문헌이 없습니다. 색인할 구조화 데이터가 없습니다. 그림 자리 (이미지 없음) ✦ →';
function docText(doc){const parts=[FIXED_LABELS,doc.title||'',doc.subtitle||'',doc.researcher||'',doc.range||''];const walk=v=>{if(typeof v==='string')parts.push(v);else if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))if(k!=='src'&&k!=='originalSource')walk(x)};
 walk(doc.blocks||[]);walk(doc.footnotes||{});walk(doc.bibliography||[]);walk(doc.abbreviations||[]);return [...new Set([...parts.join('')])].join('')}
async function fontsReadyFor(doc,D=root.document){await fontsReady(D);const text=docText(doc);if(!D.fonts||!text)return;
 const bs=M.bookStyleOf?M.bookStyleOf(doc):null;const fams=[...new Set(['"Noto Serif KR"','"Noto Sans KR"','"EB Garamond"','"Noto Serif Hebrew"',...(bs?[M.BOOK_FONTS[bs.bodyFont].fam,M.BOOK_FONTS[bs.headFont].fam]:[]),...(root.PATypeElements?root.PATypeElements.fonts(doc).map(f=>M.BOOK_FONTS[f].fam):[])])],faces=['400','italic 400','500','600','700','italic 700'];
 try{await Promise.all(fams.flatMap(f=>faces.map(w=>D.fonts.load(w+' 16px '+f,text))));await D.fonts.ready}catch(e){}}
const el=(tag,cls,text)=>{const e=root.document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
/* ---------- inline tokens → DOM ---------- */
/* PA-BOOK-PACKAGE: sanitised SVG (maps' label layers, diagrams) is drawn inline so its text uses the page fonts */
function inlineSvg(text,wmm){const D=root.document;const doc=new root.DOMParser().parseFromString(text,'image/svg+xml');const svg=doc.documentElement;if(!svg||svg.nodeName.toLowerCase()!=='svg'||doc.querySelector('parsererror'))return el('div','ed-node ed-fig-error','그림 오류 · SVG_PARSE');const n=D.importNode(svg,true);n.classList.add('ed-svg');if(wmm){const vb=(n.getAttribute('viewBox')||'').split(/[\s,]+/).map(Number);const r=vb.length===4&&vb[2]>0?vb[3]/vb[2]:(parseFloat(n.getAttribute('height'))/parseFloat(n.getAttribute('width'))||0.5);n.setAttribute('width',wmm+'mm');n.setAttribute('height',(wmm*r).toFixed(2)+'mm');n.style.display='block';n.style.margin='0 auto'}return n}
function resolveSrc(src){return root.NBBookAssets&&String(src||'').startsWith('pa-asset:')?root.NBBookAssets.urlSync(src):src}
function renderTokens(tokens,ctx,host){
 for(const t of tokens){
  if(t.t==='fn'){const n=ctx.noteNo(t.id);const s=el('sup','ed-fnref');const a=el('a',null,n==null?'?':String(n));a.href='#fn-'+t.id;if(!ctx.noRefIds&&!ctx.seenRef.has(t.id)){s.id='fnref-'+t.id;ctx.seenRef.add(t.id)}s.appendChild(a);host.appendChild(s);continue}
  let node;
  if(t.t==='heb'){node=el('span','ed-heb',t.s);node.dir='rtl';node.lang='he'}
  else if(t.t==='grc'){node=el('span','ed-grc',t.s);node.lang='grc'}
  else if(t.t==='tr'){node=el('span','ed-tr',t.s)}
  else if(t.t==='url'){node=el('a','ed-source-link',t.s);node.href=t.href}
  else node=noBreakRuns(t.s);
  if(t.b||t.i){const w=el(t.b?'strong':'em');if(t.b&&t.i){const i2=el('em');i2.appendChild(node);w.appendChild(i2)}else w.appendChild(node);node=w}
  host.appendChild(node)}
 return host}
/* runt control: the last few characters of a paragraph never stand alone on the final line */
function keepLastTogether(host,n=6){let t=null;const w=root.document.createTreeWalker(host,4);let x;while((x=w.nextNode()))if(x.data.trim()&&!x.parentElement.closest('.ed-heb,.ed-grc,sup,.ed-label,.ed-ref,a'))t=x;
 if(!t)return;const s=t.data.replace(/\s+$/,'');const chars=[...s];if(chars.length<n+2)return;let k=chars.length-n;const head=chars.slice(0,k).join(''),tail=chars.slice(k).join('');
 if(/\s/.test(tail.trim()))return;const sp=root.document.createElement('span');sp.className='ed-nobr';sp.textContent=tail;const rest=t.data.slice(s.length);t.data=head;t.parentNode.insertBefore(sp,t.nextSibling);if(rest)sp.after(root.document.createTextNode(rest))}
/* 금칙: scripture references (창 18:10–14, 1:26–38), numbers with units/counters (12쪽, 3.5mm, 2027년) and
   numbers with their punctuation never break inside. Text is only wrapped in spans — characters and spaces unchanged. */
const NOBR=/(?:[가-힣A-Za-z]{1,4}\.?\s)?\d+:\d+(?:[–\-~]\d+(?::\d+)?)?(?:[,;]\s?\d+(?![\d:])(?:[–\-]\d+)?)*|\d+(?:[.,]\d+)*(?:[–\-~]\d+(?:[.,]\d+)*)?\s?(?:(?:%|mm|cm|km|kg|pt|px|dpi)(?![A-Za-z])|쪽|면|장|절|권|호|년|월|일|시|분|초|명|개|회|차|원|부|번|세|살|주)|\d+(?:[.,]\d+)+|\d+[–\-~]\d+/g;
/* 가운뎃점(·)은 줄 앞에 오지 않는다: 앞 글자(또는 공백)와 묶는다 */
const NOBR2=new RegExp(NOBR.source+'|[^\\s\u00B7]\\s?\u00B7','g');
/* 본문 속 히브리어·헬라어: 해당 글꼴과 방향 격리 (원문 글자는 그대로) */
const LANG_RUN=/[\u0591-\u05F4\uFB1D-\uFB4F]+(?:[ \u05BE/-]+[\u0591-\u05F4\uFB1D-\uFB4F]+)*|[\u0370-\u03FF\u1F00-\u1FFF][\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F\u2019]*(?: +[\u0370-\u03FF\u1F00-\u1FFF][\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F\u2019]*)*/g;
function langRuns(s){const D=root.document;if(!/[\u0591-\u05F4\uFB1D-\uFB4F\u0370-\u03FF\u1F00-\u1FFF]/.test(s))return noBreakRuns0(s);const f=D.createDocumentFragment();let pos=0;
 for(const m of s.matchAll(LANG_RUN)){if(/^[\u0370-\u03FF]$/.test(m[0])&&!/[\u1F00-\u1FFF]/.test(m[0])&&/[A-Za-z]/.test(s[m.index-1]||'')){continue}
  if(m.index>pos)f.appendChild(noBreakRuns0(s.slice(pos,m.index)));const heb=/[\u0591-\u05F4\uFB1D-\uFB4F]/.test(m[0]);const sp=D.createElement('span');sp.className=(heb?'ed-heb':'ed-grc')+' ed-auto';sp.textContent=m[0];if(heb){sp.dir='rtl';sp.lang='he'}else sp.lang='grc';f.appendChild(sp);pos=m.index+m[0].length}
 if(pos<s.length)f.appendChild(noBreakRuns0(s.slice(pos)));return f}
function noBreakRuns(s){return langRuns(s)}
function noBreakRuns0(s){const D=root.document;if(!/\d|\u00B7/.test(s))return D.createTextNode(s);const f=D.createDocumentFragment();let pos=0;for(const m of s.matchAll(NOBR2)){if(m.index>pos)f.appendChild(D.createTextNode(s.slice(pos,m.index)));const sp=D.createElement('span');sp.className='ed-nobr';sp.textContent=m[0];f.appendChild(sp);pos=m.index+m[0].length}if(pos<s.length)f.appendChild(D.createTextNode(s.slice(pos)));return f}
const tlen=tokens=>tokens.reduce((s,t)=>s+(t.t==='fn'?0:t.s.length),0);
/* cut a token list after k characters (footnote markers stay with the text before them) */
function cutTokens(tokens,k){const a=[],b=[];let n=0;
 for(const t of tokens){if(t.t==='fn'){(n<=k&&!b.length?a:b).push(t);continue}
  if(n>=k){b.push(t);continue}
  if(n+t.s.length<=k){a.push(t);n+=t.s.length;continue}
  const c=k-n;a.push({...t,s:t.s.slice(0,c)});b.push({...t,s:t.s.slice(c)});n=k}
 /* leading spaces of the continuation are dropped from display only (the source block is untouched) */
 if(b.length&&b[0].t!=='fn'){b[0]={...b[0],s:b[0].s.replace(/^\s+/,'')};if(!b[0].s)b.shift()}
 return [a,b]}
function breakPoints(tokens,hangul){const s=tokens.map(t=>t.t==='fn'?'':t.s).join(''),bp=[];
 /* hangul (1.2.0 syllable mode): a split may also fall between two Hangul syllables, as a normal Korean line break does,
    so the last line before a page or column break is full instead of a few letter-spaced words */
 for(let i=1;i<s.length;i++)if(/\s/.test(s[i-1])&&!/\s/.test(s[i])||hangul&&/[\uAC00-\uD7A3]/.test(s[i-1])&&/[\uAC00-\uD7A3]/.test(s[i]))bp.push(i);
 /* very long unbroken runs (no spaces): allow character positions so nothing is ever clipped */
 if(bp.length<2||s.length/(bp.length+1)>40){for(let i=1;i<s.length;i++)if(!bp.includes(i))bp.push(i);bp.sort((x,y)=>x-y)}
 return bp}
/* PA-PHASE-E (typography.lineBreak 'balanced'): words stay whole as in 어절 mode, but where that leaves a justified line
   loose, the word that did not fit may break between two Hangul syllables. Offsets count the characters of the block text;
   <wbr> adds no character. Latin, Greek and Hebrew words get no break. */
const LOOSE=.5,HAN=/[\uAC00-\uD7A3]/;
function flowText(body){const out=[],w=root.document.createTreeWalker(body,4);let t,n=0;while(t=w.nextNode())if(!t.parentElement.closest('sup,.ed-label')){out.push({t,s:n});n+=t.data.length}out.len=n;return out}
/* Hebrew words joined by a maqaf stay on one line (balanced books only) */
function keepMaqaf(body){for(const h of body.querySelectorAll('.ed-heb')){const t=h.firstChild;if(h.childNodes.length!==1||t.nodeType!==3||!t.data.includes('\u05BE'))continue;h.replaceChildren(...t.data.split(/(\s+)/).filter(Boolean).map(x=>{if(!x.includes('\u05BE')||x.length>32)return root.document.createTextNode(x);const s=root.document.createElement('span');s.className='ed-nobr';s.textContent=x;return s}))}}
/* Hebrew, Greek and Latin words in table cells stay whole (balanced books only) */
const CELLWORD=/([\u0591-\u05F4]+|[\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F]{2,}|[A-Za-z\u00C0-\u024F\u02B0-\u036F\u1E00-\u1EFF]{2,24}(?![A-Za-z\u00C0-\u024F\u02B0-\u036F\u1E00-\u1EFF]))/;
function keepCells(t){const D=root.document;for(const c of t.querySelectorAll('td,th')){const w=D.createTreeWalker(c,4),N=[];let n;while(n=w.nextNode())if(!n.parentNode.closest('.ed-nobr,.ed-kw,a,code,sup'))N.push(n);
 for(const n of N){const p=n.data.split(CELLWORD);if(p.length<2)continue;n.replaceWith(...p.map((x,i)=>{if(!x)return '';if(!(i%2))return x;const s=D.createElement('span');s.className='ed-nobr ed-cellword';s.textContent=x;return s}))}}}
function putBreaks(nodes,offs){for(const o of offs){const i=nodes.findIndex(x=>o>x.s&&o<=x.s+x.t.data.length);if(i<0)continue;const x=nodes[i],k=o-x.s,b=root.document.createElement('wbr');if(k<x.t.data.length){const r=x.t.splitText(k);nodes.splice(i+1,0,{t:r,s:o})}x.t.after(b)}}
function looseBreaks(w,body,len,lh){const cs=root.getComputedStyle(w);if(cs.textAlign!=='justify')return [];const nodes=flowText(body);if(nodes.len!==len)return [];const text=nodes.map(x=>x.t.data).join(''),max=LOOSE*parseFloat(cs.fontSize),found=[],range=root.document.createRange();
 const rects=(s,e)=>{const a=nodes.find(x=>s>=x.s&&s<x.s+x.t.data.length),b=nodes.find(x=>e>x.s&&e<=x.s+x.t.data.length);if(!a||!b)return [];range.setStart(a.t,s-a.s);range.setEnd(b.t,e-b.s);const out=[];for(const r of range.getClientRects()){if(!r.width)continue;const y=(r.top+r.bottom)/2,l=out[out.length-1];if(l&&Math.abs(l.y-y)<lh*.6){l.l=Math.min(l.l,r.left);l.r=Math.max(l.r,r.right)}else out.push({y,l:r.left,r:r.right})}return out};
 let line=[];for(const m of text.matchAll(/\S+/g)){const s=m.index,e=s+m[0].length;let R=rects(s,e);if(!R.length)continue;
  if(line.length&&R[0].y-line[0].y>lh*.6){const g=[];for(let i=1;i<line.length;i++)if(line[i].l>line[i-1].r)g.push(line[i].l-line[i-1].r);g.sort((a,b)=>a-b);
   if(g.length&&g[g.length>>1]>max){const side=m[0].length>=4?2:1,at=[];for(let o=s+1;o<=e-side;o++)if(HAN.test(text[o-1])&&HAN.test(text[o]))at.push(o);if(at.length){putBreaks(nodes,at);found.push(...at);R=rects(s,e)}}
   line=[]}
  if(R.length>1)line=[];line.push(R[R.length-1])}
 return found}
const refsOfTokens=tokens=>tokens.filter(t=>t.t==='fn').map(t=>t.id);
/* ---------- main renderer ---------- */
function createRenderer(doc,opts={}){
 const D=root.document,page=doc.page,k=(M.bookStyleOf&&M.bookStyleOf(doc))?1:SCALE[page.preset]||Math.max(.85,Math.min(1.12,page.width/182));/* 전역 스타일이 있으면 pt 값을 그대로 쓴다 */
 const notesCfg=doc.numbering?.notes||'footnote',num=M.numberNotes(doc),warnings=[];
 const cw=page.width-page.margins.inner-page.margins.outer,ch=page.height-page.margins.top-page.margins.bottom;
 const BAL=doc.typography?.lineBreak==='balanced',WORDS=BAL||doc.typography?.lineBreak==='word',TRK=M.trackingOf?M.trackingOf(doc):0;
 const BSV=M.bookStyleVars?M.bookStyleVars(doc,!/ed-out-/.test(opts.outClass||'')):null,OPN=(M.bookStyleOf&&M.bookStyleOf(doc)||{}).opener,DCV=/ed-out-/.test(opts.outClass||'')||!M.styleColors?{}:M.styleColors(doc.designColors),TFL=!!(doc.layout&&doc.layout.headFlow&&!doc.signature&&!BSV&&k<1),applyBS=e=>{/* new manuscripts on small trims: tables, notes and captions keep their minimum size */if(TFL){const t=M.typeRules(doc);e.classList.add('ed-tfl');e.style.setProperty('--tf-t',t.table+'pt');e.style.setProperty('--tf-n',t.note+'pt');e.style.setProperty('--tf-c',t.caption+'pt')}for(const [a,v] of Object.entries(DCV))e.style.setProperty('--ed-'+a,v);/* colours of an applied library design; type sizes stay */if(TRK){e.classList.add('ed-tracked');e.style.setProperty('--bt-track',TRK+'em')}root.PATypeElements?.paint(doc,e,!/ed-out-/.test(opts.outClass||''));if(BSV){e.classList.add('ed-bs');if(OPN&&OPN!=='classic')e.classList.add('ed-op-'+OPN);for(const [a,v] of Object.entries(BSV))e.style.setProperty(a,v)}};
 const meas=el('div','ed-measure ed-flow '+(opts.outClass||''));meas.style.setProperty('--ed-k',k);applyBS(meas);meas.style.width=cw+'mm';(opts.host||D.body).appendChild(meas);
 const probe=el('div');probe.style.cssText='width:100mm;height:0;position:absolute';meas.appendChild(probe);
 const PXMM=probe.getBoundingClientRect().width/100||96/25.4;probe.remove();
 /* PA-BIBLE-ATLAS-SIGNATURE-V11-01: blocks marked col:2 are measured at column width (class ed-incol) */
 const colGap=Number(doc.layout?.colGap)||6,colW=(cw-colGap)/2;const measCol=el('div','ed-measure-col');measCol.style.width=colW+'mm';meas.appendChild(measCol);let COLB=false,SMALLB=false,LCB='';
 const hOf=node=>{(node.classList&&node.classList.contains('ed-incol')?measCol:meas).appendChild(node);const cs=root.getComputedStyle(node);const r=(node.getBoundingClientRect().height+(parseFloat(cs.marginTop)||0)+(parseFloat(cs.marginBottom)||0))/PXMM;node.remove();return r};
 let LIVE=null;const ctxBase=()=>LIVE||({noteNo:id=>num.map[id]?.n??null,seenRef:new Set(),noRefIds:true});
 const titles={};let curChapter=null;const DUP=new Set(M.duplicateHeadingIds?M.duplicateHeadingIds(doc):[]);
 /* text-like unit factory: wrapper(cls) + optional label (head only) + inline tokens (+ optional trailer on the last piece) */
 /* 다국어 타이포그래피 (doc.typography.keepLatinWords): each Latin/Greek word and each Hebrew run is set as one
    unbreakable inline box, so inter-character justification spreads Korean text only and never letter-spaces or
    splits a foreign word. Very long tokens (URLs) are left breakable. Paragraphs that are mostly Latin keep
    word-space justification (ed-latin-heavy). Text content is unchanged. */
 const KEEPW=!!doc.typography?.keepLatinWords,LEFTP=M.bookStyleOf?.(doc)?.align==='left';/* left-aligned: the last line before a page break is not stretched */
 function keepWords(body,w){const tw=D.createTreeWalker(body,4);const nodes=[];let t;while(t=tw.nextNode())if(!(t.parentNode.closest&&t.parentNode.closest('.ed-kw,a,code')))nodes.push(t);
  let lat=0,all=0;const RE=/([A-Za-z0-9\u00C0-\u024F\u0370-\u03FF\u1F00-\u1FFF][A-Za-z0-9\u00C0-\u024F\u0370-\u03FF\u1F00-\u1FFF\u0300-\u036F'’.,:;!?)\]-]*)|([\u0590-\u05FF][\u0590-\u05FF\u0300-\u036F'’״׳ ]*[\u0590-\u05FF])/g;
  for(const n of nodes){const s=n.data;all+=s.replace(/\s/g,'').length;let m,last=0,frag=null;RE.lastIndex=0;
   while(m=RE.exec(s)){const word=m[0];if(m[1])lat+=word.length;if(word.length>24||word.length<2&&!m[2])continue;frag=frag||D.createDocumentFragment();if(m.index>last)frag.appendChild(D.createTextNode(s.slice(last,m.index)));
    const sp=D.createElement('span');sp.className='ed-kw'+(m[2]?' ed-kw-rtl':'');if(m[2]){sp.dir='rtl'}sp.textContent=word;frag.appendChild(sp);last=m.index+word.length}
   if(frag){if(last<s.length)frag.appendChild(D.createTextNode(s.slice(last)));n.parentNode.replaceChild(frag,n)}}
  if(all>0&&lat/all>0.35)w.classList.add('ed-latin-heavy')}
 function textUnit(b,{cls,tokens,label,trailer,tag='p',dir,keepTogetherFrac=0,first=true,anchor=true,id,extra}){if(COLB&&!/\bed-incol\b/.test(cls))cls+=' ed-incol';if(SMALLB&&!/\bed-small\b/.test(cls))cls+=' ed-small';if(LCB)cls+=' '+LCB;const chId=curChapter;
  let brk=[];/* breaks found once for the whole block; base = where a piece starts in it */
  const build=(tok,{isFirst,isLast,cont,base=0})=>{const w=el(tag==='p'?'p':'div',cls+(cont?' ed-cont':'')+(isLast?'':' ed-split-head'));if(dir){w.dir=dir}
   if(isFirst&&label){w.appendChild(typeof label==='function'?label():el('span','ed-label',label))}
   const body=extra?.bodyClass?el('span',extra.bodyClass):w;renderTokens(tok,ctxBase(),body);if(KEEPW)keepWords(body,w);if(BAL)keepMaqaf(body);if(brk.length){const n=tlen(tok);putBreaks(flowText(body),brk.map(o=>o-base).filter(o=>o>0&&o<n))}if(isLast&&!dir&&tlen(tok)>30)keepLastTogether(body,BAL?4:6);if(body!==w)w.appendChild(body);
   if(isLast&&trailer)w.appendChild(trailer());if(!isLast&&!(LEFTP&&/\bed-(para|emphasis)\b/.test(cls)))w.style.textAlignLast='justify';return w};
  const mk=(tok,isFirst,cont,base=0)=>{const node=build(tok,{isFirst,isLast:true,cont,base}),h=hOf(node);
   const u={id:id||b.id,blockId:b.id,kind:b.type,h,refs:refsOfTokens(tok),chapterId:chId,tokens:tok,first:isFirst,
    render:()=>{const n=build(tok,{isFirst,isLast:u.isLast!==false,cont,base});if(isFirst&&anchor)n.id='blk-'+b.id;return n}};
   if(keepTogetherFrac&&h<=ch*keepTogetherFrac)u.keepTogether=true;
   u.split=(maxH,o={})=>{const bp=breakPoints(tok,KEEPW&&!WORDS);if(brk.length){const n=tlen(tok);for(const o of brk)if(o>base&&o<base+n&&!bp.includes(o-base))bp.push(o-base);bp.sort((x,y)=>x-y)}if(!bp.length)return null;const lh=lineH(cls,dir);
    /* box padding, borders and labels are not text lines: subtract them before counting lines (boxes such as code
       blocks and callouts were over-counted, so a 1-line piece could pass the 2-line rule) */
    const chrome=isTail=>{const key=cls+'|'+(dir||'')+'|'+(isTail?'t':(isFirst?'f':'h'))+(cont?'c':'');if(chromeCache[key]==null){const one=[{t:'text',s:'가',b:false,i:false}];chromeCache[key]=Math.max(0,hOf(build(one,isTail?{isFirst:false,isLast:true,cont:true}:{isFirst,isLast:false,cont}))-lh)}return chromeCache[key]};
    const fits=i=>{const [a]=cutTokens(tok,bp[i]);return hOf(build(a,{isFirst,isLast:false,cont,base}))<=maxH+.01};
    let lo=0,hi=bp.length-1,best=-1;while(lo<=hi){const m=(lo+hi)>>1;if(fits(m)){best=m;lo=m+1}else hi=m-1}
    if(best<0)return null;
    /* widows/orphans: at least 2 lines on each side unless forced */
    const minLines=o.force?1:2;
    for(let guard=0;best>=0&&guard<6;guard++){const [a,c]=cutTokens(tok,bp[best]),next=base+tlen(tok)-tlen(c);const ha=hOf(build(a,{isFirst,isLast:false,cont,base})),hc=hOf(build(c,{isFirst:false,isLast:true,cont:true,base:next}));
     const la=Math.max(1,Math.round((ha-chrome(false))/lh)),lc=Math.max(1,Math.round((hc-chrome(true))/lh));
     if(la<minLines)return null;
     if(lc>=minLines||o.force){const head=mk(a,isFirst,cont,base);head.isLast=false;head.h=ha;const tail=mk(c,false,true,next);return {head,tail}}
     /* move one line to the next page: find the break that leaves one line less */
     const target=ha-lh;let j=best-1;while(j>=0&&hOf(build(cutTokens(tok,bp[j])[0],{isFirst,isLast:false,cont,base}))>target+.01)j--;best=j}
    return null};
   /* a block that cannot be split under the 2+2 line rule (fewer than 4 lines, or kept together) must move whole */
   u.minH=()=>{const lh=lineH(cls,dir);return (u.keepTogether||Math.round(h/lh)<4)?h:Math.min(h,lh*2+0.5)};return u};
  if(BAL&&!dir&&tlen(tokens)>20){const n=build(tokens,{isFirst:first,isLast:true}),q=n.classList.contains('ed-incol')?measCol:meas;q.appendChild(n);brk=looseBreaks(n,extra?.bodyClass?n.querySelector('.'+extra.bodyClass.split(' ')[0]):n,tlen(tokens),lineH(cls,dir)*PXMM);n.remove()}
  return mk(tokens,first,false)}
 const lhCache={},chromeCache={};
 function lineH(cls,dir){const key=cls+'|'+(dir||'');if(lhCache[key])return lhCache[key];const a=el('p',cls);if(dir)a.dir=dir;a.style.paddingTop='0';a.style.paddingBottom='0';a.style.marginBottom='0';a.style.borderWidth='0';a.textContent='가';const one=hOf(a);a.textContent='가\n가';a.style.whiteSpace='pre';const two=hOf(a);return lhCache[key]=Math.max(1,two-one)}
 const P=s=>M.parseInline(s||'');
 const wr=b=>doc.template?.id==='worbs-research'&&Object.hasOwn(M.WORBS_ROLES,b.worbsRole)?b.worbsRole:'body';
 const roleCls=b=>wr(b)==='body'?'':' ed-worbs-'+wr(b);
 // Only HTTP(S) links, preserving the displayed original string (including after pagination).
 function sourceTokens(s){return P(s).flatMap(t=>{
  if(t.t!=='text')return [t];const a=[];let pos=0;
  for(const m of t.s.matchAll(/https?:\/\/[^\s<>]+/gi)){if(m.index>pos)a.push({...t,s:t.s.slice(pos,m.index)});a.push({...t,t:'url',s:m[0],href:m[0]});pos=m.index+m[0].length}
  if(pos<t.s.length)a.push({...t,s:t.s.slice(pos)});return a;
 })}
 function listTokens(s,b){
  if(wr(b)==='sources')return sourceTokens(s);
  const tok=P(s);
  if(wr(b)!=='language')return tok;
  // Highlight only a leading Greek/Hebrew lexical expression already present in the manuscript.
  const t=tok[0];if(!t||t.t!=='text')return tok;
  const m=/^([\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff\u0300-\u036f]+(?:[ /]+[\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff\u0300-\u036f]+)*)/.exec(t.s);
  if(!m)return tok;const lang=/[\u0590-\u05ff]/.test(m[1])?'heb':'grc';
  if(/[\u0590-\u05ff]/.test(m[1])&&/[\u0370-\u03ff\u1f00-\u1fff]/.test(m[1]))return tok;
  return [{...t,t:lang,s:m[1],b:true},...(t.s.length>m[1].length?[{...t,s:t.s.slice(m[1].length)}]:[]),...tok.slice(1)];
 }
 function boxUnit(b,node,{keepTogether=true,scalable=false,keepWithNext=false,breakBefore=null,master=null,chapterId=curChapter,h}={}){if(COLB&&node.classList)node.classList.add('ed-incol');if(LCB&&node.classList)for(const c of LCB.split(' '))node.classList.add(c);
  const H=h??hOf(node.cloneNode(true));return {id:b.id,blockId:b.id,kind:b.type,h:H,keepTogether,scalable,keepWithNext,breakBefore,master,chapterId,refs:b.__refs||M.refsOfBlock(b),
   render:u=>{const n=node.cloneNode(true);n.id='blk-'+b.id;if(u&&u.scale&&u.scale<1){n.style.transform='scale('+u.scale+')';n.style.transformOrigin='top center';n.style.height=(H*u.scale)+'mm'}return n}}}
 /* table / morph: rows are never split; long tables continue with the header repeated */
 /* doc.layout.tableSplit {minRows, minEachSide}: tables with at least minRows rows may split between pages (header row
    repeated, "(앞 표에서 이어짐)"), never leaving fewer than minEachSide rows on either side. Without it: old rule. */
 const TS=doc.layout?.tableSplit?{minRows:Math.max(2,doc.layout.tableSplit.minRows||6),minEachSide:Math.max(2,doc.layout.tableSplit.minEachSide||3)}:null;
 const TST=b=>{const s=M.tableStyleOf?M.tableStyleOf(doc,b):{id:'default'};if(s.unknown&&!warnings.some(w=>w.code==='TABLE_STYLE_UNKNOWN'&&w.style===s.unknown))warnings.push({code:'TABLE_STYLE_UNKNOWN',id:b.id,style:s.unknown});return s.id==='default'?'':s.id};
 /* A table whose foreign words stay whole. When that makes it taller, room is found in this order: column widths, cell
    padding, Hangul line breaks, line height. Type size is never reduced and the words are never given up here: what cannot
    be solved is reported, and the user decides (typography.tableWords 'split') */
 function fitTable(b,make){/* laid out several times: the finding is repeated each time */const done=r=>{if(r.w)warnings.push(r.w);return r.f};if(FITS.has(b.id))return done(FITS.get(b.id));const range=root.document.createRange(),box=x=>x.getBoundingClientRect();
  const probe=f=>{const w=make(f);meas.appendChild(w);const t=w.querySelector('table'),rows=[...t.rows],n=rows[0].cells.length,need=Array(n).fill(0),plain=rows.every(r=>r.cells.length===n);
   for(const r of rows)[...r.cells].forEach((c,i)=>{const cs=root.getComputedStyle(c),pad=(parseFloat(cs.paddingLeft)||0)+(parseFloat(cs.paddingRight)||0);let m=0;for(const x of c.querySelectorAll('.ed-cellword'))m=Math.max(m,box(x).width);if(c.style.whiteSpace==='nowrap'){range.selectNodeContents(c);m=Math.max(m,box(range).width)}need[i]=Math.max(need[i]||0,m+pad+.5)});
   const W=w.clientWidth;let cols=null,h=box(w).height;const wide=need.reduce((a,x)=>a+x,0)>W+.5;
   if(f&&!wide&&plain&&n>1&&n<=9&&rows.length<=60&&!t.querySelector('colgroup')){const min=need.map(x=>Math.max(x,W*.055)),low=min.reduce((a,x)=>a+x,0);if(low<=W){let cur=[...rows[0].cells].map((c,i)=>Math.max(min[i],box(c).width)),over=cur.reduce((a,x)=>a+x,0)-W;/* back to the full width, taken from the columns with room */
     for(let k=0;k<9&&over>.1;k++){const free=cur.map((x,i)=>x-min[i]),F=free.reduce((a,x)=>a+x,0);if(F<=0)break;const take=Math.min(over,F);cur=cur.map((x,i)=>x-free[i]/F*take);over-=take}
     const cg=el('colgroup'),cs=cur.map(()=>el('col'));cg.append(...cs);t.prepend(cg);t.style.tableLayout='fixed';const set=v=>{const T=v.reduce((a,x)=>a+x,0);v.forEach((x,i)=>cs[i].style.width=x/T*100+'%');return box(w).height};
     let best=set(cur),tries=0;for(const d of [W*.05,W*.02]){let moved=true;while(moved&&tries<140){moved=false;for(let i=0;i<n;i++)for(let j=0;j<n;j++){if(i===j||cur[i]-d<min[i]||tries>=140)continue;const v=[...cur];v[i]-=d;v[j]+=d;tries++;const y=set(v);if(y<best-.5){best=y;cur=v;moved=true}}}}
     const T=cur.reduce((a,x)=>a+x,0);h=best;cols=cur.map(x=>+(x/T*100).toFixed(3))}}
   const spill=wide||w.scrollWidth>w.clientWidth+1;w.remove();return {h,spill,f:f&&{...f,cols}}};
  const H=probe(null).h;let best=null;for(let step=0;step<=3;step++){const r=probe({step});if(!best||best.spill&&!r.spill||best.spill===r.spill&&r.h<best.h-.5)best=r;if(!r.spill&&r.h<=H*1.05)break}
  const r={f:best.f,w:best.spill?{code:'TABLE_WORDS_WIDE',id:b.id}:best.h>H*1.35?{code:'TABLE_WORDS_TALL',id:b.id,percent:Math.round((best.h/H-1)*100)}:null};FITS.set(b.id,r);return done(r)}
 const FITS=new Map();
 function tableUnits(b){const chId=curChapter,ts=TST(b),MARK=/^[●○◎◐✓✔✗✕×△▲■□★☆–—-]$/;const cellCls=(c,ci,text)=>{/* numbers and very short words stay on one line in narrow columns (24, not 2/4) */if(doc.layout?.headFlow&&!doc.signature){const s=String(text??(b.header||[])[ci]??'').trim();if(s&&(/^[\d.,%+~:/ –-]{1,10}$/.test(s)||(s.length<=5&&(b.header||(b.rows||[])[0]||[]).length<=6)))c.style.whiteSpace='nowrap'}if(!ts)return;const a=b.align&&b.align[ci];if(a)c.style.textAlign=a;else if(text!=null&&MARK.test(text.trim()))c.classList.add('ed-tmark')};const markCol=ci=>ts&&(b.rows||[]).some(r=>MARK.test(String(r[ci]||'').trim()))&&(b.rows||[]).every(r=>!String(r[ci]||'').trim()||MARK.test(String(r[ci]).trim()));const header=b.header||(b.type==='morph'?['형태','분석','의미']:null),rows=b.rows||[];
  let fit=null;const build=(rs,cont)=>{const w=el('div','ed-tablewrap');if(cont)w.appendChild(el('div','ed-tcont','(앞 표에서 이어짐)'));else if(b.caption){const c=el('div','ed-tcap');renderTokens(P(b.caption),ctxBase(),c);w.appendChild(c)}
   const t=el('table','ed-table'+(b.type==='morph'?' ed-morph':'')+roleCls(b)+(ts?' ed-ts ed-ts-'+ts:'')+(b.tableLc?' '+String(b.tableLc).replace(/[^\w -]/g,''):''));
   /* BN-PA-BIBLE-COMMENTARY-EXPORT-01: opt-in fixed column widths (percent) — only blocks that carry colWidths */
   if(Array.isArray(b.colWidths)&&header&&b.colWidths.length===header.length&&b.colWidths.every(x=>Number.isFinite(x)&&x>0)){const cg=el('colgroup');for(const x of b.colWidths){const c=el('col');c.style.width=x+'%';cg.append(c)}t.append(cg);t.style.tableLayout='fixed'}
   if(doc.template?.id==='worbs-research'&&header?.length===2&&Number.isFinite(b.worbsRefWidth)){const cg=el('colgroup'),c=el('col'),c2=el('col');c.style.width=Math.max(18,Math.min(42,b.worbsRefWidth))+'%';cg.append(c,c2);t.append(cg);t.style.tableLayout='fixed'}
   if(header){const th=el('thead'),tr=el('tr');header.forEach((h,hi)=>{const c=el('th');renderTokens(P(h),ctxBase(),c);if(markCol(hi))c.classList.add('ed-tmark');cellCls(c,hi,null);tr.appendChild(c)});th.appendChild(tr);t.appendChild(th)}
   const tb=el('tbody');for(const r of rs){const tr=el('tr');r.forEach((cell,ci)=>{const c=el('td');const tok=P(cell);if(!b.ltrCols?.includes(ci)&&(b.rtlCols?.includes(ci)||M.classify(M.plain(tok))==='hebrew')){c.dir='rtl';c.style.textAlign='right'}else cellCls(c,ci,M.plain(tok));renderTokens(tok,ctxBase(),c);tr.appendChild(c)});tb.appendChild(tr)}t.appendChild(tb);w.appendChild(t);if(fit){keepCells(t);for(let i=1;i<=fit.step;i++)t.classList.add('ed-tf'+i);if(fit.cols&&!t.querySelector('colgroup')){const cg=el('colgroup');for(const x of fit.cols){const c=el('col');c.style.width=x+'%';cg.append(c)}t.prepend(cg);t.style.tableLayout='fixed'}}return w};
  if(BAL&&doc.typography?.tableWords!=='split'&&CELLWORD.test([header||[],...rows].flat().map(String).join(' ')))fit=fitTable(b,f=>{fit=f;return build(rows,false)});
  const mk=(rs,cont,first)=>{const h=hOf(build(rs,cont)),big=BAL&&h/rs.length>ch*.18;/* a row this tall is no stray line: it may stand alone at a page end instead of leaving the page empty */const u={id:b.id+(cont?'@'+rs.length:''),blockId:b.id,kind:b.type,h,chapterId:chId,refs:[...new Set(rs.flat().flatMap(c=>M.refsIn(c)).concat(first&&b.caption?M.refsIn(b.caption):[]))],
    render:()=>{const n=build(rs,cont);if(first)n.id='blk-'+b.id;return n}};
   u.split=(maxH,o={})=>{let lo=1,hi=rs.length-1,best=0;while(lo<=hi){const m=(lo+hi)>>1;if(hOf(build(rs.slice(0,m),cont))<=maxH+.01){best=m;lo=m+1}else hi=m-1}
    if(!best&&o.force&&rs.length>1)best=1;    if(!best)return null;if(!o.force&&rs.length>=4){const E=big?1:TS?TS.minEachSide:2;if(best<E)return null;if(rs.length-best<E)best=rs.length-E;if(best<E)return null}
    return {head:mk(rs.slice(0,best),cont,first),tail:mk(rs.slice(best),true,false)}};
   u.minH=()=>hOf(build(rs.slice(0,Math.min(big?1:TS?TS.minEachSide:2,rs.length)),cont));if(big?h<=ch*.25:TS?rs.length<TS.minRows:h<=ch*.4)u.keepTogether=true;return u};
  /* a row taller than most of a page cannot obey "rows are not split" without clipping: it is set as flowing text
     (header: cell / …) between the table parts, so it can continue on the next page. Normal rows are never split. */
  const tall=rows.map(r=>hOf(build([r],true))>ch*.8);if(!tall.some(Boolean))return [mk(rows,false,true)];
  const out=[];let run=[],first=true;const flush=()=>{if(run.length){out.push(mk(run,!first,first));first=false;run=[]}};
  rows.forEach((r,ri)=>{if(!tall[ri]){run.push(r);return}flush();warnings.push({code:'ROW_AS_TEXT',id:b.id,row:ri+1});const toks=[];r.forEach((c,ci)=>{if(ci)toks.push({t:'text',s:' / ',b:false,i:false});if(header&&header[ci])toks.push({t:'text',s:header[ci]+': ',b:true,i:false});toks.push(...P(c))});
   out.push(textUnit({id:b.id,type:'table-row'},{cls:'ed-para ed-rowtext',tokens:toks,tag:'div',id:b.id+'@row'+ri,anchor:first}));first=false});flush();return out}
 /* 사례 연구 opener (layout-components case-study): label row, title, lead, then labelled purpose / question / keywords.
    Every text comes from the chapter's own fields; nothing is invented. A question block appears only when the
    manuscript gives one (QUESTION:). */
 function caseOpener(b){const L=b.openerLabels||{};const n=el('div','ed-chapter ed-case ed-opener');
  const top=el('div','ed-case-top');const lab=String(b.caseLabel||'').trim(),word=(L.case||'사례')+(lab?' '+lab:''),kick=String(b.numberLabel||''),at=b.openerMergeKicker&&lab?kick.indexOf(word):-1;
  /* mergeKicker: when the manuscript kicker already names the case ("… 사례 A"), that part of the kicker becomes the badge; the kicker text itself is unchanged */
  if(at>=0){const pre=kick.slice(0,at),post=kick.slice(at+word.length);top.classList.add('ed-case-merged');if(pre)top.appendChild(el('span','ed-case-kicker',pre));top.appendChild(el('span','ed-case-no',word));if(post)top.appendChild(el('span','ed-case-kicker',post))}
  else{top.appendChild(el('span','ed-case-no',word));if(kick)top.appendChild(el('span','ed-case-kicker',kick))}n.appendChild(top);
  const t=el('div','ed-chtitle ed-case-title');renderTokens(P(b.title),ctxBase(),t);n.appendChild(t);
  if(b.summary){const s=el('div','ed-chsum ed-case-lead');renderTokens(P(b.summary),ctxBase(),s);n.appendChild(s)}
  const grid=el('div','ed-case-grid');const cell=(label,fill)=>{const c=el('div','ed-case-cell');c.appendChild(el('div','ed-case-label',label));const v=el('div','ed-case-val');fill(v);c.appendChild(v);grid.appendChild(c)};
  if(b.question)cell(L.question||'핵심 질문',v=>renderTokens(P(b.question),ctxBase(),v));
  if(b.method)cell(L.purpose||'연구 목적',v=>renderTokens(P(b.method),ctxBase(),v));
  if(b.chips&&b.chips.length)cell(L.keywords||'키워드',v=>{for(const c of b.chips)v.appendChild(el('span','ed-case-kw',String(c)))});
  if(grid.childNodes.length)n.appendChild(grid);
  n.style.height=(ch-0.02)+'mm';n.style.boxSizing='border-box';const u=boxUnit(b,n,{breakBefore:b.breakBefore===false?null:'chapter',master:'chapter',chapterId:b.id,h:ch-0.02});u.fullPage=true;return [u]}
 /* 연구 질문 grid (layout-components research-questions): one unit per row; a cell holds a whole question
    (heading with its reference + explanation) so they never separate. Rows split across pages, cells never. */
 function qgridUnits(group){const cols=Math.max(1,Math.min(3,group[0].qcols||2));const items=[];for(const b of group){const n=b.qitem;if(!items.length||items[items.length-1].n!==n)items.push({n,blocks:[]});items[items.length-1].blocks.push(b)}
  const cellNode=it=>{const c=el('div','ed-q-cell');for(const b of it.blocks){const us=unitsFor0(b,{});for(const u of us)for(const x of [u.render(u)].flat())c.appendChild(x)}return c};
  const rows=[];for(let i=0;i<items.length;i+=cols)rows.push(items.slice(i,i+cols));const chId=curChapter;
  return rows.map((r,ri)=>{const mk=()=>{const row=el('div','ed-q-row');row.style.display='grid';row.style.gridTemplateColumns='repeat('+cols+',1fr)';row.style.columnGap=colGap+'mm';for(const it of r)row.appendChild(cellNode(it));return row};
   const h=hOf(mk());const keep=group[0].qkeep&&ri<rows.length-1;return {id:'qrow-'+r[0].blocks[0].id,blockId:r[0].blocks[0].id,kind:'q-row',h,chapterId:chId,keepTogether:true,keepWithNext:keep,chainKeep:keep,refs:[...new Set(r.flatMap(it=>it.blocks).flatMap(b=>M.refsIn(b.text||'')))],render:()=>mk()}})}
 function headingLabel(b){return b.type==='numbered-heading'&&b.number?()=>el('span','ed-numno',b.number):null}
 const CALLOUT={'research-question':['ed-callout','연구 질문'],thesis:['ed-callout ed-thesis','핵심 논지'],insight:['ed-callout ed-insight','신학적 통찰'],application:['ed-callout ed-application','적용']};
 /* ---------- notes ---------- */
 const noteText=id=>doc.footnotes[id]?.text??'';
 function noteNode(id,tok,cls,cont,isFirst){const w=el('div',cls+(cont?' ed-cont':''));const no=el('span','ed-noteno');
  if(isFirst){const a=el('a',null,String(num.map[id]?.n??'?'));a.href='#fnref-'+id;no.appendChild(a);w.id='fn-'+id}else no.textContent='';
  w.appendChild(no);const body=el('span','ed-notebody');renderTokens(tok,{noteNo:id=>num.map[id]?.n??null,seenRef:new Set(),noRefIds:true},body);w.appendChild(body);return w}
 function noteUnitFor(id,tok=P(noteText(id)),isFirst=true,cls='ed-note'){const node=noteNode(id,tok,cls,!isFirst,isFirst),h=hOf(node);
  const u={id,h,render:()=>noteNode(id,tok,cls,!isFirst,isFirst)};
  u.split=room=>{const bp=breakPoints(tok);let lo=0,hi=bp.length-1,best=-1;while(lo<=hi){const m=(lo+hi)>>1;if(hOf(noteNode(id,cutTokens(tok,bp[m])[0],cls,!isFirst,isFirst))<=room+.01){best=m;lo=m+1}else hi=m-1}
   if(best<0)return null;
   /* footnotes keep at least 2 lines on each side of a page break: move a line to the next page when the tail
      would be a single line; a note too short for 2+2 is not split (it moves whole to the continuation) */
   const lh=lineH(cls),lines=t=>Math.max(1,Math.round((hOf(noteNode(id,t,cls,!isFirst,isFirst))-noteChrome(cls))/lh));
   for(let guard=0;best>=0&&guard<6;guard++){const [a,c]=cutTokens(tok,bp[best]);if(!c.length)return null;const la=lines(a),lc=lines(c);if(la<2)return null;
    if(lc>=2){const head=noteUnitFor(id,a,isFirst,cls),tail=noteUnitFor(id,c,false,cls);return {head,tail}}
    const target=hOf(noteNode(id,a,cls,!isFirst,isFirst))-lh;let j=best-1;while(j>=0&&hOf(noteNode(id,cutTokens(tok,bp[j])[0],cls,!isFirst,isFirst))>target+.01)j--;best=j}
   return null};
  return u}
 const noteChromeCache={};const noteChrome=cls=>{if(noteChromeCache[cls]==null)noteChromeCache[cls]=Math.max(0,hOf(noteNode('__c',[{t:'text',s:'가',b:false,i:false}],cls,true,false))-lineH(cls));return noteChromeCache[cls]};
 const noteCache={};const noteUnit=id=>{if(!doc.footnotes[id])return null;return noteCache[id]||(noteCache[id]=noteUnitFor(id))};
 /* ---------- block → units ---------- */
 function sectionTitle(b,text){const n=el('div','ed-sectitle',text);return {id:b.id+'#t',blockId:b.id,kind:'section-title',h:hOf(n.cloneNode(true)),keepWithNext:true,chapterId:curChapter,refs:[],render:()=>{const x=n.cloneNode(true);x.id='blk-'+b.id;return x}}}
 function endnoteUnits(b,ids,title){const out=[sectionTitle(b,title)];for(const id of ids){const tok=P(noteText(id));const u=textUnit({id:b.id,type:'endnote'},{cls:'ed-endnote-p',tokens:tok,tag:'div',id:b.id+':'+id,label:()=>{const s=el('span','ed-noteno');const a=el('a',null,String(num.map[id]?.n??'?'));a.href='#fnref-'+id;s.appendChild(a);return s}});
   const r0=u.render;u.render=()=>{const n=r0();n.classList.add('ed-endnote');if(u.first!==false)n.id='fn-'+id;return n};u.refs=[];out.push(u)}return out}
 const FLOW=!!(doc.layout&&doc.layout.headFlow),NEXT=new Map();doc.blocks.forEach((b,i)=>{if(doc.blocks[i+1])NEXT.set(b.id,doc.blocks[i+1])});
 function unitsFor(b,env){const isCol=b.col===2&&!['chapter','toc','cover','title-page','half-title','colophon','part','dedication','pagebreak','table','morph','diagram'].includes(b.type);COLB=isCol;SMALLB=!!b.small;LCB=b.lc?String(b.lc).replace(/[^\w -]/g,''):'';try{const us=unitsFor0(b,env);if(isCol)for(const u of us)if(u.kind!=='pagebreak')u.col=2;if(b.breakBefore===true&&us[0]&&!us[0].breakBefore)us[0].breakBefore='page';if(b.keepNext&&us.length){const l=us[us.length-1];l.keepWithNext=true;l.keepTogether=true;if(doc.layout&&doc.layout.keepGroups)l.chainKeep=true}return us}finally{COLB=false;SMALLB=false;LCB=''}}
 /* PA-COMPLEX-CONTENT-TYPESETTING-01: diagrams are laid out at the page's own size with the page fonts and drawn as inline
    SVG (vector in the PDF). When a diagram cannot be drawn, a warning box and the complete source are set instead. */
 const measureText=(()=>{const cache=new Map();let cx=null;return (s,fs)=>{const key=s;let w=cache.get(key);if(w==null){cx=cx||D.createElement('canvas').getContext('2d');cx.font='500 100px "Noto Sans KR","Noto Serif Hebrew","EB Garamond",sans-serif';w=cx.measureText(s).width/100;if(/[\u0591-\u05F4]/.test(s))w*=1.18;cache.set(key,w)}return w*fs}})();
 function diagramFail(b,code,msg,line){warnings.push({code,id:b.id,text:msg,...(line?{line}:{})});const w=el('div','ed-dg-fail');w.setAttribute('role','note');w.appendChild(el('b',null,b.kind==='unsupported'||code==='DIAGRAM_UNSUPPORTED'?'지원하지 않는 콘텐츠입니다':'다이어그램을 그리지 못했습니다'));w.appendChild(el('span',null,msg.replace(/\.$/,'')+(line?' ('+line+'번째 줄)':'')+'. 원문을 그대로 표시합니다.'));const u=boxUnit(b,w,{keepWithNext:!!String(b.source||'').trim()});const out=[u];if(String(b.source||'').trim())out.push(textUnit({id:b.id,type:'diagram-source'},{cls:'ed-quote ed-pre ed-dg-src',tokens:[{t:'text',s:String(b.source).replace(/^\n+|\s+$/g,''),b:false,i:false}],tag:'div',id:b.id+'#src',anchor:false}));return out}
 const TR=M.typeRules(doc,doc.signature&&root.NBSignatures&&root.NBSignatures.get(doc.signature.id,doc.signature.version)?.typeRules);
 /* smallest text of a drawing as it will be printed (pt), measured in the real DOM with all its transforms */
 function drawnPt(node){meas.appendChild(node);let m=Infinity;for(const t of node.querySelectorAll('text,tspan')){if(![...t.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;const c=t.getScreenCTM&&t.getScreenCTM();if(!c)continue;m=Math.min(m,parseFloat(root.getComputedStyle(t).fontSize)*Math.hypot(c.a,c.b))}node.remove();return m===Infinity?null:m/PXMM*72/25.4}
 function diagramUnits(b){if(!G)return diagramFail(b,'DIAGRAM_ENGINE','다이어그램 모듈이 없습니다.');if(b.kind==='unsupported')return diagramFail(b,'DIAGRAM_UNSUPPORTED',(b.what||'이 형식')+': 자동 조판에서 지원하지 않는 형식입니다.');
  const PT=25.4/72,hold=M.semanticOf(b),NS='http://www.w3.org/2000/svg';
  const cap=(t,part)=>{const s=(b.caption||t||'')+(part?((b.caption||t)?' (그림 '+part+')':'그림 '+part):'');if(!s&&!hold)return null;const x=el('figcaption','ed-caption');if(s)renderTokens(P(s),ctxBase(),x);if(hold)x.appendChild(el('span','ed-dg-hold','의미 검증 보류 — 연결 관계는 원본 확인 전입니다'+(hold.note&&!/^[2-9]|^\d\d/.test(part||'')?' ('+hold.note+')':'')));return x};
  const figure=(svgEl,w,h,capEl)=>{svgEl.setAttribute('width',w.toFixed(2)+'mm');svgEl.setAttribute('height',h.toFixed(2)+'mm');svgEl.style.display='block';svgEl.style.margin='0 auto';const n=el('figure','ed-figure ed-dgwrap');n.appendChild(svgEl);if(capEl)n.appendChild(capEl);return n};
  /* room for one drawing: the page height less its own caption (measured) and the figure padding */
  const probeCap=cap(b.kind==='svg'?'':b.caption?'':'가','1/9');let capH=0;if(probeCap){const pn=el('figure','ed-figure ed-dgwrap');pn.appendChild(probeCap);capH=hOf(pn)}/* a heading (and its short lead) above the drawing keeps its place on the same page */
  let head=0;for(let i=doc.blocks.indexOf(b)-1,n=0;i>=0&&n<3;i--,n++){const q=doc.blocks[i],hd=/^h[123]$/.test(q.type)||q.type==='numbered-heading';if(hd)head+=lineH('ed-'+(q.type==='numbered-heading'?'h2':q.type))*Math.max(1,Math.ceil(String(q.text||'').length*5.2/cw))+4.5;else if(q.type==='para'&&!n&&String(q.text||'').length*3.6<cw*2&&/^h[123]$/.test(doc.blocks[i-1]?.type||''))head+=lineH('ed-para')*2+2;else break}
  const maxH=ch-Math.max(capH,3)-3-Math.min(head,ch*.25);
  if(hold)warnings.push({code:'DIAGRAM_SEMANTIC_HOLD',id:b.id,...(hold.note?{text:hold.note}:{})});
  try{
   if(b.kind==='svg'){const s=G.cleanSvg(b.source,D);for(const d of s.dropped)warnings.push({code:'SVG_PART_DROPPED',id:b.id,text:d});const E=s.el;E.classList.add('ed-svgsrc');
    const fit=(W,H,want)=>{let w=Math.min(W,want),h=w*s.h/s.w;if(h>H){w*=H/h;h=H}return [w,h]},nat=s.w*25.4/96;let [w,h]=fit(cw,maxH,b.widthMm||Math.max(nat,cw*.72));
    const n=figure(E,w,h,null);
    /* HTML labels turned into SVG text: measured in the page font and tightened only when wider than their box */
    meas.appendChild(n);for(const t of n.querySelectorAll('text[data-maxw]')){const m=+t.dataset.maxw;try{const l=t.getComputedTextLength();if(l>m&&l>0)t.setAttribute('font-size',(parseFloat(t.getAttribute('font-size'))*m/l*.98).toFixed(2))}catch(e){}t.removeAttribute('data-maxw')}n.remove();
    let pt=drawnPt(n);const fitMode=b.fit||'auto';
    if(pt!=null&&!b.widthMm&&(pt<TR.diagramMin||fitMode==='rotate')){/* too small: full measure first, then turned on its own page */
     if(fitMode!=='rotate'){const [w2]=fit(cw,maxH,Math.min(cw,w*TR.diagramMin/pt*1.01));if(w2>w){pt*=w2/w;w=w2;h=w*s.h/s.w}}
     if((pt<TR.diagramMin-.02||fitMode==='rotate')&&fitMode!=='page'){const [rw,rh]=fit(maxH,cw,maxH);if(rw>w*1.05||fitMode==='rotate'){pt*=rw/w;const o=D.createElementNS(NS,'svg');o.setAttribute('viewBox','0 0 '+rh.toFixed(2)+' '+rw.toFixed(2));o.setAttribute('class','ed-svgrot');const g=D.createElementNS(NS,'g');g.setAttribute('transform','translate(0 '+rw.toFixed(2)+') rotate(-90)');E.setAttribute('width',rw.toFixed(2));E.setAttribute('height',rh.toFixed(2));E.removeAttribute('style');E.remove();g.appendChild(E);o.appendChild(g);
       warnings.push({code:'DIAGRAM_ROTATED',id:b.id});if(pt<TR.diagramMin-.02)warnings.push({code:'DIAGRAM_SMALL_TEXT',id:b.id,pt:+pt.toFixed(1)});return [boxUnit(b,figure(o,rh,rw,cap('')))]}}
     E.setAttribute('width',w.toFixed(2)+'mm');E.setAttribute('height',h.toFixed(2)+'mm')}
    if(pt!=null&&pt<TR.diagramMin-.02)warnings.push({code:'DIAGRAM_SMALL_TEXT',id:b.id,pt:+pt.toFixed(1)});const c=cap('');if(c)n.appendChild(c);return [boxUnit(b,n)]}
   const g=G.parse(b.kind,b.source),R=G.compose(g,{measure:measureText,maxW:Math.min(cw,b.widthMm||cw)/PT,maxH:maxH/PT,rotW:maxH>cw*1.05?maxH/PT:0,rotH:cw/PT,size:TR.diagram,min:TR.diagramMin,fit:b.fit||'auto'}),N=R.parts.length,us=[];
   for(const [i,L] of R.parts.entries()){const part=N>1?(i+1)+'/'+N:'',doc2=new root.DOMParser().parseFromString(G.svg(L,{title:M.titleText(b.caption||g.title||G.KINDS[b.kind])+(part?' (그림 '+part+')':'')}),'image/svg+xml');if(doc2.querySelector('parsererror'))return diagramFail(b,'DIAGRAM_RENDER','그림으로 만들지 못했습니다.');
    const w=L.w*PT*L.scale,h=L.h*PT*L.scale;const u=boxUnit(b,figure(D.importNode(doc2.documentElement,true),L.rotate?h:w,L.rotate?w:h,cap(g.title,part)));if(i){u.id=b.id+'#'+(i+1);u.refs=[];const rn=u.render;u.render=x=>{const n=rn(x);n.id+='-'+(i+1);return n}}us.push(u);for(const c of new Set(L.notes))warnings.push({code:c,id:b.id})}
   if(R.parts.some(L=>L.rotate))warnings.push({code:'DIAGRAM_ROTATED',id:b.id});if(N>1)warnings.push({code:'DIAGRAM_SPLIT',id:b.id,parts:N});
   if(g.ignored.length)warnings.push({code:'DIAGRAM_STYLE_IGNORED',id:b.id,text:[...new Set(g.ignored)].join(', ')});
   if(R.minPt<TR.diagramMin-.02)warnings.push({code:'DIAGRAM_SMALL_TEXT',id:b.id,pt:+R.minPt.toFixed(1)});return us}
  catch(e){if(!(e instanceof G.DiagramError))throw e;return diagramFail(b,e.code,e.message,e.line)}}
 function unitsFor0(b,env){const T=b.type;const cwB=COLB?colW:cw;
  switch(T){
   case 'cover':case 'title-page':{const n=el('div',T==='cover'?'ed-cover':'ed-titlepage');
    if(T==='cover'){const add=(c,v)=>{if(v){const x=el('div',c);renderTokens(P(v),ctxBase(),x);n.appendChild(x)}};add('ed-crange',b.range);add('ed-ctitle',b.title||doc.title);add('ed-csub',b.subtitle);const meta=[b.researcher,b.date].filter(Boolean);if(meta.length)add('ed-cmeta',meta.join('\n'));n.lastChild&&(n.lastChild.style.whiteSpace='pre-line')}
    else{const x=el('div','ed-ttitle');renderTokens(P(b.title||doc.title),ctxBase(),x);n.appendChild(x);if(b.subtitle){const y=el('div','ed-csub');renderTokens(P(b.subtitle),ctxBase(),y);n.appendChild(y)}if(b.author){const y=el('div','ed-tauthor');renderTokens(P(b.author),ctxBase(),y);n.appendChild(y)}if(b.publisher){const y=el('div','ed-tpub');renderTokens(P(b.publisher),ctxBase(),y);n.appendChild(y)}}
    n.style.height=ch+'mm';const u=boxUnit(b,n,{breakBefore:'page',master:T==='cover'?'cover':'title',h:ch-0.02});u.fullPage=true;return [u]}
   case 'half-title':case 'dedication':case 'part':{const n=el('div','ed-'+T);
    if(T==='half-title'){const x=el('div','ed-httl');renderTokens(P(b.title||doc.title),ctxBase(),x);n.appendChild(x)}
    else if(T==='dedication'){const x=el('div','ed-dedi');renderTokens(P(b.text||''),ctxBase(),x);x.style.whiteSpace='pre-line';n.appendChild(x)}
    else{titles[b.id]=M.plain(P(b.title||''));if(b.label)n.appendChild(el('div','ed-partno',b.label));const t=el('div','ed-parttl');renderTokens(P(b.title||''),ctxBase(),t);n.appendChild(t);n.appendChild(el('div','ed-chrule'));if(b.summary){const sm=el('div','ed-partsum');renderTokens(P(b.summary),ctxBase(),sm);n.appendChild(sm)}}
    n.style.height=ch+'mm';const u=boxUnit(b,n,{breakBefore:T==='part'?'chapter':'page',master:T==='part'?'chapter':'title',h:ch-0.02});u.fullPage=true;if(T==='part')u.kind='chapter';return [u]}
   case 'about-author':{const out=[sectionTitle(b,b.title||'지은이 소개')];out[0].breakBefore='page';const nm=el('div','ed-author-name');renderTokens(P(b.name||''),ctxBase(),nm);if(b.name)out.push(boxUnit(b,nm,{keepWithNext:true}));
    for(const para of String(b.text||'').split(/\n\s*\n/).filter(x=>x.trim()))out.push(textUnit({...b,id:b.id+'#'+out.length},{cls:'ed-para ed-author-bio',tokens:P(para.trim()),id:b.id+'#'+out.length}));return out}
   case 'colophon':{const n=el('div','ed-colophon');const line=(c,v)=>{if(v){const x=el('div',c);renderTokens(P(String(v)),ctxBase(),x);n.appendChild(x)}};
    line('ed-coltitle',b.title||doc.title);line('ed-colsub',b.subtitle);const rows=(b.rowStyle==='official'&&root.NBPodPreflight)?root.NBPodPreflight.colophonRows(b):[['시리즈',b.series],['지은이',b.author],['펴낸곳',b.publisher],['등록·주소',b.imprint],['발행',b.edition],['ISBN',b.isbn],['정가',b.price],['연락처',b.contact]].filter(r=>r[1]);
    if(rows.length){const t=el('div','ed-colrows');for(const [a,v] of rows){const r=el('div','ed-colrow');r.appendChild(el('span','ed-colkey',a));const vv=el('span','ed-colval');renderTokens(P(String(v)),ctxBase(),vv);r.appendChild(vv);t.appendChild(r)}n.appendChild(t)}
    line('ed-colnote',b.note);line('ed-colcopy',b.copyright);
    n.style.height=ch+'mm';const u=boxUnit(b,n,{breakBefore:'page',master:'title',h:ch-0.02});u.fullPage=true;return [u]}
   case 'chapter':{curChapter=b.id;titles[b.id]=M.plain(P(b.title));if(b.opener==='case-study')return caseOpener(b);const n=el('div','ed-chapter'+(b.compact?' ed-compact':'')+(b.openerFull?' ed-opener':''));if(b.number||b.numberLabel){const lab=b.numberLabel||('Chapter '+b.number);n.appendChild(el('div','ed-chno'+(/[가-힣]/.test(lab)?' ed-chno-ko':''),lab))}const t=el('div','ed-chtitle');renderTokens(P(b.title),ctxBase(),t);n.appendChild(t);n.appendChild(el('div','ed-chrule'));if(b.summary){const s=el('div','ed-chsum');renderTokens(P(b.summary),ctxBase(),s);n.appendChild(s)}if(b.method){const s=el('div','ed-chmethod');renderTokens(P(b.method),ctxBase(),s);n.appendChild(s)}if(b.chips&&b.chips.length){const s=el('div','ed-chchips');for(const c of b.chips)s.appendChild(el('span','ed-chip',String(c)));n.appendChild(s)}
    if(b.openerFull){n.style.height=(ch-0.02)+'mm';n.style.boxSizing='border-box';const u=boxUnit(b,n,{breakBefore:b.breakBefore===false?null:'chapter',master:'chapter',chapterId:b.id,h:ch-0.02});u.fullPage=true;return [u]}/* a chapter opener page of its own */
    return [boxUnit(b,n,{breakBefore:b.breakBefore===false?null:'chapter',master:'chapter',keepWithNext:true,chapterId:b.id})]}
   case 'toc':{const ents=M.tocEntries(doc),pageOf=env.prev||{};const disp=p=>p==null?'—':String(p+(doc.numbering?.pageStart||1)-1);
    const rows=ents.map(e=>{const r=el('div','ed-toc-row l'+e.level);const a=el('a',null,e.text);a.href='#blk-'+e.id;a.style.color='inherit';a.style.textDecoration='none';r.appendChild(a);r.appendChild(el('span','ed-dots'));r.appendChild(el('span','ed-tocno',disp(pageOf[e.id])));return r});
    const out=[sectionTitle(b,b.title||'차례')];out[0].breakBefore=b.breakBefore===false?null:'page';out[0].master='toc';
    rows.forEach((r,i)=>out.push({id:b.id+'#'+i,blockId:b.id+'#'+i,kind:'toc-row',h:hOf(r.cloneNode(true)),chapterId:curChapter,refs:[],render:()=>r.cloneNode(true)}));if(b.breakAfter!==false)out.push({id:b.id+'#end',blockId:b.id,kind:'pagebreak',h:0,refs:[],chapterId:curChapter,render:()=>el('span')});/* 차례 다음 본문은 새 쪽에서 */return out}
   case 'h1':case 'h2':case 'h3':case 'numbered-heading':{if(DUP.has(b.id)){warnings.push({code:'DUP_HEADING_HIDDEN',id:b.id});return []}const cls=(T==='numbered-heading'?'ed-h'+(b.level||2):'ed-'+T)+roleCls(b)+(b.entryTitle?' ed-entry-title':'');const u=textUnit(b,{cls,tokens:P(b.text),label:headingLabel(b),tag:'div'});u.keepWithNext=true;u.keepTogether=true;u.chainKeep=true;/* 제목 연속(장→절→소제목)도 다음 본문과 함께 넘긴다 */if(b.breakBefore)u.breakBefore='page';if(b.kicker){const k=textUnit({...b,id:b.id+'#k'},{cls:'ed-kicker',tokens:[{t:'text',s:String(b.kicker),b:false,i:false}],tag:'div',id:b.id+'#k',anchor:false});k.keepWithNext=true;k.keepTogether=true;k.chainKeep=true;if(u.breakBefore){k.breakBefore=u.breakBefore;delete u.breakBefore}return [k,u]}return [u]}
   case 'para':{const u=textUnit(b,{cls:'ed-para'+roleCls(b),tokens:wr(b)==='sources'?sourceTokens(b.text):P(b.text)});if(wr(b)==='language'&&u.h<ch*.12)u.keepWithNext=true;if(FLOW){const lines=Math.round(u.h/lineH('ed-para'));if(lines<=2)u.lead=true;/* a short all-bold paragraph above a quotation or list works as a small heading */const nx=NEXT.get(b.id);if(lines<=2&&!b.role&&nx&&['quote','list','table','diagram','scripture'].includes(nx.type)&&u.tokens.length&&u.tokens.every(t=>t.t==='fn'||t.b||!t.s.trim())){u.keepWithNext=true;u.chainKeep=true;u.keepTogether=true}}return [u]}
   case 'emphasis':return [textUnit(b,{cls:'ed-emphasis',tokens:P(b.text)})];
   case 'quote':return [textUnit(b,{cls:'ed-quote'+(b.pre?' ed-pre':''),tokens:b.pre?M.parseInline(b.text||'',{literal:true}):P(b.text),tag:'div',keepTogetherFrac:.3})];
   case 'scripture':return [textUnit(b,{cls:'ed-scripture',tokens:P(b.text),tag:'div',keepTogetherFrac:.35,trailer:b.reference?()=>{const r=el('span','ed-ref');renderTokens(P(b.reference),ctxBase(),r);return r}:null})];
   case 'hebrew':{const u=textUnit(b,{cls:'ed-hebrew',tokens:[{t:'text',s:b.text||'',b:false,i:false}],tag:'div',dir:'rtl',keepTogetherFrac:.25});const r0=u.render;u.render=()=>{const n=r0();n.lang='he';return n};return [u]}
   case 'greek':{const u=textUnit(b,{cls:'ed-greek',tokens:P(b.text),tag:'div',keepTogetherFrac:.25});const r0=u.render;u.render=()=>{const n=r0();n.lang='grc';return n};return [u]}
   case 'translit':return [textUnit(b,{cls:'ed-translit',tokens:P(b.text),tag:'div'})];
   case 'research-question':case 'thesis':case 'insight':case 'application':{const [cls,lab]=CALLOUT[T];if(b.variant==='side')return [textUnit(b,{cls:'ed-callout ed-side',tokens:P(b.text),tag:'div',keepTogetherFrac:.4})];if(b.variant==='box')return [textUnit(b,{cls:'ed-callout ed-box',tokens:P(b.text),tag:'div',label:b.label?()=>el('span','ed-boxlabel',b.label):null,keepTogetherFrac:.4})];return [textUnit(b,{cls,tokens:P(b.text),tag:'div',label:b.label||lab,keepTogetherFrac:.4})]}
   case 'list':return (b.items||[]).map((it,i)=>{const mark=b.ordered?(i+1)+'.':'•';const u=textUnit(b,{cls:'ed-li'+roleCls(b),tokens:listTokens(it,b),tag:'div',id:b.id+'#'+i,anchor:i===0,label:()=>el('span','ed-mark',mark),extra:{bodyClass:'ed-libody'},keepTogetherFrac:wr(b)==='language'?.35:0});return u});
   case 'table':case 'morph':return tableUnits(b);
   case 'word-study':{const lang=b.lang==='heb'?'heb':'grc',n=el('div','ed-ws-head');const meta=el('div','ed-ws-meta');
    const row=(k2,v)=>{if(!v)return;const d=el('div');d.appendChild(el('b',null,k2));renderTokens(P(v),ctxBase(),d);meta.appendChild(d)};
    row('음역',b.translit);row('품사',b.pos);row('기본 뜻',b.gloss);row('사전 번호',b.number);row('빈도',b.frequency);
    n.appendChild(meta);const lem=el('div','ed-ws-lemma '+lang,b.lemma||'');lem.lang=lang==='heb'?'he':'grc';if(lang==='heb')lem.dir='rtl';n.appendChild(lem);
    const head=boxUnit(b,n,{keepWithNext:true});head.keepTogether=true;head.master='language';head.refs=[b.gloss,b.translit,b.pos].flatMap(s=>M.refsIn(s||''));const out=[head];
    const sec=(key,label,text)=>{if(!text)return;out.push(textUnit(b,{cls:'ed-ws-sec ed-para',tokens:P(text),tag:'div',id:b.id+'#'+key,anchor:false,label}))};
    (b.senses||[]).forEach((s,i)=>sec('s'+i,i===0?'의미':null,(b.senses.length>1?(i+1)+'. ':'')+s));sec('rel','관련어',(b.related||[]).join(' · '));sec('n','해설',b.notes);
    out.forEach(u=>u.master='language');return out}
   case 'relation':case 'history-flow':{const n=el('div','ed-diagram ed-'+(T==='relation'?'relation':'flow'));if(b.title){const t=el('div','ed-dtitle');renderTokens(P(b.title),ctxBase(),t);n.appendChild(t)}
    const rowEl=el('div','ed-flowrow');(b.nodes||[]).forEach((nd,i)=>{if(i&&T==='history-flow')rowEl.appendChild(el('span','ed-arrow','→'));const x=el('div','ed-node'+(T==='relation'&&i===0?' ed-center':''));const lb=el('b');renderTokens(P(nd.label),ctxBase(),lb);x.appendChild(lb);if(nd.text){const s=el('span');renderTokens(P(nd.text),ctxBase(),s);x.appendChild(s)}rowEl.appendChild(x)});n.appendChild(rowEl);
    return [boxUnit(b,n,{scalable:true})]}
   case 'timeline':{const out=[];if(b.title){const t=el('div','ed-diagram ed-timeline');const tt=el('div','ed-dtitle');renderTokens(P(b.title),ctxBase(),tt);t.appendChild(tt);const u=boxUnit(b,t,{keepWithNext:true});out.push(u)}
    (b.nodes||[]).forEach((nd,i)=>{const r=el('div','ed-timeline');const g=el('div','ed-tl');const d=el('b');renderTokens(P(nd.label),ctxBase(),d);g.appendChild(d);const s=el('span');renderTokens(P(nd.text),ctxBase(),s);g.appendChild(s);r.appendChild(g);const u=boxUnit({...b,id:b.id+'#'+i,__refs:[...M.refsIn(nd.label||''),...M.refsIn(nd.text||'')]},r);u.blockId=i||b.title?b.id+'#'+i:b.id;out.push(u)});return out}
   case 'figure':{const n=el('figure','ed-figure'+(b.placement?' ed-fig-'+b.placement:'')+(b.kind?' ed-fig-k-'+b.kind:''));const rs=resolveSrc(b.src);const SV=root.NBBookAssets&&root.NBBookAssets.svgSync,main=SV?SV(b.src):null,ov=b.overlay&&SV?SV(b.overlay):null;if(!b.error&&(b.overlay&&(!ov||ov.error)||main&&main.error)){b={...b,error:(main&&main.error)?'SVG_UNSAFE':(ov&&ov.error?'SVG_UNSAFE':'OVERLAY_MISSING'),errorText:b.assetId}}if(!b.error&&main&&main.text){const w=Math.min(cwB,b.widthMm||cwB);const sv=inlineSvg(main.text,w);n.appendChild(sv)}else if(!b.error&&rs&&/^(data:image\/(png|jpeg|webp|gif|svg\+xml);|blob:|assets\/|\.\/|https:\/\/)/i.test(rs)){const img=el('img');img.src=rs;img.alt=b.alt||'';/* 크기를 미리 알려 큰 그림이 늦게 풀려도 측정이 어긋나지 않게 */{const nw=opts.natural&&opts.natural[b.src],nh=opts.naturalH&&opts.naturalH[b.src];if(nw&&nh){img.width=nw;img.height=nh;img.style.aspectRatio=nw+' / '+nh}}if(b.widthMm)img.style.width=Math.min(cwB,b.widthMm)+'mm';if(ov&&ov.text){const wrap=el('div','ed-figlayers');wrap.style.position='relative';wrap.style.display='inline-block';wrap.style.lineHeight='0';wrap.appendChild(img);const o=inlineSvg(ov.text,null);o.style.position='absolute';o.style.left='0';o.style.top='0';o.style.width='100%';o.style.height='100%';o.classList.add('ed-overlay');wrap.appendChild(o);n.appendChild(wrap)}else n.appendChild(img)}else if(b.error||String(b.src||'').startsWith('pa-asset:')){const code=b.error||'ASSET_NOT_STORED';const ph=el('div','ed-node ed-fig-error','그림 오류 · '+code+' · '+(b.errorText||b.assetId||''));ph.style.height='30mm';n.appendChild(ph);warnings.push({code:'FIGURE_ERROR',id:b.id,error:code})}else{const ph=el('div','ed-node','그림 자리 (이미지 없음)');ph.style.height='30mm';n.appendChild(ph)}
    if(!b.error&&b.legend){const lg=root.NBBookAssets&&root.NBBookAssets.svgSync?root.NBBookAssets.svgSync(b.legend):null;if(lg&&lg.text){const box=el('div','ed-legend');box.appendChild(inlineSvg(lg.text,Math.min(cwB,90)));if(b.legendText)box.appendChild(el('div','ed-legkeys',b.legendText));n.appendChild(box)}else{n.appendChild(el('div','ed-node ed-fig-error','그림 오류 · LEGEND_MISSING · '+(b.assetId||'')));warnings.push({code:'FIGURE_ERROR',id:b.id,error:'LEGEND_MISSING'})}}
    if(b.caption){const c=el('figcaption','ed-caption');renderTokens(P(b.caption),ctxBase(),c);n.appendChild(c)}
    if(b.credit){const c=el('div','ed-figcredit');/* scriptRuns (1.2.1): Hebrew/Greek inside a credit is set in its own font instead of a system fallback */if(doc.typography?.scriptRuns)c.appendChild(langRuns(String(b.credit)));else c.textContent=b.credit;n.appendChild(c)}
    const nw=opts.natural&&opts.natural[b.src];if(nw){const wmm=Math.min(cwB,b.widthMm||cwB);const dpi=Math.round(nw/(wmm/25.4));warnings.push({code:dpi<150?'LOW_DPI':'DPI',id:b.id,dpi})}const fu=boxUnit(b,n,{scalable:true,breakBefore:b.placement==='full-page'?'page':null});if(b.minScale)fu.minScale=b.minScale;
    /* growable figure (layout-components): pagination may widen it to use space left on its page; candidates are re-measured, never stretched */
    if(b.growable&&!COLB&&!b.error){const cur=Math.min(cwB,b.widthMm||cwB);const rb=w=>unitsFor0({...b,widthMm:w,growable:false},env)[0];const npx=(opts.natural&&opts.natural[b.src])||(b.pixels&&b.pixels[0])||0,minPpi=Number(doc.layout?.minPpi)||0;const ppiMax=npx&&minPpi?npx/minPpi*25.4:Infinity;const gmax=Math.min(cwB,cur*(b.growMax||1.6),ppiMax);if(gmax>cur+1)fu.grow={cur,max:gmax,rebuild:rb};let mh=null;fu.fit={cur,min:cur*(b.fitMin||0.72),rebuild:rb,minH:()=>mh??(mh=rb(cur*(b.fitMin||0.72)).h)}}return [fu]}
   case 'diagram':return diagramUnits(b);
   case 'divider':{const dv=el('div','ed-divider');dv.setAttribute('role','separator');dv.setAttribute('aria-label','✦ ✦ ✦');for(let k=0;k<3;k++)dv.appendChild(el('span','ed-orn-d'));return [boxUnit(b,dv,{keepTogether:true})]}/* 글꼴에 없는 ✦ 대신 CSS 장식 */
   case 'pagebreak':return [{id:b.id,blockId:b.id,kind:'pagebreak',h:0,refs:[],chapterId:curChapter,render:()=>el('span')}];
   case 'endnotes':{const ids=env.endnoteIds(b);if(!ids.length)return [];return endnoteUnits(b,ids,b.title||'미주')}
   case 'bibliography':{const list=M.sortBib(doc.bibliography||[]);const out=[sectionTitle(b,b.title||'참고문헌')];out[0].master='references';
    let unv=0;for(const e of list){const runs=M.formatBib(e);const ver=M.bibVerified(e);if(!ver)unv++;const build=()=>{const p=el('div','ed-bib');for(const r of runs){const s=r.i?el('i',null,r.s):D.createTextNode(r.s);p.appendChild(s)}if(!ver&&b.markUnverified!==false){const m=el('span','ed-unv',' †');m.title='확인되지 않은 서지 정보';p.appendChild(m)}p.id='bib-'+e.id;return p};
     out.push({id:b.id+':'+e.id,blockId:b.id+':'+e.id,kind:'bib',h:hOf(build()),keepTogether:true,master:'references',chapterId:curChapter,refs:[],render:build})}
    if(unv&&b.markUnverified!==false){const n=el('div','ed-tcont','† 표시는 원문 대조로 확인되지 않은 서지 정보입니다.');n.style.textAlign='left';out.push({id:b.id+'#unv',blockId:b.id+'#unv',kind:'bib-note',h:hOf(n.cloneNode(true)),refs:[],master:'references',render:()=>n.cloneNode(true)})}
    if(!list.length){const n=el('div','ed-tcont','등록된 참고문헌이 없습니다.');out.push({id:b.id+'#e',blockId:b.id+'#e',kind:'bib-note',h:hOf(n.cloneNode(true)),refs:[],render:()=>n.cloneNode(true)})}
    return out}
   case 'abbreviations':{const items=b.items||doc.abbreviations||[];return [sectionTitle(b,b.title||'약어표'),...tableUnits({id:b.id+'#t',type:'table',header:['약어','뜻'],rows:items.map(a=>[a.abbr||'',a.full||''])})]}
   case 'scripture-index':{const pageOf=env.prev||{},kind=b.kind||'scripture',idx=new Map();
    for(const x of doc.blocks){if(kind==='scripture'){const refs=[...(x.type==='scripture'&&x.reference?[M.plain(P(x.reference))]:[]),...(Array.isArray(x.scriptureRefs)?x.scriptureRefs:[])];for(const r of refs){if(!idx.has(r))idx.set(r,new Set());idx.get(r).add(x.id)}}
     else if(kind==='term'){for(const t of (Array.isArray(x.indexTerms)?x.indexTerms:[])){if(!idx.has(t))idx.set(t,new Set());idx.get(t).add(x.id)}}
     else if(x.type==='word-study'&&x.lemma){const key=JSON.stringify([x.lemma,x.translit||'']);if(!idx.has(key))idx.set(key,new Set());idx.get(key).add(x.id)}}
    const out=[sectionTitle(b,b.title||(kind==='scripture'?'성구 색인':kind==='term'?'주제어 색인':'원어 색인'))];
    /* DR-PA-RESEARCH-EXPORT-01: 주제어 색인 (kind term — blocks carry indexTerms) in Korean order */
    for(const [key,ids] of (kind==='term'?[...idx].sort((a,c)=>a[0].localeCompare(c[0],'ko')):idx)){const pages=[...new Set([...ids].map(i=>pageOf[i]).filter(Boolean))].sort((a,c)=>a-c).map(p=>p+(doc.numbering?.pageStart||1)-1);const r=el('div','ed-toc-row l1');let a;if(kind==='term')a=el('span',null,key);else if(kind!=='scripture'){const [lem,tr]=JSON.parse(key),isH=/[\u0590-\u05FF]/.test(lem);a=el('span');const l=el('span',isH?'ed-heb':'ed-grc',lem);l.lang=isH?'he':'grc';if(isH)l.dir='rtl';a.appendChild(l);if(tr){a.appendChild(D.createTextNode(' ('));a.appendChild(el('span','ed-tr',tr));a.appendChild(D.createTextNode(')'))}}else a=el('span',null,key);r.appendChild(a);r.appendChild(el('span','ed-dots'));r.appendChild(el('span','ed-tocno',pages.join(', ')||'—'));
     out.push({id:b.id+':'+key,blockId:b.id+':'+key,kind:'index-row',h:hOf(r.cloneNode(true)),refs:[],chapterId:curChapter,render:()=>r.cloneNode(true)})}
    if(!idx.size){const n=el('div','ed-tcont','색인할 구조화 데이터가 없습니다.');out.push({id:b.id+'#e',blockId:b.id+'#e',kind:'index-row',h:hOf(n.cloneNode(true)),refs:[],render:()=>n.cloneNode(true)})}
    return out}
   default:{warnings.push({code:'UNKNOWN_BLOCK',id:b.id,type:T});if(!T)return [];/* a block of a newer version: shown as data, never dropped */
    const {id,...rest}=b;return diagramFail({id:b.id,kind:'unsupported',source:JSON.stringify(rest,null,1)},'UNKNOWN_BLOCK_SHOWN','이 버전에서 다루지 못하는 블록('+T+')입니다')}}}
 /* endnote collection per mode */
 const chapterOf={};{let c=null;for(const b of doc.blocks){if(b.type==='chapter')c=b.id;chapterOf[b.id]=c}}
 function build(prev){curChapter=null;warnings.length=0;const units=[];let lastWasFull=false;const qDone=new Set();
  const docEnd=notesCfg==='document-end',chEnd=notesCfg==='chapter-end';
  const env={prev,endnoteIds:b=>docEnd?num.order:chEnd?num.order.filter(id=>num.map[id].chapter===chapterOf[b.id]):[]};
  const hasExplicit=doc.blocks.some(b=>b.type==='endnotes');
  const flushChapter=(chId,beforeId)=>{if(!chEnd)return;const ids=num.order.filter(id=>num.map[id].chapter===chId);if(ids.length)units.push(...endnoteUnits({id:'en-'+(chId||'front')+'-'+beforeId,type:'endnotes'},ids,'미주'))};
  for(const b of doc.blocks){
   if(chEnd&&b.type==='chapter'&&curChapter!==null)flushChapter(curChapter,b.id);
   if(b.type==='endnotes'&&chEnd)continue;
   if(b.qgrid){if(qDone.has(b.qgrid))continue;qDone.add(b.qgrid);const grp=doc.blocks.filter(x=>x.qgrid===b.qgrid);for(const u of qgridUnits(grp)){if(lastWasFull&&!u.breakBefore)u.breakBefore='page';lastWasFull=false;units.push(u)}continue}
   const us=unitsFor(b,env);for(const u of us){if(u.chapterId===undefined)u.chapterId=curChapter;if(lastWasFull&&!u.breakBefore)u.breakBefore='page';lastWasFull=!!u.fullPage;units.push(u)}}
  if(chEnd)flushChapter(curChapter,'end');
  if(docEnd&&!hasExplicit&&num.order.length)units.push(...endnoteUnits({id:'en-doc',type:'endnotes'},num.order,'미주'));
  return units}
 /* candidates for a page that would close with space left: widen its growable figure step by step (largest first)
    and keep the widest candidate that still fits. Returns the height added. */
 function growFill(units,left){const f=units.filter(u=>u.grow&&!u._run&&!u.scale);if(!f.length)return 0;const u=f[f.length-1];const g=u.grow;
  for(let w=g.max;w>g.cur+2;w-=Math.max(4,(g.max-g.cur)/5)){const nu=g.rebuild(w);if(nu&&nu.h-u.h<=left+0.01&&nu.h>u.h){const d=nu.h-u.h;u.h=nu.h;u.render=nu.render;u.grown=+(w/g.cur).toFixed(3);warnings.push({code:'FIGURE_GROWN',id:u.blockId,widthMm:+w.toFixed(1)});return d}}return 0}
 function paginate(){const bodyLH=lineH('ed-para');const env={headFlow:FLOW,colLine:bodyLH,headsOnlyNoBreak:!!(doc.layout&&doc.layout.headsOnlyNoBreak),keepGroups:!!(doc.layout&&doc.layout.keepGroups),growFill:doc.layout?.growFigures?growFill:null,fitFigures:!!doc.layout?.growFigures,growMin:ch*0.1,runtMinH:bodyLH*3.2,runtTargetH:bodyLH*5.2,contentH:ch,notesMode:notesCfg==='footnote'?'footnote':'endnote',chapterRecto:doc.numbering?.chapterRecto!==false&&page.binding!=='simplex',noteUnit};
  const run=()=>{const r=L.paginateStable(prev=>build(prev).map(u=>({...u})),env,4);r.warnings.push(...warnings);return r};let res=run();
  if(M.newerSchema&&M.newerSchema(doc))res.warnings.push({code:'NEWER_DOCUMENT'});for(const w of doc.importWarnings||[])if(w&&typeof w.code==='string')res.warnings.push({...w});
  for(const id of num.missing)res.warnings.push({code:'MISSING_FOOTNOTE',id});for(const id of num.unused)res.warnings.push({code:'UNUSED_FOOTNOTE',id});return res}
 /* ---------- page DOM ---------- */
 function pageEls(res){LIVE={noteNo:id=>num.map[id]?.n??null,seenRef:new Set(),noRefIds:false};try{return pageEls0(res)}finally{LIVE=null}}
 function pageEls0(res){const out=[],start=doc.numbering?.pageStart||1,n=res.pages.length;let running=null;const TITLE=M.titleText?M.titleText(doc.title):doc.title;/* 머리글에는 표기 기호를 내지 않는다 (원고의 제목은 그대로) */
  const creep=page.binding==='perfect'&&page.mirror?Math.min(3,Math.max(0,(n-64)/64)):0;if(creep>0)res.warnings.push({code:'BINDING_CREEP',mm:+creep.toFixed(2),pages:n});
  res.pages.forEach((pg,i)=>{const no=i+1,disp=no+start-1,recto=no%2===1,mg=L.marginsFor(no,page);if(creep>0&&page.margins.outer-creep>=12){if(recto){mg.left+=creep;mg.right-=creep}else{mg.left-=creep;mg.right+=creep}}
   if(pg.chapterId)running=pg.chapterId;const units=pg.units;const firstMaster=pg.blank?'blank':units[0]?.master||pg.master||'body';
   const master=pg.blank?'blank':units.some(u=>u.fullPage)?(units[0].master||'cover'):pg.master==='chapter'||units[0]?.kind==='chapter'?'chapter':units.some(u=>u.master==='references')?'references':units.some(u=>u.master==='language')?'language':units[0]?.master==='toc'?'toc':'body';
   const p=el('section','ed-page ed-m-'+master+' '+(opts.outClass||''));p.style.setProperty('--ed-k',k);applyBS(p);p.style.width=page.width+'mm';p.style.height=page.height+'mm';p.dataset.page=no;p.dataset.master=master;
   if(master==='cover'&&doc.output?.gold!==false)p.appendChild(el('div','ed-frame'));
   const c=el('div','ed-content');c.style.left=mg.left+'mm';c.style.top=mg.top+'mm';c.style.width=cw+'mm';c.style.height=ch+'mm';
   const flow=el('div','ed-flow');const nodes=units.map(u=>u.render(u));
   /* vertical justification: on pages that continue to the next page, spread the leftover space over block
      boundaries (more before headings, none inside lists), capped so pages never look stretched */
   const nextPg=res.pages[i+1];const continues=nextPg&&!nextPg.blank&&!(nextPg.units[0]&&(nextPg.units[0].breakBefore||nextPg.units[0].fullPage));
   if(opts.verticalJustify!==false&&continues&&['body','language','references','chapter'].includes(master)&&units.length>1&&!units.some(u=>u.scale||u._run)){
    const left=ch-pg.used-pg.notesH-(pg.notes.length?0.5:0);const cap=Math.min(left,opts.vjMax??12);
    if(cap>0.3){const isHead=u=>/^(h1|h2|h3|numbered-heading|section-title|word-study)$/.test(u.kind)||u.keepWithNext;
     const w=units.map((u,k)=>k===0?0:(units[k-1].blockId===u.blockId||(u.kind==='list'&&units[k-1].kind==='list')||units[k-1].keepWithNext&&!isHead(u))?0:isHead(u)?2:1);
     const tot=w.reduce((a,x)=>a+x,0);if(tot>0){const per=Math.min(cap/tot,4);w.forEach((x,k)=>{if(x>0){const sp=el('div','ed-vj');sp.style.height=(x*per).toFixed(3)+'mm';nodes[k]=[sp,nodes[k]]}})}}}
   {let k=0;while(k<units.length){const u=units[k];if(!u._run){for(const x of [nodes[k]].flat())flow.appendChild(x);k++;continue}
    const box=el('div','ed-cols');box.style.display='flex';box.style.gap=colGap+'mm';box.style.alignItems='flex-start';const cols=[el('div','ed-col'),el('div','ed-col')];for(const cc of cols){cc.style.width=colW+'mm';cc.style.flex='none';box.appendChild(cc)}
    const rid=u._run;while(k<units.length&&units[k]._run===rid){for(const x of [nodes[k]].flat())cols[units[k]._col].appendChild(x);k++}flow.appendChild(box)}}
   c.appendChild(flow);
   if(pg.notes.length){const nt=el('div','ed-notes');for(const nu of pg.notes)nt.appendChild(nu.render());c.appendChild(nt)}
   p.appendChild(c);
   const showHead=master==='body'||master==='language'||master==='references',showNo=!['cover','blank','title'].includes(master);
   if(showHead&&doc.numbering?.showHead!==false){const hd=el('div','ed-head');hd.style.top=(mg.top-10)+'mm';hd.style.left=mg.left+'mm';hd.style.width=cw+'mm';hd.style.textAlign=recto?'right':'left';
    hd.textContent=master==='references'?'참고문헌':master==='language'?(recto?'원어 연구':TITLE):recto?(titles[running]||TITLE):TITLE;p.appendChild(hd)}
   if(showNo&&doc.numbering?.showPage!==false){const ft=el('div','ed-foot ed-pageno');ft.style.bottom=Math.max(1,mg.bottom-12)+'mm';ft.style.left=mg.left+'mm';ft.style.width=cw+'mm';ft.style.textAlign=master==='chapter'||doc.numbering?.folio==='center'?'center':recto?'right':'left';ft.textContent=String(disp);p.appendChild(ft)}
   out.push(p)});return out}
 function destroy(){meas.remove()}
 return {paginate,pageEls,destroy,contentH:ch,contentW:cw,scale:k,numbering:num,PXMM}}
/* render a document into a host element; returns pages + diagnostics */
/* PA-MOBILE-OUTPUT-UNIFICATION-01: a designed outer cover already carries the book's name. When the manuscript also begins with a
   plain cover page and a title page of the same title, the plain cover is not printed again (the title page stays, and the
   manuscript itself is not changed). Books without a designed cover are untouched. */
function repeatedCover(doc){const cs=doc&&doc.coverSpec;if(!cs||!cs.design||cs.front===false&&!cs.separate)return null;const l=doc.blocks||[],i=l.findIndex(b=>b.type==='cover');if(i<0||i>1||!l[i+1]||l[i+1].type!=='title-page')return null;const t=b=>M.plain(M.parseInline(String(b.title||doc.title||''))).replace(/\s+/g,'');return t(l[i])===t(l[i+1])?l[i]:null}
async function render(doc,host,opts={}){const again=repeatedCover(doc);if(again)doc={...doc,blocks:doc.blocks.filter(b=>b!==again)};const t0=(root.performance||Date).now();await fontsReadyFor(doc);
 /* any font that still arrives while measuring invalidates the measurements: render again (bounded) */
 let fontEvents=0;const onFont=()=>{fontEvents++};try{root.document.fonts.addEventListener('loadingdone',onFont)}catch(e){}
 const outClass=(opts.outputStyle&&opts.outputStyle!=='original'?'ed-out-'+(opts.outputStyle==='grayscale'?'grayscale':'ink'):'')+(doc.output?.gold===false?' ed-no-gold':'')+(doc.typography?.lineBreak==='balanced'?'':doc.typography?.lineBreak==='word'?'':' ed-break-syllable')+(doc.typography?.justify==='inter-character'?' ed-justify-ic':'')+(doc.typography?.prettyWrap?' ed-pretty':'')+(doc.signature&&root.NBSignatures?' '+root.NBSignatures.className(doc.signature):'');/* 확정 2026-12-22: 글자 단위가 기본, 명시적 'word'(어절)는 유지 */
 /* wait for images so measurement is exact */
 if(root.NBBookAssets){try{await root.NBBookAssets.preload(doc)}catch(e){}}/* PA-BOOK-PACKAGE: 'pa-asset:' images come from IndexedDB */
 const natural={},naturalH={};const imgs=(doc.blocks||[]).filter(b=>b.type==='figure'&&b.src&&resolveSrc(b.src)).map(b=>new Promise(r=>{const i=new Image();i.onload=async()=>{natural[b.src]=i.naturalWidth;naturalH[b.src]=i.naturalHeight;try{await i.decode()}catch(e){}r()};i.onerror=()=>r();i.src=resolveSrc(b.src)}));await Promise.all(imgs);
 let R,res,els,attempt=0;
 for(;attempt<3;attempt++){const before=fontEvents;R=createRenderer(doc,{host:opts.measureHost||root.document.body,outClass,natural,naturalH});try{res=R.paginate();els=R.pageEls(res);if(hasOuter(doc)){try{els=[outerCoverPage(doc),...els]}catch(e){res.warnings.push({code:'COVER_DESIGN',text:String(e&&e.message||e)})}}}finally{R.destroy()}
  if(host){host.textContent='';for(const e of els)host.appendChild(e)}
  try{await root.document.fonts.ready}catch(e){}if(fontEvents===before)break}
 try{root.document.fonts.removeEventListener('loadingdone',onFont)}catch(e){}
 if(again)res.warnings.push({code:'COVER_REPEAT',id:again.id});
 if(attempt>0)res.warnings.push({code:'FONT_RELAYOUT',attempts:attempt+1});
 const ms=(root.performance||Date).now()-t0;return {pages:els,result:res,warnings:res.warnings,pageCount:els.length,ms,passes:res.passes,converged:res.converged,contentW:R.contentW,contentH:R.contentH}}
/* PA-COMPLEX-CONTENT-TYPESETTING-FINAL-QA-01 STEP 01: type size check for the pre-publication review. Pages must be in the
   document (like checkPages). Every visible piece of text is measured with its transforms. Findings carry level, page, block id
   and text, so a preflight panel can list them as they are: {code,level,area,pt,min,page,id,text,target:{kind:'page',page,id}}. */
const TYPE_AREAS=[['diagram','.ed-dgwrap svg text,.ed-dgwrap svg tspan,.ed-diagram *','diagramMin','다이어그램'],['table','.ed-table th,.ed-table td,.ed-table td *,.ed-table th *','table','표'],['note','.ed-notebody,.ed-notebody *,.ed-endnote-p,.ed-endnote-p *','note','각주'],['caption','.ed-caption,.ed-caption *,.ed-tcap,.ed-tcap *,.ed-figcredit,.ed-legkeys','caption','캡션'],['body','.ed-para,.ed-para *,.ed-libody,.ed-libody *','body','본문']];
function typeCheck(els,doc){const sg=doc.signature&&root.NBSignatures&&root.NBSignatures.get(doc.signature.id,doc.signature.version),rules=M.typeRules(doc,sg&&sg.typeRules),smallest={},hit=new Map();
 for(const p of els){const box=p.getBoundingClientRect(),zoom=(box.width/p.offsetWidth)||1,page=+p.dataset.page||els.indexOf(p)+1;
  for(const [area,sel,key,ko] of TYPE_AREAS)for(const e of p.querySelectorAll(sel)){if(![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())||e.closest('.ed-fnref,.ed-noteno,sup,sub'))continue;
   let px=parseFloat(root.getComputedStyle(e).fontSize);if(e.ownerSVGElement){const c=e.getScreenCTM();if(!c)continue;px*=Math.hypot(c.a,c.b)/zoom}const pt=px*.75;if(!(pt>0))continue;
   if(!(smallest[area]<=pt))smallest[area]=pt;if(pt<rules[key]-.02){const id=e.closest('[id]')?.id||'',k=area+'|'+page+'|'+id,o=hit.get(k);if(!o||pt<o.pt)hit.set(k,{code:'TYPE_SMALL',level:'WARNING',area,areaName:ko,pt,min:rules[key],page,id})}}}
 const findings=[...hit.values()].map(f=>({...f,pt:+f.pt.toFixed(1),text:f.page+'쪽 '+f.areaName+' 글자가 '+f.pt.toFixed(1)+'pt로 기준 '+f.min+'pt보다 작습니다.',target:{kind:'page',page:f.page,id:f.id}}));
 return {rules,smallest:Object.fromEntries(Object.entries(smallest).map(([k,v])=>[k,+v.toFixed(2)])),findings}}
/* post-render self check: every page's flow + notes must fit inside the content box (no clipping) */
function checkPages(els,PX){const bad=[];for(const p of els){const c=p.querySelector('.ed-content');if(!c)continue;const cr=c.getBoundingClientRect();const f=c.querySelector('.ed-flow'),n=c.querySelector('.ed-notes');
  const fb=f?f.getBoundingClientRect():null,nb=n?n.getBoundingClientRect():null;
  if(fb&&fb.bottom>cr.bottom+1.5)bad.push({page:+p.dataset.page,code:'FLOW_OVERFLOW',px:+(fb.bottom-cr.bottom).toFixed(1)});
  if(fb&&nb&&fb.bottom>nb.top+1.5)bad.push({page:+p.dataset.page,code:'NOTES_OVERLAP',px:+(fb.bottom-nb.top).toFixed(1)});
  for(const x of c.querySelectorAll('.ed-flow > *')){if(x.scrollWidth>x.clientWidth+2&&getComputedStyle(x).overflowX!=='visible')bad.push({page:+p.dataset.page,code:'H_CLIP',id:x.id});
   /* text that runs off the paper: only blocks wider than their own box are looked at closely */
   if(x.scrollWidth>x.clientWidth+2){const pr=p.getBoundingClientRect(),w=root.document.createTreeWalker(x,4),g=root.document.createRange();let t;while(t=w.nextNode()){if(!t.data.trim())continue;g.selectNodeContents(t);if([...g.getClientRects()].some(r=>r.width>0&&(r.right>pr.right+1||r.left<pr.left-1))){bad.push({page:+p.dataset.page,code:'TEXT_OFF_PAGE',id:x.id});break}}}}}
 return bad}
/* print: only the editorial pages, at the real page size */
/* PA-POD-PREFLIGHT: opts.bleed adds the platform's trim allowance around every page (the page itself is not scaled or moved
   relative to the trim); the page colour continues into the allowance, and links are dropped because they become PDF annotations. */
function bleedSheet(p,page,b){const s=el('div','ed-sheet');Object.assign(s.style,{position:'relative',overflow:'hidden',width:page.width+2*b+'mm',height:page.height+2*b+'mm'});const c=p.cloneNode(true);Object.assign(c.style,{position:'absolute',left:b+'mm',top:b+'mm',margin:0,transform:''});for(const a of c.querySelectorAll('a[href]'))a.removeAttribute('href');s.appendChild(c);return s}
async function printPages(els,page,opts={}){const D=root.document;const bleed=Math.max(0,Number(opts.bleed)||0);
 if(!opts.printer&&root.NBMobilePdf&&root.NBMobilePdf.mobile()){const t=M.titleText(opts.title||'')||'제목 없음',sheets=els.map(e=>{const s=bleed?bleedSheet(e,page,bleed):e.cloneNode(true);if(!bleed)s.style.transform='';return s});
  if(bleed)for(const s of sheets){D.body.append(s);s.style.backgroundColor=getComputedStyle(s.firstChild).backgroundColor;s.remove()}
  return root.NBMobilePdf.open({els:sheets,mm:{w:page.width+2*bleed,h:page.height+2*bleed},bleed,title:t,name:root.NBFileName.file(t,opts.type||'원고','pdf',opts.detail),print:()=>printPages(els,page,{...opts,printer:true})})}
 root.NBPrintFidelity?.flush?.();const oldTitle=D.title,plainTitle=opts.title&&M.titleText?M.titleText(opts.title):'',newTitle=plainTitle&&root.NBFileName?root.NBFileName.base(plainTitle,opts.type||'원고',opts.detail):plainTitle;let box=D.getElementById('edPrint');if(!box){box=el('div');box.id='edPrint';D.body.appendChild(box)}box.textContent='';for(const e of els)box.appendChild(bleed?bleedSheet(e,page,bleed):e.cloneNode(true));if(bleed)for(const s of box.children)s.style.backgroundColor=getComputedStyle(s.firstChild).backgroundColor;
 let st=D.getElementById('edPageSize');if(!st){st=el('style');st.id='edPageSize';D.head.appendChild(st)}st.textContent='@page{size:'+(page.width+2*bleed)+'mm '+(page.height+2*bleed)+'mm;margin:0}';
 D.body.classList.add('ed-printing');const done=()=>{D.body.classList.remove('ed-printing');st.remove();box.replaceChildren();if(newTitle&&D.title===newTitle)D.title=oldTitle;root.removeEventListener('afterprint',after)};const after=()=>{const F=root.NBPrintFidelity;F&&F.release?F.release(done):done()};root.addEventListener('afterprint',after);
 try{const pr=root.NBPrintFidelity?await root.NBPrintFidelity.ready(box):null;root.__paLastPrintReport=pr;if(newTitle)D.title=newTitle;root.print();return pr}catch(e){done();throw e}}
/* front panel of the selected cover design, sized to the trim (used on the book's first page and when the cover is swapped) */
function coverLayer(doc,panel='front'){const D=root.document,C=root.NBBookCover,cs=doc.coverSpec||{};if(!C.DESIGNS.some(d=>d.id===cs.design))throw Error('선택한 표지 디자인('+cs.design+')을 찾을 수 없습니다.');const o=C.build(doc,cs.design,{spineMm:Number(cs.spineMm)||0,bleed:0,override:cs.override});if(o.el.dataset.lostPhoto)throw Error('표지 사진을 이 기기에서 찾을 수 없습니다.');o.el.querySelectorAll('.bc-guide').forEach(x=>x.remove());
 const lay=D.createElement('div');lay.className='ed-cover-design';Object.assign(lay.style,{position:'absolute',left:0,top:0,width:doc.page.width+'mm',height:doc.page.height+'mm',overflow:'hidden',zIndex:2});
 Object.assign(o.el.style,{position:'absolute',left:-(panel==='back'?o.geometry.bleed:o.geometry.frontX)+'mm',top:-o.geometry.top+'mm',margin:0});lay.appendChild(o.el);return lay}
/* POD body: the outer cover is printed separately, so the designed front is replaced by a plain title page (속표지) */
/* PA-COVER-APPLICATION-HOTFIX-01: the selected design is a separate outer cover page placed before page 1; the book's own
   inner cover / title page stays a body element. POD body = the same pages without the outer cover. */
function hasOuter(doc){const cs=doc&&doc.coverSpec;return !!(cs&&cs.design&&cs.front!==false&&root.NBBookCover&&root.document)}
function outerCoverPage(doc,panel='front'){const p=root.document.createElement('section');p.className='ed-page ed-m-cover ed-outer-cover';p.dataset.master='cover';p.dataset.outer=panel;
 Object.assign(p.style,{width:doc.page.width+'mm',height:doc.page.height+'mm',position:'relative',overflow:'hidden'});p.appendChild(coverLayer(doc,panel));return p}
function podBody(doc){const d=JSON.parse(JSON.stringify(doc));if(d.coverSpec)d.coverSpec={...d.coverSpec,front:false,separate:d.coverSpec.front!==false};return d}
/* PA-MOBILE-OUTPUT-UNIFICATION-01: the one place that makes the pages of a book for output. Every screen uses it, always with the
   document as it is now: personal = 앞표지 + 본문 + 뒤표지, ebook = without the back cover, pod-body = inside pages only.
   A chosen cover that cannot be drawn stops the output; it is never replaced by another one. */
async function outputPages(doc,purpose='personal',opts={}){const body=purpose==='pod-body',r=await render(body?podBody(doc):doc,null,opts);
 const lost=!body&&r.warnings.find(w=>w.code==='COVER_DESIGN');if(lost)throw Error(lost.text+' 표지 창에서 표지를 다시 고르거나 「내지 PDF」를 선택해 주세요.');
 if(purpose==='personal'&&hasOuter(doc))r.pages=[...r.pages,outerCoverPage(doc,'back')];r.pageCount=r.pages.length;
 const sp=body&&doc.pod&&root.NBPodSpecs&&root.NBPodSpecs.get(doc.pod.platform);r.print={title:doc.title,...(body?{type:'본문'}:purpose==='ebook'?{detail:'전자책'}:{}),...(sp?{bleed:sp.body.bleed}:{})};return r}

/* 펼침면 평가 (spread check): looks at facing pages together. page n odd = right (recto). Reports chapter openers on a
   left page, a figure and its side note on different spreads, spreads where one page is nearly empty and the other
   full (except chapter/section ends), and inner/outer margins that do not mirror. Measures only; changes nothing. */
function spreadCheck(els,doc){const out=[];const pg=[...els];const fill=p=>{const c=p.querySelector('.ed-content'),f=p.querySelector('.ed-flow');if(!c||!f)return null;const cr=c.getBoundingClientRect(),fr=f.getBoundingClientRect();return Math.max(0,Math.min(1,(fr.bottom-cr.top)/cr.height))};
 const m=doc&&doc.page&&doc.page.margins;const spreadOf=n=>Math.floor(n/2);
 pg.forEach((p,i)=>{const n=i+1;const master=p.dataset.master;
  if(master==='chapter'&&n%2===0)out.push({code:'CHAPTER_NOT_RECTO',page:n});
  if(m&&m.inner!==m.outer){const c=p.querySelector('.ed-content');if(c){const left=parseFloat(c.style.left);const want=n%2===1?m.inner:m.outer;if(Math.abs(left-want)>0.6)out.push({code:'MARGIN_MISMATCH',page:n,leftMm:left,wantMm:want})}}});
 const figPage=new Map();pg.forEach((p,i)=>{for(const f of p.querySelectorAll('figure[id^="blk-"]'))figPage.set(f.id,i+1)});
 pg.forEach((p,i)=>{for(const sd of p.querySelectorAll('.ed-side')){let prev=null;for(let j=i;j>=0&&!prev;j--){const fs=[...pg[j].querySelectorAll('figure[id^="blk-"]')];if(fs.length)prev=j+1}if(prev&&spreadOf(prev)!==spreadOf(i+1))out.push({code:'FIG_NOTE_OTHER_SPREAD',page:i+1,figurePage:prev})}});
 for(let n=2;n<=pg.length;n+=2){const L=pg[n-1],R=pg[n];if(!L||!R)continue;const ends=x=>{const nx=x.nextElementSibling;return !nx||['chapter','blank','references'].includes(nx.dataset.master)||nx.dataset.master!==x.dataset.master};if(L.dataset.master!=='body'||R.dataset.master!=='body')continue;const a=fill(L),b=fill(R);if(a==null||b==null)continue;
  if(Math.min(a,b)<0.4&&Math.max(a,b)>0.9&&!(a<0.4&&ends(L))&&!(b<0.4&&ends(R)))out.push({code:'SPREAD_IMBALANCE',pages:[n,n+1],fill:[+a.toFixed(2),+b.toFixed(2)]})}
 return out}
const api={coverLayer,outerCoverPage,hasOuter,podBody,outputPages,render,createRenderer,fontsReady,fontsReadyFor,docText,renderTokens,cutTokens,breakPoints,checkPages,typeCheck,printPages,bleedSheet,spreadCheck};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NBEdRender=api;
})(typeof globalThis!=='undefined'?globalThis:this);
