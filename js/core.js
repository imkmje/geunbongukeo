"use strict";
/* 근본국어 공통: 채점·분석·차트·카드 (교사·학생 화면이 함께 씀) */
/* ---------- 기본 상수 ---------- */
const CIR=['·','①','②','③','④','⑤'];
const AREAS=['화법','작문','언어','매체','독서','문학','기타'];
const AREA_COLOR={'독서':'var(--s1)','문학':'var(--s2)','언어':'var(--s3)','화법':'var(--s4)','작문':'var(--s5)','매체':'var(--s6)','화법과 작문':'var(--s4)','언어와 매체':'var(--s3)','기타':'var(--muted)'};
const TYPES={
 '독서':['세부 정보 확인','핵심 개념 이해','추론','<보기> 적용','어휘·문맥'],
 '문학':['표현상 특징','내용 이해','<보기> 감상','작품 비교','시어·소재 기능'],
 '화법':['말하기 전략','듣기·반응','자료 활용','토의·토론'],
 '작문':['글쓰기 계획','자료 활용','고쳐쓰기','조건에 맞게 쓰기'],
 '언어':['음운','단어·형태소','문장·문법 요소','국어사','담화·국어 생활'],
 '매체':['매체 표현','매체 자료 읽기'],
 '화법과 작문':['말하기 전략','듣기·반응','글쓰기 계획','자료 활용','고쳐쓰기'],
 '언어와 매체':['음운','단어·형태소','문장·문법 요소','국어사·담화','매체 표현'],
 '기타':[]
};
const ELEC={'화작':'화법과 작문','언매':'언어와 매체'};


/* ---------- 유틸 ---------- */
const $=(s,el=document)=>el.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=v=>v==null||isNaN(v)?'–':rnd(v*100)+'%';
const pp=v=>{if(v==null||isNaN(v))return '–';const n=rnd(v*100)||0;return (n>0?'+':'')+n};// 반올림해서 0이면 '+0'이 아니라 '0'
const normName=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ');
/* 서버 요청이 끝내 오지 않으면(약한 와이파이) 25초 뒤에 끊어 '못 했다'고 알린다. 단추가 잠긴 채로 멈춰 있지 않게. */
const FETCH_MS=25000;
function fetchLimited(url,o={}){
  const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),FETCH_MS);const s=o.signal;
  if(s){if(s.aborted)ac.abort();else s.addEventListener('abort',()=>ac.abort(),{once:true})}
  return fetch(url,{...o,signal:ac.signal}).finally(()=>clearTimeout(tm));
}

