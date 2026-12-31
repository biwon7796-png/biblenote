/* NB-PROFESSIONAL-LAYOUT-ENGINE-01 (Track B) — structured editorial document model.
   Independent module: does not touch the free-layout binder model. Pure functions, runs in Node for tests.
   Source document (blocks + footnotes + bibliography) is kept separate from rendered pages. */
(function(root){
'use strict';
const FORMAT='notebinder-editorial/1',STYLE={id:'sacred-scripture',version:'1.0.0'};
let seq=0;const uid=(p='b')=>p+'-'+Date.now().toString(36)+(seq++).toString(36)+Math.random().toString(36).slice(2,6);
const clone=x=>JSON.parse(JSON.stringify(x));
/* block types the engine understands (components.json ids + word-study + pagebreak + endnotes placement) */
const TYPES=Object.freeze(['cover','title-page','chapter','toc','h1','h2','h3','numbered-heading','para','emphasis','list','scripture','hebrew','greek','translit','morph','quote','endnotes','bibliography','research-question','thesis','insight','application','table','relation','history-flow','timeline','figure','abbreviations','scripture-index','divider','pagebreak','word-study','colophon','half-title','dedication','part','about-author','diagram']);
/* PA-COMPLEX-CONTENT-TYPESETTING-01: optional table styles (doc.tableStyle, or block.tableStyle for one table). Absent or
   'default' keeps the original table exactly; an unknown value is drawn as default and reported by the renderer. */
const TABLE_STYLES=Object.freeze([['default','기본 표'],['academic-classic','Academic Classic'],['modern-blue','Modern Blue'],['editorial-minimal','Editorial Minimal'],['study-bible','Study Bible'],['atlas-premium','Atlas Premium'],['knowledge-binder','Knowledge Binder'],['executive-report','Executive Report']].map(Object.freeze));
function tableStyleOf(doc,b){const id=(b&&b.tableStyle)||(doc&&doc.tableStyle)||'default';return TABLE_STYLES.some(x=>x[0]===id)?{id}:{id:'default',unknown:String(id)}}
/* page flow for new manuscripts: a heading travels with its first substantial content, long tables may start on the
   page of their heading (rows never split, header repeated). Documents without these fields paginate as before. */
/* PA-COMPLEX-CONTENT-TYPESETTING-FINAL-QA-01 STEP 01: readable type. Values in pt; doc.typeRules (or a signature's
   typeRules) overrides them. diagram = preferred main size, diagramMin/table/note/caption/body = smallest accepted size.
   These are quality-check candidates: they only produce warnings and never restyle an existing document. */
const TYPE_RULES=Object.freeze({diagram:10,diagramMin:8,table:8,note:7.5,caption:7.5,body:8.5});
function typeRules(doc,base){const w=(doc&&doc.page&&doc.page.width)||182,out={...TYPE_RULES,diagram:w>=170?10:w>=140?9.5:9},lim={diagram:[9,14],diagramMin:[7,11],table:[6,12],note:[6,12],caption:[6,12],body:[7,14]};for(const o of [base,doc&&doc.typeRules])for(const k in lim){const v=Number(o&&o[k]);if(v)out[k]=Math.min(lim[k][1],Math.max(lim[k][0],v))}return out}
/* STEP 02: state of a diagram's meaning. HOLD until a person confirms it (block.semantic); a note in the source also holds it. */
function semanticOf(b){const s=b&&b.semantic;if(s&&s.state==='CONFIRMED')return null;if(s&&s.state==='HOLD')return {note:String(s.note||'')};const D=Dg(),n=D&&b?D.holdNote(b.source):null;return n===null?null:{note:n}}
/* STEP 04: stored form. Schema 1 = documents of the earlier versions (field absent). Schema 2 adds the diagram block.
   In storage, JSON backups and packages a diagram is written as a preformatted quotation holding its source, which every
   earlier version opens, shows, prints and saves; paDiagram carries the rest. Reading turns it back into a diagram, and a
   source edited in an earlier version is kept. Documents without diagrams are written exactly as before. */
const SCHEMA=2;
function toStored(doc){if(!doc||!Array.isArray(doc.blocks)||!doc.blocks.some(b=>b&&b.type==='diagram'))return doc;const d={...doc,blocks:doc.blocks.map(b=>{if(!b||b.type!=='diagram')return b;const {id,type,source,...rest}=b;return {id,type:'quote',pre:true,lang:rest.kind,text:String(source??''),paDiagram:rest}})};d.schema=Math.max(SCHEMA,Number(doc.schema)||0);return d}
function fromStored(doc){if(!doc||!Array.isArray(doc.blocks)||!doc.blocks.some(b=>b&&b.paDiagram))return doc;return {...doc,blocks:doc.blocks.map(b=>{if(!b||!b.paDiagram||b.type!=='quote')return b;const {id,type,pre,lang,text,paDiagram,...other}=b;return {...other,...paDiagram,id,type:'diagram',source:String(text??'')}})}}
const newerSchema=doc=>Number(doc&&doc.schema)>SCHEMA;
const FLOW_LAYOUT=Object.freeze({headFlow:true,tableSplit:Object.freeze({minRows:5,minEachSide:2})});
function applyFlow(doc,on=true){const l={...(doc.layout||{})};if(on){l.headFlow=true;l.tableSplit={...FLOW_LAYOUT.tableSplit}}else{delete l.headFlow;delete l.tableSplit}if(Object.keys(l).length)doc.layout=l;else delete doc.layout;return doc}
const BIB_TYPES=Object.freeze(['book','translation','commentary','article','dictionary','edition','web']);
const PRESETS={A4:[210,297,{inner:28,outer:21,top:24,bottom:26}],'jis-b5':[182,257,{inner:26,outer:19,top:22,bottom:24}],'iso-b5':[176,250,{inner:25,outer:18,top:21,bottom:23}],A5:[148,210,{inner:22,outer:16,top:19,bottom:21}],'kb-a4':[210,297,{inner:30,outer:22,top:25,bottom:28}],'kb-b5':[188,254,{inner:27,outer:20,top:22,bottom:24}],'kb-crown':[176,248,{inner:25,outer:18,top:21,bottom:23}],'kb-square':[210,210,{inner:30,outer:22,top:18,bottom:20}],'kb-landscape':[254,188,{inner:36,outer:27,top:16,bottom:18}],'kb-sinkuk':[152,225,{inner:22,outer:16,top:19,bottom:21}],'kb-sinkuk-v':[152,210,{inner:22,outer:16,top:18,bottom:20}],'kb-kuk':[148,210,{inner:21,outer:15,top:18,bottom:20}],'kb-46':[128,188,{inner:18,outer:13,top:16,bottom:18}],'kb-kukban':[105,148,{inner:15,outer:11,top:13,bottom:14}],'bk-46':[127,188,{inner:18,outer:13,top:16,bottom:18}],'bk-a5':[148,210,{inner:21,outer:15,top:18,bottom:20}],'bk-b5':[182,257,{inner:26,outer:19,top:22,bottom:24}],'bk-a4':[210,297,{inner:30,outer:22,top:25,bottom:28}]};
/* PA-POD-TRIM-SIZES-01: platform trim sizes (교보문고 바로출판 POD 10종, 부크크 4종); margins scaled from the JIS B5 base */
const PRESET_GROUPS=[["교보문고 바로출판 POD", [["kb-a4", "교보 · A4 국배판 (210×297)"], ["kb-b5", "교보 · B5 46배판 (188×254)"], ["kb-crown", "교보 · 크라운판 (176×248)"], ["kb-square", "교보 · 정사각판 (210×210)"], ["kb-landscape", "교보 · 가로판 (254×188)"], ["kb-sinkuk", "교보 · 신국판 (152×225)"], ["kb-sinkuk-v", "교보 · 변형신국판 (152×210)"], ["kb-kuk", "교보 · 국판 (148×210)"], ["kb-46", "교보 · 46판 (128×188)"], ["kb-kukban", "교보 · 국반판(포켓북) (105×148)"]]], ["부크크 POD", [["bk-46", "부크크 · 46판 (127×188)"], ["bk-a5", "부크크 · A5 (148×210)"], ["bk-b5", "부크크 · B5 (182×257)"], ["bk-a4", "부크크 · A4 (210×297)"]]]];

/* PA-BOOK-TEMPLATE-LIBRARY-01: book-wide style (전역 스타일). Every value is optional; an absent bookStyle keeps the
   original editorial look exactly. Values become CSS variables on .ed-page/.ed-measure, so pagination re-measures. */
const BOOK_FONTS=Object.freeze({serif:{label:'본명조 (Noto Serif KR)',css:"'Noto Serif KR','EB Garamond',serif",fam:'"Noto Serif KR"'},batang:{label:'고운바탕',css:"'Gowun Batang','Noto Serif KR',serif",fam:'"Gowun Batang"'},sans:{label:'본고딕 (Noto Sans KR)',css:"'Noto Sans KR',sans-serif",fam:'"Noto Sans KR"'},dodum:{label:'고운돋움',css:"'Gowun Dodum','Noto Sans KR',sans-serif",fam:'"Gowun Dodum"'}});
const BOOK_DEFAULT=Object.freeze({bodyFont:'serif',headFont:'sans',size:10.5,leading:1.62,headScale:1,indent:1,gap:5,align:'justify',opener:'classic'});
/* chapter opener variants (CSS only; pagination measures with the same class) */
const OPENERS=Object.freeze(['classic','low','field','numeral','rule']);
const styleColors=c=>c&&typeof c==='object'?Object.fromEntries(Object.entries(c).filter(([k,v])=>/^(title|sub|accent|orn|quote|rule|body|field|fieldInk)$/.test(k)&&/^#[0-9a-f]{3,8}$/i.test(v))):{};
function bookStyleOf(doc){const b=doc&&doc.bookStyle;if(!b||typeof b!=='object')return null;const o={...BOOK_DEFAULT};
 for(const k of Object.keys(BOOK_DEFAULT))if(b[k]!=null&&b[k]!=='')o[k]=b[k];
 if(!BOOK_FONTS[o.bodyFont])o.bodyFont='serif';if(!BOOK_FONTS[o.headFont])o.headFont='sans';
 const num=(v,lo,hi,d)=>{v=+v;return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d};
 o.size=num(o.size,8,14,10.5);o.leading=num(o.leading,1.3,2.2,1.62);o.headScale=num(o.headScale,.8,1.4,1);o.indent=num(o.indent,0,3,1);o.gap=num(o.gap,0,14,5);o.align=o.align==='left'?'left':'justify';o.opener=OPENERS.includes(o.opener)?o.opener:'classic';
 o.colors=styleColors(b.colors);return o}
/* 자간 (em) of body paragraphs; 0 when absent or unknown */
function trackingOf(doc){const v=doc&&doc.typography&&doc.typography.tracking;return typeof v==='number'&&Number.isFinite(v)?Math.min(.1,Math.max(-.05,v)):0}
function bookStyleVars(doc,withColors=true){const o=bookStyleOf(doc);if(!o)return null;const v={'--bs-body-font':BOOK_FONTS[o.bodyFont].css,'--bs-head-font':BOOK_FONTS[o.headFont].css,'--bs-fs':String(o.size/10.5),'--bs-lh':String(o.leading/1.62),'--bs-hs':String(o.headScale),'--bs-indent':o.indent+'em','--bs-gap':o.gap+'pt','--bs-align':o.align};
 if(withColors)for(const [k,c] of Object.entries(o.colors))v['--ed-'+k]=c;return v}
function pageFor(preset,binding='duplex',custom){preset=Object.keys(PRESETS).find(k=>k.toLowerCase()===String(preset||'').toLowerCase())||preset;const p=PRESETS[preset];const base=p?{preset,width:p[0],height:p[1],margins:{...p[2]}}:{preset:'custom',width:custom?.width||182,height:custom?.height||257,margins:{...(custom?.margins||PRESETS['jis-b5'][2])}};
 const extra={ring:4,perfect:3}[binding]||0;base.margins.inner+=extra;base.binding=binding;base.mirror=binding!=='simplex';return base}
function newDoc({title='새 성경 연구',subtitle='',researcher='',range='',preset='jis-b5',binding='duplex'}={}){const now=new Date().toISOString();
 return {format:FORMAT,id:uid('doc'),title,subtitle,researcher,range,created:now,modified:now,version:1,style:clone(STYLE),page:pageFor(preset,binding),
  output:{color:'original',gold:true,illustration:false},numbering:{footnotes:'document',notes:'footnote',chapterRecto:true,pageStart:1},toc:{levels:['chapter','h1']},
  blocks:[],footnotes:{},bibliography:[],abbreviations:[],assets:[],sources:[]}}
/* ---------------- inline markup ----------------
   **굵게**  *기울임*  [^각주id]  {heb|히브리어}  {grc|헬라어}  {tr|음역}   (\ escapes the next character)
   Text is never reversed or normalised: RTL is handled by the renderer (dir/bidi isolation). */
const WS=/\s/,PU=/[\p{P}\p{S}]/u;
function flank(s,k,leftSide){const prev=k>0?s[k-1]:' ',next=k+1<s.length?s[k+1]:' ';if(leftSide)return !WS.test(next)&&(!PU.test(next)||WS.test(prev)||PU.test(prev));return !WS.test(prev)&&(!PU.test(prev)||WS.test(next)||PU.test(next))}
function closesLater(s,k){for(let j=k+1;j<s.length;j++){if(s[j]==='\\'){j++;continue}if(s[j]==='*'){if(s[j+1]==='*'){j++;continue}if(flank(s,j,false))return true}}return false}
function parseInline(src,{literal=false}={}){
 const out=[];let buf='',b=false,i=false;const s=String(src??'');
 const push=()=>{if(buf){out.push({t:'text',s:buf,b,i});buf=''}};
 for(let k=0;k<s.length;k++){const c=s[k];
  if(literal&&(c==='\\'||c==='*')){buf+=c;continue}/* fenced code: the author's own symbols are content */
  if(c==='\\'&&k+1<s.length){buf+=s[++k];continue}
  if(c==='*'&&s[k+1]==='*'){push();b=!b;k++;continue}
  if(c==='*'){/* CommonMark flanking rule: '17*–38*' (journal page numbers) stays literal; '*강조*' still italicises */
   const left=flank(s,k,true),right=flank(s,k,false);
   if(i&&right){push();i=false;continue}
   if(!i&&left&&closesLater(s,k)){push();i=true;continue}
   buf+=c;continue}
  if(c==='['&&s[k+1]==='^'){const e=s.indexOf(']',k+2);if(e>k+2&&/^[\w.-]{1,64}$/.test(s.slice(k+2,e))){push();out.push({t:'fn',id:s.slice(k+2,e)});k=e;continue}}
  if(c==='{'){const m=/^\{(heb|grc|tr)\|/.exec(s.slice(k,k+5));if(m){const e=s.indexOf('}',k+5);if(e>0){push();out.push({t:m[1],s:s.slice(k+5,e),b,i});k=e;continue}}}
  buf+=c}
 push();return out}
const plain=tokens=>tokens.map(t=>t.t==='fn'?'':t.s).join('');
/* a title as shown outside the text (running head, document list, file and PDF metadata): inline marks are removed for
   display only. The source title and the manuscript keep their Markdown. */
function titleText(src){return plain(parseInline(String(src??'').replace(/\r?\n/g,' '))).replace(/!?\[([^\]]*)\]\([^)\s]*\)/g,'$1').replace(/`+([^`]*)`+/g,'$1').replace(/~~(.+?)~~/g,'$1').replace(/(^|[^\p{L}\p{N}_])__(.+?)__(?![\p{L}\p{N}_])/gu,'$1$2').replace(/^\s*#{1,6}\s+/,'').replace(/\s+/g,' ').trim()}
const refsIn=src=>parseInline(src).filter(t=>t.t==='fn').map(t=>t.id);
/* fields of a block that carry inline text, in reading order (footnote refs are collected from these) */
function textsOf(b){switch(b.type){
 case 'cover':return [b.title,b.subtitle,b.range,b.researcher,b.date];case 'chapter':return [b.title,b.summary];
 case 'list':return b.items||[];case 'table':case 'morph':return [b.caption,...(b.header||[]),...(b.rows||[]).flat()];
 case 'word-study':return [b.gloss,...(b.senses||[]),...(b.related||[]),b.notes];
 case 'relation':case 'history-flow':case 'timeline':return [b.title,...(b.nodes||[]).flatMap(n=>[n.label,n.text])];
 case 'figure':return [b.caption];case 'diagram':return [b.caption];default:return [b.title,b.text,b.reference]}}
function refsOfBlock(b){const r=[];for(const t of textsOf(b))if(t)r.push(...refsIn(t));return r}
/* footnote numbering: document-continuous or per chapter; first reference decides the number */
function numberNotes(doc){const mode=doc.numbering?.footnotes||'document',map={},order=[];let n=0,chapter=null;
 for(const b of doc.blocks){if(b.type==='chapter'){chapter=b.id;if(mode==='chapter')n=0}
  for(const id of refsOfBlock(b)){if(map[id])continue;if(!doc.footnotes[id]){map[id]={n:null,missing:true,chapter};continue}map[id]={n:++n,chapter};order.push(id)}}
 const unused=Object.keys(doc.footnotes).filter(id=>!map[id]);return {map,order,unused,missing:Object.keys(map).filter(k=>map[k].missing)}}
/* ---------------- bibliography (SBL 계열 근사 — 규칙 일치 미검증, 없는 정보는 만들지 않음) ---------------- */
const nm=p=>p&&(p.last?p.last+(p.first?', '+p.first:''):p.name||'');
const nmF=p=>p&&(p.last?(p.first?p.first+' ':'')+p.last:p.name||'');
const people=(list,first)=>{const a=(list||[]).filter(Boolean);if(!a.length)return '';const f=first?[nm(a[0]),...a.slice(1).map(nmF)]:a.map(nmF);return f.length>2?f.slice(0,-1).join(', ')+', and '+f.at(-1):f.join(' and ')};
function formatBib(e){const R=[],t=(s,i=false)=>{if(s)R.push({s,i})},pub=()=>{const pl=[e.place&&e.publisher?e.place+': '+e.publisher:e.place||e.publisher,e.year].filter(Boolean).join(', ');if(pl)t(pl+'. ')};
 const au=people(e.authors,true);
 switch(e.type){
  case 'article':if(au)t(au+'. ');if(e.title)t('“'+e.title+'.” ');if(e.journal)t(e.journal,true);{const v=[e.volume,e.issue&&'.'+e.issue].filter(Boolean).join('');t((v?' '+v:'')+(e.year?' ('+e.year+')':'')+(e.pages?': '+e.pages:'')+'. ')}if(e.doi)t('https://doi.org/'+e.doi+'. ');break;
  case 'dictionary':if(au)t(au+'. ');if(e.title)t('“'+e.title+'.” ');if(e.container)t(e.container,true);if(e.editors?.length)t(', edited by '+people(e.editors)+'');t(e.pages?' '+e.pages+'. ':'. ');pub();break;
  case 'web':if(au)t(au+'. ');if(e.title)t('“'+e.title+'.” ');if(e.site)t(e.site+'. ');if(e.url)t(e.url+'. ');if(e.accessed)t('Accessed '+e.accessed+'. ');break;
  default:if(au)t(au+'. ');else if(e.editors?.length)t(people(e.editors,true)+', ed'+(e.editors.length>1?'s':'')+'. ');if(e.title)t(e.title,true);t('. ');
   if(e.series)t(e.series+'. ');if(e.edition)t(e.edition+' ed. ');if(au&&e.editors?.length)t('Edited by '+people(e.editors)+'. ');if(e.translators?.length)t('Translated by '+people(e.translators)+'. ');if(e.volume)t('Vol. '+e.volume+'. ');pub();if(e.doi)t('https://doi.org/'+e.doi+'. ')}
 return R.map(r=>({...r,s:r.s.replace(/\.\s*\.\s/g,'. ')}))}
const bibKey=e=>((e.authors?.[0]?.last||e.editors?.[0]?.last||e.title||'')+' '+(e.year||'')).toLocaleLowerCase();
const sortBib=list=>[...list].sort((a,b)=>bibKey(a).localeCompare(bibKey(b),'en'));
const bibVerified=e=>e.status==='VERIFIED';
/* ---------------- table of contents data (page numbers filled after pagination) ---------------- */
/* PA-FINAL-RELEASE-AND-STABILIZATION-01: a heading that only repeats the chapter title right after the chapter opener
   (typical when a manuscript's first H1 also became the chapter title) is shown once. The source block is kept;
   typography.duplicateTitle 'show' displays both, and a block marked keepDuplicate is always kept (intentional repeat). */
function duplicateHeadingIds(doc){const mode=doc.typography&&doc.typography.duplicateTitle;if(mode==='show')return [];const out=[],bl=doc.blocks||[];
 for(let i=0;i+1<bl.length;i++){const c=bl[i],h=bl[i+1];if(c.type!=='chapter'||!['h1','h2','numbered-heading'].includes(h.type)||h.keepDuplicate)continue;
  const norm=x=>plain(parseInline(String(x||''))).replace(/\s+/g,' ').trim();if(norm(c.title)&&norm(c.title)===norm(h.text))out.push(h.id)}return out}
function tocEntries(doc){const lv=new Set(doc.toc?.levels||['chapter','h1']);if(lv.has('chapter'))lv.add('part');const dup=new Set(duplicateHeadingIds(doc));return doc.blocks.filter(b=>lv.has(b.type)||b.inToc===true).filter(b=>b.inToc!==false&&!dup.has(b.id)).map(b=>({id:b.id,level:b.type==='part'?-1:b.type==='chapter'?0:b.type==='h1'?1:b.type==='h2'?2:3,text:plain(parseInline(b.type==='part'?((b.label?b.label+'  ':'')+(b.title||'')):b.type==='chapter'?(b.number?b.number+'. ':'')+(b.title||''):b.text||'')),}))}
/* PA-COMPLETE-TEMPLATE-AND-SIMPLE-UX-01 STEP 08: 도서 정보 — entered once, reflected in cover, half-title, title page,
   colophon, running head (doc.title) and author page. Empty values stay empty: nothing is invented (ISBN, date, price). */
const BOOK_INFO_FIELDS=Object.freeze([['title','책 제목'],['subtitle','부제'],['spineTitle','책등 제목 (줄인 제목)'],['author','지은이'],['translator','옮긴이'],['editor','엮은이'],['publisher','출판사'],['imprintNote','출판사 등록·주소'],['date','발행일'],['edition','판·쇄'],['isbn','ISBN'],['price','정가'],['copyright','저작권 표기'],['series','시리즈명'],['volume','권'],['tagline','앞표지 한 줄'],['blurb','책 소개'],['recommend','추천의 글'],['authorBio','지은이 소개'],['colophonNote','판권 문구']]);
function cleanInfo(info){const o={};for(const [k] of BOOK_INFO_FIELDS){const v=info&&info[k];if(typeof v==='string'&&v.trim())o[k]=v.trim().slice(0,k==='blurb'||k==='recommend'||k==='authorBio'||k==='colophonNote'?3000:300)}return o}
function syncBookInfo(doc,info){const I=cleanInfo(info===undefined?doc.bookInfo:info);doc.bookInfo=I;if(I.title)doc.title=I.title;if(I.subtitle!=null)doc.subtitle=I.subtitle;if(I.author)doc.researcher=I.author;
 const who=[I.author,I.translator&&I.translator+' 옮김',I.editor&&I.editor+' 엮음'].filter(Boolean).join(' · ');
 for(const b of doc.blocks){if(b.linked===false)continue;
  if(b.type==='cover'){if(I.title)b.title=I.title;b.subtitle=I.subtitle||'';if(who)b.researcher=who;if(I.date)b.date=I.date;else if(b.date&&/^\[.*\]$/.test(b.date))b.date=''}
  else if(b.type==='title-page'||b.type==='half-title'){if(I.title)b.title=I.title;if(b.type==='title-page'){b.subtitle=I.subtitle||'';b.author=who||b.author||'';b.publisher=I.publisher||''}}
  else if(b.type==='colophon'){if(I.title)b.title=I.title;b.subtitle=I.subtitle||'';b.author=who;b.publisher=I.publisher||'';b.imprint=I.imprintNote||'';b.edition=[I.date,I.edition].filter(Boolean).join(' · ');b.isbn=I.isbn||'';b.price=I.price||'';b.note=I.colophonNote||'';b.copyright=I.copyright||'';b.series=[I.series,I.volume&&I.volume+'권'].filter(Boolean).join(' ');b.contact=b.contact&&/^\[.*\]$/.test(b.contact)?'':b.contact||''}
  else if(b.type==='about-author'){if(I.author)b.name=I.author;if(I.authorBio)b.text=I.authorBio}}
 return doc}

/* ---------------- validation ---------------- */
function validate(doc){const e=[];if(!doc||doc.format!==FORMAT)return ['형식이 '+FORMAT+'이 아닙니다.'];
 if(!Array.isArray(doc.blocks))e.push('blocks가 없습니다.');const ids=new Set();
 for(const b of doc.blocks||[]){if(!b||typeof b.id!=='string'||!b.id)e.push('id 없는 블록');else if(ids.has(b.id))e.push('중복 블록 id: '+b.id);else ids.add(b.id);if(!TYPES.includes(b.type)&&!newerSchema(doc))e.push('알 수 없는 블록 유형: '+b.type)}
 if(!doc.footnotes||typeof doc.footnotes!=='object')e.push('footnotes 객체가 없습니다.');
 for(const x of doc.bibliography||[]){if(!x.id||!BIB_TYPES.includes(x.type))e.push('참고문헌 형식 오류: '+(x.id||'?'))}
 if(!doc.page||!(doc.page.width>50&&doc.page.height>50))e.push('판형이 올바르지 않습니다.');
 if(doc.pod!==undefined&&(doc.pod===null||typeof doc.pod!=='object'||Array.isArray(doc.pod)))e.push('출판 규격(pod) 설정 형식이 올바르지 않습니다.');/* PA-POD-PREFLIGHT: optional; values are cleaned by NBPodPreflight.clean */return e}
/* ---------------- import: text / Markdown / JSON (no HTML is ever interpreted) ---------------- */
const HEB=/[\u0590-\u05FF]/g,GRK=/[\u0370-\u03FF\u1F00-\u1FFF]/g;
const share=(s,re)=>{const t=s.replace(/\s/g,'');return t?((s.match(re)||[]).length/t.length):0};
function classify(text){if(share(text,HEB)>.6)return 'hebrew';if(share(text,GRK)>.6)return 'greek';return 'para'}
const stripTags=s=>s.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<\/?[a-z][^>]*>/gi,'');
function fromText(text){const doc=newDoc();for(const p of String(text).replace(/\r\n?/g,'\n').split(/\n\s*\n/)){const s=p.trim();if(s)doc.blocks.push({id:uid(),type:classify(s),text:s.replace(/\n/g,' ')})}return doc}
/* table row cells: a pipe inside {heb|…}/{grc|…}/{tr|…} or escaped as \| belongs to the cell text */
function splitRow(src){const out=[];let cur='',depth=0;for(let k=0;k<src.length;k++){const c=src[k];
 if(c==='\\'&&src[k+1]==='|'){cur+='|';k++;continue}
 if(c==='{'&&/^\{(heb|grc|tr)\|/.test(src.slice(k,k+5))){depth++;cur+=src.slice(k,k+5);k+=4;continue}
 if(c==='}'&&depth>0){depth--;cur+=c;continue}
 if(c==='|'&&depth===0){out.push(cur.trim());cur='';continue}cur+=c}
 out.push(cur.trim());return out}
/* PA-REAL-MANUSCRIPT-QUALITY-VALIDATION-01 import fixes (real manuscripts): YAML front matter is metadata, HTML
   comments are notes, fenced blocks keep their line breaks, inline `code` marks are Markdown syntax, and the Korean
   "[주1] … ## [주1]" footnote convention becomes real footnotes. The original text stays in doc.originalSource. */
function splitFrontMatter(src){const m=/^\uFEFF?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(src);if(!m)return {meta:null,body:src};
 const meta={};for(const l of m[1].split('\n')){const k=/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(l);if(k)meta[k[1]]=k[2].replace(/^["']|["']$/g,'')}
 return {meta:Object.keys(meta).length?meta:{raw:m[1]},body:src.slice(m[0].length)}}
function koreanFootnotes(doc){const isDef=b=>/^h[123]$/.test(b.type)&&/^\[주(\d+)\]$/.test((b.text||'').trim());if(!doc.blocks.some(isDef))return;
 const defs={},drop=new Set();for(let i=0;i<doc.blocks.length;i++){const b=doc.blocks[i];if(!isDef(b))continue;const n=/\d+/.exec(b.text)[0];drop.add(b.id);const parts=[];
  for(let j=i+1;j<doc.blocks.length&&!/^(h[123]|chapter)$/.test(doc.blocks[j].type)&&doc.blocks[j].type!=='divider';j++){const x=doc.blocks[j];if(x.type==='para'||x.type==='quote'){parts.push(x.text);drop.add(x.id)}else if(x.type==='list'){parts.push(x.items.join(' '));drop.add(x.id)}else break}
  defs[n]=parts.join(' ')}
 /* the section heading that only holds the definitions (e.g. "# 각주") goes too */
 for(let i=0;i<doc.blocks.length;i++){const b=doc.blocks[i];if(/^(chapter|h[123])$/.test(b.type)&&/^(각주|주석|미주|Notes?)$/i.test((b.title||b.text||'').trim())){let j=i+1;while(j<doc.blocks.length&&drop.has(doc.blocks[j].id))j++;if(j===i+1||j>=doc.blocks.length||/^(chapter|h[123])$/.test(doc.blocks[j].type)&&!drop.has(doc.blocks[j].id))drop.add(b.id)}}
 const ref=s=>typeof s==='string'?s.replace(/\[주(\d+)\]/g,(m,n)=>defs[n]!=null?'[^ko'+n+']':m):s;
 doc.blocks=doc.blocks.filter(b=>!drop.has(b.id));for(const b of doc.blocks){for(const k of ['text','title','caption'])if(b[k])b[k]=ref(b[k]);if(b.items)b.items=b.items.map(ref)}
 for(const [n,t] of Object.entries(defs))if(!doc.footnotes['ko'+n])doc.footnotes['ko'+n]={text:t}}
/* PA-COMPLEX-CONTENT-TYPESETTING-01: content the text parser cannot carry is lifted out before tags are stripped, so an
   <svg>, an HTML table or a video never collapses into a run-on paragraph. Fenced code is left alone. Returns the text
   with placeholder lines and the list of diagram blocks. */
const HTML_KEEP=[['table','HTML 표'],['math','MathML 수식'],['iframe','삽입된 웹 화면(iframe)'],['video','동영상'],['audio','소리'],['canvas','캔버스 그림'],['object','삽입된 개체'],['picture','HTML 그림']];
const Dg=()=>root.NBEdDiagram||(typeof require==='function'?require('./editorial-diagram.js'):null);
function liftComplex(src){const held=[],dropped={};const inert=s=>s.replace(/<script[\s\S]*?<\/script\s*>/gi,'').replace(/<script\b[^>]*>/gi,'').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,'');const put=b=>{b.source=inert(b.source);held.push(b);return '\n\n\uE0F0'+(held.length-1)+'\uE0F1\n\n'};
 const lift=t=>{t=t.replace(/<!--[\s\S]*?-->/g,'').replace(/<svg\b[\s\S]*?<\/svg\s*>/gi,m=>put({type:'diagram',kind:'svg',source:m}));for(const [tag,what] of HTML_KEEP)t=t.replace(new RegExp('<'+tag+'\\b[\\s\\S]*?<\\/'+tag+'\\s*>','gi'),m=>put({type:'diagram',kind:'unsupported',what,source:m}));
  for(const m of t.matchAll(/<(img|embed|input|select|textarea|button)\b/gi)){const w=/img|embed/i.test(m[1])?'HTML 그림':'HTML 입력 요소';dropped[w]=(dropped[w]||0)+1}return stripTags(t)};
 src=src.replace(/(^```[^\n]*\n[\s\S]*?^```[^\n]*$)|<!--[\s\S]*?-->/gm,(m,f)=>f||'');
 /* split on fences first */const out=[];let buf=[],fence=null;const flush=()=>{if(buf.length){out.push(lift(buf.join('\n')));buf=[]}};
 for(const l of src.split('\n')){if(/^```/.test(l)){if(fence){fence.push(l);out.push(fence.join('\n'));fence=null}else{flush();fence=[l]}continue}(fence||buf).push(l)}
 if(fence)out.push(fence.join('\n'));flush();return {text:out.join('\n'),held,dropped}}
