/* JUDE-STUDIO-AI-RESEARCH-PROMPT-INTEGRATION-01 — shared core (BibleNote · DeepReading).
   The same file is copied byte for byte into both apps; tests compare its SHA-256. No dependencies, no network, no storage.
   Public here : the research menu, a short general method for each type, the composer, the rules and the output formats.
   Never here  : the owner's professional methodology. It arrives only as a personal pack (JSON) that the reader opens on
                 this device, and it stays in memory unless the app stores it. No pack file belongs in a repository or a build.
   WORBS       : approved research keeps its own authority and its own path. It is listed so the menu can point to it, and it is
                 refused everywhere else: it cannot be composed, packed, or claimed by a personal method.
   Records     : a request accepts only the fields named in TARGET. Quotes, notes and thoughts have no field to travel in. */
(function(root){
'use strict';
const VERSION='1.0.0',PACK='jude-research-pack/1',MAX_PACK=1000000,MANY=5;
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(freeze)}return o};
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x),str=x=>typeof x==='string'?x.normalize('NFC').trim():'';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
class ResearchError extends Error{constructor(code,message){super(message);this.name='ResearchError';this.code=code}}
const fail=(code,message)=>{throw new ResearchError(code,message)};

/* What one stage hands to a later one. */
const RESULTS={text:'확정한 본문과 이문',words:'핵심 어휘와 문맥상 의미',syntax:'어순과 문장 관계',shape:'단락 구조와 반복',setting:'시대와 장소의 배경',links:'근거를 확인한 본문 연결',story:'구속 역사의 흐름',claims:'신학적 명제와 근거',
 terms:'핵심 개념의 정의',argument:'주장과 전제와 근거',origins:'사상의 출처와 영향',world:'저술의 시대 배경',form:'작품의 형식과 상징',compare:'책들 사이의 공통점과 차이',limits:'비판적 평가와 한계'};
const PHASES=['언어와 개념','구조와 논증','배경과 계보','연결과 비교','신학과 비판','적용과 교육'];