function fnv(s){let h=0x811c9dc5;for(const ch of new TextEncoder().encode(s)){h^=ch;h=Math.imul(h,0x01000193)>>>0}return h.toString(16).padStart(8,'0')}
function b64u(str){const b=new TextEncoder().encode(str);let bin='';b.forEach(x=>bin+=String.fromCharCode(x));return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function unb64u(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const bin=atob(s);return new TextDecoder().decode(Uint8Array.from(bin,c=>c.charCodeAt(0)))}
let toastT;function toast(m,hold){let t=$('.toast');if(!t){t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.addEventListener('click',()=>{if(t.dataset.hold)return;clearTimeout(toastT);t.hidden=true});document.body.appendChild(t)}const fs=document.fullscreenElement,at=fs&&fs!==document.documentElement?fs:document.body;if(t.parentNode!==at)at.appendChild(t);/* 창 하나만 전체 화면이면(QR) 그 안에 있어야 보인다 */if(hold)t.dataset.hold='1';else delete t.dataset.hold;t.textContent=m;t.classList.remove('out');t.hidden=false;clearTimeout(toastT);if(hold)return;toastT=setTimeout(()=>{t.classList.add('out');toastT=setTimeout(()=>{t.hidden=true;t.classList.remove('out')},180)},toastMs(m))}
/* 안내는 누르면 바로 닫힌다(밑에 있는 단추를 가리지 않게). 처리 중 안내(hold)는 끝날 때까지 둔다. */
/* 안내를 띄워 두는 시간: 짧은 말은 2.6초, 긴 말은 읽을 수 있게 글자 수만큼 더(가장 길게 20초, 누르면 바로 닫힌다) */
function toastMs(m){return Math.min(20000,2600+Math.max(0,String(m).length-24)*90)}
/* 오래 걸리는 일(느린 인터넷): 0.6초가 지나도 안 끝나면 끝날 때까지 안내를 띄워 둔다. 돌려받은 함수를 부르면 걷는다(그사이 다른 안내가 떴으면 그대로 둔다). */
const WAIT_MSG='처리하는 중입니다. 잠시만 기다려 주세요';
function waitNote(){const w=setTimeout(()=>toast(WAIT_MSG,true),600);return ()=>{clearTimeout(w);const t=$('.toast');if(t&&!t.hidden&&t.textContent===WAIT_MSG){clearTimeout(toastT);t.hidden=true}}}
/* 단추 밑에 뜨는 말이 화면 밖(작은 휴대폰, 글자판이 떠 있을 때)이면 보이는 만큼만 올린다 */
function tell(el,m){if(!el)return;el.textContent=m;if(m)el.scrollIntoView({block:'nearest'})}
/* 방금 누른 단추의 결과나 묻는 말이 화면 밖이면 보이는 만큼만 올린다 */
const see=q=>$(q)?.scrollIntoView({block:'nearest'});
async function copy(text,el){try{await navigator.clipboard.writeText(text);toast('복사했습니다')}catch(e){if(el){el.focus();el.select?.()}toast('자동 복사가 막혀 있습니다. 선택된 글을 직접 복사해 주세요')}}
function lsGet(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
/* 이 브라우저가 글을 저장해 두는지(쿠키 차단·저장 공간 가득 참이면 false) */
function lsWorks(){try{localStorage.setItem('gb-probe','1');localStorage.removeItem('gb-probe');return true}catch(e){return false}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}

const ERR=['사실 불일치','과잉 추론','관계 왜곡','부분 오류','대상 혼동','개념 오적용','표현 오판'];
const ERR_DESC={'사실 불일치':'지문 내용과 다르게 말한 선지','과잉 추론':'지문에 없는 내용을 끌어온 선지','관계 왜곡':'원인·결과, 순서, 대조 같은 관계를 뒤바꾼 선지','부분 오류':'대부분 맞고 일부만 틀린 선지','대상 혼동':'다른 인물·개념·대상의 내용을 섞은 선지','개념 오적용':'<보기>나 개념을 잘못 적용한 선지','표현 오판':'표현 방식이나 서술상 특징을 잘못 짚은 선지'};
const ERR_TIP={'사실 불일치':'선지의 핵심어를 지문에서 찾아 한 단어씩 대조하는 연습을 해 봅시다.','과잉 추론':'선지 내용이 지문에 실제로 쓰여 있는지 먼저 확인하고, 그럴듯해도 근거가 없으면 지우는 연습을 해 봅시다.','관계 왜곡':'원인과 결과, 앞뒤 순서, 대조 관계를 지문에 화살표로 표시하며 읽어 봅시다.','부분 오류':'선지를 쉼표나 접속어 단위로 끊어 각 부분을 따로 확인해 봅시다.','대상 혼동':'선지의 주어(누가, 무엇이)를 먼저 확인하고 지문에서 그 대상이 나오는 부분으로 돌아가 봅시다.','개념 오적용':'<보기>나 개념의 조건을 먼저 정리한 뒤 선지에 하나씩 대입해 봅시다.','표현 오판':'선지의 표현 용어가 지문의 어느 부분에 해당하는지 찾아 표시해 봅시다.'};

/* ---------- 채점·분석 ---------- */
function applicable(t,el){return t.items.map((it,i)=>(!it.el||it.el===el)?i:-1).filter(i=>i>=0)}
function hasElectives(t){return t.items.some(it=>it.el)}
function grade(t,key,rec){
  const idx=applicable(t,rec.el);let score=0,max=0;const res={};
  for(const i of idx){const p=t.items[i].pts||2;max+=p;const ok=!!key[i]&&key[i]!=='0'&&rec.a[i]===key[i];res[i]=ok;if(ok)score+=p}
  return {score,max,pct:max?score/max:0,res,idx};
}
function analyze(t,key,recs){
  const N=t.items.length;
  const graded=recs.map(r=>({...r,...grade(t,key,r)}));
  const items=t.items.map((it,i)=>({i,no:it.no,area:it.area,type:it.type,ans:key[i]||'',n:0,c:0,cnt:[0,0,0,0,0,0]}));
  for(const g of graded)for(const i of g.idx){const ch=+(g.a[i]||0)||0;items[i].n++;items[i].cnt[ch]++;if(g.res[i])items[i].c++}
  // 상·하위 27% 집단으로 변별도(js/logic.js itemDisc: 응시 DISC_MIN_N명 미만이면 null, 같은 점수는 학번순으로 늘 같게)
  const disc=itemDisc(graded,N);
  for(const it of items){
    it.rate=it.n?it.c/it.n:null;it.dist=it.cnt.map(c=>it.n?c/it.n:0);
    let best=0,opt=0;for(let o=1;o<=5;o++){if(String(o)!==it.ans&&it.dist[o]>best){best=it.dist[o];opt=o}}it.lure={opt,share:best};
    it.disc=disc[it.i];
  }
  const agg=f=>{const m={};for(const it of items){if(!it.n)continue;const kk=f(it)||'(미지정)';m[kk]=m[kk]||{c:0,n:0};m[kk].c+=it.c;m[kk].n+=it.n}const o={};for(const kk in m)o[kk]=m[kk].c/m[kk].n;return o};
  const pcts=graded.map(g=>g.pct).sort((a,b)=>a-b);
  const scores=graded.map(g=>g.score);
  return {n:graded.length,graded,items,area:agg(it=>it.area),type:agg(it=>it.type),
    avgPct:pcts.length?pcts.reduce((a,b)=>a+b,0)/pcts.length:null,
    medPct:pcts.length?(pcts.length%2?pcts[(pcts.length-1)/2]:(pcts[pcts.length/2-1]+pcts[pcts.length/2])/2):null,
    avg:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null,
    hi:scores.length?Math.max(...scores):null, lo:scores.length?Math.min(...scores):null, N};
}
function toStats(an,nat){return {n:an.n,avgPct:an.avgPct,ir:an.items.map(it=>it.rate),dist:an.items.map(it=>it.dist.map(x=>Math.round(x*1000)/1000)),area:an.area,type:an.type,nat:nat||null,at:Date.now()}}
function classFromAn(an,nat){return {n:an.n,avgPct:an.avgPct,ir:an.items.map(it=>it.rate),dist:an.items.map(it=>it.dist),area:an.area,type:an.type,nat:nat||null}}
function report(t,key,rec,cls){
  const g=grade(t,key,rec);const nat=cls.nat||[];
  const rows=g.idx.map(i=>({i,no:t.items[i].no,area:t.items[i].area,type:t.items[i].type,mine:rec.a[i]||'0',ans:key[i],ok:g.res[i],rate:cls.ir[i],nr:nat[i]?.r??null,nsh:(rec.a[i]&&rec.a[i]!=='0')?(nat[i]?.d?.[+rec.a[i]-1]??null):null,csh:(rec.a[i]&&rec.a[i]!=='0')?(cls.dist?.[i]?.[+rec.a[i]]??null):null}));
  const wrong=rows.filter(r=>!r.ok);
  const ref=r=>r.nr!=null?r.nr:r.rate;
  const missedEasy=wrong.filter(r=>ref(r)!=null&&ref(r)>=.7);
  const hard=wrong.filter(r=>ref(r)!=null&&ref(r)<.4);
  // 드문 오답: 전국 응시자 5% 이하가 고른 선지(전국 자료가 없으면 반에서 혼자 고른 선지, 8명 이상일 때)
  const rare=wrong.filter(r=>r.mine!=='0'&&(r.nsh!=null?r.nsh<=.05:(r.csh!=null&&cls.n>=8&&r.csh*cls.n<=1.01))).map(r=>({...r,src:r.nsh!=null?'전국':'반',sh:r.nsh!=null?r.nsh:r.csh}));
  const by=f=>{const m={};for(const r of rows){const k=f(r)||'(미지정)';m[k]=m[k]||{c:0,n:0,x:0};m[k].n++;if(r.ok)m[k].c++;else if(r.mine!=='0')m[k].x++}return Object.entries(m).map(([k,v])=>({name:k,me:v.c/v.n,n:v.n,x:v.x,cls:(f===fa?cls.area:cls.type)[k]??null}))};
  const fa=r=>r.area,ft=r=>r.type;
  const areaCmp=by(fa),typeCmp=by(ft);
  // 약한 유형: 잘못 고른 문항이 2개 이상일 때만(1개나 비운 문항만으로 단정하지 않는다). 잘한 점도 2문항 이상일 때만
  const weak=typeCmp.filter(x=>x.x>=2&&x.cls!=null&&x.me-x.cls<=-.2).sort((a,b)=>(a.me-a.cls)-(b.me-b.cls));
  const strong=areaCmp.filter(x=>x.n>=2&&x.cls!=null&&x.me-x.cls>=.12).sort((a,b)=>(b.me-b.cls)-(a.me-a.cls));
  const sm={};for(const x of rows){const nm=t.items[x.i].set;if(!nm)continue;sm[nm]=sm[nm]||{name:nm,n:0,w:0,b:0,nos:[]};sm[nm].n++;sm[nm].nos.push(x.no);if(!x.ok){sm[nm].w++;if(x.mine==='0')sm[nm].b++}}
  const sets=Object.values(sm).map(x=>({...x,state:setState(x.w,x.b,x.n)}));
  return {...g,rows,wrong,missedEasy,hard,rare,sets,areaCmp,typeCmp,weak,strong};
}
/* 통째로 놓친 지문에 맞는 조언. 시에는 문단이 없으므로 문학 작품은 따로 말한다. */
function setTip(col,t){
  const lit=x=>t.items.some(it=>it.set===x.name&&it.area==='문학'),n=col.filter(lit).length,p='문단마다 핵심을',m='화자나 인물의 상황과 태도를';
  return (!n?p:n===col.length?m:`독서 지문은 ${p}, 문학 작품은 ${m}`)+' 한 줄로 적어 보는 연습을 해 봅시다.';
}
/* 길어서 '…'로 잘린 지문 이름은 문장에 넣을 때 잘린 낱말까지 뺀다('부….'처럼 되지 않게) */
function setNm(s){const m=String(s).match(/^(.*\S)\s+\S*(…|\.\.\.)$/);return m?m[1]:String(s).replace(/(…|\.\.\.)$/,'')}
function feedbackText(name,t,r,cls){
  const L=[];const nm=String(name||'').replace(/^\d{5}\s+/,'').trim();// 학생에게 보내는 글이므로 학번은 뺀다
  L.push(`${nm?nm+' 학생, ':''}${t.title} 결과입니다. ${r.score}/${r.max}점(반 평균 ${cls.avgPct!=null?Math.round(cls.avgPct*r.max):'–'}점 수준).`);
  // 비운 문항은 따로 말한다(틀리게 고른 것이 아니라서 아래의 '놓쳤다·막혔다' 진단이 맞지 않는다)
  const bl=r.wrong.filter(x=>x.mine==='0'),gone=new Set((r.sets||[]).filter(x=>x.state==='collapse').map(x=>x.name)),easy=r.missedEasy.filter(x=>x.mine!=='0'&&!r.rare.some(y=>y.i===x.i)&&!gone.has(t.items[x.i].set));// 드문 답을 고른 문항은 아래에서 한 번만 말하고, 통째로 놓친 지문의 문항에는 '아는 내용인데 놓쳤다'고 하지 않는다
  if(bl.length)L.push(`· 비워 둔 문항: ${bl.length===r.rows.length?'전체':bl.map(x=>x.no+'번').join(', ')}. 시간이 모자랐는지, 답을 정하지 못했는지 먼저 확인해 봅시다.`);
  if(easy.length){
    L.push(`· 많은 학생이 맞힌 문항(정답률 70% 이상) 중 틀린 문항: ${easy.map(x=>`${x.no}번(${x.type||x.area}, 고른 답 ${CIR[+x.mine]} → 정답 ${CIR[+x.ans]})`).join(', ')}.`);
    const lang=x=>x.area==='언어',gr=easy.filter(lang).length;// 문법 문항에는 지문이 없어 '근거 문장'을 찾으라고 하지 않는다
    L.push('  아는 내용인데 놓쳤을 가능성이 큽니다.'+(gr<easy.length?' 선지를 고르기 전에 근거 문장을 지문에서 찾아 표시하는 습관을 점검해 봅시다.':'')+(gr?` ${gr<easy.length?'문법 문항은 ':''}선지마다 어떤 문법 개념을 묻는지 확인하고 개념을 다시 정리해 봅시다.`:''));
  }
  if(r.rare.length){
    L.push(`· 다른 응시자가 거의 고르지 않은 선지를 고른 문항: ${r.rare.map(x=>`${x.no}번(${CIR[+x.mine]}, ${x.src}${x.src==='전국'?' '+(Math.round(x.sh*1000)/10)+'%':'에서 혼자 선택'})`).join(', ')}.`);
    L.push('  함정에 걸린 오답이 아니라 읽기 단계에서 어긋났을 가능성이 큽니다. 발문(적절한 것/적절하지 않은 것)을 거꾸로 읽었는지, 지문 내용을 잘못 이해했는지, 마킹 실수인지 하나씩 확인해 봅시다.');
  }
  const col=(r.sets||[]).filter(x=>x.state==='collapse'),odd=new Set(r.rare.map(x=>t.items[x.i].set)),sl=(r.sets||[]).filter(x=>x.state==='slip'&&!odd.has(x.name));// 그 한 문항이 드문 답이면 위에서 '읽기에서 어긋났다'고 했으므로 '지문은 이해했다'고 하지 않는다
  if(col.length)L.push(`· 절반 이상 놓친 지문 세트: ${col.map(x=>`${setNm(x.name)}(${x.n}문항 중 ${x.w}개 오답)`).join(', ')}. 선지보다 지문 이해 단계에서 막힌 것으로 보입니다. ${setTip(col,t)}`);
  if(sl.length)L.push(`· 한 문항만 놓친 세트: ${sl.map(x=>setNm(x.name)).join(', ')}. 지문은 대체로 이해한 것으로 보입니다. 선지를 지문과 하나씩 대조하는 단계를 점검해 봅시다.`);
  if(r.tagCum&&r.tagCum.length>=3){const c=tagCount(r.tagCum);const [top,cnt]=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];if(cnt>=3&&cnt/r.tagCum.length>=.35)L.push(`· 지금까지 고른 오답 ${r.tagCum.length}개 중 ${cnt}개가 '${top}' 선지였습니다${ERR_DESC[top]?'('+ERR_DESC[top]+')':''}. ${ERR_TIP[top]||'이 유형의 선지를 따로 모아 다시 풀어 봅시다.'}`)}
  if(r.weak.length&&(r.weak.length<r.typeCmp.length||r.typeCmp.length<2))L.push(`· 반 평균보다 약한 유형: ${r.weak.slice(0,3).map(w=>`${w.name}(본인 ${pct(w.me)} / 반 ${pct(w.cls)})`).join(', ')}. 이 유형을 따로 모아 풀어 봅시다.`);
  const hn=r.hard.filter(x=>x.nr!=null),hc=r.hard.filter(x=>x.nr==null),nos=a=>a.map(x=>x.no+'번').join(', ');// 어느 정답률로 골랐는지 그대로 적는다
  if(r.hard.length)L.push(`· ${[hn.length?`전국 정답률이 40%보다 낮은 문항(${nos(hn)})`:'',hc.length?`반 정답률이 40%보다 낮은 문항(${nos(hc)})`:''].filter(Boolean).join('과 ')}은 수업 시간에 함께 다룹니다.`);
  if(r.strong.length)L.push(`· 잘한 점: ${r.strong.map(s=>`${s.name} 영역 정답률 ${pct(s.me)}(반 ${pct(s.cls)})`).join(', ')}.`);
  if(!r.wrong.length)L.push('· 모든 문항을 맞혔습니다. 풀이 시간을 줄이는 연습으로 넘어가 봅시다.');
  return L.join('\n');
}


function tagPicks(t,key,tags,rec,tid){const out=[];if(!tags)return out;for(const i of applicable(t,rec.el)){const m=rec.a[i];if(!m||m==='0'||m===key[i])continue;const g=tags[i]?.[m];if(g)out.push({tag:g,no:t.items[i].no,tid})}return out}

function tagCount(p){const m={};for(const x of p)m[x.tag]=(m[x.tag]||0)+1;return m}

function tagCard(mine,cls,who,grpName='반 전체'){if(!mine.length)return '';const mc=tagCount(mine),cc=cls&&cls.length?tagCount(cls):null;const ks=[...new Set([...Object.keys(mc),...Object.keys(cc||{})])].sort((a,b)=>(mc[b]||0)-(mc[a]||0));const tm=mine.length,tc=cls&&cls.length?cls.length:1;
  return `<div class="card"><h3>${who==='s'?'내가 고른 오답의 유형 (누적)':'고른 오답의 유형 (누적)'}</h3><p class="sub" style="margin-bottom:8px">${who==='s'?'틀린 선지가 어떤 방식으로 틀린 선지였는지 모았습니다.':`이 학생이 고른 오답 선지의 꼬리표 비율과 ${grpName} 비율입니다.`} 오답 ${tm}개 기준${tm<5?', 아직 수가 적어 참고만 하세요':''}.</p>${barRows(ks.map(k=>({label:k,v:(mc[k]||0)/tm,w:cc?(cc[k]||0)/tc:null})),{a:who==='s'?'나':'이 학생',b:cc?grpName:null})}${mc[ks[0]]&&ERR_DESC[ks[0]]?`<p class="sub" style="margin-top:8px"><b>${esc(ks[0])}</b>: ${esc(ERR_DESC[ks[0]])}. ${esc(ERR_TIP[ks[0]]||'')}</p>`:''}</div>`}

function setCard(r){if(!r.sets||!r.sets.length)return '';const lab={collapse:['bad','절반 이상 놓침'],blank:['warn','비운 문항 많음'],slip:['warn','한 문항만 놓침'],part:['warn','일부 놓침'],ok:['good','모두 맞음']};
  return `<div class="card"><h3>지문 세트별 결과</h3><p class="sub" style="margin-bottom:8px">같은 지문에 딸린 문항을 절반 이상(2개 이상) 틀렸으면 지문 이해 단계에서, 3문항 이상 가운데 하나만 틀렸으면 선지 판단 단계에서 막힌 것으로 봅니다. 비운 문항이 많으면 시간이 모자랐을 수 있습니다.</p><div class="tbl-wrap"><table class="lead1 set-tbl"><thead><tr><th>지문 세트</th><th>문항</th><th class="n">틀린 수</th><th>판단</th></tr></thead><tbody>${r.sets.map(x=>`<tr><td>${esc(x.name)}</td><td class="mono nowrap">${esc(noRange(x.nos))}</td><td class="n">${x.w}/${x.n}</td><td><span class="pill" style="color:var(--${lab[x.state][0]})">${lab[x.state][1]}</span></td></tr>`).join('')}</tbody></table></div></div>`}

/* ---------- 차트 ---------- */
function lineChart(labels,series,{h=230,max=1,legend=true}={}){
  if(!labels.length)return '<p class="muted">아직 표시할 회차가 없습니다.</p>';
  // 휴대폰에서는 그림 폭을 줄여 그린다(넓게 그려 축소하면 글자가 깨알같이 작아진다). 오른쪽 여백은 가장 긴 이름에 맞춘다.
  // 태블릿에서도 카드가 두 줄로 놓여 한 칸이 좁으므로 같게 한다.
  const small=window.innerWidth<=1000,W=small?350:640,H=small?210:h,L=small?30:40,T=16,B=34;
  const tw=s=>[...String(s)].reduce((a,c)=>a+(c.charCodeAt(0)>255?12.5:7.2),0);
  const R=Math.min(W*.38,Math.max(56,...series.map(s=>tw(s.name+' 100')+16))),pw=W-L-R,ph=H-T-B;
  const x=i=>L+(labels.length===1?pw/2:pw*i/(labels.length-1)),y=v=>T+ph*(1-v/max);
  let g='';for(const t of [0,.25,.5,.75,1]){g+=`<line x1="${L}" x2="${L+pw}" y1="${y(t*max)}" y2="${y(t*max)}" stroke="var(--line)" stroke-width="1"/><text x="${L-8}" y="${y(t*max)+4}" text-anchor="end" font-size="12">${rnd(t*max*100)}</text>`}
  // 가로축: 'N차시'만(js/logic.js sessionLabel), 전체 제목은 마우스를 올리거나 누르면(<title>·data-tip)
  const shortLb=lb=>typeof sessionLabel==='function'?sessionLabel(lb):(lb.length>9?lb.slice(0,9)+'…':lb);
  // 회차가 많아 글이 겹치면 몇 개씩 건너뛰어 적는다(마지막 회차는 늘 적음)
  const step=Math.max(1,Math.ceil(38/(labels.length>1?pw/(labels.length-1):pw)));
  labels.forEach((lb,i)=>{if((labels.length-1-i)%step)return;g+=`<text x="${x(i)}" y="${H-10}" text-anchor="middle" font-size="12" tabindex="0" data-tip="${esc(lb)}"><title>${esc(lb)}</title>${esc(shortLb(String(lb)))}</text>`});
  const ends=[];
  // 첫 선(학생 화면의 '나')이 맨 위에 오게 뒤에서부터 그린다. 점이 거의 겹치면 밑의 점을 크게 그려 테두리로 보이게 하고, 누르면 겹친 값을 함께 보인다.
  const near=(s,i,px)=>series.filter(o=>o!==s&&o.values[i]!=null&&Math.abs(y(o.values[i])-y(s.values[i]))<px);
  for(const s of [...series].reverse()){
    const pts=s.values.map((v,i)=>v==null?null:[x(i),y(v),v,i]).filter(Boolean);if(!pts.length)continue;
    g+=`<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p=>p[0]+','+p[1]).join(' ')}"/>`;
    for(const p of pts){const under=near(s,p[3],7).some(o=>series.indexOf(o)<series.indexOf(s));g+=`<circle cx="${p[0]}" cy="${p[1]}" r="${under?8:4.5}" fill="${s.color}" stroke="var(--paper)" stroke-width="2"/><circle cx="${p[0]}" cy="${p[1]}" r="14" fill="transparent" tabindex="0" data-tip="${esc(labels[p[3]]+[s,...near(s,p[3],14)].map(o=>'\n'+o.name+': '+rnd(o.values[p[3]]*100)+'%').join(''))}"/>`}
    const last=pts[pts.length-1];ends.push({y:last[1],name:s.name,color:s.color,v:last[2]});
  }
  ends.reverse().sort((a,b)=>a.y-b.y);for(let i=1;i<ends.length;i++)if(ends[i].y-ends[i-1].y<15)ends[i].y=ends[i-1].y+15;
  for(const e of ends)g+=`<text x="${L+pw+10}" y="${e.y+4}" font-size="12.5" style="fill:var(--ink)">${esc(e.name)} ${rnd(e.v*100)}</text>`;
  const lg=legend&&series.length>1?`<div class="legend">${series.map(s=>`<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`:'';
  return `${lg}<svg viewBox="0 0 ${W} ${H}" width="100%" style="${small?'max-width:520px':''}" role="img" aria-label="회차별 추이 그래프">${g}</svg>`;
}
/* 어려운 문항(전국 비교) 추이: 전국 자료가 있는 회차가 2개보다 적으면 선 대신 한 문장으로 보여 준다.
   series 중 이름이 '전국'인 것을 기준으로 센다. 교사·학생 화면이 함께 쓸 수 있다. */
function natTrendChart(labels,series,opt){
  const nat=series.find(s=>s.name==='전국');const idx=nat?nat.values.map((v,i)=>v!=null?i:-1).filter(i=>i>=0):[];
  if(idx.length>=2||!nat)return lineChart(labels,series,opt);
  if(!idx.length)return '<p class="muted">전국 자료가 있는 회차가 쌓이면 선이 그려집니다.</p>';
  const i=idx[0];const vals=series.filter(s=>s.values[i]!=null).map(s=>`${s.name} ${rnd(s.values[i]*100)}%`).join(' · ');
  return `<p class="note">전국 자료가 있는 회차가 쌓이면 선이 그려집니다. (지금 1회차: ${esc(vals)})</p>`;
}
/* 색은 선 그래프와 같게: 학생 한 명(나) = 주황, 반·전체 평균 = 파랑 */
/* 한 학생의 영역별 막대 이름: 한 문항만 맞혀도 100%가 되므로 문항 수를 함께 적는다 */
const areaLab=x=>`${x.name} (${x.n}문항)`;
function barRows(rows,{a='반',b=null}={}){
  const me=b||a==='나'?' me':'';
  if(!rows.length)return '<p class="muted">데이터가 없습니다.</p>';
  const lg=b?`<div class="legend" style="margin-bottom:8px"><span><i style="background:var(--s2)"></i>${esc(a)}</span><span><i style="background:var(--s1)"></i>${esc(b)}</span></div>`:'';
  return lg+'<div class="bars">'+rows.map(r=>`<div class="bar" data-tip="${esc(r.label+'\n'+a+' '+pct(r.v)+(b?'\n'+b+' '+pct(r.w):''))}"><span class="lab" title="${esc(r.label)}">${esc(r.label)}</span><span class="trk"><i class="${b?'':'one'}${me}" style="width:${Math.max(1,(r.v||0)*100)}%"></i>${b&&r.w!=null?`<i class="b" style="width:${Math.max(1,r.w*100)}%"></i>`:''}</span><span class="val">${pct(r.v)}</span></div>`).join('')+'</div>';
}
const exBlock=t=>t?`<details class="ex"><summary>해설 보기</summary><div>${esc(exShown(t))}</div></details>`:'';
function distBar(it){
  const segs=[1,2,3,4,5,0].map(o=>{const v=it.dist[o]||0;if(o===0&&!v)return '';const cls=o===0?'blank':String(o)===it.ans?'ans':(o===it.lure.opt&&it.lure.share>=.2?'lure':'');return `<span class="${cls}" style="flex:${Math.max(v,0.0001)} 1 0" data-tip="${esc((o?CIR[o]:'비움')+' '+pct(v)+(String(o)===it.ans?' (정답)':''))}"></span>`}).join('');
  const lab=[1,2,3,4,5].map(o=>`${CIR[o]}${rnd((it.dist[o]||0)*100)}`).join(' ')+(it.dist[0]?` 비움${rnd(it.dist[0]*100)}`:'');
  return `<div class="dist" aria-hidden="true">${segs}</div><div class="distlab">${lab}</div>`;
}
const tip=$('#tip');let tipT;
/* 손가락으로 쓰는 기기에서는 치워 줄 마우스가 없으므로 도움말을 잠깐만 보이고 저절로 감춘다 */
const tipMs=s=>Math.min(12000,Math.max(2000,1000+s.length*100));// 긴 설명은 다 읽을 때까지
const tipTouch=()=>matchMedia('(hover:none)').matches;
function showTip(e){clearTimeout(tipT);const el=e.target.closest?.('[data-tip]');if(!el){tip.hidden=true;return}if(tipTouch())tipT=setTimeout(()=>{tip.hidden=true},tipMs(el.getAttribute('data-tip')));tip.textContent=el.getAttribute('data-tip');tip.hidden=false;const r=el.getBoundingClientRect();const tx=Math.min(window.innerWidth-tip.offsetWidth-8,Math.max(8,(e.clientX??r.left+r.width/2)+12));const ty=Math.max(8,(e.clientY??r.top)-tip.offsetHeight-10);tip.style.left=tx+'px';tip.style.top=ty+'px'}
document.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')showTip(e)});document.addEventListener('focusin',showTip);document.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')tip.hidden=true});document.addEventListener('pointercancel',()=>tip.hidden=true);
// 손가락으로 톡 누르면 뜨게(화면을 미는 동안에는 pointercancel이 나서 뜨지 않는다. 아이폰은 누를 수 없는 칸에 click을 보내지 않아 pointerup을 쓴다)
document.addEventListener('pointerup',e=>{if(e.pointerType==='touch')showTip(e)});


function omrCard(t,rec,key,ro){
  const idx=applicable(t,rec.el);
  let cols='';let cur=null;
  for(const i of (hasElectives(t)&&!rec.el?t.items.map((_,i)=>i).filter(i=>!t.items[i].el):idx)){
    const it=t.items[i];const sec=it.el?ELEC[it.el]:it.area;
    if(sec!==cur){cur=sec;cols+=`<div class="omr-sec">${esc(sec)}</div>`}
    cols+=`<div class="omr-row"><span class="no">${esc(it.no)}</span>${[1,2,3,4,5].map(o=>{const on=rec.a[i]===String(o);let c='bub';if(ro&&key){if(key[i]===String(o))c+=' key';if(on)c+=key[i]===String(o)?' right':' wrong'}return `<button class="${c}" aria-pressed="${on}" ${ro?'disabled':''} data-act="mark" data-i="${i}" data-v="${o}" aria-label="${esc(it.no)}번 ${o}">${o}</button>`}).join('')}</div>`;
  }
  const elec=hasElectives(t)?`<div class="elec"><span>선택과목</span>${Object.keys(ELEC).map(k=>`<button class="chip" aria-pressed="${rec.el===k}" ${ro?'disabled':''} data-act="el" data-v="${k}">${esc(ELEC[k])}</button>`).join('')}</div>`:'';
  return `<div class="omr"><div class="omr-head"><span class="t">${esc(t.title)}</span><span class="mono" style="font-size:12px">국어 영역 답안지${ro?' · 파란 테두리가 정답':''}</span>${elec}</div><div class="omr-cols">${cols}</div></div>`;
}


/* ---------- 사이트 제목 (교사가 설정, 누구나 읽음) ---------- */
const SITE_DEFAULT={title:'근본국어',student_subtitle:'고1 겨울방학 청·백운반 국어',teacher_subtitle:'교사 · 문항 분석'};
function paintSite(v,mode){const x={...SITE_DEFAULT,...(v||{})};const h=document.querySelector('.brand h1'),e=document.querySelector('.brand .eyebrow');
  if(h)h.textContent=x.title;if(e)e.textContent=mode==='teacher'?x.teacher_subtitle:x.student_subtitle;document.title=mode==='teacher'?x.title+' 교사':x.title;return x}
async function loadSite(client,mode){
  paintSite(lsGet('gb-site',null),mode);
  try{const r=await client.from('site_settings').select('title,student_subtitle,teacher_subtitle').eq('id',1).maybeSingle();
    if(!r.error&&r.data){lsSet('gb-site',r.data);return paintSite(r.data,mode)}}catch(e){}
  return paintSite(lsGet('gb-site',null),mode);
}