function fenceBlock(lang,text){const D=Dg(),k=D&&D.kindOfFence(lang);if(!k)return {type:'quote',pre:true,lang:lang||undefined,text};return k==='unsupported'?{type:'diagram',kind:k,what:lang.split(/[\s{]/)[0]+' 다이어그램',source:text}:{type:'diagram',kind:k,source:text}}
function fromMarkdown(md){
 const fm=splitFrontMatter(String(md).replace(/\r\n?/g,'\n'));const lifted=liftComplex(fm.body);
 const doc=newDoc(),lines=lifted.text.split('\n'),add=(b)=>{if(!b.pre)for(const k of ['text','title'])if(typeof b[k]==='string')b[k]=b[k].replace(/`([^`\n]+)`/g,'$1');if(b.items)b.items=b.items.map(x=>x.replace(/`([^`\n]+)`/g,'$1'));if(b.rows)b.rows=b.rows.map(r=>r.map(x=>x.replace(/`([^`\n]+)`/g,'$1')));if(b.header)b.header=b.header.map(x=>x.replace(/`([^`\n]+)`/g,'$1'));doc.blocks.push({id:uid(),...b})};let para=[],list=null,quote=[],table=null,fence=false,fenceBuf=[],fenceLang='';
 const flush=()=>{if(para.length){const s=para.join(' ').trim();add({type:classify(s),text:s});para=[]}if(list){add({type:'list',ordered:list.ordered,items:list.items});list=null}if(quote.length){add({type:'quote',text:quote.join(' ').trim()});quote=[]}if(table){add({type:'table',header:table.header,rows:table.rows,repeatHeader:true,...(table.align?{align:table.align}:{})});table=null}};
 let firstH1=true,bare=false,li=-1;
 for(const raw of lines){li++;const l=raw.replace(/\s+$/,'');
  if(/^```/.test(l)){if(fence){add(fenceBlock(fenceLang,fenceBuf.join('\n')));fenceBuf=[];fence=false}else{flush();fence=true;fenceLang=l.replace(/^```/,'').trim()}continue}if(fence){fenceBuf.push(raw);continue}
  let m;
  if((m=/^\[\^([\w.-]{1,64})\]:\s*(.*)$/.exec(l))){flush();doc.footnotes[m[1]]={text:m[2]};continue}
  if(!l.trim()){flush();bare=false;continue}
  if((m=/^\uE0F0(\d+)\uE0F1$/.exec(l.trim()))){flush();add({...lifted.held[+m[1]]});continue}
  /* a Mermaid chart pasted without its fence: header line, then its statements up to an empty line */
  if(bare){const d=doc.blocks[doc.blocks.length-1];d.source+='\n'+raw;continue}
  if(!para.length&&!list&&!quote.length&&!table&&Dg()&&Dg().isBareMermaid(l)&&/(--|==|-\.|~~~|\[|\()/.test(lines[li+1]||'')){add({type:'diagram',kind:'mermaid',source:raw});bare=true;continue}
  if((m=/^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"([^"]*)")?\s*\)$/.exec(l.trim()))){flush();const ok=/^data:image\/(png|jpeg|webp|gif);base64,/i.test(m[2]);add(ok?{type:'figure',src:m[2],alt:m[1],caption:m[3]||m[1]}:{type:'figure',error:'IMAGE_NOT_INCLUDED',errorText:m[2].slice(0,200),alt:m[1],caption:m[3]||m[1]});continue}
  if((m=/^(#{1,6})\s+(.*)$/.exec(l))){flush();const lv=m[1].length,t=m[2].trim();if(lv===1&&firstH1&&!doc.blocks.length){doc.title=t;firstH1=false;continue}add(lv===1?{type:'chapter',title:t}:{type:'h'+Math.min(3,lv-1),text:t});continue}
  if(/^(-{3,}|\*{3,})$/.test(l)){flush();add({type:'divider'});continue}
  if((m=/^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(l))){if(para.length||quote.length||table){const keep=list;list=null;flush();list=keep}const ord=/\d/.test(m[1]);if(!list||list.ordered!==ord){if(list){const k=list;list=null;add({type:'list',ordered:k.ordered,items:k.items})}list={ordered:ord,items:[]}}list.items.push(m[2]);continue}
  if((m=/^>\s?(.*)$/.exec(l))){if(para.length||list||table){flush()}quote.push(m[1]);continue}
  if(/^\|.*\|$/.test(l.trim())){const cells=splitRow(l.trim().slice(1,-1));if(cells.every(c=>/^:?-{2,}:?$/.test(c))){if(table&&cells.some(c=>/:$/.test(c)))table.align=cells.map(c=>/^:.*:$/.test(c)?'center':/:$/.test(c)?'right':'');continue}if(!table){flush();table={header:cells,rows:[]}}else table.rows.push(cells);continue}
  if(list){const k=list;list=null;add({type:'list',ordered:k.ordered,items:k.items})}
   if(table||quote.length)flush();
  para.push(l.trim())}
 flush();if(fence&&fenceBuf.length)add(fenceBlock(fenceLang,fenceBuf.join('\n')));if(fm.meta)doc.meta=fm.meta;{const w=Object.entries(lifted.dropped);if(w.length)doc.importWarnings=w.map(([what,count])=>({code:'HTML_DROPPED',what,count}))}
 /* formulas are not typeset: the source stays as written and the user is told */
 {const n=doc.blocks.reduce((a,b)=>a+(/^(para|quote)$/.test(b.type)?(String(b.text||'').match(/\$\$[^$]+\$\$|\\\([^)]+\\\)|\\\[[\s\S]+?\\\]|\\(?:frac|sqrt|sum|int)\b/g)||[]).length:0),0);if(n)doc.importWarnings=[...(doc.importWarnings||[]),{code:'MATH_UNSUPPORTED',what:'LaTeX 수식',count:n}]}koreanFootnotes(doc);return doc}
function fromJSON(obj){if(obj&&obj.format===FORMAT){const d=clone(fromStored(obj));const e=validate(d);if(e.length)throw Error(e.slice(0,5).join(' / '));return d}
 if(obj&&Array.isArray(obj.blocks)){const d=newDoc({title:obj.title||'가져온 원고'});for(const b of obj.blocks){if(!TYPES.includes(b.type))throw Error('알 수 없는 블록 유형: '+b.type);d.blocks.push({...clone(b),id:b.id&&typeof b.id==='string'?b.id:uid()})}d.footnotes=clone(obj.footnotes||{});d.bibliography=clone(obj.bibliography||[]);const e=validate(d);if(e.length)throw Error(e.slice(0,5).join(' / '));return d}
 throw Error('지원하지 않는 JSON 구조입니다 ('+FORMAT+' 또는 {blocks:[...]}).')}

/* PA-WORBS-EDITORIAL-TEMPLATE-01: presentation-only annotations. Existing
   imported block text, order, footnotes, citations and verification state are kept.
   Detection is advisory; unknown sections remain ordinary blocks. */
const WORBS_ROLES=Object.freeze({title:'연구 제목',question:'핵심 질문',thesis:'핵심 명제',language:'원어 분석',canonical:'정경·구속사적 연결',caution:'오독 경계',summary:'WORBS 요약',sources:'확인 범위·출처',body:'본문'});
function worbsSection(s){
 const t=String(s||'').replace(/^\s*\d+[.)]\s*/,'').replace(/[*_]/g,'').trim();
 if(/^(본문 범위와 핵심 명제|핵심 (?:신학 )?명제|핵심 논지)/.test(t))return 'thesis';
 if(/^(?:핵심 )?(?:원어|형태|어휘)(?:[·ㆍ /-]|\s|$)/.test(t)||/^(?:히브리어|헬라어) (?:원어 |어휘 )?연구/.test(t))return 'language';
 if(/^(정경|구속사)(?:[·ㆍ /-]|\s|적)/.test(t))return 'canonical';
 if(/^(오독 경계|해석상의 주의|해석상 주의|해석의 주의)/.test(t))return 'caution';
 if(/^(WORBS 요약|연구 요약|핵심 요약)/i.test(t))return 'summary';
 if(/^(확인 범위|참고문헌|참고 자료|출처|연구 인계 상태|학술적 근거)/.test(t))return 'sources';
 if(/^핵심 질문/.test(t))return 'question';
 return 'body';
}
function detectWorbs(doc){
 const roles=new Set(doc.blocks.filter(b=>/^h[123]$/.test(b.type)||b.type==='chapter'||b.type==='numbered-heading').map(b=>worbsSection(b.text||b.title)));
 roles.delete('body');
 return roles.size>=3||(roles.has('summary')&&roles.size>=2);
}
function applyWorbs(doc,{frontMatter=false,copy=false}={}){
 const d=clone(doc);
 if(copy){d.id=uid('doc');d.created=new Date().toISOString();d.modified=d.created}
 // A previously styled document is already editable; copying it preserves even edited generated blocks.
 if(d.template?.id==='worbs-research')return d;
 // Existing manual front matter is respected.
 d.blocks=d.blocks.filter(b=>!b.worbsGenerated);
 let role='body';
 for(const b of d.blocks){
  if(/^h[123]$/.test(b.type)||b.type==='chapter'||b.type==='numbered-heading'){
   role=worbsSection(b.text||b.title);b.worbsRole=role;continue
  }
  if(['para','list','table','morph','quote','emphasis','research-question','thesis','insight','application','word-study'].includes(b.type)){
   const lead=b.type==='list'?(b.items||[])[0]:b.text;
   b.worbsRole=role==='body'&&/^\s*(?:\*\*)?(?:핵심 질문|복음 주제)\s*[:：]/.test(lead||'')?'question':role;
   if(b.type==='table'&&(role==='canonical'||/^(범위|본문|성구|구절)$/.test(b.header?.[0]||'')))b.worbsRefWidth=b.worbsRefWidth||28;
  }
 }
 const hasCover=d.blocks.some(b=>b.type==='cover'||b.type==='title-page');
 if(!hasCover&&frontMatter)d.blocks.unshift({id:uid(),type:'cover',title:d.title,subtitle:d.subtitle||'',range:d.range||'',worbsGenerated:true});
 if(frontMatter&&!d.blocks.some(b=>b.type==='toc')){const i=d.blocks.findIndex(b=>!['cover','title-page'].includes(b.type));d.blocks.splice(i<0?d.blocks.length:i,0,{id:uid(),type:'toc',title:'차례',worbsGenerated:true})}
 const first=d.blocks.findIndex(b=>!['cover','title-page','toc','pagebreak'].includes(b.type));
 if(d.title&&first>=0&&!(d.blocks[first].type==='chapter'&&d.blocks[first].title===d.title)){
  d.blocks.splice(first,0,{id:uid(),type:'h1',text:d.title,worbsRole:'title',worbsGenerated:true,inToc:false});
 }
 d.template={...(d.template||{}),id:'worbs-research',tokenVersion:'1.0.0'};
 return d;
}

/* Shared entry adapter: plain note paths remain independent. */
function hasMarkdown(text){
 return /^(?: {0,3}#{1,6}\s+|\s*\|[^\n]+\|\s*$|\s*>\s|\s*[-*+]\s+|\s*\[\^[\w.-]+\]:)/m.test(String(text||''))||/^```|^\s*(?:flowchart|graph)\s+(?:TB|TD|BT|LR|RL)\s*;?\s*$|<(?:svg|table)\b/mi.test(String(text||''))||/\*\*[^*\n]+\*\*|(?:^|\s)\*[^*\n]+\*(?=\s|[.,!?]|$)/m.test(String(text||''));
}
function fromManuscript(text,{title='',book=false,cover=book,toc=book,width=148,height=210,margin=12,numbering=true,worbs='auto'}={}){
 const raw=String(text||'');if(!raw.trim())throw Error('원고를 입력하세요.');
 if(raw.length>2000000)throw Error('원고가 너무 깁니다. 나누어 가져오세요.');
 width=Number(width);height=Number(height);margin=Number(margin);
 if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(margin)||margin<5||width-2*margin<40||height-2*margin<40)throw Error('판형에 비해 여백이 너무 넓습니다.');
 const d=fromMarkdown(raw);d.originalSource={format:'markdown',text:raw};const first=/^\s*#\s+(.+)$/m.exec(raw);
 // fromMarkdown consumes the first H1 only when it is the opening block.
 const consumed=first&&d.title===first[1].trim();
 const originalTitle=consumed?d.title:'';
 d.title=titleText(title||'')||titleText(originalTitle)||'나의 원고';applyFlow(d);
 d.page=pageFor('custom','simplex',{width,height,margins:{inner:margin,outer:margin,top:margin,bottom:margin}});
 d.numbering.chapterRecto=false;d.numbering.showPage=!!numbering;d.numbering.showHead=margin>=12;
 if(!book)for(const b of d.blocks)if(b.type==='chapter'){b.type='h1';b.text=b.title;b.entryTitle=true;delete b.title;}
 if(cover)d.blocks.unshift({id:uid(),type:'cover',title:d.title});
 if(toc)d.blocks.splice(cover?1:0,0,{id:uid(),type:'toc',title:'차례'});
 const at=(cover?1:0)+(toc?1:0);
 // Do not lose a source heading when the user supplies a different book name.
 if(!cover||originalTitle&&titleText(originalTitle)!==d.title)d.blocks.splice(at,0,{id:uid(),type:'h1',text:originalTitle||d.title,entryTitle:true,inToc:false});
 if(!d.blocks.length)throw Error('조판할 본문이 없습니다.');
 if(worbs===true||worbs==='auto'&&detectWorbs(d)){const styled=applyWorbs(d);styled.blocks=styled.blocks.filter(b=>!b.worbsGenerated);return styled;}
 return d;
}

/* ---------------- editing helpers ---------------- */
function addFootnote(doc,blockId,text){const id='fn-'+Math.random().toString(36).slice(2,8);doc.footnotes[id]={text};const b=doc.blocks.find(x=>x.id===blockId);if(b){b.text=(b.text||'')+'[^'+id+']'}return id}
function removeFootnote(doc,id){delete doc.footnotes[id];const re=new RegExp('\\[\\^'+id.replace(/[.-]/g,'\\$&')+'\\]','g');for(const b of doc.blocks)for(const k of ['text','title','summary','gloss','notes'])if(typeof b[k]==='string')b[k]=b[k].replace(re,'')}
function moveBlock(doc,id,delta){const i=doc.blocks.findIndex(b=>b.id===id),j=i+delta;if(i<0||j<0||j>=doc.blocks.length)return false;const [b]=doc.blocks.splice(i,1);doc.blocks.splice(j,0,b);return true}
const api={SCHEMA,TYPE_RULES,typeRules,semanticOf,toStored,fromStored,newerSchema,TABLE_STYLES,tableStyleOf,FLOW_LAYOUT,applyFlow,titleText,duplicateHeadingIds,FORMAT,STYLE,TYPES,BIB_TYPES,PRESETS,PRESET_GROUPS,BOOK_INFO_FIELDS,syncBookInfo,cleanInfo,BOOK_FONTS,BOOK_DEFAULT,OPENERS,styleColors,bookStyleOf,bookStyleVars,trackingOf,uid,clone,pageFor,newDoc,parseInline,plain,refsIn,textsOf,refsOfBlock,numberNotes,formatBib,sortBib,bibVerified,tocEntries,validate,classify,fromText,fromMarkdown,fromJSON,hasMarkdown,fromManuscript,WORBS_ROLES,worbsSection,detectWorbs,applyWorbs,addFootnote,removeFootnote,moveBlock};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NBEdModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