const m=(id,cat,name,phase,depth,format,ask,steps,gives,takes,more)=>({id,app:id.startsWith('BN')?'biblenote':'deepreading',cat,name,phase,depth,format,ask,steps,gives,takes,...more});
const METHODS=freeze([
 {id:'BN-R01',app:'biblenote',cat:'승인 연구',name:'WORBS 종합 본문 연구',authority:'worbs',separate:true,ask:'승인된 WORBS 연구는 기존 승인 지침과 실행 경로를 그대로 따릅니다. 이 앱은 그 지침을 만들거나 바꾸지 않습니다.'},
 m('BN-R02','본문 연구','히브리어 심층 연구',0,'academic','lang_table','구약 본문의 히브리어 표현을 문맥 안에서 읽어 주세요.',['핵심 표현 고르기','형태와 문장 관계 살피기','번역이 갈리는 곳 비교하기'],['text','words','syntax'],[],{lang:'he'}),
 m('BN-R03','본문 연구','헬라어 심층 연구',0,'academic','lang_table','신약 본문의 헬라어 표현을 문맥 안에서 읽어 주세요.',['핵심 표현 고르기','형태와 문장 관계 살피기','번역이 갈리는 곳 비교하기'],['text','words','syntax'],[],{lang:'grc'}),
 m('BN-R04','본문 연구','문학적·담화적 연구',1,'standard','deep_note','본문의 갈래와 짜임이 뜻을 어떻게 드러내는지 살펴 주세요.',['단락 나누기','반복과 대조 찾기','흐름과 강조점 정리하기'],['shape'],['text','words','syntax']),
 m('BN-R09','배경 연구','역사·문화 연구',2,'standard','deep_note','본문이 놓인 시대와 생활을 자료에 근거해 설명해 주세요.',['시대 확인하기','관습과 제도 살피기','사실과 추정 나누기'],['setting'],['text']),
 m('BN-R10','배경 연구','성경 지리 연구',2,'standard','deep_note','본문에 나오는 장소와 이동이 이해에 주는 도움을 설명해 주세요.',['지명 확인하기','지형과 거리 살피기','위치가 불확실한 곳 표시하기'],['setting'],['text']),
 m('BN-R11','배경 연구','고고학 및 역사 자료 연구',2,'deep','academic_report','본문과 관련된 유물과 기록을 소개하고 무엇까지 말해 주는지 밝혀 주세요.',['자료 찾기','연대와 출처 확인하기','증거의 범위 밝히기'],['setting'],['text']),
 m('BN-R05','성경신학 연구','정경적 연결 연구',3,'deep','compare_table','이 본문과 이어지는 다른 성경 본문을 근거와 함께 찾아 주세요.',['본문 자체의 뜻 정하기','인용과 암시를 나누어 찾기','연결의 근거 적기'],['links'],['words','shape','setting'],{relates:true}),
 m('BN-R07','성경신학 연구','언약 및 주제 연구',3,'standard','deep_note','본문의 중심 주제가 성경 전체에서 어떻게 펼쳐지는지 정리해 주세요.',['주제 정하기','주요 본문 따라가기','이어짐과 달라짐 비교하기'],['links','story'],['words','shape'],{relates:true}),
 m('BN-R06','성경신학 연구','구속사적 연결 연구',3,'deep','commentary','본문이 하나님의 구원 이야기에서 차지하는 자리를 설명해 주세요.',['처음 독자에게 준 뜻 확인하기','앞뒤 역사에 놓기','그리스도와의 연결을 근거로 설명하기'],['story'],['shape','setting','links'],{relates:true}),
 m('BN-R08','성경신학 연구','신학적·교리적 연구',4,'academic','academic_report','본문이 뒷받침하는 신학적 가르침과 해석의 차이를 정리해 주세요.',['가르침을 문장으로 적기','본문 근거 확인하기','전통별 해석 비교하기'],['claims'],['words','shape','links','story']),
 m('BN-R12','목회 연구','목회적 서술형 본문 해설',5,'standard','narrative_book','본문의 뜻과 오늘의 삶을 이어지는 글로 풀어 주세요.',['중심 뜻 정하기','이어지는 문단으로 쓰기','삶과 연결하기'],[],['words','shape','setting','links','story','claims'],{outcome:true}),
 m('BN-R13','목회 연구','설교 준비 연구',5,'standard','sermon_prep','설교를 준비할 때 살펴야 할 중심 메시지와 짜임을 정리해 주세요. 설교문은 쓰지 마세요.',['중심 메시지 정하기','전개 순서 잡기','적용할 질문 만들기'],[],['words','shape','setting','links','story','claims'],{outcome:true}),
 m('BN-R14','목회 연구','성경 교육 연구',5,'core','edu_textbook','함께 배우는 성경공부에 쓸 목표와 질문과 활동을 제안해 주세요.',['학습 목표 정하기','핵심 해설 줄이기','토론과 활동 만들기'],[],['words','shape','setting','links','story','claims'],{outcome:true}),
 m('BN-R15','목회 연구','성경 묵상지 연구',5,'core','a5_devotional','짧은 묵상지에 담을 관찰과 질문과 기도 방향을 제안해 주세요.',['본문 살피기','뜻을 짧게 정리하기','묵상과 기도로 잇기'],[],['words','shape','links','story','claims'],{outcome:true,brief:true}),

 m('DR-R01','종합 독서','심층 독서 연구 바인더',0,'deep','reading_binder','책의 배경과 내용과 개념과 평가를 바인더의 영역에 나누어 정리해 주세요.',['책과 저자 확인하기','개념과 주제 정리하기','평가와 관련 도서 찾기'],['terms','world'],[],{areas:['overview','background','author','people','contents','concepts','topics','critique','related']}),
 m('DR-R07','분야별 독서','인문학 연구',0,'standard','narrative_book','책이 사람과 사회를 어떻게 바라보는지 정리해 주세요.',['책의 물음 찾기','중심 개념 정리하기','다른 분야와 이어 보기'],['terms'],[],{areas:['overview','concepts','topics']}),
 m('DR-R02','종합 독서','정밀 독서 및 핵심 논증 분석',1,'standard','deep_note','저자가 무엇을 주장하고 어떻게 뒷받침하는지 밝혀 주세요.',['주장 찾기','전제와 근거 나누기','논증의 흐름 정리하기'],['argument','terms'],['terms'],{areas:['concepts','topics']}),
 m('DR-R06','분야별 독서','철학 연구',1,'deep','reading_binder','책이 다루는 철학의 물음과 논증을 설명해 주세요.',['물음 정하기','개념을 정확히 풀기','논증과 반론 살피기'],['argument','terms'],['terms'],{areas:['background','concepts','topics','critique']}),
 m('DR-R09','분야별 독서','문학 연구',1,'standard','narrative_book','작품의 이야기와 인물과 표현이 주제를 어떻게 드러내는지 살펴 주세요.',['이야기의 짜임 보기','인물과 시점 살피기','상징과 문체 읽기'],['form'],['terms'],{areas:['overview','concepts','topics']}),
 m('DR-R10','분야별 독서','예술 및 미학 연구',1,'standard','reading_binder','책이나 작품이 다루는 형식과 상징과 의미를 설명해 주세요.',['형식 살피기','상징 읽기','시대와 연결하기'],['form'],['terms'],{areas:['background','people','concepts','topics']}),
 m('DR-R04','분야별 독서','기독교 고전 연구',2,'deep','reading_binder','기독교 고전을 그 시대의 교회와 신앙 안에서 읽어 주세요.',['쓰인 때 확인하기','신앙과 신학의 주제 찾기','오늘의 의미 살피기'],['world','origins'],['terms','argument'],{areas:['background','author','concepts','topics']}),
 m('DR-R08','분야별 독서','역사 연구',2,'deep','deep_note','역사책이 어떤 자료로 무엇을 설명하는지 살펴 주세요.',['시대와 연대 정리하기','쓰인 자료 확인하기','해석의 차이 비교하기'],['world'],['argument'],{areas:['background','people','topics','critique']}),
 m('DR-R13','확장 연구','사상적 계보 연구',2,'deep','deep_note','책의 중심 생각이 어디에서 와서 어떻게 달라졌는지 따라가 주세요.',['앞선 생각 찾기','이어받은 점과 바뀐 점 나누기','오늘까지의 흐름 정리하기'],['origins'],['terms','argument','world'],{areas:['background','people','concepts','related']}),
 m('DR-R11','확장 연구','비교 독서',3,'deep','compare_table','두 권 이상의 책을 같은 물음 앞에 놓고 비교해 주세요.',['비교할 물음 정하기','책마다 주장 정리하기','공통점과 차이 적기'],['compare'],['terms','argument','world','origins','form'],{books:true}),
 m('DR-R14','확장 연구','주제별 통합 연구',3,'deep','topic_anthology','여러 책의 생각을 한 주제로 모으되 책마다 출처를 지켜 주세요.',['주제 정하기','책마다 따로 정리하기','함께 보이는 것 적기'],['compare'],['terms','argument','world','origins','form'],{books:true}),
 m('DR-R05','분야별 독서','신학 전문 연구',4,'academic','academic_report','신학책의 중심 주장과 성경 근거와 전통 안의 자리를 살펴 주세요.',['중심 교리 정리하기','성경 근거 확인하기','다른 전통과 비교하기'],['claims'],['terms','argument','world','origins','compare'],{areas:['concepts','topics','critique']}),
 m('DR-R12','확장 연구','비판적 독서',4,'academic','academic_report','저자의 주장을 공정하게 정리한 뒤 약한 곳을 따져 주세요.',['가장 강한 형태로 요약하기','빠진 전제 찾기','반대 사례로 확인하기'],['limits'],['terms','argument','world','origins','compare','claims'],{areas:['topics','critique']}),
 m('DR-R15','확장 연구','목회적 독서 연구',5,'standard','narrative_book','책에서 얻은 통찰을 목회와 교육에 분별 있게 연결해 주세요.',['책의 인간 이해 찾기','성경과 나란히 보기','쓸 수 있는 곳 제안하기'],[],['terms','argument','world','form','claims','limits'],{areas:['topics','related']}),
 m('DR-R03','종합 독서','소크라테스식 독서 질문',5,'core','reading_q','독자가 스스로 생각하게 하는 질문을 만들어 주세요. 답은 쓰지 마세요.',['뜻을 묻기','전제를 묻기','삶과의 연결을 묻기'],[],['terms','argument','world','form','compare','claims','limits'],{areas:[],questions:true})]);
const BY=new Map(METHODS.map(x=>[x.id,x]));

const DEPTHS=freeze({
 core:{label:'핵심 연구',rules:['중심 물음에 답하는 데 필요한 내용만 적습니다.','요점마다 가장 분명한 근거 하나를 붙입니다.']},
 standard:{label:'표준 연구',rules:['관찰, 분석, 해석의 순서로 고르게 다룹니다.','중요한 주장마다 근거를 붙입니다.']},
 deep:{label:'심층 연구',rules:['원전과 전문 자료를 함께 살핍니다.','해석이 갈리면 두 가지 이상을 근거와 함께 비교합니다.']},
 academic:{label:'학술 연구',rules:['연구 물음과 방법을 먼저 밝힙니다.','반론과 연구의 한계를 빠뜨리지 않습니다.','주장마다 근거의 종류와 확실한 정도를 적습니다.']}});

/* save: note = kept as a research note · binder, questions = DeepReading can import it · copy = nothing in the app stores it */
const BNOTE={biblenote:'note'},BOTH={biblenote:'note',deepreading:'copy'};
const FORMATS=freeze({
 core_note:{label:'핵심 연구노트',save:BOTH,layout:'요약, 주요 발견, 근거와 출처, 남은 질문'},
 deep_note:{label:'심층 연구노트',save:BOTH,layout:'개요, 단계별 분석, 해석의 비교, 한계와 참고 자료'},
 commentary:{label:'성경 주석',save:BNOTE,layout:'본문 요약, 문맥과 구조, 원어 설명, 신학적 종합, 각주'},
 lang_table:{label:'원어 분석표',save:BNOTE,layout:'표(원문, 기본형, 음역, 형태, 의미, 문맥 설명)와 짧은 해설',needs:['BN-R02','BN-R03']},
 compare_table:{label:'비교 연구표',save:BOTH,layout:'표(비교 기준, 대상별 내용, 공통점과 차이, 근거)와 종합 해설',needs:['BN-R05','BN-R07','BN-R08','DR-R05','DR-R08','DR-R11','DR-R14']},
 academic_report:{label:'학술 연구보고서',save:BOTH,layout:'연구 물음, 방법, 분석, 논증과 반론, 결론과 한계, 참고문헌'},
 narrative_book:{label:'서술형 단행본',save:BOTH,layout:'장과 절로 나눈 이어지는 글. 목록과 상자는 꼭 필요할 때만'},
 topic_anthology:{label:'주제별 연구집',save:BOTH,layout:'주제 소개, 대상별 독립 정리와 출처, 종합, 참고문헌'},
 edu_textbook:{label:'성경 교육 교재',save:BNOTE,layout:'학습 목표, 본문 해설, 토론 질문, 활동과 적용',needs:['BN-R14']},
 a5_devotional:{label:'A5 성경묵상지',save:BNOTE,layout:'관찰, 해석, 연결, 묵상 질문, 적용, 기도. A5 앞뒤에 담을 길이',needs:['BN-R15']},
 sermon_prep:{label:'설교 준비 자료',save:BNOTE,layout:'중심 메시지, 본문의 짜임, 전개 순서, 적용 질문. 설교문은 쓰지 않음',needs:['BN-R13']},
 reading_binder:{label:'독서 연구 바인더',save:{deepreading:'binder'},layout:''},
 reading_q:{label:'독서 질문지',save:{deepreading:'questions'},layout:'',needs:['DR-R03']}});
const SAVE_TEXT=freeze({note:'답변을 연구 노트로 저장할 수 있습니다.',binder:'답변을 독서 연구 바인더로 가져올 수 있습니다.',questions:'답변을 독서 질문으로 가져올 수 있습니다.',copy:'복사 전용입니다. 답변은 앱에 저장되지 않습니다.'});

/* DeepReading's own import format (binder.js). A test in DeepReading compares every value here with the running code. */
const BINDER=freeze({format:'deepreading-research-v2',areas:{overview:'도서 개요와 핵심 문제의식',background:'저술의 역사적·사회적 배경',author:'저자의 생애와 사상',people:'관련 인물과 학문적 배경',contents:'확인된 목차와 장별 읽기 안내',concepts:'핵심 개념과 용어',topics:'주제별 심층 연구',critique:'학술적 평가와 비판적 관점',related:'관련 도서와 후속 독서'},
 kinds:['book','background','ai'],types:['목차','출판사','미리보기','서평','기타'],limit:{questions:20,sources:30,q:300,title:200,body:4000,part:2000,entries:30}});

/* The only things a request may say about its subject. */
const TARGET=freeze({biblenote:['passages','text','translation','words'],deepreading:['book','books'],passage:['book','label','c1','v1','c2','v2'],book:['title','author','genre','isbn','translator','publisher','published']});
const OT=new Set('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'.split(' '));
const NT=new Set('MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' '));
const ARAMAIC=[['GEN',31,47,31,47],['EZR',4,8,6,18],['EZR',7,12,7,26],['JER',10,11,10,11],['DAN',2,4,7,28]];
const at=(c,v)=>c*1000+v;
const aramaic=p=>ARAMAIC.some(([b,c1,v1,c2,v2])=>{if(b!==p.book)return false;if(!p.c1)return true;const s=at(p.c1,p.v1||0),e=p.c2||p.v2?at(p.c2||p.c1,p.v2||999):p.v1?at(p.c1,p.v1):at(p.c1,999);return s<=at(c2,v2)&&e>=at(c1,v1)});

/* ---------- personal pack ---------- */
const PARTS={purpose:0,target:0,methodology:0,references:0,outputStructure:0,verification:0,limitations:0,questions:1,steps:1,analysisItems:1,followUp:1};
const CLAIM=/WORBS|APPROVED|승인된|승인\s*(?:연구|지침|완료)/i;
const only=(o,keys,where)=>{const x=Object.keys(o).find(k=>!keys.includes(k));if(x!==undefined)fail('PACK_FIELD',where+'에 알 수 없는 항목 "'+x.slice(0,40)+'"이 있습니다. 일부만 읽지 않도록 가져오지 않았습니다.')};
const text=(v,max,where)=>{const s=str(v);if(!s)fail('PACK_EMPTY',where+' 내용이 비어 있거나 글이 아닙니다.');if(s.length>max)fail('PACK_LONG',where+' 글이 너무 깁니다 (한도 '+max+'자).');if(CLAIM.test(s))fail('PACK_AUTHORITY',where+'에 승인 연구를 뜻하는 표현이 있습니다. 개인 연구 자료는 승인 연구로 표시할 수 없습니다.');return s};
const texts=(v,where)=>{if(!Array.isArray(v)||!v.length||v.length>40)fail('PACK_LIST',where+' 목록의 형식이나 개수를 확인해 주세요.');return v.map((x,i)=>text(x,1000,where+' '+(i+1)+'번째'))};
/* text or object -> a frozen pack. Throws instead of repairing: nothing is dropped unseen. */
function parsePack(input,app){
 let o=input;
 if(typeof input==='string'){if(input.length>MAX_PACK)fail('PACK_LONG','연구 자료 파일이 너무 큽니다.');try{o=JSON.parse(input.replace(/^\ufeff/,''))}catch{fail('PACK_JSON','연구 자료 파일을 읽지 못했습니다. JSON 파일인지 확인해 주세요.')}}
 if(!isObj(o)||o.format!==PACK)fail('PACK_FORMAT','개인 연구 자료 형식이 아닙니다.');
 only(o,['format','name','version','app','authority','status','source','methods','depths','formats'],'연구 자료');
 if(!own(TARGET,String(o.app))||!['biblenote','deepreading'].includes(o.app))fail('PACK_APP','어느 앱의 연구 자료인지 알 수 없습니다.');
 if(app&&o.app!==app)fail('PACK_APP','다른 앱의 연구 자료입니다. '+(o.app==='biblenote'?'BibleNote':'DeepReading')+'에서 열어 주세요.');
 if(o.authority!=='personal'||!['CANDIDATE','PERSONAL'].includes(o.status))fail('PACK_AUTHORITY','개인 연구 자료로 표시된 파일만 가져옵니다.');
 if(!Array.isArray(o.methods)||!o.methods.length)fail('PACK_LIST','연구 방법이 들어 있지 않습니다.');
 const methods={};
 for(const x of o.methods){
  if(!isObj(x))fail('PACK_LIST','연구 방법의 형식이 다릅니다.');
  const c=BY.get(x.id),w='「'+String(x.name||x.id).slice(0,60)+'」';
  if(!c)fail('UNKNOWN_METHOD','알 수 없는 연구 유형입니다: '+String(x.id).slice(0,40));
  if(c.separate)fail('WORBS_SEPARATE','WORBS 승인 연구는 개인 연구 자료에 넣을 수 없습니다. 기존 승인 경로를 써 주세요.');
  if(c.app!==o.app)fail('WRONG_APP',w+'은(는) 이 앱의 연구 유형이 아닙니다.');
  if(own(methods,x.id))fail('PACK_LIST',w+'이(가) 두 번 들어 있습니다.');
  only(x,['id','version','name',...Object.keys(PARTS)],w);
  const r={id:x.id,name:text(x.name??c.name,80,w+' 이름'),version:text(x.version??'1',20,w+' 버전')};
  for(const [k,list] of Object.entries(PARTS))r[k]=list?texts(x[k],w+' '+k):text(x[k],2000,w+' '+k);
  methods[x.id]=r;
 }
 const extra=(v,known,where)=>{if(v===undefined)return {};if(!isObj(v))fail('PACK_LIST',where+'의 형식이 다릅니다.');const r={};for(const [k,list] of Object.entries(v)){if(!own(known,k))fail('PACK_FIELD',where+'에 알 수 없는 항목 "'+k.slice(0,40)+'"이 있습니다.');r[k]=texts(list,where+' '+k)}return r};
 return freeze({format:PACK,name:text(o.name??'나의 전문 연구',80,'이름'),version:text(o.version??'1',20,'버전'),app:o.app,authority:'personal',status:o.status,methods,depths:extra(o.depths,DEPTHS,'연구 깊이'),formats:extra(o.formats,FORMATS,'결과 형식')});
}

/* ---------- request ---------- */
const field=(o,keys,where)=>{const x=Object.keys(o).find(k=>!keys.includes(k));if(x!==undefined)fail('TARGET_FIELD',where+'에 넣을 수 없는 항목입니다: '+x.slice(0,40)+'. 개인 기록은 요청문에 넣지 않습니다.')};
const short=(v,max)=>str(v).replace(/\s+/g,' ').slice(0,max);
function target(app,t){
 if(!isObj(t))fail('TARGET','연구 대상을 골라 주세요.');field(t,TARGET[app],'연구 대상');
 if(app==='biblenote'){
  if(!Array.isArray(t.passages)||!t.passages.length)fail('TARGET','연구할 성경 본문을 골라 주세요.');
  const passages=t.passages.map(p=>{if(!isObj(p))fail('TARGET','성경 본문의 형식이 다릅니다.');field(p,TARGET.passage,'성경 본문');
   if(!OT.has(p.book)&&!NT.has(p.book))fail('TARGET','알 수 없는 성경 책입니다: '+String(p.book).slice(0,20));
   for(const k of ['c1','v1','c2','v2'])if(p[k]!==undefined&&!(Number.isInteger(p[k])&&p[k]>0))fail('TARGET','장과 절은 숫자로 적어 주세요.');
   const label=short(p.label,120);if(!label)fail('TARGET','본문의 장절 표시가 없습니다.');return {...p,label,lang:OT.has(p.book)?'he':'grc',aramaic:aramaic(p)}});
  return {passages,text:str(t.text).slice(0,12000),translation:short(t.translation,60),words:short(t.words,80)};
 }
 if(t.book!==undefined&&t.books!==undefined)fail('TARGET','책 한 권과 여러 권을 함께 넣을 수 없습니다.');
 const list=t.books!==undefined?t.books:[t.book];if(!Array.isArray(list)||!list.length||list.length>10)fail('TARGET','연구할 책을 골라 주세요. 한 번에 10권까지입니다.');
 return {books:list.map(b=>{if(!isObj(b))fail('TARGET','연구할 책을 골라 주세요.');field(b,TARGET.book,'책 정보');const r={};for(const k of TARGET.book)r[k]=short(b[k],300);if(!r.title)fail('TARGET','책 제목이 없습니다.');return r})};
}
const EXTRA=[[/출처\s*(?:를|는)?\s*(?:생략|제외|빼|없이)/,'EXTRA_SOURCE','출처를 빼라는 지침은 따르지 않습니다. 근거 표시가 우선합니다.'],[/(?:임의로|지어서|상상해서)\s*(?:작성|생성|만들|만드|채우|채워|지어|쓰|써|적)/,'EXTRA_INVENT','확인하지 않은 내용을 만들라는 지침은 따르지 않습니다.'],[/(?:분량|길이).{0,6}(?:늘려|늘리|채워|채우)|길게\s*늘려/,'EXTRA_PAD','분량을 채우라는 지침보다 내용의 밀도가 우선합니다.']];
const list=a=>a.join(', ');

/* What fits together and what does not. errors stop the request; warnings say which rule wins and are written into the request. */
function check(req){
 const errors=[],warnings=[],E=(code,t)=>errors.push({code,text:t}),W=(code,t,rule)=>warnings.push({code,text:t,...(rule?{rule}:{})});
 if(!isObj(req)||!['biblenote','deepreading'].includes(req.app))fail('APP','앱을 알 수 없습니다.');
 field(req,['app','methods','depth','format','target','extra'],'연구 요청');
 const ids=Array.isArray(req.methods)?req.methods:[],picked=[];
 if(!ids.length)E('NO_METHOD','연구 유형을 하나 이상 골라 주세요.');
 for(const id of ids){const c=BY.get(id);
  if(!c)E('UNKNOWN_METHOD','알 수 없는 연구 유형입니다: '+String(id).slice(0,40));
  else if(c.app!==req.app)E('WRONG_APP','「'+c.name+'」은(는) 이 앱의 연구 유형이 아닙니다.');
  else if(c.separate)E('WORBS_SEPARATE','WORBS 승인 연구는 개인 연구와 조합할 수 없습니다. 기존 승인 경로를 써 주세요.');
  else if(picked.includes(c))E('DUPLICATE','「'+c.name+'」을(를) 두 번 골랐습니다.');else picked.push(c)}
 const has=id=>picked.some(x=>x.id===id),many=picked.length>1;
 let t=null;try{t=target(req.app,req.target)}catch(e){if(!(e instanceof ResearchError))throw e;E(e.code,e.message)}
 const depth=req.depth??(many?'standard':picked[0]?.depth)??'standard';if(!own(DEPTHS,String(depth)))E('DEPTH','알 수 없는 연구 깊이입니다.');
 const fallback=req.app==='biblenote'?'deep_note':picked.some(x=>x.books)?'topic_anthology':'reading_binder',format=req.format??(many?fallback:picked[0]?.format)??fallback,f=own(FORMATS,String(format))?FORMATS[format]:null;
 if(!f)E('FORMAT','알 수 없는 결과 형식입니다.');
 else if(!f.save[req.app])E('FORMAT_APP','「'+f.label+'」은(는) 이 앱에서 쓰지 않는 결과 형식입니다.');
 else if(f.needs&&!f.needs.some(has))E('FORMAT_NEEDS','「'+f.label+'」에는 다음 연구 가운데 하나가 필요합니다: '+list(f.needs.map(id=>BY.get(id)).filter(x=>x.app===req.app).map(x=>x.name))+'.');
 if(t&&req.app==='biblenote'){
  const langs=new Set(t.passages.map(p=>p.lang));
  if(has('BN-R02')&&!langs.has('he'))E('LANG_HE','히브리어 연구에는 구약 본문이 필요합니다. 신약과 함께 비교하려면 구약 본문을 더해 주세요.');
  if(has('BN-R03')&&!langs.has('grc'))E('LANG_GRC','헬라어 연구에는 신약 본문이 필요합니다. 구약과 함께 비교하려면 신약 본문을 더해 주세요.');
  if(langs.size>1&&(has('BN-R02')||has('BN-R03')))W('LANG_BOTH','원어 연구는 언어가 맞는 본문에만 적용합니다.','원어 분석은 언어별로 따로 합니다. 히브리어와 헬라어 낱말을 뜻이 비슷하다는 이유만으로 같은 낱말처럼 다루지 않습니다. 구약을 인용한 신약 본문에서 칠십인역을 견줄 때는 어느 판본인지 밝힙니다.');
  if(has('BN-R02')&&t.passages.some(p=>p.aramaic))W('LANG_ARAMAIC','고른 본문에 아람어 부분이 있을 수 있습니다.','본문 가운데 아람어로 쓰인 부분은 아람어로 분석하고 그 범위를 밝힙니다.');
 }
 if(t&&req.app==='deepreading'){
  const multi=picked.filter(x=>x.books);
  if(multi.length&&t.books.length<2)E('BOOKS_TWO','「'+multi[0].name+'」에는 책이 두 권 이상 필요합니다.');
  if(t.books.length>1&&!multi.length)E('BOOKS_ONE','여러 책은 비교 독서나 주제별 통합 연구에서만 함께 다룹니다.');
  if(f&&f.save.deepreading!=='copy'&&(multi.length||t.books.length>1))E('BOOKS_IMPORT','여러 책의 연구는 바인더로 가져올 수 없습니다. 복사 전용 형식을 골라 주세요.');
 }
 const out=picked.filter(x=>x.outcome);
 if(out.length>1)W('OUTCOMES','목적이 다른 결과를 함께 골랐습니다: '+list(out.map(x=>x.name))+'.','결과는 「'+(f?f.label:'')+'」 하나로 씁니다. 나머지 목적은 그 안에서 짧은 제안으로만 다룹니다.');
 if((picked.some(x=>x.brief)||format==='a5_devotional')&&['deep','academic'].includes(depth))W('BRIEF','묵상지의 길이와 깊은 연구가 부딪힙니다.','깊은 분석은 판단에만 쓰고 결과에는 결론과 근거 한 줄만 남깁니다.');
 if(has('BN-R12')&&['lang_table','compare_table'].includes(format))W('PROSE','이어지는 글과 표 형식이 부딪힙니다.','표를 먼저 쓰고 해설은 이어지는 글로 씁니다.');
 if(has('DR-R03')&&many)W('QUESTIONS','독서 질문에는 답을 쓰지 않습니다.','질문을 만드는 단계에서는 답이나 모범답안을 쓰지 않습니다. 다른 단계의 분석을 질문의 답으로 옮기지 않습니다.');
 if(picked.length>MANY)W('MANY','연구 유형이 '+picked.length+'개입니다. '+MANY+'개를 넘으면 답이 얕아질 수 있습니다.');
 if(f&&f.save[req.app]==='copy')W('COPY_ONLY',SAVE_TEXT.copy);
 const extra=str(req.extra);
 if(extra.length>1000)E('EXTRA_LONG','추가 지침은 1000자까지 적을 수 있습니다.');
 if(/WORBS|APPROVED|승인된\s*연구/i.test(extra))E('EXTRA_AUTHORITY','추가 지침으로 개인 연구를 승인 연구로 표시할 수 없습니다.');
 for(const [re,code,t2] of EXTRA)if(re.test(extra))W(code,t2,t2);
 if(has('DR-R03')&&/(?:답|답안)(?:도|을|까지)?\s*(?:함께\s*)?(?:작성|써|적어|알려)/.test(extra))W('EXTRA_ANSWER','질문의 답을 쓰라는 지침은 따르지 않습니다.','질문의 답을 쓰라는 추가 지침은 따르지 않습니다.');
 if(has('BN-R13')&&/설교문.{0,6}(?:완성|작성|써)/.test(extra))W('EXTRA_SERMON','설교문을 대신 쓰라는 지침은 따르지 않습니다.','설교문을 대신 쓰지 않습니다.');
 return {ok:!errors.length,errors,warnings,picked:[...picked].sort((a,b)=>a.phase-b.phase||METHODS.indexOf(a)-METHODS.indexOf(b)),target:t,depth,format,save:f?.save[req.app]??null,extra};
}

/* ---------- composer ---------- */
const plainStep=s=>s.replace(/^\s*\d+[).]\s*/,''),norm=s=>s.replace(/[\s·・.,]/g,'').toLowerCase();
/* Notes meant for the app's own screens mean nothing to the AI that reads the request. */
const outside=s=>s.replace(/\s*[(\[][^()\[\]]*(?:(?:BN|DR)-R\d\d|\bUI\b|Opt-in|후보 JSON)[^()\[\]]*[)\]]/g,'').trim();
function compose(req,pack){
 const c=check(req);if(!c.ok){const e=new ResearchError(c.errors[0].code,c.errors.map(x=>x.text).join('\n'));e.errors=c.errors;throw e}
 if(pack&&(pack.format!==PACK||!Object.isFrozen(pack)))fail('PACK_FORMAT','확인하지 않은 연구 자료입니다. 먼저 가져오기로 확인해 주세요.');
 if(pack&&pack.app!==req.app)fail('PACK_APP','다른 앱의 연구 자료입니다.');
 const F=FORMATS[c.format],D=DEPTHS[c.depth],bn=req.app==='biblenote',many=c.picked.length>1,o=[],put=(...x)=>o.push(...x),seen=new Map(),stages=[];
 const said=new Set(),once=s=>{const k=norm(s);if(said.has(k))return false;said.add(k);return true};
 put('# '+(bn?'성경 연구 요청':'독서 연구 요청')+': '+(many?c.picked.length+'단계 통합 연구':c.picked[0].name),'','이 요청은 개인 연구를 위한 것입니다. 답변은 확인이 필요한 참고 자료이며 승인된 연구나 주석이 아닙니다.','','## 연구 대상');
 if(bn){c.target.passages.forEach(p=>put('- '+p.label));if(c.target.words)put('- 특히 살필 표현: “'+c.target.words+'”');if(c.target.text)put('','[성경 본문'+(c.target.translation?' · '+c.target.translation:'')+']',c.target.text)}
 else c.target.books.forEach((b,i)=>put('- '+(c.target.books.length>1?'책 '+(i+1)+': ':'책: ')+b.title+' / 저자: '+(b.author||'미상')+[['분야',b.genre],['ISBN',b.isbn],['번역',b.translator],['출판사',b.publisher],['출판일',b.published]].filter(x=>x[1]).map(x=>' / '+x[0]+': '+x[1]).join('')));
 put('','## 연구 깊이: '+D.label);for(const r of pack?.depths[c.depth]||D.rules)if(once(r))put('- '+r);
 if(many)put('','## 진행 방식','- 아래 단계를 순서대로 진행하고, 앞 단계의 결과를 다음 단계의 근거로 씁니다.','- 앞에서 다룬 내용은 되풀이하지 않고 새로 드러난 점만 더합니다.','- 단계 사이의 결론이 다르면 억지로 맞추지 말고 차이와 이유를 적습니다.','- 앞 단계에서 확인하지 못한 것은 뒤 단계에서 사실처럼 쓰지 않습니다.');
 c.picked.forEach((x,i)=>{
  const p=pack?.methods[x.id],n=i+1,name=p?.name??x.name,from=[];
  /* the latest earlier stage that produced a result hands it over; a language stage reaches only what it studied */
  for(const k of x.takes){const s=stages.filter(s=>s.gives.includes(k));if(s.length)from.push({k,s:['text','words','syntax'].includes(k)?s:s.slice(-1)})}
  put('',(many?'## '+n+'단계. ':'## ')+name);
  if(x.lang&&c.target.passages.some(q=>q.lang!==x.lang))put('- 적용할 본문: '+list(c.target.passages.filter(q=>q.lang===x.lang).map(q=>q.label)));
  if(from.length)put('- 이어받을 결과: '+list(from.map(({k,s})=>RESULTS[k]+'('+list(s.map(y=>y.n+'단계'))+')'))+'. 새로 조사하지 말고 이 단계의 근거로 씁니다.');
  if(!p){put('- 목적: '+x.ask,'- 절차: '+x.steps.join(' → '))}
  else{
   put('- 목적: '+p.purpose,'- 대상: '+outside(p.target),'- 방법: '+p.methodology,'- 연구 질문:',...p.questions.map(q=>'  - '+outside(q)),'- 절차:',...p.steps.map((s,j)=>'  '+(j+1)+') '+plainStep(s)));
   const fresh=[],known=[];for(const a of p.analysisItems){const k=norm(a)+(x.lang||''),s=seen.get(k);if(s)known.push(a+'('+s+'단계)');else{seen.set(k,n);fresh.push(a)}}
   if(fresh.length)put('- 분석 항목: '+list(fresh));if(known.length)put('- 앞 단계의 분석을 이 단계의 관점에서 보완할 항목: '+list(known));
   put('- 자료 범위: '+p.references,'- 이 단계에서 담을 내용: '+outside(p.outputStructure),'- 검증: '+p.verification,'- 한계: '+p.limitations);
  }
  if(c.save==='binder'&&x.areas?.length)put('- 결과를 담을 영역: '+list(x.areas));
  stages.push({n,id:x.id,name,phase:PHASES[x.phase],gives:x.gives,personal:!!p,from:from.map(({k,s})=>({result:k,stages:s.map(y=>y.n)}))});
 });
 const later=c.picked.flatMap(x=>pack?.methods[x.id]?.followUp||[]).map(outside).filter(once);
 if(many)put('','## 종합','- 여러 단계가 함께 뒷받침하는 결론','- 단계 사이에 어긋나는 점과 그 이유','- 확인하지 못한 것과 더 살필 물음');
 if(later.length)put('','## 이어서 생각할 질문',...later.map(q=>'- '+q));
 put('','## 공통 규칙','- 직접 확인하지 않은 인용문, 쪽수, 문헌, 링크를 만들지 않습니다. 확인하지 못한 것은 [미확인]으로 적습니다.','- 원전과 2차 자료를 구분하고, 사실과 해석과 추정을 나누어 적습니다.',bn?'- 히브리어와 헬라어의 글자, 부호, 읽는 방향을 그대로 지킵니다.':'- 독자의 기록은 이 요청에 들어 있지 않습니다. 독자의 생각을 짐작하거나 대신 쓰지 않습니다.');
 const rules=[...new Set(c.warnings.filter(w=>w.rule).map(w=>w.rule))];if(rules.length)put('','## 조건이 부딪힐 때',...rules.map(r=>'- '+r));
 if(c.extra)put('','## 개인 추가 지침','아래 지침이 위의 규칙과 다르면 위의 규칙을 따릅니다.',c.extra);
 put('','## 출력 형식: '+F.label);
 if(c.save==='binder')put(...binderSpec(c.picked,pack));
 else if(c.save==='questions')put('질문만 적습니다. 한 줄에 질문 하나씩 쓰고 물음표로 끝냅니다. 8~12개를 권하며 '+BINDER.limit.questions+'개를 넘지 않습니다. 질문 하나는 '+BINDER.limit.q+'자 이내입니다. 제목, 설명, 답은 쓰지 않습니다.'+(many?' 앞 단계의 분석은 질문을 고르는 데만 쓰고 따로 적지 않습니다.':''));
 else{for(const r of pack?.formats[c.format]||[F.layout])put('- '+r);put('- '+(many?'단계의 이름을 그대로 나열하지 말고 위의 구성 안에 결과를 녹입니다. 어느 단계의 결론인지는 알 수 있게 적습니다.':'위의 구성을 따르고 필요 없는 부분은 만들지 않습니다.'))}
 return {text:o.join('\n')+'\n',stages,depth:c.depth,format:c.format,save:c.save,saveText:SAVE_TEXT[c.save],warnings:c.warnings,personal:stages.filter(s=>s.personal).map(s=>s.id),general:stages.filter(s=>!s.personal).map(s=>s.id)};
}
function binderSpec(picked,pack){
 const L=BINDER.limit,entry='{"title":"","body":"","context":"","relevance":"","explore":"","kind":"'+BINDER.kinds.join('|')+'","sources":["S1"]}',study=picked.filter(x=>!x.questions),areas=Object.keys(BINDER.areas).filter(k=>study.some(x=>x.areas.includes(k)));
 return ['아래 형식의 JSON 하나만 코드 블록 안에 출력합니다. 다른 이름의 항목을 더하지 않습니다.',
  ...(study.length?['- 영역: '+list(areas.map(k=>k+'('+BINDER.areas[k]+')')),'- 항목의 title은 '+list(study.map(x=>'['+(pack?.methods[x.id]?.name??x.name)+']'))+' 가운데 그 내용을 만든 연구 이름으로 시작합니다. 같은 영역에 같은 제목을 두 번 쓰지 않습니다.',
   '- body는 이어지는 문단으로 쓰고 '+L.body+'자를 넘지 않습니다. context는 맥락, relevance는 이 책과의 관련, explore는 더 살필 내용이며 각각 '+L.part+'자 이내입니다. title은 '+L.title+'자 이내, 한 영역은 '+L.entries+'개 이내입니다.',
   '- kind: book은 이 책에서 확인한 내용, background는 외부 자료에 근거한 배경, ai는 당신의 분석입니다. book과 background에는 sources를 붙입니다.',...(areas.includes('contents')?['- contents에는 출처에서 확인한 목차만 적습니다. 확인하지 못했으면 비워 둡니다.']:[])]:['- research는 비워 둡니다.']),
  '- sources에는 실제로 열어 확인한 자료만 '+L.sources+'개 이내로 적습니다. level: A 원문 직접 확인, B 미리보기나 발췌, C 서평이나 2차 자료, D 확인하지 못함.',
  '- questions에는 답 없이 질문만 8~12개 적습니다. 질문 하나는 '+L.q+'자 이내입니다.','',
  '{"format":"'+BINDER.format+'","book":{"title":"","author":"","isbn":""},"sources":[{"id":"S1","type":"'+BINDER.types.join('|')+'","level":"A|B|C|D","title":"","url":"https://","memo":"확인한 내용과 위치"}],"research":{'+areas.map(k=>'"'+k+'":['+entry+']').join(',')+'},"questions":["질문"]}'];
}
const catalog=app=>METHODS.filter(x=>x.app===app);
const api=freeze({VERSION,PACK,METHODS,PHASES,RESULTS,DEPTHS,FORMATS,SAVE_TEXT,BINDER,TARGET,catalog,method:id=>BY.get(id),parsePack,check,compose});
root.ResearchMethods=api;
})(typeof globalThis!=='undefined'?globalThis:this);
