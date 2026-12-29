"use strict";
/* ---------- 상태 ---------- */
const S={
  ready:false, err:null, slow:false,
  session:null, teacher:false, preview:false, idx:{classByName:{},studentBySid:{},studentById:{}},
  live:{tests:{},keys:{},stats:{},subs:{},manual:{},config:{},roster:{}},
  demo:null, me:null,
  tab:'class', selTest:null, selStudent:null, sortBy:'no',
  edit:null, importText:'', importTest:null, importPreview:null,
  stuTest:null, stuName:'', draft:{}, confirm:null, natText:'', cf:'', stuCls:'', tagText:'', impResult:'', mg:null, mtExp:null, loadErr:false, subQ:'', subN:30
};
const D=()=>S.demo||S.live;

const byDate=testOrder;// js/logic.js: 시행일 → 제목(숫자 인식) → 만든 시각
function testList(){return Object.entries(D().tests).map(([id,t])=>({id,...t})).sort(byDate)}
function allClasses(){return D().config?.main?.classes||[]}
function hiddenClasses(){return D().config?.main?.hidden||[]}
const isHiddenCls=c=>!!c&&hiddenClasses().includes(c);
/* 화면에 쓰는 반 목록: 숨긴 반은 '숨긴 반 보기'를 켰을 때만 */
function classes(){return visibleClasses(allClasses(),hiddenClasses(),S.showHidden)}
function liveClasses(){return allClasses().filter(c=>!isHiddenCls(c))}
function effClasses(){const c=classes();return c.length?c:['']}
/* 반마다 상태(js/tools-logic.js): 응시 중 = 열려 있고 결과 공개 전(서버 student_submit과 같은 규칙), 마감 = 그 반에서 열었다 닫음 */
const isOpen=(t,c)=>clsOpen(t,c);
const isRel=(t,c)=>clsRel(t,c);
const isClosed=(t,c)=>clsClosed(t,c);
/* 개인정보 정리(익명화)를 마친 반 */
const isAnonCls=c=>!!c&&(D().config?.main?.anon||[]).includes(c);
/* 지금 고른 반(들): 반 칩에서 고른 반, '전체'면 보이는 모든 반 */
function scopeClasses(){return S.cf?[S.cf]:effClasses()}
/* 기본으로 고를 시험 id (js/tools-logic.js pickDefaultTest): 응시 중 → 최근 공개·제출 → 목록 처음 */
function defaultTestId(cs){
  cs=cs||scopeClasses();const all=allRecords();
  const last=tid=>{let m=0;for(const per of Object.values(all)){const r=per[tid];if(r&&(!cs.length||cs.includes(r.cls)||cs.includes('')))m=Math.max(m,r.at||0)}return m};
  return pickDefaultTest(testList().map(t=>({id:t.id,open:cs.some(c=>isOpen(t,c)),relAt:!cs.length||cs.some(c=>!c||isRel(t,c))?t.relAt||0:0,lastAt:last(t.id)})));// 숨긴 반에만 공개한 시험은 치지 않는다(새 과정의 새 반에서 지난 과정의 마지막 차시가 골라지지 않게)
}
/* 반을 숨기거나 다시 보이거나 새로 만들었을 때: 보고 있던 시험을 버리고 지금 보이는 반에 맞는 시험을 다시 고르게 한다 */
function repickTest(){S.selTest=null;S.fol={};if(S.lv)S.lv.tid=null;if(!S.importText.trim())S.importTest=null}
/* 반을 바꿨을 때: 그 반이 지금 응시 중인 시험이 있는데 보던 시험은 그 반이 연 적도 답안도 없으면(반마다 진도가 다를 때) 응시 중인 시험으로 옮긴다.
   응시 중인 시험이 없을 때는, 앞서 보던 반(was)만 나간 차시를 보고 있었으면 이 반이 할 차례인 차시로 되돌린다(앞선 반의 차시를 이 반에 잘못 열지 않게). 그 밖에는 고른 시험을 그대로 둔다. 자동으로 옮긴 뒤 다른 반으로 돌아가면 옮기기 전 시험에서 다시 정한다(S.fol) */
function followOpen(c,was){
  const F=S.fol||(S.fol={}),back=(k,id)=>F[k]&&F[k].to===id&&D().tests[F[k].from]?F[k].from:id;
  S.selTest=back('sel',S.selTest);if(S.lv)S.lv.tid=back('lv',S.lv.tid);S.fol={};
  if(!c)return;const L=testList(),o=L.filter(t=>isOpen(t,c)),at=id=>L.findIndex(t=>t.id===id);
  const idle=(id,x)=>{const t=D().tests[id];return !!t&&neverOpened({id,...t},x)&&!recordsFor(id,x,true).length};
  const to=o.length?o[o.length-1].id:manageOrder(c)[0]?.id;if(!to)return;
  const from=was?[was]:liveClasses().filter(x=>x!==c),mv=id=>idle(id,c)&&(o.length>0||(at(to)<at(id)&&from.some(x=>!idle(id,x))));
  if(mv(S.selTest)){S.fol.sel={from:S.selTest,to};S.selTest=to}
  if(S.lv&&mv(S.lv.tid)){S.fol.lv={from:S.lv.tid,to};S.lv.tid=to}
}
/* 시험 관리 표의 순서(js/tools-logic.js recentFirst). 고른 반(cf)의 진도로 정하고, '전체'에서는 학생이 있는 반이 모두 결과를 공개했을 때만 다음 차시를 위로 올린다
   (앞 반이 끝났다고 다음 차시가 올라오면, 아직 이 차시를 하지 않은 뒤 반에서 다음 차시를 잘못 열기 쉽다) */
function manageOrder(cf){
  const lc=cf?[cf]:liveClasses(),rc=cf?lc:lc.filter(c=>(rosterLists()[c]||[]).length);
  return recentFirst(testList().map(t=>({...t,used:lc.some(c=>!neverOpened(t,c)||recordsFor(t.id,c).length>0),rel:rc.length>0&&rc.every(c=>isRel(t,c)),open:lc.some(c=>isOpen(t,c))})));
}
function myCls(){return classes().length?S.stuCls:''}
function statusOf(t,c){if(c===undefined)c=(S.teacher||S.demo)&&!S.preview?S.cf:myCls();return testStatus(t,c?[c]:effClasses())}// js/tools-logic.js
/* 제출 현황(반 분석 '제출 현황'·'지금 할 일'·실시간 현황이 같은 수를 보이게): 고른 반(전체면 숨기지 않은 반) 가운데
   이 시험을 열었거나 열었다 닫았거나 결과를 공개한 반의 명단으로 센다(js/tools-logic.js submitStatus). */
function subScope(){return S.cf?[S.cf]:liveClasses()}
function subStatus(t,cs){const done=new Set(recordsFor(t.id,'',true).map(r=>ident(r.name)));return submitStatus(t,cs||subScope(),rosterLists(),done)}
const sidName=r=>r.sid+' '+r.name;
/* 묶어서 보는 범위의 이름: 반 하나를 골랐거나 반이 하나뿐이면 '반', 여러 반을 합쳐 보면('전체') '전체' */
const grp=()=>S.cf||classes().length<=1?'반':'전체';
const grpWa=()=>grp()==='반'?'반과':'전체와';

/* ---------- 기록 모으기 (학생 직접 제출 + 교사 입력) ---------- */
/* 화면을 한 번 그리는 동안(renderView)에는 자료가 바뀌지 않으므로, 답안 묶음을 한 번만 만들어 다시 쓴다(반이 많을 때 빨라짐). 그리기가 끝나면 버린다. */
let recMemo=null;// null: 쓰지 않음, {}: 그리는 중
function allRecords(){return recMemo?(recMemo.v=recMemo.v||makeRecords()):makeRecords()}
function makeRecords(){
  const out={};// name -> {testId: rec}
  const ri=rosterIndex();
  const put=(name,tid,v,src,path)=>{const n0=normName(name);if(!n0||!v||!v.a)return;const id=ident(n0);const ro=ri[id];const n=ro?ro.id+' '+ro.name:(/^\d{5}$/.test(id)?(id+' '+n0.replace(/\d{5}/,'').trim()).trim():n0);out[n]=out[n]||{};const prev=out[n][tid];if(!prev||(v.at||0)>=(prev.at||0))out[n][tid]={name:n,a:v.a,el:v.el||'',cls:ro?ro.cls:(v.cls||''),at:v.at||0,src,path}};
  for(const [id,d] of Object.entries(D().subs))for(const [tid,v] of Object.entries(d.answers||{}))put(d.name,tid,v,'student','subs/'+id);
  for(const [id,d] of Object.entries(D().manual))for(const [tid,v] of Object.entries(d.answers||{}))put(d.name,tid,v,v.src||'teacher','manual/'+id);
  return out;
}
function recordsFor(tid,c,every){if(c===undefined)c=S.cf;const all=allRecords();const hid=every||S.showHidden?null:new Set(hiddenClasses());return Object.values(all).map(m=>m[tid]).filter(r=>r&&(c?r.cls===c:!(hid&&hid.has(r.cls)))).sort((a,b)=>a.name.localeCompare(b.name,'ko'))}
function keyOf(tid){return (D().keys[tid]?.a||'').split('')}
function natOf(tid){return D().keys[tid]?.nat||null}
function ident(n){const m=String(n).match(/\d{5}/);return m?m[0]:normName(n)}
function rosterLists(){return D().roster?.main?.lists||{}}
function rosterIndex(){const o={};for(const [c,l] of Object.entries(rosterLists()))for(const p of l)o[p.id]={...p,cls:c};return o}
function buildStats(tid){const t=D().tests[tid];const key=keyOf(tid);const all=toStats(analyze(t,key,recordsFor(tid,'')));const byClass={};for(const c of classes()){const rs=recordsFor(tid,c);if(rs.length)byClass[c]=toStats(analyze(t,key,rs))}const k=D().keys[tid]||{};return {all,byClass,nat:k.nat||null,ex:k.ex||null,tags:k.tags||null,at:Date.now()}}
/* '숨긴 반 보기 (N)' 켜고 끄기. 숨긴 반이 없으면 아무것도 안 보인다. */
function hidToggle(k='small ghost'){const n=hiddenClasses().length;return n?`<button class="btn ${k}" data-act="hid-toggle" aria-pressed="${!!S.showHidden}">${S.showHidden?'숨긴 반 감추기':`숨긴 반 보기 (${n})`}</button>`:''}
function clsBar(){return `<div class="chips cf-bar" style="margin-bottom:14px;align-items:center" role="group" aria-label="반 선택"><span class="sub" style="align-self:center;margin-right:4px">반</span>${['',...classes()].map(c=>`<button class="chip${isHiddenCls(c)?' is-hidden':''}" aria-pressed="${S.cf===c}" data-act="cf" data-v="${esc(c)}">${c?esc(c):'전체'}${isHiddenCls(c)?' <span class="badge">숨김</span>':''}</button>`).join('')}${hidToggle()}</div>`}

/* ---------- Supabase 연결 ---------- */
const sb=window.supabase.createClient(window.GB_CONFIG.url,window.GB_CONFIG.key,{auth:{persistSession:true,autoRefreshToken:true},global:{fetch:fetchLimited}});
const chk=r=>{if(r.error)throw r.error;return r.data};
const clsId=n=>S.idx.classByName[n];
const nowIso=()=>new Date().toISOString();
/* 로그인이 풀렸으면(오래 켜 둠, 다른 기기에서 전체 로그아웃) 로그인 화면으로 보내고 까닭을 알린다. 읽은 자료와 쓰던 글(시험 편집, 한마디)은 지우지 않는다. */
/* act: 단추를 눌러 저장하려던 중이면, 그 일이 처리되지 않았음을 함께 알린다 */
const NOT_DONE='방금 누른 것은 처리되지 않았으니, 다시 로그인한 뒤 한 번 더 눌러 주세요.';
function lostLogin(act){
  if(!S.session&&act===true&&S.lgMsg&&!S.lgMsg.includes(NOT_DONE)){S.lgMsg=S.lgMsg.replace('다시 로그인해 주세요.',NOT_DONE);render();return}
  if(!S.session||S.demo)return;S.session=null;S.teacher=false;
  S.lgMsg='로그인이 풀렸습니다. '+(act===true?NOT_DONE:'다시 로그인해 주세요.')+(S.edit||Object.keys(FR.draft).some(fbDirty)?' 쓰던 내용은 이 창에 그대로 있습니다.':'');render();
}
sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT')setTimeout(()=>lostLogin(),0)});
/* 오류가 났을 때 로그인이 풀린 탓인지 본다. 인터넷이 끊긴 것뿐이면 false(로그인은 그대로 둔다). */
async function loginGone(act){
  if(!S.session||S.demo){if(!S.demo)lostLogin(act);return !S.session&&!S.demo}
  try{const {data,error}=await sb.auth.getSession();if(data?.session||error)return false;lostLogin(act);return true}catch(e){return false}
}
/* 반마다의 응시·공개 상태를 한 줄로(다른 기기에서 바뀌었는지 견주는 데 씀) */
const stageSig=rows=>rows.map(r=>[r.test_id,r.class_id,+!!r.is_open,+!!r.closed_once,+!!r.released,+!!r.key_released].join()).sort().join('|');
/* 전체 읽기가 겹칠 수 있다(비밀번호 초기화 뒤의 읽기 + 결과 공개). 나중에 시작한 읽기가 이미 화면에 들어갔으면, 늦게 끝난 옛 읽기는 버린다. */
let loadSeq=0,loadDone=0;
async function load(){
  const seq=++loadSeq;
  if(await loginGone())throw new Error('로그인이 풀렸습니다');// 풀린 채로 읽으면 빈 자료가 올 수 있다
  // Supabase는 한 번에 최대 1000줄만 돌려주므로(.limit을 더 크게 줘도 마찬가지) 1000줄씩 나눠 끝까지 읽는다.
  const ORD={classes:['id'],students:['id'],tests:['id'],test_keys:['test_id'],test_class:['test_id','class_id'],submissions:['id']};
  // students는 필요한 칸만 읽는다(code_hash 비밀번호 해시는 교사도 읽지 않음: 서버에서 그 칸의 읽기 권한을 막아도 그대로 동작).
  const COLS={students:'id,sid,name,class_id,must_change_pw,fail_count,locked_until,created_at'};
  const fetchAll=async t=>{const out=[];for(let from=0;;from+=1000){let q=sb.from(t).select(COLS[t]||'*');for(const c of ORD[t])q=q.order(c);const rows=chk(await q.range(from,from+999));out.push(...rows);if(rows.length<1000)return out}};
  const [cl,st,ts,tk,tc,sub]=await Promise.all(Object.keys(ORD).map(fetchAll));
  if(seq<loadDone)return;loadDone=seq;
  cl.sort((a,b)=>(a.created_at||'').localeCompare(b.created_at||'')||a.name.localeCompare(b.name,'ko'));
  const cById={};const idx={classByName:{},studentBySid:{},studentById:{}};
  for(const c of cl){cById[c.id]=c.name;idx.classByName[c.name]=c.id}
  const L={tests:{},keys:{},stats:{},subs:{},manual:{},config:{main:{classes:cl.map(c=>c.name),hidden:cl.filter(c=>c.hidden).map(c=>c.name),anon:cl.filter(c=>c.anonymized_at).map(c=>c.name)}},roster:{main:{lists:{}}}};
  for(const x of st){idx.studentBySid[x.sid]=x;idx.studentById[x.id]=x;const cn=cById[x.class_id];if(cn)(L.roster.main.lists[cn]=L.roster.main.lists[cn]||[]).push({id:x.sid,name:x.name,uid:x.id,must:x.must_change_pw!==false,locked:!!x.locked_until&&Date.parse(x.locked_until)>Date.now()})}
  for(const l of Object.values(L.roster.main.lists))l.sort((a,b)=>a.id.localeCompare(b.id));
  for(const t of ts)L.tests[t.id]={title:t.title,date:t.test_date||'',created:t.created_at||'',items:t.items||[],openFor:[],releasedFor:[],closedFor:[],key:''};
  for(const r of tc){const T=L.tests[r.test_id];const n=cById[r.class_id];if(!T||!n)continue;if(r.is_open)T.openFor.push(n);if(r.released){T.releasedFor.push(n);T.relAt=Math.max(T.relAt||0,Date.parse(r.released_at||0)||0)}if(r.closed_once)T.closedFor.push(n);
    if(r.stats){const X=L.stats[r.test_id]=L.stats[r.test_id]||{all:null,byClass:{},at:0};X.byClass[n]=r.stats;X.at=Math.max(X.at,Date.parse(r.released_at||0)||0)}}
  for(const k of tk)L.keys[k.test_id]={a:k.answers||'',nat:k.nat,ex:k.ex,tags:k.tags};
  for(const x of sub){const s0=idx.studentById[x.student_id];if(!s0)continue;const m=L.manual[s0.id]=L.manual[s0.id]||{name:s0.sid+' '+s0.name,answers:{}};m.answers[x.test_id]={a:x.answers,at:Date.parse(x.submitted_at)||0,cls:cById[s0.class_id]||'',src:x.src}}
  S.live=L;S.idx=idx;S.stSig=stageSig(tc);
  await frLoad(()=>seq===loadDone);// js/feedback.js: 한마디·다시 풀기·정답 공개 단계
  S.site=await loadSite(sb,'teacher');
}
/* 저장·내보내기 직전에 최신 자료를 다시 읽는다. 화면을 연 뒤에 낸 답안이 반 평균이나 파일에서 빠지지 않게. 못 읽으면 false(그 일을 멈춘다). */
let working=false;// 저장하거나 최신 자료를 읽는 중: 단추를 또 눌러도 같은 일을 두 번 하지 않는다
async function freshLoad(){
  if(S.demo)return true;if(working){toast(WAIT_MSG,true);return false}
  working=true;const done=waitNote();
  try{await load();return true}catch(e){console.error(e);if(!S.session){lostLogin(true);return false}toast('최신 답안을 읽지 못해 멈췄습니다. 인터넷 연결을 확인하고 다시 눌러 주세요');return false}
  finally{working=false;done()}
}
/* 결과 공개: 응시를 먼저 닫고 → 최신 답안을 읽고 → 그 답안으로 반 평균을 계산해 공개한다(닫는 순간까지 낸 학생이 모두 들어감). */
async function releaseClasses(tid,cs){
  const base=c=>({test_id:tid,class_id:clsId(c),is_open:false,closed_once:true});
  try{chk(await sb.from('test_class').upsert(cs.map(base),{onConflict:'test_id,class_id'}))}
  catch(e){// 닫기는 됐는데 답만 못 받았을 수 있다: 다시 읽어 화면을 맞춘다
    console.error(e);const was=cs.some(c=>isOpen(D().tests[tid],c));let shut=false;try{await load();shut=was&&cs.every(c=>!isOpen(D().tests[tid],c));render()}catch(x){console.error(x)}
    if(shut)throw new Error('응시는 닫혔지만 결과는 아직 공개되지 않았습니다. 결과 공개를 다시 눌러 주세요');throw e;
  }
  let sent=false;
  try{
  await load();const t=D().tests[tid],key=keyOf(tid),now=nowIso();sent=true;
  chk(await sb.from('test_class').upsert(cs.map(c=>({...base(c),released:true,released_at:now,stats:toStats(analyze(t,key,recordsFor(tid,c,true)))})),{onConflict:'test_id,class_id'}));
  }catch(e){
    console.error(e);
    // 공개를 보냈는데 답만 못 받았을 수 있다: 다시 읽어서 실제로 공개됐으면 성공으로 본다
    let read=false;if(sent)try{await load();read=true;if(cs.every(c=>isRel(D().tests[tid],c)))return}catch(x){console.error(x)}
    // 응시만 닫히고 공개는 못 한 상태: 화면도 그렇게 맞추고, 무엇을 하면 되는지 알린다
    for(const c of cs){const t=D().tests[tid];if(!t)break;t.openFor=t.openFor.filter(x=>x!==c);if(!t.closedFor.includes(c))t.closedFor.push(c)}render();
    if(sent&&!read)throw new Error('응시는 닫혔습니다. 결과가 공개되었는지는 확인하지 못했습니다. 새로고침한 뒤 공개되어 있지 않으면 결과 공개를 다시 눌러 주세요');
    throw new Error('응시는 닫혔지만 결과는 아직 공개되지 않았습니다. 인터넷 연결을 확인하고 결과 공개를 다시 눌러 주세요');
  }
}
/* 서버는 처리했는데 응답만 끊겼는지: 인터넷 오류거나 서버가 바쁠 때만 다시 읽어, done()이 실제로 그렇게 됐다고 하면 true */
async function lostOk(e,done){
  if(!done||(errKo(e)!==errKo('failed to fetch')&&!serverBusy(e)))return false;
  try{await load();return !!done()}catch(x){console.error(x);return false}
}
/* done1: 바라던 상태가 됐는지 보는 함수(응답이 끊겼을 때, 그리고 저장 뒤에 확인한다). sure: 통째로 넣는 저장이라 오류가 없으면 된 것(뒤에 다시 견주지 않음) */
async function api(fn,okMsg,done1,sure){
  if(S.demo){toast('예시 데이터에서는 저장되지 않습니다');return false}
  if(working){toast(WAIT_MSG,true);return false}
  working=true;const done=waitNote();
  try{
    if(await loginGone(true))return false;// 풀린 채로 고치면 오류 없이 아무것도 안 바뀔 수 있다
    try{await fn()}
    catch(e){console.error(e);if(await loginGone(true))return false;if(await lostOk(e,done1)){render();if(okMsg)toast(okMsg);return true}toast('저장하지 못했습니다: '+errKo(e));return false}
    return await afterSave(okMsg,sure?null:done1);
  }finally{working=false;done()}
}
/* 저장이 끝난 뒤 화면을 새로 읽는다. 여기서 끊긴 것은 저장 실패가 아니므로 '저장하지 못했다'고 하지 않는다(다시 누르면 두 번 저장될 수 있다). */
/* 오류가 없어도 바뀐 것이 없을 수 있다(다른 화면에서 시험·반을 먼저 지웠거나 공개를 취소했을 때). 바라던 상태(done1)가 아니면 됐다고 하지 않는다. */
async function afterSave(okMsg,done1,keep){// keep: 옆 칸에 적어 둔 글과 상관없는 일이라 그 글을 남긴다
  try{await load();let ok=true;if(done1)try{ok=!!done1()}catch(x){ok=false}
    keep?renderKeep():render();if(!ok)toast('바꾸지 못했습니다. 다른 화면에서 먼저 지웠거나 바꾼 것 같습니다. 지금 화면이 최신 상태이니 확인하고 다시 해 주세요');else if(okMsg)toast(okMsg);return ok}
  catch(e){console.error(e);if(await loginGone())return true;render();toast('저장은 되었습니다. 다만 인터넷이 끊겨 화면이 예전 상태일 수 있으니, 잠시 뒤 새로고침해 주세요');return true}
}
async function resetPw(uid){
  if(S.demo){toast('예시 데이터에서는 바꾸지 않습니다');return}
  if(await loginGone(true))return;
  const st=S.idx.studentById[uid];const done=waitNote();
  try{
  const r=await sb.rpc('teacher_reset_password',{p_student:uid});
  if(r.error||!r.data?.ok){toast('초기화하지 못했습니다: '+(r.error?errKo(r.error):'명단에서 학생을 찾지 못했습니다'));return}
  await afterSave((st?st.sid+' '+st.name:'학생')+'의 비밀번호를 학번으로 되돌렸습니다',null,true);
  }finally{done()}
}
/* 무료 요금제는 일주일쯤 쓰임이 적으면 서버(Supabase 프로젝트)가 쉬는 상태가 된다. 다시 켜는 일은 교사만 할 수 있어 교사 화면에만 알린다. */
const SLEEP_MSG='다른 사이트는 잘 열리는데 여기만 계속 안 되면, 한동안 쓰지 않아 서버가 쉬고 있을 수 있습니다. supabase.com에 로그인해 이 프로젝트를 열고 Resume project를 눌러 주세요. 자료는 그대로 있습니다.';
function viewLogin(){return `<div class="card" style="max-width:420px;margin:32px auto"><h2>교사 로그인</h2><form id="loginForm" class="stack" style="margin-top:14px"><label class="f">아이디 또는 이메일<input type="text" id="lgEmail" autocomplete="username" autocapitalize="off" spellcheck="false" required></label><label class="f">비밀번호<input type="password" id="lgPw" autocomplete="current-password" required></label><button class="btn primary" type="submit">로그인</button><p class="sub" id="lgMsg" role="status">${esc(S.lgMsg||'')}</p></form><div class="row" style="margin-top:6px"><a class="btn ghost small" href="./">학생 화면으로</a></div></div>`}
/* ---------- 렌더 스케줄 (입력 중에는 다시 그리지 않음) ---------- */
let dirty=false;
/* 찾기 칸·체크 칸·다 고른 고르기 칸은 커서만 남아 있고 FIELD_MS 동안 건드리지 않으면 쓰는 중으로 보지 않는다
   (커서를 둔 채 화면을 보고만 있으면 제출 수가 옛것에 멈춰 있던 것). 글을 쓰는 칸은 언제나 기다린다. render()가 커서 자리를 되돌린다. */
const FIELD_MS=5000;let fieldAt=0,selOpen=false;
for(const k of ['keydown','input','pointerdown'])document.addEventListener(k,e=>{fieldAt=Date.now();if(k!=='input')selOpen=e.target.tagName==='SELECT'&&!/^(Escape|Tab)$/.test(e.key)},true);// Esc로 닫으면 펼친 것이 아니다
document.addEventListener('change',()=>{selOpen=false},true);
function busy(){const a=document.activeElement;if(!a||!$('#app').contains(a))return false;const quiet=Date.now()-fieldAt>=FIELD_MS;
  if(a.tagName==='SELECT'){if(!quiet)return true;try{return a.matches(':open')}catch(_){return selOpen&&Date.now()-fieldAt<60000}}/* 펼쳤는지 물어볼 수 없는 옛 브라우저는 1분까지만 기다린다 */if(a.tagName==='INPUT')return a.type!=='button'&&!(/^(search|checkbox|radio)$/.test(a.type)&&quiet);return a.tagName==='TEXTAREA'}
setInterval(()=>{if(dirty&&!busy()){dirty=false;renderKeep()}},2000);
function schedule(){if(busy()){dirty=true;return}renderKeep()}
/* 저절로 다시 그릴 때: 교사가 보던 자리(해설 화면을 내린 위치, 옆으로 민 표, 펼쳐 둔 해설)를 그대로 되살린다 */
function keepKeys(){
  const seen={};const key=s=>{seen[s]=(seen[s]||0)+1;return s+'#'+seen[s]};const app=$('#app');
  return {tb:[...app.querySelectorAll('.tbl-wrap')].map(e=>[key('t'+(e.querySelector('thead')?.textContent||'').replace(/ ↓/g,'')),e]),
    dt:[...app.querySelectorAll('details')].map(e=>[key('d'+(e.querySelector('summary')?.textContent||'').replace(/\d+/g,'')+(e.classList.contains('ex')?e.textContent.slice(0,120):'')),e])};
}
function renderKeep(...not){
  const pj=document.querySelector('.proj'),py=pj?pj.scrollTop:0,y=scrollY,K=keepKeys(),sm=K.dt.find(([,e])=>e.querySelector('summary')===document.activeElement)?.[0];
  const tb=new Map(K.tb.filter(([,e])=>e.scrollLeft).map(([k,e])=>[k,e.scrollLeft])),dt=new Map(K.dt.map(([k,e])=>[k,e.open]));
  // 적어 두고 아직 누르지 않은 글(학생 추가의 학번·이름, 새 반 이름, 화면 제목)은 저절로 다시 그릴 때 지워지지 않게 옮긴다. 서버 값이 바뀐 칸은 새 값을 따른다
  // not: 방금 쓰인 칸(정답 채우기를 누른 뒤의 정답 칸처럼 비워져야 하는 칸)의 id 앞부분
  const T='#app input[id],#app textarea[id],#app select[id]',ed=el=>/^(textarea|text|search|number|select-one|)$/.test(el.type),df=e=>e.tagName==='SELECT'?([...e.options].find(o=>o.defaultSelected)||e.options[0]||{}).value:e.defaultValue;
  const ty=[...document.querySelectorAll(T)].filter(e=>ed(e)&&e.value!==df(e)&&!not.some(x=>e.id.startsWith(x))).map(e=>[e.id,df(e),e.value]);
  render();
  for(const [id,d,v] of ty){const e=document.getElementById(id);if(e&&ed(e)&&df(e)===d&&e.value===d)e.value=v}
  const N=keepKeys();for(const [k,e] of N.dt)if(dt.has(k)&&e.open!==dt.get(k))e.open=dt.get(k);
  if(sm&&document.activeElement===document.body)N.dt.find(([k])=>k===sm)?.[1].querySelector('summary')?.focus({preventScroll:true});
  for(const [k,e] of N.tb)if(tb.has(k))e.scrollLeft=tb.get(k);
  const p2=document.querySelector('.proj');if(p2&&py)p2.scrollTop=py;
  if(scrollY!==y)scrollTo({top:y,behavior:'instant'});
}
document.addEventListener('focusout',()=>setTimeout(()=>{if(dirty&&!busy()){dirty=false;renderKeep()}},250));// 단추를 누르는 도중에 다시 그리면 눌림이 사라지므로 조금 기다린다

/* ---------- 다른 기기에서 바꾼 응시·공개 상태 따라가기 ----------
   교실 컴퓨터와 휴대폰을 함께 켜 두었을 때 한쪽에서 열고 닫고 공개한 것이 다른 쪽에도 보이게, 15초마다(그리고 화면을 다시 볼 때)
   상태 칸만 읽고 달라졌을 때만 전체를 새로 읽는다. 저장 중이거나 확인 상자·편집·붙여넣은 글이 있으면 다음 차례로 미룬다. */
const STAGE_MS=15000;let stageBusy=false;
function stageOk(){
  if(!S.session||!S.teacher||S.demo||!S.ready||working||stageBusy||document.visibilityState!=='visible')return false;
  if(!['class','live','manage'].includes(S.tab)||S.edit||S.reg||S.confirm||S.bulk||document.querySelector('dialog[open],[aria-modal="true"]:not(.proj)'))return false;
  const im=$('#impText');return !(im&&im.value.trim());
}
async function stageSync(){
  if(!stageOk())return;stageBusy=true;
  try{
    const rows=[];for(let from=0;;from+=1000){const r=await sb.from('test_class').select('test_id,class_id,is_open,closed_once,released,key_released').order('test_id').order('class_id').range(from,from+999);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<1000)break}
    stageBusy=false;if(stageSig(rows)===S.stSig||!stageOk())return;
    working=true;try{await load()}finally{working=false}
    schedule();
  }catch(e){console.error(e)}finally{stageBusy=false}
}
setInterval(stageSync,STAGE_MS);
document.addEventListener('visibilitychange',stageSync);

/* ---------- 상단 탭 ---------- */
const TABS=[['class','반 분석'],['live','실시간 현황'],['student','학생 리포트'],['trend','누적 추이'],['manage','시험 관리'],['classes','반 관리'],['data','내보내기·정리']];
function renderTabs(){
  const nav=$('#tabs');
  if(!(S.session&&S.teacher)&&!S.demo){nav.innerHTML='';return}
  nav.innerHTML=`<div class="tabs-main" role="tablist">${TABS.map(([k,l])=>`<button class="tab" role="tab" aria-selected="${S.tab===k}" data-act="tab" data-v="${k}">${l}</button>`).join('')}</div>`+(S.session?`<div class="tabs-util"><button class="tab util" data-act="qr">학생 접속 QR</button><button class="tab util" data-act="reload">새로고침</button><button class="tab util" data-act="logout">로그아웃</button></div>`:'');
  // 좁은 화면(탭 줄을 옆으로 넘김): 고른 탭이 줄 안에 보이게만 맞춘다(페이지는 움직이지 않음)
  const sel=nav.querySelector('[aria-selected="true"]');if(sel&&nav.scrollWidth>nav.clientWidth){const n=nav.getBoundingClientRect(),r=sel.getBoundingClientRect();if(r.left<n.left+16)nav.scrollLeft-=n.left+16-r.left;else if(r.right>n.right-28)nav.scrollLeft+=r.right-(n.right-28)}
}

/* ---------- 메인 렌더 ---------- */
/* 다시 그린 뒤, 보는 화면(탭·시험·반·학생)이 바뀌었을 때만 들어오는 움직임(js/motion.js). 10·15초마다 다시 읽을 때는 움직이지 않는다. */
const VG=viewGuard();
/* 화면을 바꿔 그린다. 편집·일괄 등록·해설 화면에 들어가면 맨 위부터 보이고, 나오면 보던 자리로 돌아온다. 누른 단추의 키보드 초점도 잇는다. */
const SUB={k:'',tab:'',y:0};
/* 한글을 조합하는 중(글자에 밑줄이 있을 때)에 칸을 새로 그리면 글자가 겹쳐 적힌다: 조합이 끝난 뒤로 미룬다. 로그아웃된 때는 미루지 않는다. */
let composing=null,renderLater=false;
/* 누른 단추가 다음 단계의 단추로 바뀌면(응시 열기 → 닫기, 결과 공개 → 정답·해설 공개) 초점을 그 단추로 잇는다. 키보드로 쓸 때 화면 맨 앞으로 돌아가지 않게 */
let lastBtn=null;document.addEventListener('focusin',e=>{lastBtn=e.target.closest?.('button[data-act]')||null});// 누른 단추를 잠그면(disabled) 브라우저가 초점을 거둔다
const NEXT_BTN=[['open','close','open-ask'],['fr-release','fr-key']];
document.addEventListener('compositionstart',e=>{composing=e.target});
document.addEventListener('compositionend',()=>{composing=null;if(renderLater)setTimeout(()=>{if(renderLater)render()},0)});
function render(){
  if(composing&&S.session&&composing.isConnected&&document.activeElement===composing&&$('#app').contains(composing)){renderLater=true;return}
  renderLater=false;
  const y=scrollY,ae=document.activeElement,af=ae===document.body&&lastBtn&&lastBtn.disabled?lastBtn:ae,fa=af&&af.tagName==='BUTTON'&&($('#app').contains(af)||$('#tabs').contains(af))&&af.dataset.act?[af.dataset.act,af.dataset.v||'']:null;
  const ty=af&&(af.tagName==='TEXTAREA'||(af.tagName==='INPUT'&&/^(text|search|checkbox|)$/.test(af.type))||af.tagName==='SELECT')&&$('#app').contains(af)&&(af.id||af.dataset.fbk),fi=ty?{id:af.id,k:af.dataset.fbk,tag:af.tagName,s:af.selectionStart,e:af.selectionEnd}:null;
  recMemo={};try{renderView()}finally{recMemo=null}enterView($('#app'),VG.next(teacherViewKey(S)));
  // 글을 적던 칸이면 같은 칸의 같은 자리로 초점을 되돌린다(저장이 끝나 다시 그려도 이어서 적을 수 있게)
  if(fi&&!$('#app').contains(document.activeElement)){const n=fi.k?[...document.querySelectorAll('.fb-text')].find(x=>x.dataset.fbk===fi.k):document.getElementById(fi.id);if(n&&n.tagName===fi.tag&&!n.disabled){n.focus({preventScroll:true});try{if(fi.s!=null)n.setSelectionRange(fi.s,fi.e)}catch(_){}}}
  if(fa&&!$('#app').contains(document.activeElement)){const at=a=>[...document.querySelectorAll('#app button[data-act],#tabs button[data-act]')].find(x=>x.dataset.act===a&&(x.dataset.v||'')===fa[1]&&!x.disabled);
    const b=(fa[0]==='open-ask'&&document.querySelector('#app .confirm [data-act=cancel-confirm]'))||at(fa[0])||(NEXT_BTN.find(l=>l.includes(fa[0]))||[]).map(at).find(Boolean);if(b)b.focus({preventScroll:true})}
  // 해설 화면: PageDown·화살표(무선 프리젠터의 넘김 단추)로 내려가게 초점을 둔다
  const pj=document.querySelector('.proj');if(pj&&(!document.activeElement||document.activeElement===document.body))pj.focus({preventScroll:true});
  const k=S.edit?'edit':S.reg?'reg':S.tab==='live'&&S.lv?.proj?'proj':'',old=SUB.k;if(k===old)return;
  SUB.k=k;if(!old){SUB.y=y;SUB.tab=S.tab}
  if(k)scrollTo({top:0,behavior:'instant'});else if(S.tab===SUB.tab)scrollTo({top:SUB.y,behavior:'instant'});
}
/* 모든 반을 숨겼을 때(과정이 끝난 뒤): 답안이 0개로 보여 기록이 사라진 것처럼 읽히지 않게 먼저 알린다 */
const allHidden=()=>allClasses().length>0&&!classes().length&&testList().length>0;
const ALL_HID='시험·답안·결과 기록은 <b>그대로 남아 있습니다</b>. 숨긴 반의 기록이라 지금 보이지 않을 뿐입니다.';
function viewAllHidden(){return `<div class="card empty" id="allHid"><h2>모든 반을 숨겨 두었습니다</h2><p>${ALL_HID} 아래 단추를 누르면 다시 볼 수 있습니다. 새 과정을 시작하려면 반 관리에서 새 반을 만드세요.</p><div class="row" style="justify-content:center">${hidToggle('primary')}<button class="btn" data-act="tab" data-v="classes">반 관리로</button></div></div>`}
function renderView(){
  renderTabs();
  const app=$('#app');
  if(!S.ready){app.innerHTML=`<div class="card empty loading"><h2>불러오는 중</h2><p>${S.slow?'저장소에 아직 연결되지 않았습니다. 네트워크 상태를 확인해 주세요.':'시험과 답안 기록을 불러오고 있습니다.'}</p></div>`;return}
  let html='';
  if(S.demo)html+=`<div class="demo-band" role="note"><span>예시 데이터를 보는 중입니다. 가상의 학생 26명이며 실제 기록이 아니고, 여기서 바꾼 내용은 저장되지 않습니다.</span><button class="btn small" data-act="demo-off">예시 끄기</button></div>`;
  if(!S.session&&!S.demo){app.innerHTML=viewLogin();return}
  if(!S.teacher&&!S.demo&&!S.loadErr){app.innerHTML=`<div class="card empty"><h2>교사로 등록되지 않은 계정입니다</h2><p>Supabase SQL Editor에서 교사 등록 줄(insert into public.teachers …)을 이 계정의 이메일로 실행했는지 확인해 주세요.</p><button class="btn" data-act="logout">로그아웃</button></div>`;return}
  if(S.loadErr&&!S.demo){app.innerHTML=`<div class="card empty" role="alert"><h2>자료를 불러오지 못했습니다</h2><p>시험과 답안이 사라진 것이 아니라 서버에 연결하지 못한 상태입니다. 인터넷 연결을 확인하고 다시 눌러 주세요.</p><p class="sub">${SLEEP_MSG}</p><div class="row" style="justify-content:center"><button class="btn primary" data-act="reload">다시 불러오기</button></div></div>`;return}
  {if(S.cf&&!classes().includes(S.cf))S.cf='';html+=((!['manage','classes','data'].includes(S.tab)&&allClasses().length)||(S.tab==='manage'&&!S.edit&&!S.reg&&classes().length>1)?(allHidden()?'':clsBar()):'')+(S.tab==='manage'&&!S.edit&&!S.reg&&allHidden()?`<p class="note" id="allHid"><b>모든 반을 숨겨 두었습니다.</b> ${ALL_HID} 그래서 아래 표에도 '준비 중'과 답안 0개로 나옵니다. ${hidToggle('small')}</p>`:'')+(['class','live','student','trend'].includes(S.tab)&&allHidden()?viewAllHidden:{class:viewClass,live:viewLive,student:viewStudentReport,trend:viewTrend,manage:viewManage,classes:viewClasses,data:viewData}[S.tab]||viewClass)()}
  app.innerHTML=html;
  afterRender();
}
/* 시험 칩(반 분석·학생 리포트·실시간 현황이 모두 이것을 쓴다): 칩에는 'N차시'와 상태만, 전체 제목은 마우스를 올리거나 길게 누르면(data-tip)
   보이고 고른 시험의 전체 제목은 아래 카드 제목에 나온다. 칩은 같은 크기의 격자로 놓고, 2줄을 넘으면 그 안에서 위아래로 넘긴다(afterRender가 고른 칩이 보이게 맞춤). */
function tpChip(t,sel,act){const [c,l]=statusOf(t);return `<button class="chip tp-chip" aria-pressed="${t.id===sel}" data-act="${act}" data-v="${t.id}" data-tip="${esc(t.title)}" aria-label="${esc(t.title+' · '+l)}"><span class="tp-lb">${esc(chipLabel(t.title))}</span><span class="pill ${c}">${esc(l)}</span></button>`}
function tpGrid(list,sel,act,label){return `<div class="tp-grid" role="group" aria-label="${esc(label)}">${list.map(t=>tpChip(t,sel,act)).join('')}</div><p class="tp-hint sub">위아래로 넘기면 시험이 더 있습니다</p>`}
/* 시험 칩: 고른 반에서 열었거나 공개했거나 답안이 있는 시험만 보이고, 나머지는 '준비 중인 시험 N개'로 접는다(같은 칩 모양). */
function testChips(sel,act='sel-test',filter=null){
  const ts=testList().filter(filter||(()=>true));
  const {main,more}=splitTestChips(ts,scopeClasses(),t=>recordsFor(t.id).length>0);
  const inMore=more.some(t=>t.id===sel);
  return `<div class="test-picker">${main.length?tpGrid(main,sel,act,'시험 회차'):`<p class="sub">${S.cf||classes().length===1?'이 반에서 ':''}응시를 연 시험이 아직 없습니다.</p>`}${more.length?`<details class="lv-more tp-more" ${inMore||!main.length?'open':''}><summary>준비 중인 시험 ${more.length}개</summary>${tpGrid(more,sel,act,'준비 중인 시험')}</details>`:''}</div>`;
}
function ensureSel(){const ts=testList();if(!ts.length){S.selTest=null;return null}if(!S.selTest||!D().tests[S.selTest])S.selTest=defaultTestId();return {id:S.selTest,...D().tests[S.selTest]}}
function noTests(){return `<div class="card empty"><h2>아직 만든 시험이 없습니다</h2><p>시험 관리에서 회차를 만들고 정답을 입력하면, 학생이 답안을 내는 즉시 이곳에 문항별 정답률과 선지 분포가 나타납니다.</p><div class="row" style="justify-content:center"><button class="btn primary" data-act="tab" data-v="manage">시험 만들기</button>${S.demo?'':'<button class="btn" data-act="demo-on">예시 데이터로 둘러보기</button>'}</div></div>`}

/* ----- 반 분석 ----- */
function viewClass(){
  const t=ensureSel();if(!t)return noTests();
  const key=keyOf(t.id);const nat=natOf(t.id);const recs=recordsFor(t.id);
  let h=`<div class="stack">${testChips(t.id)}`;
  const keyMissing=t.items.some((_,i)=>!key[i]||key[i]==='0');
  if(!recs.length){const op=scopeClasses().some(c=>isOpen(t,c));return h+`<div class="card"><h2>${esc(t.title)}</h2>${op?frStagePanel(t,keyMissing):''}<div class="empty" style="padding:20px 8px 8px"><h3>제출된 답안이 없습니다</h3><p>${op?'학생들이 이 페이지 링크로 들어와 답안을 내면 여기에 바로 집계됩니다.':'시험 관리에서 이 회차의 응시를 열거나, 종이 답안을 직접 입력해 주세요.'}</p><button class="btn" data-act="tab" data-v="manage">시험 관리로</button></div></div></div>`}
  const an=analyze(t,key,recs);
  const it=an.items.filter(x=>x.n);
  const SS=subStatus(t);const ri=rosterIndex();const extra=recs.filter(r=>!ri[ident(r.name)]);
  // 정답이 빈 문항은 모두 오답으로 계산되므로 '다룰 문항'에 올리지 않는다(위의 안내가 정답을 넣으라고 한다)
  const focus=it.filter(x=>key[x.i]&&key[x.i]!=='0').map(x=>{const why=[];const nr=nat?.[x.i]?.r;
      if(x.rate<.5)why.push(['bad',`정답률 ${pct(x.rate)}`]);
      if(x.lure.share>=.3)why.push(['warn',`${CIR[x.lure.opt]} 오답 ${pct(x.lure.share)}`]);
      if(nr!=null&&x.rate-nr<=-.15)why.push(['bad',`전국보다 ${rnd((nr-x.rate)*100)}%p 낮음`]);
      if(x.disc!=null&&x.disc<0)why.push(['warn','상위권이 더 틀림 · 정답 확인']);
      const sig=why.length;if(sig&&x.dist[0]>=.2)why.push(['ink2',`비움 ${pct(x.dist[0])}`]);// 어려워서가 아니라 시간이 모자라 못 푼 것일 수 있음을 함께 보인다
      return {...x,why,sig,nr}}).filter(x=>x.why.length).sort((a,b)=>b.sig-a.sig||a.rate-b.rate);const focusMore=Math.max(0,focus.length-8);focus.length=Math.min(8,focus.length);
  h+=`<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><h2>${esc(t.title)}</h2><p class="sub">${[t.date?esc(t.date):'',`문항 ${t.items.length}개`,hasElectives(t)?'선택과목 분리':''].filter(Boolean).join(' · ')}</p></div>
    </div>
    <div class="tiles" style="margin-top:12px">
      <div class="tile"><div class="k">응시 인원</div><div class="v">${an.n}<small> 명</small></div></div>
      <div class="tile"><div class="k">평균 (100점 환산)</div><div class="v">${rnd(an.avgPct*100)}<small> 점</small></div></div>
      <div class="tile"><div class="k">중앙값 (가운데 학생)</div><div class="v">${rnd(an.medPct*100)}<small> 점</small></div></div>
      <div class="tile"><div class="k">최고 · 최저 (원점수)</div><div class="v">${an.hi}<small> · ${an.lo}</small></div></div>
    </div>${frStagePanel(t,keyMissing)}
    ${classes().length&&(t.releasedFor||[]).length&&effClasses().some(c=>!isRel(t,c))?`<p class="note" style="margin-top:12px"><b>일부 반에만 공개되어 있습니다.</b> 공개하지 않은 반에는 정답·해설이 보이지 않습니다. 다만 공개한 반 학생이 친구에게 알려 줄 수는 있으니, 같은 시험지를 쓰는 반이 모두 푼 뒤에 공개하는 편이 좋습니다.</p>`:''}
    ${keyMissing?`<p class="note" style="margin-top:12px"><b>정답이 비어 있는 문항이 있습니다.</b> 시험 관리에서 정답을 모두 입력해야 정답률이 맞게 계산됩니다.</p>`:''}
</div>`;
  const whoL=L=>L.map(p=>esc(sidName(p))+(S.cf?'':' ('+esc(p.cls)+')')).join(', ');
  if(SS.m||extra.length)h+=`<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">제출 현황 ${SS.n}/${SS.m}명</h3>${SS.m&&SS.n===SS.m?'<span class="pill rel">명단 전원 제출</span>':''}</div>${SS.miss.length?`<p class="sub" style="margin-top:6px">아직 답안이 없는 학생: ${whoL(SS.miss)}</p>`:''}${SS.late.length?`<p class="sub" style="margin-top:6px">공개 전에 못 냄(결과를 공개해서 더 낼 수 없음, 종이 답안으로만 넣을 수 있음): ${whoL(SS.late)}</p>`:''}${extra.length?`<p class="sub" style="margin-top:6px;color:var(--warn)">명단에 없는 학번·이름으로 낸 답안: ${extra.map(r=>esc(r.name)).join(', ')} · 학번 오타인지 확인하세요.</p>`:''}</div>`;
  h+=`<div class="grid2"><div class="card"><h3>수업에서 다룰 문항</h3><p class="sub" style="margin-bottom:8px">정답률 50% 미만, 한 오답에 30% 이상 몰림, 전국보다 15%p 이상 낮음, 상위권이 오히려 더 틀린 문항${focus.some(x=>x.sig&&x.dist[0]>=.2)?". '비움'이 많은 문항은 어려웠다기보다 시간이 모자랐을 수 있습니다":''}</p>
    ${focus.length?`<div class="focus-list">${focus.map(x=>`<div class="focus-item"><div class="qno">${esc(x.no)}</div><div style="min-width:0"><div>${esc(x.area)} · ${esc(x.type||'유형 미지정')}</div><div class="why">${x.why.map(([c,l])=>`<span class="pill" style="color:var(--${c})">${esc(l)}</span>`).join('')}</div>${exBlock(D().keys[t.id]?.ex?.[x.i])}</div><div class="num" style="text-align:right">${grp()} 정답률 <b class="rate lo">${pct(x.rate)}</b>${x.nr!=null?`<br><span class="muted">전국 ${pct(x.nr)}</span>`:''}</div></div>`).join('')}</div>${focusMore?`<p class="sub" style="margin-top:8px">급한 순서로 8문항만 보입니다. ${focusMore}문항이 더 있으니 아래 문항별 분석을 함께 보세요.</p>`:''}`:'<p class="muted">특별히 짚을 문항이 없습니다.</p>'}
    </div><div class="stack"><div class="card"><h3>영역별 정답률</h3>${barRows(Object.entries(an.area).map(([k,v])=>({label:k,v})))}</div>
    <div class="card"><h3>유형별 정답률</h3>${barRows(Object.entries(an.type).sort((a,b)=>a[1]-b[1]).map(([k,v])=>({label:k,v})))}</div></div></div>`;
  const setNames=[...new Set(t.items.map(x=>x.set).filter(Boolean))];
  if(setNames.length){const srows=setNames.map(nm=>{const idx=t.items.map((x,i)=>x.set===nm?i:-1).filter(i=>i>=0);let col=0,sumc=0,cnt=0;for(const g of an.graded){const my=idx.filter(i=>g.res[i]!==undefined);if(!my.length)continue;cnt++;const w=my.filter(i=>!g.res[i]).length;sumc+=(my.length-w)/my.length;const b=my.filter(i=>!/[1-5]/.test(g.a[i]||'')).length;if(setState(w,b,my.length)==='collapse')col++}return {nm,nos:idx.map(i=>t.items[i].no),rate:cnt?sumc/cnt:null,col:cnt?col/cnt:null}});
    h+=`<div class="card"><h3>지문 세트별</h3><p class="sub" style="margin-bottom:8px">'절반 이상 놓친 학생'은 그 세트 문항의 절반 이상(2개 이상)을 틀린 학생입니다(대부분 비워서 틀린 학생은 뺍니다). 이 비율이 높으면 선지 해설보다 지문의 전체 흐름을 먼저 설명하는 편이 좋습니다.</p><div class="tbl-wrap"><table class="lead1 set-tbl set-cls"><thead><tr><th>지문 세트</th><th>문항</th><th class="n">평균 정답률</th><th class="n">절반 이상 놓친 학생</th></tr></thead><tbody>${srows.map(x=>`<tr><td>${esc(x.nm)}</td><td class="mono nowrap">${esc(noRange(x.nos))}</td><td class="n">${pct(x.rate)}</td><td class="n ${x.col>=.3?'rate lo':''}">${pct(x.col)}</td></tr>`).join('')}</tbody></table></div></div>`}
  const ktags=D().keys[t.id]?.tags;if(ktags){const cp=[];for(const g of recs)cp.push(...tagPicks(t,key,ktags,g,t.id));if(cp.length){const c=tagCount(cp);h+=`<div class="card"><h3>반이 고른 오답의 유형</h3><p class="sub" style="margin-bottom:8px">이번 회차에서 학생들이 고른 오답 ${cp.length}개를 꼬리표별로 모았습니다.</p>${barRows(Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({label:k,v:v/cp.length})))}</div>`}}
  h+=frClassCards(t,recs,key);// js/feedback.js: 설명할 문항, 학생별 한마디·다시 풀기
  const rows=[...it];
  const sorters={no:(a,b)=>a.i-b.i,rate:(a,b)=>a.rate-b.rate,gap:(a,b)=>((a.rate-(nat?.[a.i]?.r??a.rate))-(b.rate-(nat?.[b.i]?.r??b.rate))),disc:(a,b)=>(a.disc??9)-(b.disc??9)};
  rows.sort(sorters[S.sortBy]||sorters.no);
  const sb=(k,l)=>`<button class="no-print" data-act="sort" data-v="${k}" aria-pressed="${S.sortBy===k}">${l}${S.sortBy===k?' ↓':''}</button><span class="print-only" aria-hidden="true">${l}</span>`;// 단추는 다음 쪽에서 되풀이되는 제목 줄에 찍히지 않아 인쇄용 글자를 따로 둔다
  h+=`<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">문항별 분석</h3><div class="legend"><span><i style="background:var(--s1)"></i>정답 선지</span><span><i style="background:var(--s2)"></i>매력적 오답(20% 이상)</span><span><i style="background:var(--line2)"></i>그 밖의 선지</span>${it.some(x=>x.dist[0])?'<span><i class="blank"></i>비움</span>':''}</div></div>
   <div class="tbl-wrap" style="margin-top:10px"><table class="pin1"><thead><tr><th>${sb('no','번호')}</th><th>영역 · 유형</th><th>정답</th><th class="n">${sb('rate',grp()+' 정답률')}</th>${nat?`<th class="n">전국</th><th class="n">${sb('gap','차이')}</th>`:''}<th>${grp()==='반'?'우리 반':'전체'} 선지 분포 (%)</th>${nat?'<th>전국 선지 (%)</th>':''}<th class="n">${sb('disc','변별도')}</th></tr></thead><tbody>
   ${rows.map(x=>{const nr=nat?.[x.i]?.r;const nd=nat?.[x.i]?.d;return `<tr><td class="mono"><b>${esc(x.no)}</b></td><td>${esc(x.area)}<br><span class="muted">${esc(x.type||'')}</span></td><td class="mono">${CIR[+x.ans]||'?'}</td><td class="n"><span class="rate ${x.rate<.5?'lo':x.rate>=.8?'hi':''}">${pct(x.rate)}</span><br><span class="muted">${x.c}/${x.n}</span></td>${nat?`<td class="n">${pct(nr)}</td><td class="n ${nr!=null&&x.rate-nr<=-.15?'rate lo':''}">${nr!=null?pp(x.rate-nr):'–'}</td>`:''}<td>${distBar(x)}</td>${nat?`<td class="distlab">${nd?nd.map((v,o)=>`${CIR[o+1]}${v==null?'–':rnd(v*100)}`).join(' '):'–'}</td>`:''}<td class="n" data-tip="${an.n<DISC_MIN_N?`응시 인원이 적어 참고하기 어렵습니다(${DISC_MIN_N}명 이상일 때 계산)`:'상위 27% 정답률 − 하위 27% 정답률. 0.2 미만이면 변별이 약하고, 음수면 정답·문항 오류를 확인해 보세요.'}">${x.disc==null?'–':x.disc.toFixed(2)}</td></tr>`}).join('')}
   </tbody></table></div><p class="sub" style="margin-top:6px">${nat?`<b>전국</b>은 전국 정답률, <b>차이</b>는 ${grp()} 정답률에서 전국 정답률을 뺀 값입니다. 붉은 글씨는 전국보다 15%p 이상 낮은 문항입니다. `:''}<b>변별도</b>는 점수가 높은 학생과 낮은 학생의 정답률 차이입니다. 1에 가까우면 잘하는 학생만 맞힌 문항, 0에 가까우면 실력에 따른 차이가 거의 없는 문항(거의 모두 맞히거나 틀린 문항 포함), 0보다 작으면 잘하는 학생이 오히려 더 틀린 문항입니다. ${an.n<DISC_MIN_N?`지금은 응시 인원이 적어 계산하지 않습니다(${DISC_MIN_N}명 이상일 때 계산).`:'0보다 조금 작은 정도는 우연일 수 있습니다.'}</p></div></div>`;
  return h;
}

/* ----- 학생 리포트 ----- */
/* 학생 리포트 학생 고르기: 반(전체일 때만) + 학번·이름 찾기 + 고르기 칸. 고르기 칸 글 앞 ✓ = 이 시험 한마디 있음, • = 저장 안 됨.
   찾기 칸에 적으면 다시 그리지 않고 고르기 칸의 목록만 줄인다(적는 중에 칸이 사라지지 않게). */
function stuOptLabel(r){const s=ident(r.name);const k=S.selTest+'|'+s;const has=typeof FR!=='undefined'&&FR.fb[k];const dirty=typeof fbDirty==='function'&&fbDirty(k);return (has?'✓ ':'')+r.name+(S.cf||!r.cls?'':' · '+r.cls)+(dirty?' •':'')}
const stuHit=r=>{const F=S.stuF||{};return (!F.cls||S.cf||r.cls===F.cls)&&nameHit(r.name,F.q)};
/* 찾는 말에 맞지만 이 답안들(recs)에는 없는 학생 이름들. c=반 이름(빈 글이면 모든 반) */
function absentHits(recs,q,c){if(!tidy(q).trim())return [];const has=new Set(recs.map(r=>ident(r.name)));
  return Object.values(rosterIndex()).filter(p=>(!c||p.cls===c)&&!has.has(String(p.id))).map(p=>p.id+' '+p.name).filter(n=>nameHit(n,q))}
/* 표에서 찾은 학생이 없을 때(또는 답안이 없는 학생이 맞을 때) 표 위에 적는 한 줄 */
const findLine=(q,recs,c)=>{const ab=absentHits(recs,q,c);return ab.length||!recs.some(r=>(!c||r.cls===c)&&nameHit(r.name,q))?findNote(q,[],ab,''):''};
/* 찾은 수와 알림: 지금 보고 있는 학생은 목록에 늘 남지만 '찾은 수'에는 넣지 않는다 */
function stuFound(recs,cur){const q=tidy(S.stuF?.q).trim(),hits=recs.filter(stuHit).map(r=>r.name),absent=absentHits(recs,q,S.cf||S.stuF?.cls||'');
  return {n:q?`찾은 ${hits.length}명`:`${recs.length}명`,note:findNote(q,hits,absent,cur)}}
function stuOpts(recs,cur){
  const L=recs.filter(r=>r.name===cur||stuHit(r));
  return (recs.some(r=>r.name===cur)?'':'<option value="" selected disabled>학생을 고르세요</option>')+L.map(x=>`<option value="${esc(x.name)}" ${x.name===cur?'selected':''}>${esc(stuOptLabel(x))}</option>`).join('')}
function stuPicker(recs,rec){
  const F=S.stuF=S.stuF||{cls:'',q:''};const cs=[...new Set(recs.map(r=>r.cls).filter(Boolean))],fd=stuFound(recs,rec.name);
  return `${!S.cf&&cs.length>1?`<label class="f">반<select id="stuCf"><option value="">모든 반</option>${cs.map(c=>`<option ${c===F.cls?'selected':''}>${esc(c)}</option>`).join('')}</select></label>`:''}
    ${recs.length>12?`<label class="f">찾기<input type="search" id="stuQ2" value="${esc(F.q)}" placeholder="학번 또는 이름" autocomplete="off" style="width:168px"></label>`:''}
    <label class="f">학생 선택 <span class="muted" style="font-weight:400">(${fd.n} · ✓ 한마디 있음)</span><select id="stuSel" data-act="sel-student">${stuOpts(recs,rec.name)}</select></label><p class="note" id="stuNote" role="status" style="width:0;min-width:100%;margin:0" ${fd.note?'':'hidden'}>${esc(fd.note)}</p>`;
}
document.addEventListener('input',e=>{if(e.target.id!=='stuQ2')return;S.stuF.q=e.target.value;const sel=$('#stuSel');if(!sel)return;
  const t=D().tests[S.selTest];if(!t)return;const recs=recordsFor(S.selTest);sel.innerHTML=stuOpts(recs,S.selStudent);
  const fd=stuFound(recs,S.selStudent);const lb=sel.closest('label')?.querySelector('.muted');if(lb)lb.textContent=`(${fd.n} · ✓ 한마디 있음)`;
  const nt=$('#stuNote');if(nt){nt.textContent=fd.note;nt.hidden=!fd.note}});

function viewStudentReport(){
  const t=ensureSel();if(!t)return noTests();
  const recs=recordsFor(t.id);
  let h=`<div class="stack stu-report">${testChips(t.id)}`;
  if(!recs.length)return h+`<div class="card empty"><h2>이 회차에 답안이 없습니다</h2><p>다른 회차를 고르거나 시험 관리에서 답안을 입력해 주세요.</p></div></div>`;
  if(!S.selStudent||!recs.find(r=>r.name===S.selStudent)){
    // 보던 학생이 이 시험만 안 봤으면 말없이 다른 학생으로 바꾸지 않는다(한마디를 엉뚱한 학생에게 적지 않게). 다른 반을 골랐을 때는 그 반 첫 학생으로.
    const mine=Object.values(allRecords()[S.selStudent]||{});
    if(mine.some(r=>!S.cf||r.cls===S.cf))return h+`<div class="card"><div class="stu-pick">${stuPicker(recs,{name:S.selStudent})}</div>${frPendBox()}</div><div class="card empty" role="status"><h2>${esc(S.selStudent)}: 이 시험에 낸 답안이 없습니다</h2><p>위에서 다른 시험을 고르면 이 학생을 이어서 볼 수 있습니다. 종이로 냈다면 시험 관리에서 답안을 입력해 주세요.</p></div></div>`;
    S.selStudent=recs[0].name}
  const key=keyOf(t.id),nat=natOf(t.id);
  const an=analyze(t,key,recs);const cls=classFromAn(an,nat);
  const rec=recs.find(r=>r.name===S.selStudent);const r=report(t,key,rec,cls);
  let fb='';
  // 누적
  const all=allRecords()[rec.name]||{};const tl=testList();
  const trend=tl.map(tt=>{const rr=all[tt.id];if(!rr)return null;const k=keyOf(tt.id);const rs=recordsFor(tt.id);const a2=analyze(tt,k,rs);const nt=natOf(tt.id);let hm=null,hn=null,hc=null;if(nt){const g2=grade(tt,k,rr);const idx=g2.idx.filter(i=>nt[i]?.r!=null);if(idx.length>=2){hm=idx.filter(i=>g2.res[i]).length/idx.length;hn=idx.reduce((a,i)=>a+nt[i].r,0)/idx.length;hc=idx.reduce((a,i)=>a+(a2.items[i].rate??0),0)/idx.length}}return {label:tt.title,me:grade(tt,k,rr).pct,cls:a2.avgPct,hm,hn,hc}});
  const tr=trend.filter(Boolean);
  const myPicks=[],clsPicks=[];for(const tt of tl){const tg=D().keys[tt.id]?.tags;if(!tg)continue;const k=keyOf(tt.id);for(const rr of recordsFor(tt.id)){const p=tagPicks(tt,k,tg,rr,tt.id);if(rr.name===rec.name)myPicks.push(...p);clsPicks.push(...p)}}
  r.tagCum=myPicks;fb=feedbackText(rec.name,t,r,cls);if(grp()==='전체')fb=fb.replace('(반 평균 ','(전체 평균 ').replace('· 반 평균보다 약한 유형','· 전체 평균보다 약한 유형').replace(/ \/ 반 (\d|–)/g,' / 전체 $1').replace(/\(반 (\d+%)\)/g,'(전체 $1)').replaceAll('반에서 혼자 선택','전체에서 혼자 선택').replace('반 정답률이 40%','전체 학생의 정답률이 40%');// core.js 문구는 '반' 기준
  h+=`<h2 class="print-only">${esc(rec.name)} · ${esc(t.title)}</h2><div class="card"><div class="row" style="justify-content:space-between"><div class="stu-pick">${stuPicker(recs,rec)}</div>
    <div class="tiles" style="flex:1 1 300px;min-width:0;max-width:560px"><div class="tile"><div class="k">점수</div><div class="v">${r.score}<small> / ${r.max}</small></div></div><div class="tile"><div class="k">${grp()} 평균 대비</div><div class="v">${pp(r.pct-an.avgPct)}<small> %p</small></div></div><div class="tile"><div class="k">틀린 문항</div><div class="v">${r.wrong.length}<small> 개</small></div></div></div></div>${t.items.some((_,i)=>!key[i]||key[i]==='0')?'<p class="note" style="margin-top:12px"><b>정답이 비어 있는 문항이 있습니다.</b> 그 문항은 모두 틀린 것으로 계산되어 점수와 아래 글이 맞지 않습니다. 시험 관리에서 정답을 먼저 입력해 주세요.</p>':''}</div>
  <div class="no-print">${frStudentCards(t,rec,recs,key)}</div>
  <div class="grid2"><div class="card"><h3>많이 맞혔는데 놓친 문항</h3><p class="sub" style="margin-bottom:8px">${nat?'전국':grp()} 정답률 70% 이상${nat&&t.items.some((_,i)=>nat[i]?.r==null)?`(전국 자료가 없는 문항은 ${grp()} 정답률로 봄)`:''}인데 틀린 문항입니다. 실수나 근거 확인 부족일 가능성이 큽니다.${r.missedEasy.some(x=>x.mine==='0')?' 비워 둔 문항은 뺐습니다.':''}</p>
    ${r.missedEasy.some(x=>x.mine!=='0')?`<div class="focus-list">${r.missedEasy.filter(x=>x.mine!=='0').map(x=>`<div class="focus-item"><div class="qno">${esc(x.no)}</div><div>${esc(x.area)}${x.type?' · '+esc(x.type):''}<div class="why"><span class="pill" style="color:var(--bad)">고른 답 ${(x.mine==='0'?'비움':CIR[+x.mine])}</span><span class="pill" style="color:var(--s1)">정답 ${CIR[+x.ans]}</span></div></div><div class="num" style="text-align:right">${grp()} 정답률 ${pct(x.rate)}${x.nr!=null?`<br><span class="muted">전국 ${pct(x.nr)}</span>`:''}</div></div>`).join('')}</div>`:'<p class="muted">해당 문항이 없습니다.</p>'}
  </div><div class="card"><h3>영역별 · ${grpWa()} 비교</h3>${barRows(r.areaCmp.map(x=>({label:areaLab(x),v:x.me,w:x.cls})),{a:rec.name,b:grp()+' 평균'})}
    <h3 style="margin-top:18px">${grp()}보다 약한 유형</h3>${r.weak.length?barRows(r.weak.map(x=>({label:x.name,v:x.me,w:x.cls})),{a:rec.name,b:grp()+' 평균'}):`<p class="muted">${grp()} 평균보다 20%p 이상 낮으면서 두 문항 이상 잘못 고른 유형이 없습니다(비운 문항은 세지 않습니다).</p>`}</div></div>
  ${setCard(r)}${tagCard(myPicks,clsPicks,'t',grp()==='반'?'반 전체':'전체 학생')}${r.rare.length?`<div class="card"><h3>드물게 고른 오답</h3><p class="sub" style="margin-bottom:8px">전국 응시자 5% 이하가 고른 선지를 골라 틀린 문항입니다(전국 자료가 없는 문항은 ${grp()}에서 혼자 고른 경우). 함정이 아니라 발문·지문을 잘못 읽었거나 마킹 실수였을 가능성이 큽니다.</p><div class="focus-list">${r.rare.map(x=>`<div class="focus-item"><div class="qno">${esc(x.no)}</div><div>${esc(x.area)}${x.type?' · '+esc(x.type):''}<div class="why"><span class="pill" style="color:var(--bad)">고른 답 ${CIR[+x.mine]}</span><span class="pill" style="color:var(--s1)">정답 ${CIR[+x.ans]}</span></div></div><div class="num" style="text-align:right">${x.src==='전국'?'전국 '+(Math.round(x.sh*1000)/10)+'%가 선택':grp()+'에서 혼자 선택'}</div></div>`).join('')}</div></div>`:''}
  <div class="grid2"><div class="card"><h3>회차별 점수 추이 (100점 환산)</h3>${lineChart(tr.map(x=>x.label),[{name:rec.name,color:'var(--s2)',values:tr.map(x=>x.me)},{name:grp()+' 평균',color:'var(--s1)',values:tr.map(x=>x.cls)}])}</div>
  <div class="card no-print"><h3 class="h-tag">개별 피드백 문구(자동 초안) <span class="vis-tag off">학생에게 안 보임 · 복사해서 쓰는 글</span></h3><p class="sub" style="margin-bottom:8px">자동으로 만든 초안입니다. 고친 다음 복사해서 보내세요. 여기 적은 글은 저장되지 않습니다.</p><textarea id="fbText" aria-label="학생에게 줄 개별 피드백 글" rows="9" style="font-family:var(--f-body);font-size:14px">${esc(fb)}</textarea><div class="row" style="margin-top:8px"><button class="btn primary" data-act="copy-fb">피드백 복사</button></div></div></div>
  ${tr.some(x=>x.hm!=null)?`<div class="card"><h3>어려운 문항 정답률 추이 (전국 오답률 상위 15문항 기준)</h3><p class="sub" style="margin-bottom:8px">회차마다 난도가 달라 점수만으로는 성장을 보기 어렵습니다. 전국에서 많이 틀린 문항만 골라 전국 정답률과 나란히 봅니다. 회차당 해당 문항이 적으면 값이 크게 흔들리니 여러 회차를 묶어서 보세요.</p>${natTrendChart(tr.map(x=>x.label),[{name:rec.name,color:'var(--s2)',values:tr.map(x=>x.hm)},{name:grp(),color:'var(--s1)',values:tr.map(x=>x.hc)},{name:'전국',color:'var(--muted)',values:tr.map(x=>x.hn)}])}</div>`:''}
  <div class="card"><h3>틀린 문항 전체</h3>${r.wrong.length?`<div class="tbl-wrap"><table><thead><tr><th>번호</th><th>영역 · 유형</th><th>고른 답</th><th>정답</th><th class="n">${grp()} 정답률</th>${nat?'<th class="n">전국</th>':''}<th class="n">같은 답 고른 비율</th></tr></thead><tbody>${r.wrong.map(x=>{const itx=an.items[x.i];return `<tr><td class="mono"><b>${esc(x.no)}</b></td><td>${esc(x.area)}${x.type?' · '+esc(x.type):''}${exBlock(D().keys[t.id]?.ex?.[x.i])}</td><td class="mono">${(x.mine==='0'?'비움':CIR[+x.mine])}</td><td class="mono">${CIR[+x.ans]}</td><td class="n">${pct(x.rate)}</td>${nat?`<td class="n">${pct(x.nr)}</td>`:''}<td class="n">${pct(itx.dist[+x.mine]||0)}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="muted">틀린 문항이 없습니다.</p>'}</div></div>`;
  return h;
}

/* ----- 누적 추이 ----- */
function viewTrend(){
  const tl=testList().filter(t=>recordsFor(t.id).length);
  if(!testList().length)return noTests();
  if(!tl.length)return `<div class="card empty"><h2>누적할 답안이 아직 없습니다</h2><p>회차마다 답안이 쌓이면 반 평균과 영역별 정답률 변화를 선으로 보여 줍니다.</p></div>`;
  const ans=tl.map(t=>({t,an:analyze(t,keyOf(t.id),recordsFor(t.id))}));
  const areas=AREAS.filter(a=>ans.some(x=>x.an.area[a]!=null));
  // 학생 × 유형 (전 회차 합산, 반 대비 차이)
  const {tot,stu}=typeGap(ans.map(({t,an})=>({types:t.items.map(x=>x.type),rate:an.items.map(x=>x.rate),graded:an.graded})));
  const types=Object.entries(tot).sort((a,b)=>b[1]-a[1]).slice(0,10).map(x=>x[0]);
  const names=Object.keys(stu).sort((a,b)=>a.localeCompare(b,'ko'));
  const cell=(nm,ty)=>{const s=stu[nm].by[ty];if(!s||!s.n)return '<td class="muted">·</td>';const d=(s.c-s.e)/s.n;const few=s.n<TYPE_MIN;const m=Math.min(55,Math.round(Math.abs(d)*110));return `<td${few?' class="muted"':`${rnd(d*100)<=-10?' class="ht-lo"':''} style="background:color-mix(in oklab, ${d>=0?'var(--div-pos)':'var(--div-neg)'} ${m}%, var(--div-mid))"`} data-tip="${esc(nm+' · '+ty+'\n본인 '+pct(s.c/s.n)+' ('+s.c+'/'+s.n+') · 같은 문항의 '+grp()+' 정답률 '+pct(s.e/s.n)+(few?'\n문항이 적어 색을 칠하지 않았습니다':''))}">${pp(d)}</td>`};
  const satOf=nm=>stu[nm].sat<ans.length?` <span class="muted" style="font-weight:400">${stu[nm].sat}/${ans.length}회 응시</span>`:'';
  const hd=ans.map(({t,an})=>{const nt=natOf(t.id);if(!nt)return {hc:null,hn:null};const its=an.items.filter(x=>x.n&&nt[x.i]?.r!=null);if(its.length<2)return {hc:null,hn:null};return {hc:its.reduce((a,x)=>a+x.rate,0)/its.length,hn:its.reduce((a,x)=>a+nt[x.i].r,0)/its.length}});
  const hardCard=hd.some(x=>x.hc!=null)?`<div class="card"><h3>어려운 문항 정답률: ${grpWa()} 전국 (전국 오답률 상위 15문항 기준)</h3>${natTrendChart(ans.map(x=>x.t.title),[{name:grp(),color:'var(--s1)',values:hd.map(x=>x.hc)},{name:'전국',color:'var(--muted)',values:hd.map(x=>x.hn)}])}<p class="sub">${grp()} 선이 전국 선에 가까워지거나 넘어서면 어려운 문항을 다루는 힘이 늘고 있다는 뜻입니다.</p></div>`:'';
  // 다른 회차의 3분의 1도 안 되는 인원만 낸 회차(옮겨 온 학생의 답안만 있는 때 등): 평균이 반 전체의 것처럼 읽히지 않게 알린다
  const most=Math.max(...ans.map(x=>x.an.n)),few=ans.filter(x=>x.an.n*3<most);
  const fewNote=few.length?`<p class="note" id="trFew">답안이 적은 회차가 있습니다: ${few.map(x=>`${esc(sessionLabel(x.t.title,12))} ${x.an.n}명`).join(', ')}. 이 회차의 평균은 ${grp()==='반'?'반 전체':'전체 학생'}의 평균으로 보지 마세요. 다른 반에서 옮겨 온 학생의 답안만 있을 때도 이렇게 나오고, 아래 표의 '몇 회 응시'에도 이 회차가 들어갑니다.</p>`:'';
  const blk=ans.map(x=>[x.t,blankKeys(x.t)]).filter(x=>x[1]);
  const blkNote=blk.length?`<p class="note" id="trBlank"><b>정답이 비어 있는 문항이 있습니다:</b> ${blk.map(([t,n])=>`${esc(sessionLabel(t.title,12))} ${n}문항`).join(', ')}. 그 문항은 모두 틀린 것으로 계산되어 평균이 실제보다 낮습니다. 시험 관리에서 정답을 먼저 넣어 주세요.</p>`:'';
  const typeMore=Math.max(0,Object.keys(tot).length-types.length);
  return `<h2 class="print-only">${esc(S.cf||'전체')} 누적 추이 (${tl.length}회)</h2><div class="stack">${blkNote}${fewNote}<div class="grid2 pr-one">
   <div class="card"><h3>${grp()} 평균 추이 (100점 환산)</h3>${lineChart(ans.map(x=>x.t.title),[{name:grp()+' 평균',color:'var(--s1)',values:ans.map(x=>x.an.avgPct)}])}<p class="sub">회차마다 난도가 다르므로, 전국 정답률을 넣은 회차는 반 분석의 '차이' 열과 함께 보세요.</p></div>
   <div class="card"><h3>영역별 정답률 추이</h3>${lineChart(ans.map(x=>x.t.title),areas.map(a=>({name:a,color:AREA_COLOR[a],values:ans.map(x=>x.an.area[a]??null)})))}</div></div>${hardCard}
   <div class="card"><h3>학생 × 유형: ${grp()} 평균과의 차이 (%p, 전 회차 합산)</h3><p class="sub" style="margin-bottom:10px">파란 칸은 ${grp()} 평균보다 잘한 유형, 붉은 칸은 약한 유형입니다. 그 학생이 본 문항끼리만 견줍니다. 칸을 누르거나 마우스를 올리면 문항 수가 나오고, ${TYPE_MIN}문항보다 적으면 우연일 수 있어 색을 칠하지 않습니다.${typeMore?` 문항이 많은 유형 10개만 보입니다(${typeMore}개 유형은 빠짐).`:''}</p>
   <div class="legend" style="margin-bottom:8px"><span><i style="background:color-mix(in oklab,var(--div-neg) 55%,var(--div-mid))"></i>${grp()} 평균보다 낮음</span><span><i style="background:var(--div-mid)"></i>비슷함</span><span><i style="background:color-mix(in oklab,var(--div-pos) 55%,var(--div-mid))"></i>${grp()} 평균보다 높음</span></div>
   <p class="sub print-only">흑백으로 뽑으면 두 색이 비슷한 회색으로 보입니다. <b class="ht-u">굵고 밑줄 친 숫자</b>가 ${grp()} 평균보다 10%p 이상 낮은 칸입니다.</p>
   <div class="tbl-wrap"><table class="heat"><thead><tr><th>학생</th>${types.map(t=>`<th>${esc(t)}</th>`).join('')}</tr></thead><tbody>${names.map(nm=>`<tr><td class="nm">${esc(nm)}${satOf(nm)}</td>${types.map(ty=>cell(nm,ty)).join('')}</tr>`).join('')}</tbody></table></div></div></div>`;
}

/* ----- 시험 관리 ----- */
function newItems(kind,n){
  const mk=(no,area,el)=>({no:String(no),area,type:'',pts:2,el:el||''});
  if(kind==='elec'){const a=[];for(let i=1;i<=34;i++)a.push(mk(i,i<=17?'독서':'문학'));for(const [el,area] of Object.entries(ELEC))for(let i=35;i<=45;i++)a.push(mk(i,area,el));return a}
  if(kind==='single'){const a=[];for(let i=1;i<=45;i++)a.push(mk(i,i<=17?'독서':i<=34?'문학':'기타'));return a}
  return Array.from({length:n||20},(_,i)=>mk(i+1,'독서'));
}
/* 편집 중에 바뀐 것이 있는지: 편집을 열 때의 모습과 비교한다 */
const editSig=E=>JSON.stringify([E.title,E.date,E.items,E.key,E.nat,E.ex,E.tags]);
/* 붙여넣거나 적기만 하고 '적용'을 누르지 않은 칸: 그대로 저장하면 말없이 빠지므로 묻는다 */
const PASTE=[['nat','natText','전국 자료','전국 자료 적용'],['ex','exText','해설','해설 적용'],['tag','tagText','오답 선지 오류 유형','오류 유형 적용']];
const pasteLeft=()=>{const E=S.edit;if(!E)return [];const L=PASTE.filter(([k,f])=>(S[f]||'').trim()&&S[f]!==E.used?.[k]).map(x=>x.slice(2));
  if([...document.querySelectorAll('[id^="bulk-"]')].some(x=>x.tagName==='INPUT'&&x.value.trim()))L.unshift(['정답 한 번에 넣기','정답 채우기']);return L};
const pasteUsed=(k,f)=>{(S.edit.used=S.edit.used||{})[k]=S[f]};
const editDirty=()=>!!S.edit&&(editSig(S.edit)!==S.edit.sig0||pasteLeft().length>0);
/* 서버에 있는 시험의 내용(시험 줄 / 정답 줄). 서버는 칸의 차례를 바꿔 돌려주므로 이름순으로 맞춰 견준다.
   시험과 정답은 따로 저장되어 인터넷이 끊기면 절반만 될 수 있다: savedMine은 그것이 이 화면이 보낸 것인지 본다(다른 화면에서 고친 것으로 잘못 묻지 않게). */
const canon=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:1)):x);
const topSig=id=>{const t=D().tests[id];return t?canon([t.title,t.date||'',t.items]):''};
const keySig=id=>{const k=D().keys[id]||{};return canon([keyOf(id).join(''),natOf(id)||null,k.ex||null,k.tags||null])};
const savedAll=(id,m)=>topSig(id)===m.top&&keySig(id)===m.key;
const savedMine=(id,m)=>!!m&&(topSig(id)===m.top||topSig(id)===m.top0)&&(keySig(id)===m.key||keySig(id)===m.key0);
/* 저장된 시험을 편집 칸 모양으로 */
function editFrom(id){const t=D().tests[id];return {id,title:t.title,date:t.date||'',items:JSON.parse(JSON.stringify(t.items)),key:keyOf(id).concat(Array(t.items.length).fill('0')).slice(0,t.items.length),nat:JSON.parse(JSON.stringify(natOf(id)||[])),ex:JSON.parse(JSON.stringify(D().keys[id]?.ex||[])),tags:JSON.parse(JSON.stringify(D().keys[id]?.tags||[]))}}
function startEdit(id){
  if(id)S.edit=editFrom(id);
  else S.edit={id:null,title:'',date:localDate(),items:newItems('single'),key:Array(45).fill('0'),nat:[],ex:[],tags:[]};
  S.natText='';S.exText='';S.tagText='';S.edit.sig0=S.edit.base=editSig(S.edit);// base: 편집을 열 때 서버에 있던 내용(다른 화면에서 먼저 고쳤는지 견줌)
}
/* '⋯' 더보기 메뉴(자주 안 쓰는 버튼을 숨겨 둔다) */
function moreMenu(inner,label,text='⋯'){return `<details class="more-menu"><summary aria-label="${esc(label||'더보기')}" title="더보기">${esc(text)}</summary><div class="more-pop">${inner}</div></details>`}
/* 응시 열기 확인 문구: '3차시를 test반에 엽니다.' */
const blankKeys=t=>{const k=keyOf(t.id);return t.items.filter((_,i)=>!k[i]||k[i]==='0').length};
/* 그 반에서 아직 열려 있는 다른 시험(지난 차시를 닫는 것을 잊었을 때): 새 시험을 열기 전에 알린다 */
const openElse=(t,c)=>testList().filter(x=>x.id!==t.id&&isOpen(x,c)).map(x=>sessionLabel(x.title,12));
function openMsg(t,c){const n=recordsFor(t.id,c,true).length;const lb=sessionLabel(t.title,40);const m=/차시$/.test(lb)?lb+'를':`'${lb}'${josa(lb,'을/를')}`;return `${m} ${c}에 엽니다. 학생 폰에 바로 답안지가 뜹니다.${n?` 이미 낸 ${n}명도 답을 고쳐 낼 수 있습니다.`:''}${blankKeys(t)?` 정답이 비어 있는 문항이 ${blankKeys(t)}개 있습니다. 응시는 할 수 있지만, 결과를 공개하기 전에 넣어야 합니다.`:''}${openElse(t,c).length?` 이 반은 다른 시험도 아직 응시 중입니다: ${openElse(t,c).join(', ')}. 끝난 시험이면 먼저 닫으세요.`:''}`}
/* 반 하나의 응시 버튼: 숨김 → 표시만, 결과 공개됨 → 표시만(공개를 취소하면 다시 버튼), 응시 중 → 닫기, 아니면 열기(한 번 더 확인) */
function openCtl(t,c,bare){
  if(!c&&allClasses().length)return '';const nm=c&&!bare?esc(c)+' ':'';const v=`${t.id}|${esc(c)}`;
  if(isHiddenCls(c))return `<span class="badge">${bare?'':esc(c)+' '}숨김</span>`;
  if(isRel(t,c))return `<span class="badge good" title="결과 공개를 취소하면 다시 응시를 열 수 있습니다">${nm}결과 공개됨</span>`;
  if(isOpen(t,c))return `<button class="btn small" data-act="close" data-v="${v}">${nm}응시 닫기</button>`;
  if(S.confirm==='open:'+t.id+'|'+c)return `<span class="confirm" role="alert">${esc(openMsg(t,c))} <span class="row" style="gap:6px"><button class="btn small primary" data-act="open" data-v="${v}">열기</button><button class="btn small" data-act="cancel-confirm">취소</button></span></span>`;
  return `<button class="btn small" data-act="open-ask" data-v="${v}">${nm}응시 열기</button>`;
}
/* ----- 여러 반 한꺼번에: 응시 열기·닫기·결과 공개·정답·해설 공개 (시험 관리 '반별 열기·닫기', 반 분석 '전체') -----
   버튼을 누르면 화면 안 확인 상자 하나: 반마다 체크(할 수 있는 반만 처음부터 체크)·미제출 수 → 한 번에 저장, 결과 한 줄. */
/* 응시를 연 적이 없는데 답안이 몇 개만 있는 반(명단의 절반이 안 됨): 옮겨 온 학생이나 일찍 넣은 종이 답안뿐이고 반은 아직 시험을 안 봤을 가능성이 크다. 결과 공개를 권하지 않는다 */
const neverOpened=(t,c)=>!isOpen(t,c)&&!isClosed(t,c)&&!isRel(t,c);
const noAnswer=(t,c)=>{const has=new Set(recordsFor(t.id,c,true).map(r=>ident(r.name)));return (rosterLists()[c]||[]).filter(x=>!has.has(x.id)).length};// 명단에서 답안이 없는 학생 수(제출 현황은 연 반만 세므로 따로 센다)
const notYet=(t,c)=>{if(!neverOpened(t,c))return false;const n=recordsFor(t.id,c,true).length;return n>0&&n*2<(rosterLists()[c]||[]).length};
function bulkRows(t,act){
  const done=new Set(recordsFor(t.id,'',true).map(r=>ident(r.name)));const recs={};for(const c of liveClasses())recs[c]=recordsFor(t.id,c,true).length;
  const keyMissing=t.items.some((_,i)=>{const k=keyOf(t.id)[i];return !k||k==='0'});
  return bulkPlan(act,t,liveClasses(),{recs,lists:rosterLists(),done,keyRel:c=>typeof frKeyRel==='function'&&frKeyRel(t.id,c),hidden:hiddenClasses(),keyMissing});
}
/* 한꺼번에 확인 상자의 반별 설명. 정답·해설 공개는 다시 풀기를 끝내는 일이라 다시 푼 인원을, 결과 공개는 응시 중인지를 함께 보인다 */
function bulkInfo(t,act,r){
  if(act==='key'){const pg=frProgress(t.id,keyOf(t.id),recordsFor(t.id,r.cls));return pg.due&&!pg.done?'<b style="color:var(--warn)">아직 아무도 다시 풀지 않음</b>':`다시 풀기 ${pg.done}/${pg.due}명`}
  if(act==='open'){const o=openElse(t,r.cls);return `명단 ${r.size}명${o.length?` · <b style="color:var(--warn)">${esc(o.join(', '))}도 아직 응시 중</b>`:''}`}
  return `${act==='release'&&isOpen(t,r.cls)?'<b style="color:var(--warn)">응시 중</b> · ':act==='release'&&notYet(t,r.cls)?'<b style="color:var(--warn)">아직 응시를 연 적 없음</b> · ':''}${neverOpened(t,r.cls)?`답안 없음 ${noAnswer(t,r.cls)}명`:`미제출 ${r.miss}명`}`;
}
/* 결과를 한꺼번에 공개할 때, 아직 풀고 있는 반(응시 중이고 안 낸 학생이 있음)은 처음에 체크를 빼 둔다: 공개하면 응시가 닫혀 못 낸다.
   정답·해설을 한꺼번에 공개할 때는 아직 아무도 다시 풀지 않은 반의 체크를 빼 둔다: 공개하면 다시 풀 수 없다 */
function bulkStart(t,act){const sel={};if(act==='release')for(const r of bulkRows(t,act))if(r.ok&&(r.miss&&isOpen(t,r.cls)||notYet(t,r.cls)))sel[r.cls]=false;
  if(act==='key')for(const r of bulkRows(t,act))if(r.ok){const pg=frProgress(t.id,keyOf(t.id),recordsFor(t.id,r.cls));if(pg.due&&!pg.done)sel[r.cls]=false}return sel}
function bulkBar(t){
  if(liveClasses().length<2)return '';
  const B=S.bulk&&S.bulk.tid===t.id?S.bulk:null;
  const btn=a=>{const R=bulkRows(t,a),n=R.filter(r=>r.ok).length,noKey=a==='release'&&R.some(r=>r.n&&r.why==='정답이 비어 있음');return `<button class="btn small${a==='release'?' red':a==='key'?' primary':''}" data-act="bulk-ask" data-v="${t.id}|${a}" ${n?'':'disabled'} title="${n?`할 수 있는 반 ${n}개`:noKey?'정답이 비어 있는 문항이 있어 공개할 수 없습니다':'할 수 있는 반이 없습니다'}">${BULK_LABEL[a]}${n?` (${n})`:''}</button>`};
  let h=`<div class="bulk-bar"><span class="sub"><b>모든 반 한꺼번에</b></span>${['open','close','release','key'].map(btn).join('')}</div>`;
  if(B){const R=bulkRows(t,B.act);const sel=R.filter(r=>r.ok&&B.sel[r.cls]!==false);
    const note={open:'고른 반 학생 폰에 바로 답안지가 뜹니다. 이미 낸 학생도 답을 고쳐 낼 수 있습니다.',close:'고른 반 학생은 더 낼 수 없습니다(결과 공개 전까지는 다시 열 수 있음).',release:'학생에게 점수와 문항별 맞음/틀림이 보이고 틀린 문항을 다시 풀 수 있습니다. 응시가 닫히고, 아직 안 낸 학생은 더 낼 수 없습니다.',key:'학생에게 정답·해설·한마디가 보이고, 다시 풀기는 더 낼 수 없습니다.'}[B.act];
    h+=`<div class="bulk-box" role="alertdialog" aria-label="${esc(BULK_LABEL[B.act])} 확인"><p><b>${esc(sessionLabel(t.title,24))} · ${esc(BULK_LABEL[B.act])}</b> ${esc(note)}</p>
      <div class="bulk-list">${R.map(r=>`<label class="bulk-cls${r.ok?'':' off'}"><input type="checkbox" data-bulk-cls="${esc(r.cls)}" ${r.ok&&B.sel[r.cls]!==false?'checked':''} ${r.ok?'':'disabled'}> <b>${esc(r.cls)}</b> <span class="sub">${r.ok?bulkInfo(t,B.act,r):esc(r.why)}</span></label>`).join('')}</div>
      <div class="row" style="gap:6px;margin-top:8px"><button class="btn small ${B.act==='release'?'red':'primary'}" data-act="bulk-go" ${sel.length?'':'disabled'}>${sel.length}개 반 ${esc(BULK_LABEL[B.act])}</button><button class="btn small" data-act="bulk-cancel">취소</button></div></div>`}
  return h;
}
/* 응시를 연 시험이 '지금 시험'이 되게 다른 탭의 선택도 옮긴다. 기다리는 사이 교사가 다른 곳을 보러 갔거나(at) 종이 답안을 적던 중이면 그대로 둔다. */
const spotSig=()=>[S.tab,S.selTest,S.importTest,S.cf,S.lv?.tid||''].join('|');
function goOpened(tid,at){
  if(spotSig()!==at)return;
  S.selTest=tid;if(!S.importText.trim()&&S.importTest!==tid){S.importTest=tid;S.importPreview=null}
  if(S.dx)S.dx.tid=tid;if(S.lv){S.lv.tid=tid;S.lv.at=0}render();
}
async function bulkGo(){
  const B=S.bulk;if(!B)return;const t={id:B.tid,...D().tests[B.tid]};if(!t.items)return;
  const cs=bulkRows(t,B.act).filter(r=>r.ok&&B.sel[r.cls]!==false).map(r=>r.cls);S.bulk=null;if(!cs.length){render();return}
  const ids=cs.map(clsId);const now=nowIso();const names=cs.join('·');
  const run={
    open:async()=>chk(await sb.from('test_class').upsert(cs.map(c=>({test_id:t.id,class_id:clsId(c),is_open:true})),{onConflict:'test_id,class_id'})),
    close:async()=>chk(await sb.from('test_class').update({is_open:false,closed_once:true}).eq('test_id',t.id).in('class_id',ids)),
    // 결과 공개는 반마다 통계가 달라 줄마다 만들어 한 번에 올린다(공개하면 응시도 닫음: 한 반씩 공개할 때와 같은 규칙)
    release:()=>releaseClasses(t.id,cs),
    key:async()=>chk(await sb.from('test_class').update({key_released:true,key_released_at:now}).eq('test_id',t.id).in('class_id',ids))}[B.act];
  const msg={open:'응시를 열었습니다',close:'응시를 닫았습니다',release:'결과를 공개했습니다',key:'정답·해설을 공개했습니다'}[B.act];
  const is={open:isOpen,close:(x,c)=>!isOpen(x,c),release:isRel,key:(x,c)=>frKeyRel(t.id,c)}[B.act];
  const at=spotSig(),tab=S.tab;
  if(await api(run,`${cs.length}개 반(${names})에 ${msg}`,()=>cs.every(c=>is(D().tests[t.id],c)))){if(B.act==='open')goOpened(t.id,at)}
  else if(S.tab===tab&&!S.bulk&&!S.edit){S.bulk=B;render()}// 못 했으면 고른 반 그대로 다시 누를 수 있게
}
/* 시험 관리 한 줄(700px 이하에서는 카드 한 장). 반이 여럿일 때: 위 반 칩에서 반을 고르면 그 반 상태와 버튼 하나,
   '전체'면 전체 상태(응시 중 2/8 같은)와 '반별 열기·닫기' 펼치기(펼치면 반마다 한 줄: 반 이름 · 상태 · 버튼). */
/* 답안 한 개 지우기 확인 문구: 지운 뒤 이 학생이 다시 낼 수 있는지는 그 반의 응시 상태에 달려 있다 */
function rmWarn(tid,c){
  const t={id:tid,...D().tests[tid]};
  return '되돌릴 수 없습니다. '+(c&&isRel(t,c)?'이미 결과를 공개한 반이라 이 학생 화면에서 결과가 사라지고, 다시 낼 수 없습니다(종이 답안 입력으로는 넣을 수 있습니다).':c&&isOpen(t,c)?'응시 중이라 학생이 다시 낼 수 있습니다.':'응시를 다시 열어야 학생이 낼 수 있습니다.');
}
function delWarn(t){
  const n=recordsFor(t.id,'',true).length,op=effClasses().filter(c=>isOpen(t,c));
  return `${op.length?`<b>지금 ${op.map(esc).join('·')} 응시 중입니다.</b> `:''}${n?`낸 답안 <b>${n}개</b>와 다시 풀기·한마디 기록까지 모두 지워지고 되돌릴 수 없습니다`:'낸 답안이 없는 시험입니다. 문항과 정답이 지워지고 되돌릴 수 없습니다'}`;
}
/* 한 반의 상태 이름: 정답·해설까지 공개한 반은 '결과 공개'와 구별한다 */
function clsStatus(t,c){const [k,l]=statusOf(t,c);return [k,c&&isRel(t,c)&&frKeyRel(t.id,c)?'정답·해설 공개':l]}
function mtRow(t){
  const k=keyOf(t.id);const filled=t.items.filter((_,i)=>k[i]&&k[i]!=='0').length;const nat=natOf(t.id);const cf=S.confirm==='del:'+t.id;
  const multi=classes().length>1;const one=multi?S.cf:effClasses()[0];
  const scope=one?[one]:effClasses();const open=scope.some(c=>isOpen(t,c));
  let stat,act,extra='';
  if(!multi||one){const [c2,l2]=clsStatus(t,one);stat=`<span class="pill ${c2}">${one&&multi?esc(one)+' ':''}${l2}</span>`;act=openCtl(t,one)}
  else{const [c2,l2]=statusOf(t,'');stat=`<span class="pill ${c2}">${l2}</span>`;
    const exp=S.mtExp===t.id||String(S.confirm||'').startsWith('open:'+t.id+'|')||S.bulk?.tid===t.id;
    act=`<button class="btn small" data-act="mt-exp" data-v="${t.id}" aria-expanded="${exp}">반별 열기·닫기 ${exp?'▴':'▾'}</button>`;
    if(exp)extra=`<tr class="mt-cls-row${open?' is-open':''}"><td colspan="6">${bulkBar(t)}<div class="mt-cls-list" role="group" aria-label="${esc(sessionLabel(t.title,20))} 반별 응시">${classes().map(c=>{const [c3,l3]=clsStatus(t,c);return `<div class="mt-cls"><b>${esc(c)}</b><span class="pill ${c3}">${l3}</span><span class="mt-cls-act">${isRel(t,c)?"":openCtl(t,c,true)}</span></div>`}).join('')}</div></td></tr>`}
  const del=cf?`<span class="confirm"><span>${delWarn(t)}</span> <button class="btn small red" data-act="del-yes" data-v="${t.id}">삭제</button><button class="btn small ghost" data-act="cancel-confirm">취소</button></span>`:moreMenu(`<button class="btn small ghost danger" data-act="del" data-v="${t.id}">시험 삭제…</button>`,'시험 '+t.title+' 더보기');
  return `<tr class="mt-row${open?' is-open':''}"><td class="mt-t"><b>${esc(t.title)}</b>${t.date?`<br><span class="muted">${esc(t.date)}</span>`:''}</td><td class="mt-s" data-l="상태">${stat}</td><td class="n mt-n" data-l="답안">${recordsFor(t.id,multi&&one?one:'').length}</td><td class="num mt-k" data-l="정답">${filled}/${t.items.length}</td><td class="mt-nat" data-l="전국 자료">${nat&&nat.some(Boolean)?'있음':'<span class="muted">없음</span>'}</td><td class="mt-a"><div class="row" style="gap:6px">${act}<button class="btn small" data-act="edit" data-v="${t.id}">편집</button>${del}</div></td></tr>${extra}`;
}
function viewManage(){
  if(S.edit)return viewEditor();
  if(S.reg)return viewRegister();// js/register.js
  const ts=manageOrder(S.cf);
  let h=`<div class="stack"><div class="card"><div class="row" style="justify-content:space-between"><div><h2>시험 회차</h2><p class="sub">회차를 만들고 정답을 넣은 뒤 응시를 열면, 학생 화면에 답안지가 나타납니다. 지금 쓰는 차시가 맨 위에 보입니다.</p></div><div class="row"><button class="btn primary" data-act="new-test">새 시험 만들기</button><button class="btn" data-act="reg-open">파일로 새 시험 만들기</button>${S.demo?'':'<button class="btn" data-act="demo-on">예시 데이터로 둘러보기</button>'}</div></div>`;
  if(!ts.length)h+=`<p class="note" style="margin-top:14px">아직 시험이 없습니다. <b>새 시험 만들기</b>를 누르면 45문항 틀이 미리 채워집니다. 영역 구분은 실제 시험지를 보고 맞춰 주세요.</p>`;
  else{
    if(classes().length>1)h+=`<p class="note" style="margin-top:14px">${S.cf?`<b>${esc(S.cf)}</b>의 상태와 단추만 보입니다. 다른 반은 위의 반 칩에서 고르세요.`:`<b>반을 고르면</b> 그 반의 응시를 줄마다 단추 하나로 열고 닫을 수 있습니다. '전체'에서는 시험마다 <b>반별 열기·닫기</b>를 눌러 반을 고릅니다.`}</p>`;
    h+=`<div class="tbl-wrap mt-wrap" style="margin-top:14px"><table class="mt-table"><thead><tr><th>시험</th><th>상태</th><th class="n">답안</th><th>정답</th><th>전국 자료</th><th><span class="sr">할 일</span></th></tr></thead><tbody>${ts.map(mtRow).join('')}</tbody></table></div>`;
  }
  h+='</div>';
  {const x={...SITE_DEFAULT,...(S.site||{})};h+=`<div class="card"><h3>사이트 제목</h3><p class="sub" style="margin-bottom:10px">학생 화면과 교사 화면 맨 위에 보이는 제목과 그 위의 작은 설명 줄입니다.</p><div class="row" style="align-items:flex-end"><label class="f" style="flex:1;min-width:160px">제목<input type="text" id="siteTitle" maxlength="40" value="${esc(x.title)}"></label><label class="f" style="flex:2;min-width:200px">학생 화면 설명 줄<input type="text" id="siteStu" maxlength="60" value="${esc(x.student_subtitle)}"></label><label class="f" style="flex:2;min-width:200px">교사 화면 설명 줄<input type="text" id="siteTch" maxlength="60" value="${esc(x.teacher_subtitle)}"></label><button class="btn primary" data-act="site-save">제목 저장</button></div></div>`}
  h+=`<p class="note">반 만들기, 학생 명단, 비밀번호 초기화는 위쪽 <button class="btn small" data-act="tab" data-v="classes">반 관리</button> 탭으로 옮겼습니다.</p>`;
  if(ts.length){
    if(!S.importTest||!D().tests[S.importTest])S.importTest=defaultTestId(effClasses());
    const it=D().tests[S.importTest];
    const pv=S.importPreview;
    h+=`<div class="grid2"><div class="card"><h3>종이 답안 입력</h3>
      <p class="sub" style="margin-bottom:10px">한 줄에 한 명씩 <span class="mono">학번 이름 답안</span> 또는 <span class="mono">학번 답안</span>으로 적습니다. 답하지 않은 문항은 0으로 적습니다. 엑셀에서 문항마다 한 칸씩 적은 표는 빈 칸을 답하지 않은 문항으로 읽으니, 점수 칸을 빼고 복사해 주세요. 반 명단에 있는 학번만 저장되며(반은 그 학생의 반으로 저장), 학생이 직접 낸 답안이 있으면 이것으로 바뀝니다.</p>
      <label class="f">이름·답안 줄이 들어갈 회차<select id="impTest" data-act="imp-test">${testList().map(t=>`<option value="${t.id}" ${t.id===S.importTest?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label>
            <textarea id="impText" rows="7" style="margin-top:10px" placeholder="${hasElectives(it)?'20315 김하늘 3152413524135241352413524135241352413524135 언매':'20315 김하늘 315241352413524135241352413524135241352413524'}">${esc(S.importText)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn" data-act="imp-parse">확인하기</button>${pv&&pv.ok.length?`<button class="btn primary imp-go" data-act="imp-save">${pv.ok.every(o=>o.tid===S.importTest)?esc(sessionLabel(it.title,20))+'에 ':''}${pv.ok.length}명 저장</button>`:''}${pv&&pv.bad.length?`<span class="sub imp-go" style="color:var(--bad)">✗ ${pv.bad.length}줄은 저장하지 않습니다</span>`:''}</div>
      ${S.impResult&&!pv?`<p class="note" role="status" style="margin-top:10px">${esc(S.impResult)}</p>`:''}
      ${pv?`<div class="imp-pv" role="status">${pv.rows.length?'':'<p class="muted">읽을 줄이 없습니다.</p>'}${pv.rows.map(o=>o.ok?`<div>✓ <span class="muted">${o.line}줄</span> ${esc(o.name)} · ${esc(o.cls||'반 없음')} · ${o.cnt}문항${o.blank?.length?` <span class="imp-warn">빈 답 ${esc(o.blank.length===D().tests[o.tid]?.items.length?'전체':noRange(o.blank))}</span>`:''}${o.el?' · '+esc(o.el):''}${o.tid!==S.importTest?' · '+esc(sessionLabel(D().tests[o.tid]?.title||'',20)):''}${o.typed?` <span class="imp-warn">적은 이름은 ${esc(o.typed)}입니다. 학번이 맞는지 확인해 주세요.</span>`:''}${impHad(o)}</div>`:`<div class="bad">✗ <span class="muted">${o.line}줄</span> ${esc(o.sid||o.text)} · ${esc(o.msg)}</div>`).join('')}${pv.dup.length?`<p class="note" style="margin-top:8px"><b>같은 학번이 두 줄 이상 있습니다(${esc(pv.dup.join(', '))}).</b> 어느 줄이 맞는지 알 수 없어 그 학번은 저장하지 않습니다. 한 줄만 남기고 다시 <b>확인하기</b>를 눌러 주세요.</p>`:''}</div>`:''}
    </div><div class="card"><h3>${esc(it.title)} 제출 현황</h3><div id="subBox">${subTable()}</div></div></div>`;
  }
  h+=`<div class="note"><b>학생에게 나눠 줄 것</b> 이 사이트 주소(교사 화면 말고 첫 화면)뿐입니다. 초기 비밀번호는 학번이고, 학생은 처음 로그인할 때 새 비밀번호를 정합니다. 학생은 학번과 비밀번호로 로그인해 자기 반에 열린 시험에 답을 내고, 결과가 공개되면 자기 결과와 누적 기록을 봅니다.</div></div>`;
  return h;
}
/* 시험 관리 '제출 현황' 표: 30줄씩, 많으면 학번·이름 찾기 */
const SUB_PAGE=30;
function subTable(){
  const rs=recordsFor(S.importTest,'');if(!rs.length)return '<p class="muted">아직 제출된 답안이 없습니다.</p>';
  const q=S.subQ,L=rs.filter(r=>nameHit(r.name,q)),no=findLine(q,rs,'');const show=L.slice(0,S.subN),rest=L.length-show.length;
  const find=rs.length>SUB_PAGE?`<div class="row" style="margin-bottom:8px"><label class="f" style="flex:1;max-width:280px">학번·이름 찾기<input type="search" id="subQ" value="${esc(S.subQ)}" autocomplete="off"></label><span class="sub" style="align-self:flex-end">${findCount(q,rs.length,L.length,show.length)}</span></div>${no?`<p class="note" role="status">${esc(no)}</p>`:''}`:'';
  return `${find}<div class="tbl-wrap"><table class="subs"><thead><tr><th>이름</th><th>경로</th><th>제출 시각</th><th><span class="sr">할 일</span></th></tr></thead><tbody>${show.map(r=>{return `<tr><td>${esc(r.name)}${r.cls?` <span class="muted">${esc(r.cls)}</span>`:''}</td><td>${r.src==='student'?'학생 직접':'교사 입력'}</td><td class="num muted">${r.at?new Date(r.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):''}</td><td><button class="btn small ghost" data-act="rm" data-v="${esc(r.path)}">지우기</button></td></tr>`}).join('')}</tbody></table></div>${rest?`<div class="row" style="margin-top:8px"><button class="btn" data-act="sub-more">더 보기 (남은 ${rest}명)</button></div>`:''}`;
}
document.addEventListener('input',e=>{const el=e.target;if(el.id!=='subQ')return;S.subQ=el.value;S.subN=SUB_PAGE;subPaint()});
/* 표만 다시 그리고 찾기 칸의 글자와 커서는 그대로 둔다(한글을 조합하는 중에 칸을 바꾸면 글자가 깨진다) */
function subPaint(){const box=$('#subBox');if(!box)return;const tmp=document.createElement('div');tmp.innerHTML=subTable();
  const nt=tmp.querySelector('.tbl-wrap'),ot=box.querySelector('.tbl-wrap');box.querySelector('.note')?.remove();const w=tmp.querySelector('.note');if(w&&ot)ot.before(w);if(nt&&ot)ot.replaceWith(nt);
  const c0=box.querySelector('.row .sub'),c1=tmp.querySelector('.row .sub');if(c0&&c1)c0.textContent=c1.textContent;
  box.querySelector('[data-act="sub-more"]')?.closest('.row').remove();const m=tmp.querySelector('[data-act="sub-more"]')?.closest('.row');if(m)box.appendChild(m)}
function viewEditor(){
  const E=S.edit;const groups=[['','공통'],...Object.keys(ELEC).map(k=>[k,k])].filter(([g])=>E.items.some(it=>(it.el||'')===g));
  const total=g=>E.items.filter(it=>(it.el||'')===g).reduce((a,it)=>a+(+it.pts||0),0);
  const totLine=groups.length>1?groups.slice(1).map(([g])=>`공통+${g} ${total('')+total(g)}점`).join(' · '):`총 ${total('')}점`;
  let rows='';let cur=null;
  E.items.forEach((it,i)=>{const g=it.el||'';if(g!==cur){cur=g;rows+=`<tr><th colspan="9" style="background:var(--omr-soft);color:var(--omr-ink)">${g?esc(g)+' ('+esc(ELEC[g])+')':'공통 과목'}</th></tr>`}
    rows+=`<tr data-i="${i}"><td style="width:62px"><input type="text" id="no-${i}" value="${esc(it.no)}" data-f="no" style="width:52px" aria-label="문항 번호"></td>
    <td><div class="bubs">${[1,2,3,4,5].map(o=>`<button class="bub" aria-pressed="${E.key[i]===String(o)}" data-act="key" data-i="${i}" data-v="${o}" aria-label="${it.no}번 정답 ${o}">${o}</button>`).join('')}</div></td>
    <td><select id="ar-${i}" data-f="area" aria-label="영역">${[...AREAS,...(AREAS.includes(it.area)?[]:[it.area])].map(a=>`<option ${a===it.area?'selected':''}>${esc(a)}</option>`).join('')}</select></td>
    <td style="min-width:150px"><input type="text" id="ty-${i}" list="dl-${esc(it.area)}" value="${esc(it.type)}" data-f="type" placeholder="유형" aria-label="문항 유형"></td>
    <td><button class="btn small" data-act="pts" data-i="${i}" aria-label="배점">${it.pts}점</button></td><td><input type="text" id="se-${i}" value="${esc(it.set||'')}" data-f="set" placeholder="지문" style="width:110px" aria-label="지문 세트"></td>
    <td class="distlab">${E.nat[i]?`전국 ${pct(E.nat[i].r)}`:''}</td><td class="distlab">${E.ex[i]?'있음':''}</td><td class="distlab">${E.tags[i]?Object.entries(E.tags[i]).map(([o,g])=>CIR[+o]+esc(g)).join(' '):''}</td></tr>`});
  return `<div class="stack"><div class="card"><div class="row" style="justify-content:space-between"><h2>${E.id?'시험 편집':'새 시험'}</h2><div class="row"><button class="btn ghost" data-act="edit-cancel">취소</button><button class="btn primary" data-act="edit-save">저장</button></div></div>
   <div class="row" style="margin-top:12px;align-items:flex-end"><label class="f" style="flex:2;min-width:220px">시험 이름<input type="text" id="edTitle" value="${esc(E.title)}" placeholder="예: 2026년 6월 고1 전국연합학력평가"></label><label class="f">시행일<input type="date" id="edDate" value="${esc(E.date)}"></label></div>
   <div class="row" style="margin-top:12px"><span class="sub">문항 틀:</span><button class="btn small" data-act="tpl" data-v="single">45문항 단일</button><span class="row" style="gap:6px"><input type="number" id="tplN" min="1" max="80" value="20" style="width:70px" aria-label="문항 수"><button class="btn small" data-act="tpl" data-v="n">문항 수로 만들기</button></span></div>
   <div class="row" style="margin-top:12px;align-items:flex-end"><span class="sub" style="align-self:center">영역 범위 지정:</span><label class="f">시작<input type="number" id="rgFrom" min="1" value="1" style="width:70px"></label><label class="f">끝<input type="number" id="rgTo" min="1" value="10" style="width:70px"></label><label class="f">영역<select id="rgArea">${AREAS.map(a=>`<option>${a}</option>`).join('')}</select></label><label class="f">유형(선택)<input type="text" id="rgType" placeholder="비우면 그대로" style="width:140px"></label><label class="f">지문 세트(선택)<input type="text" id="rgSet" placeholder="예: 독서-인문" style="width:130px"></label><button class="btn small" data-act="range">적용</button></div>
   <p class="note" style="margin-top:12px">학평의 영역 구성은 회차마다 다를 수 있으니 실제 문제지를 보고 범위를 지정하세요. 수집 파일의 <span class="mono"># 영역:</span> 줄을 아래 '전국 자료' 칸에 함께 붙여넣으면 자동으로 들어갑니다. 틀을 바꾸면 아래 정답과 유형이 초기화됩니다. 배점 단추를 누르면 2점과 3점이 바뀝니다. 현재 ${esc(totLine)}.</p></div>
   <div class="grid2"><div class="card"><h3>정답 한 번에 넣기</h3><p class="sub" style="margin-bottom:8px">문항 번호 없이 정답 숫자만 이어 붙여 적습니다. 예: 31524 13524…</p>${groups.map(([g,l])=>`<label class="f" style="margin-bottom:8px">${esc(l)} (${E.items.filter(it=>(it.el||'')===g).length}문항)<input type="text" id="bulk-${g||'c'}" class="mono" placeholder="${'31524'.repeat(3)}…"></label>`).join('')}<button class="btn" data-act="bulk">정답 채우기</button></div>
   <div class="card"><h3>전국 정답률 · 선지 비율 붙여넣기</h3><p class="sub" style="margin-bottom:8px">수집 파일 내용을 통째로 붙여넣으면 됩니다. <span class="mono"># 정답:</span>, <span class="mono"># 배점 3점 문항:</span>, <span class="mono"># 영역:</span> 줄과 <span class="mono">번호 정답률 ①~⑤ 비율</span> 줄을 모두 읽습니다. 선지 비율은 없어도 됩니다.</p><textarea id="natText" rows="5" placeholder="1 87 3 4 87 4 2&#10;2 64 10 64 8 12 6&#10;언매 35 58 6 58 20 9 7">${esc(S.natText)}</textarea><div class="row" style="margin-top:8px"><button class="btn" data-act="nat-apply">전국 자료 적용</button>${E.nat.some(Boolean)?'<button class="btn ghost small" data-act="nat-clear">전국 자료 지우기</button>':''}</div><p class="sub" style="margin-top:6px">전국 정답률은 결과를 공개한 뒤에, 선지 비율은 정답·해설을 공개한 뒤에 학생에게 보입니다. 선지 비율만 봐도 정답을 짐작할 수 있기 때문입니다.</p></div></div>
   <div class="card"><h3>문항별 해설 붙여넣기</h3><p class="sub" style="margin-bottom:8px">해설지 내용을 붙여넣습니다. 각 문항은 <span class="mono">[1]</span> 또는 <span class="mono">1.</span>처럼 번호로 시작하는 줄에서 시작하고, 다음 번호가 나올 때까지가 그 문항의 해설입니다. 본문에 1) 2) 같은 목록이 있으면 문항 줄을 <span class="mono">[1] 정답 ③</span>처럼 적는 편이 가장 정확합니다. 해설은 <b>정답·해설을 공개한 뒤</b>에 학생 화면의 틀린 문항 아래에 나타납니다.</p><textarea id="exText" rows="6" placeholder="[1] 정답 ③ 2문단에서 … &#10;[2] 정답 ① …">${esc(S.exText||'')}</textarea><div class="row" style="margin-top:8px"><button class="btn" data-act="ex-apply">해설 적용</button><span class="sub">${E.ex.filter(Boolean).length}문항에 해설이 있습니다</span>${E.ex.some(Boolean)?'<button class="btn ghost small" data-act="ex-clear">해설 지우기</button>':''}</div></div>
   <div class="card"><h3>오답 선지 오류 유형</h3><p class="sub" style="margin-bottom:8px">문항마다 오답 선지에 '왜 틀린 선지인지' 꼬리표를 붙입니다. 한 줄에 한 문항: <span class="mono">번호 ②과잉 추론 ④사실 불일치</span>. 학생이 고른 오답의 꼬리표가 쌓이면 독해 습관이 보입니다. 정답·해설을 공개하기 전까지 교사만 봅니다.</p><p class="sub" style="margin-bottom:8px">기본 꼬리표: ${ERR.map(x=>`<span class="pill" style="color:var(--ink2)" data-tip="${esc(ERR_DESC[x])}">${esc(x)}</span>`).join(' ')} (다른 이름도 쓸 수 있음)</p><textarea id="tagText" rows="5" placeholder="3 ①사실 불일치 ②과잉 추론 ④관계 왜곡 ⑤부분 오류">${esc(S.tagText||'')}</textarea><div class="row" style="margin-top:8px"><button class="btn" data-act="tag-apply">오류 유형 적용</button><span class="sub">${E.tags.filter(Boolean).length}문항에 꼬리표가 있습니다</span>${E.tags.some(Boolean)?'<button class="btn ghost small" data-act="tag-clear">꼬리표 지우기</button>':''}</div></div>
   <div class="card"><h3>문항표</h3><div class="tbl-wrap"><table class="ed"><thead><tr><th>번호</th><th>정답</th><th>영역</th><th>유형</th><th>배점</th><th>세트</th><th>전국</th><th>해설</th><th>오류 유형</th></tr></thead><tbody>${rows}</tbody></table></div>
   ${AREAS.map(a=>`<datalist id="dl-${a}">${TYPES[a].map(x=>`<option value="${esc(x)}"></option>`).join('')}</datalist>`).join('')}</div></div>`;
}

/* ---------- 이벤트 ---------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b||b.tagName==='SELECT')return;
  const act=b.dataset.act,v=b.dataset.v;
  switch(act){
    case 'tab':{const from=S.tab;S.tab=v;S.preview=false;S.confirm=null;S.bulk=null;render();if(from!==v&&$('#app').getBoundingClientRect().top<0)scrollTo({top:0,behavior:'instant'})}break;// 화면 안의 바로 가기로 넘어가도 맨 위부터
    case 'sel-test':S.selTest=v;render();break;
    case 'sort':S.sortBy=v;renderKeep();break;// 옆으로 밀어 둔 표가 처음 칸으로 돌아가지 않게
    case 'demo-on':if(!(S.session&&S.teacher))break;S.demo=makeDemo();S.selTest=null;render();break;
    case 'demo-off':S.demo=null;S.selTest=null;S.edit=null;render();break;
    case 'copy-fb':copy($('#fbText').value,$('#fbText'));break;
    // '공개 자료 갱신': 이미 결과를 공개한 반의 학생용 반 통계만 다시 계산한다(공개하지 않은 반은 건드리지 않는다).
    case 'open-ask':S.confirm='open:'+v;render();see('#app .confirm');break;
    case 'bulk-ask':{const [id,a]=v.split('|');b.disabled=true;if(!(await freshLoad())){render();break}S.bulk={tid:id,act:a,sel:bulkStart({id,...D().tests[id]},a)};S.confirm=null;render();see('.bulk-box');break}
    case 'bulk-cancel':S.bulk=null;render();break;
    case 'bulk-go':await bulkGo();break;
    case 'mt-exp':S.mtExp=S.mtExp===v?null:v;S.confirm=null;render();break;
    case 'open':{const [id,c]=v.split('|');S.confirm=null;if(!c){toast('반을 먼저 만들어 주세요');break}const at=spotSig();b.disabled=true;if(!(await freshLoad())){render();break}// 다른 기기에서 이미 공개했을 수 있으니 지금 상태로 판단한다
      if(D().tests[id]&&isRel(D().tests[id],c)){toast(c+'에는 이미 결과를 공개했습니다. 다시 열려면 반 분석에서 결과 공개를 먼저 취소하세요');render();break}if(isHiddenCls(c)){toast('숨긴 반에는 응시를 열 수 없습니다. 반 관리에서 다시 보이게 해 주세요');break}// 응시를 연 시험이 '지금 시험'이 되게 반 분석·학생 리포트·종이 답안·내보내기·실시간 현황의 선택을 옮긴다(새로고침하지 않아도).
      if(await api(async()=>chk(await sb.from('test_class').upsert({test_id:id,class_id:clsId(c),is_open:true},{onConflict:'test_id,class_id'})),c+' 응시를 열었습니다',()=>isOpen(D().tests[id],c)))goOpened(id,at);else if(!S.confirm&&!S.edit){if(spotSig()===at)S.confirm='open:'+v;render()}break}// 못 했으면 '열기'를 다시 누를 수 있게
    case 'close':{const [id,c]=v.split('|');await api(async()=>chk(await sb.from('test_class').update({is_open:false,closed_once:true}).eq('test_id',id).eq('class_id',clsId(c))),c+' 응시를 닫았습니다',()=>!isOpen(D().tests[id],c));break}
    case 'del':b.disabled=true;if(await freshLoad())S.confirm='del:'+v;render();break;// 지금 답안 수를 보고 정하게
    case 'del-yes':S.confirm=null;await api(async()=>chk(await sb.from('tests').delete().eq('id',v)),'시험과 그 답안을 지웠습니다',()=>!D().tests[v]);break;
    case 'cancel-confirm':S.confirm=null;render();break;
    case 'rm':{const tid=S.importTest;b.disabled=true;if(!(await freshLoad())){render();break}const r=recordsFor(tid,'',true).find(x=>x.path===v);if(!r){render();toast('이미 지운 답안입니다');break}// 지금 공개·응시 상태로 안내한다
      if(!await ask({title:`${sessionLabel(D().tests[tid].title,20)} 답안 지우기`,msg:`${r.name} 학생의 답안을 지웁니다. ${rmWarn(tid,r.cls)}`,ok:'답안 지우기',danger:true})){render();break}
      if(!await api(async()=>chk(await sb.from('submissions').delete().eq('test_id',tid).eq('student_id',v.split('/')[1])),'답안을 지웠습니다',()=>!recordsFor(tid,'',true).some(x=>x.path===v),true))render();break}// 못 지웠으면 단추를 다시 누를 수 있게
    case 'new-test':startEdit(null);render();break;
    case 'edit':b.disabled=true;if((await freshLoad())&&D().tests[v])startEdit(v);render();break;
    case 'edit-cancel':if(editDirty()&&!(await ask({title:'저장하지 않고 나가기',msg:'고친 내용이 아직 저장되지 않았습니다. 버리고 나갈까요?',ok:'버리고 나가기',danger:true})))break;S.edit=null;render();break;
    case 'tpl':{const n=+($('#tplN')?.value||20),E=S.edit;const had=[[E.key.some(k=>k&&k!=='0'),'정답'],[E.nat.some(Boolean),'전국 자료'],[E.ex.some(Boolean),'해설'],[E.tags.some(Boolean),'오답 꼬리표']].filter(x=>x[0]).map(x=>x[1]);
      if(had.length&&!await ask({title:'문항 틀 새로 만들기',msg:`문항을 새로 만들면 이 편집 화면에 넣어 둔 ${had.join('·')}·영역·유형이 모두 비워집니다. 저장하기 전에 '취소'로 편집을 닫으면 되돌릴 수 있습니다.`,ok:'비우고 새로 만들기',danger:true}))break;
      if(S.edit!==E)break;S.edit.items=newItems(v,Math.min(80,Math.max(1,n)));S.edit.key=Array(S.edit.items.length).fill('0');S.edit.nat=[];S.edit.ex=[];S.edit.tags=[];render();break}
    case 'key':{const i=+b.dataset.i;S.edit.key[i]=S.edit.key[i]===v?'0':v;b.parentElement.querySelectorAll('.bub').forEach(x=>x.setAttribute('aria-pressed',S.edit.key[i]===x.dataset.v));break}
    case 'pts':{const i=+b.dataset.i;const it=S.edit.items[i];it.pts=it.pts===3?2:3;renderKeep();break}
    case 'bulk':{const E=S.edit;let n=0;const off=[],bl=[];for(const g of ['','화작','언매']){const el=$('#bulk-'+(g||'c'));if(!el||!el.value.trim())continue;const F=fillKey(E.items,[...E.key],el.value,g);if(F.bad){toast(`${g?g+' ':''}정답 칸에 1~5가 아닌 숫자(${F.bad.join(', ')})가 있어 채우지 않았습니다. 문항 번호는 빼고 정답만 이어서 적어 주세요`);return}if(F.over){toast(`${g?g+' ':''}읽은 정답이 ${F.got}개로 문항 ${F.need}개보다 많아 채우지 않았습니다. 문항 번호나 배점은 빼고 정답만 넣어 주세요`);return}}for(const g of ['','화작','언매']){const el=$('#bulk-'+(g||'c'));if(!el||!el.value.trim())continue;const F=fillKey(E.items,E.key,el.value,g);n+=F.n;bl.push(...(F.blank||[]));if(F.got!==F.need)off.push(`${g?g+' ':''}읽은 정답 ${F.got}개, 문항 ${F.need}개`)}renderKeep('bulk-');toast(n+'문항 정답을 채웠습니다'+(bl.length?`. 정답을 비워 둔 문항: ${noRange(bl)}`:'')+(off.length?`. 개수가 다릅니다(${off.join(' · ')}). 빠뜨리거나 잘못 더 넣은 숫자가 없는지 확인해 주세요`:''));break}
    case 'nat-apply':{S.natText=$('#natText').value;if(!await sessionOk(S.natText))break;const res=parseNat(S.edit,S.natText);if(res.ok||res.meta)pasteUsed('nat','natText');renderKeep('natText');toast(res.ok+'문항 적용'+(res.meta?' · '+res.meta:'')+(res.bad.length?`, 읽지 못한 줄 ${res.bad.length}개(${res.bad.slice(0,3).join(', ')})`:'')+(res.odd.length?`. 확인이 필요한 문항이 있습니다 - ${oddText(res.odd)}`:'')+(rangeWarn(res)?'. '+rangeWarn(res):'')+exWarn(exMismatch(S.edit)));break}
    case 'nat-clear':S.edit.nat=[];renderKeep();break;
    case 'range':{const E=S.edit;const a=+$('#rgFrom').value,z=+$('#rgTo').value,ar=$('#rgArea').value,ty=$('#rgType').value.trim(),se=$('#rgSet').value.trim();let n=0;E.items.forEach(it=>{const no=parseInt(it.no,10);if(no>=Math.min(a,z)&&no<=Math.max(a,z)){it.area=ar;if(ty)it.type=ty;if(se)it.set=se;n++}});renderKeep('rg');toast(n+'문항을 '+ar+josa(ar,'으로/로')+' 지정했습니다');break}
    case 'ex-apply':{S.exText=$('#exText').value;if(!await sessionOk(S.exText))break;const r=parseEx(S.edit,S.exText);if(r.n)pasteUsed('ex','exText');renderKeep('exText');toast(r.n?r.n+'문항에 해설을 넣었습니다'+(r.none.length?` · 해설이 없는 문항: ${r.none.length>8?r.none.length+'개':r.none.join(', ')+'번'}`:'')+exWarn(r.mismatch)+(r.cut.length?` · 너무 길어 뒷부분을 자른 문항: ${r.cut.join(', ')}번`:'')+(r.stray.length?` · 번호가 두 번 나오거나 시험에 없어 앞 문항 해설에 붙은 글: ${r.stray.join(', ')}번`:''):'문항 번호를 찾지 못해 해설을 넣지 않았습니다. 각 문항을 [1] 또는 1.처럼 번호로 시작해 주세요');break}
    case 'ex-clear':S.edit.ex=[];renderKeep();break;
    case 'tag-apply':{S.tagText=$('#tagText').value;const r=parseTags(S.edit,S.tagText);if(r.n)pasteUsed('tag','tagText');renderKeep('tagText');toast(r.n+'문항에 꼬리표를 넣었습니다'+(r.onKey.length?` · 정답 선지라서 뺀 꼬리표: ${noRange(r.onKey)}. 번호나 정답이 맞는지 확인해 주세요`:'')+(r.dup.length?` · 같은 선지를 두 번 적어 뒤의 것만 남은 문항: ${noRange(r.dup)}`:'')+(r.bad.length?` · 읽지 못한 줄 ${r.bad.length}개(${r.bad.slice(0,3).join(', ')})`:''));break}
    case 'tag-clear':S.edit.tags=[];renderKeep();break;
    case 'hid-toggle':S.showHidden=!S.showHidden;lsSet('gb-show-hidden',S.showHidden);render();break;
    case 'cf':{const was=S.cf;S.cf=v;lsSet('omr-cf',v);followOpen(v,was)}S.selStudent=null;S.bulk=null;S.confirm=null;/* 안 보이는 물음이 남으면 저절로 새로 읽기(stageOk)도 멈춘다 */if(S.stuF)S.stuF.cls=S.stuF.q='';FR.tf.cls=FR.tf.q='';FR.tf.n=FR_PAGE;render();break;// 앞 반에서 찾던 말이 남아 새 반 표가 텅 비지 않게
    case 'site-save':{const v2={title:normName($('#siteTitle').value),student_subtitle:normName($('#siteStu').value),teacher_subtitle:normName($('#siteTch').value)};if(!v2.title){toast('제목을 적어 주세요');break}await api(async()=>chk(await sb.from('site_settings').update({...v2,updated_at:nowIso()}).eq('id',1).select()).length||(()=>{throw new Error('설정 표가 없습니다. Supabase에서 최신 schema.sql을 다시 실행해 주세요')})(),'제목을 저장했습니다');break}
    case 'qr':openQr();break;
    case 'reload':if(S.loadErr&&S.session){await afterLogin(S.session);break}S.ready=false;render();try{await load();toast('새로 불러왔습니다')}catch(e){console.error(e);if(S.session)toast('새로 불러오지 못해 전에 읽은 자료를 보여 드립니다. 인터넷 연결을 확인해 주세요')}S.ready=true;render();break;
    case 'logout':S.session=null;S.teacher=false;S.lgMsg='';renderTabs();$('#app').innerHTML='<div class="card empty"><h2>로그아웃하는 중입니다</h2><p>로그인 화면이 나올 때까지 창을 닫지 마세요.</p></div>';await sb.auth.signOut({scope:'local'});/* 이 기기만. 기본값은 모든 기기의 로그인을 푼다 */S.live={tests:{},keys:{},stats:{},subs:{},manual:{},config:{},roster:{}};render();break;
    case 'edit-save':await saveEdit();break;
    case 'imp-parse':S.importText=$('#impText').value;b.disabled=true;if(!(await freshLoad())){render();break}S.importPreview=parseImport(S.importText,S.importTest);S.impResult='';render();see('.imp-pv');break;
    case 'sub-more':S.subN+=SUB_PAGE;render();break;
    case 'imp-save':await saveImport();break;
  }
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.dataset&&el.dataset.bulkCls!=null&&S.bulk){S.bulk.sel[el.dataset.bulkCls]=el.checked;render();return}
  if(el.id==='stuSel'){frSwitch('stu',el.value);return}
  if(el.id==='stuCf'){S.stuF.cls=el.value;const L=recordsFor(S.selTest).filter(r=>!el.value||r.cls===el.value);if(L.length&&!L.some(r=>r.name===S.selStudent)){frSwitch('stu',L[0].name);return}render();return}// js/feedback.js: 저장 안 된 한마디가 있으면 먼저 묻는다
  if(el.id==='impTest'){S.importTest=el.value;S.importPreview=null;S.impResult='';S.subQ='';S.subN=SUB_PAGE;render();return}
  if(S.edit){const tr=el.closest('tr[data-i]');if(tr&&el.dataset.f){const it=S.edit.items[+tr.dataset.i];it[el.dataset.f]=el.value.trim();if(el.dataset.f==='area'){const ty=$('#ty-'+tr.dataset.i);if(ty)ty.setAttribute('list','dl-'+el.value)}}}
});
document.addEventListener('input',e=>{
  const el=e.target;
  // 확인한 뒤에 글을 고치면 옛 확인 결과와 저장 단추를 치운다(고친 줄이 저장되지 않은 채 지워지지 않게)
  if(el.id==='impText'){S.importText=el.value;if(S.importPreview){S.importPreview=null;document.querySelectorAll('.imp-pv,.imp-go').forEach(x=>x.remove())}}
  if(el.id==='natText')S.natText=el.value;
  if(el.id==='exText')S.exText=el.value;
  if(el.id==='tagText')S.tagText=el.value;
  if(S.edit){if(el.id==='edTitle')S.edit.title=el.value;if(el.id==='edDate')S.edit.date=el.value;const tr=el.closest('tr[data-i]');if(tr&&el.dataset.f&&el.tagName==='INPUT')S.edit.items[+tr.dataset.i][el.dataset.f]=el.value}
});
function afterRender(){
  // 시험 칩 상자: 고른 칩이 보이게 스크롤하고, 넘길 것이 있으면 안내 줄을 보인다
  for(const g of document.querySelectorAll('#app .tp-grid')){
    const c=g.querySelector('[aria-pressed="true"]');if(c)g.scrollTop=revealScroll(g.scrollTop,g.clientHeight,c.offsetTop,c.offsetHeight);
    g.classList.toggle('is-scroll',g.scrollHeight>g.clientHeight+2);
  }
}
/* 휴대폰에서 칩을 길게 누르면 전체 제목(data-tip)을 보여 준다. 길게 누른 뒤 손을 떼도 칩이 눌리지 않게 한다. */
{let lp=null,lpDone=false,p0=null;
  document.addEventListener('pointerdown',e=>{const el=e.target.closest?.('.tp-chip');if(!el||e.pointerType==='mouse')return;lpDone=false;clearTimeout(lp);p0=[e.clientX,e.clientY];
    lp=setTimeout(()=>{lpDone=true;showTip({target:el,clientX:p0[0],clientY:p0[1]});setTimeout(()=>{const t=$('#tip');if(t)t.hidden=true},2500)},500)});
  document.addEventListener('pointermove',e=>{if(p0&&Math.hypot(e.clientX-p0[0],e.clientY-p0[1])>10)clearTimeout(lp)},true);
  for(const ev of ['pointerup','pointercancel'])document.addEventListener(ev,()=>{clearTimeout(lp);p0=null},true);
  document.addEventListener('click',e=>{if(lpDone&&e.target.closest?.('.tp-chip')){lpDone=false;e.stopImmediatePropagation();e.preventDefault()}},true);
  document.addEventListener('contextmenu',e=>{if(e.target.closest?.('.tp-chip'))e.preventDefault()});}

/* ---------- 저장 동작 ---------- */
/* 다른 차시 파일을 붙이려 하면 먼저 묻는다(파일 첫 줄의 차시와 시험 이름의 차시를 견줌) */
async function sessionOk(text){const w=wrongSession(S.edit?.title,text);return !w||await ask({title:'다른 차시 파일 같습니다',msg:`붙여넣은 글은 ${w.file}차시 자료인데, 지금 고치는 시험은 ${w.test}차시입니다. 그래도 넣을까요?`,ok:'그래도 넣기',danger:true})}
const exWarn=nos=>nos.length?` · 해설의 정답이 입력한 정답과 다른 문항: ${noRange(nos)}${nos.length>=3?'. 해설과 정답이 같은 차시 자료인지 확인해 주세요':''}`:'';
async function saveEdit(){
  const E=S.edit;if(!E.title.trim()){toast('시험 이름을 적어 주세요');$('#edTitle')?.focus();return}
  if(E.title.trim().length>100){toast(`시험 이름은 100자까지 적을 수 있습니다(지금 ${E.title.trim().length}자). 조금 줄여 주세요`);$('#edTitle')?.focus();return}
  const left=pasteLeft();
  if(left.length&&!await ask({title:'아직 넣지 않은 글이 있습니다',msg:`${left.map(x=>`'${x[0]}'`).join(', ')} 칸에 적은 글이 아직 문항에 들어가지 않았습니다. 이대로 저장하면 그 글은 빠집니다. 넣으려면 취소하고 ${left.map(x=>`'${x[1]}'`).join(', ')} 단추를 먼저 누르세요.`,ok:'빼고 저장',danger:true}))return;
  // 번호가 비었거나 겹치면 학생 답안지에 '?'번·같은 번호가 둘 나오고, 해설·전국 자료도 앞의 문항에만 붙는다
  const nos=E.items.map(it=>(it.el||'')+'|'+String(it.no||'').trim()),empty=nos.map((x,i)=>/\|\??$/.test(x)?i+1:0).filter(Boolean),dup=[...new Set(nos.filter((x,i)=>!/\|\??$/.test(x)&&nos.indexOf(x)!==i).map(x=>x.split('|')[1]))];
  if((empty.length||dup.length)&&!await ask({title:'문항 번호 확인',msg:`${[empty.length?`문항표의 ${empty.join(', ')}번째 줄은 번호가 비어 있습니다`:'',dup.length?`${dup.join(', ')}번이 두 번 이상 있습니다`:''].filter(Boolean).join('. ')}. 학생 답안지에도 이대로 나오고, 해설이나 전국 자료를 붙여넣으면 다른 문항에 들어갈 수 있습니다. 취소하고 문항표의 번호 칸을 고쳐 주세요.`,ok:'그래도 저장',danger:true}))return;
  if(S.editSaving)return;S.editSaving=true;
  try{
    if(!(await freshLoad()))return;
    // 같은 시험을 다른 화면(휴대폰·다른 컴퓨터)에서 먼저 고쳤으면 말없이 덮어쓰지 않는다
    const now=E.id&&!S.demo?(D().tests[E.id]?editSig(editFrom(E.id)):'지움'):E.base;
    if(now!==E.base&&!(now!=='지움'&&savedMine(E.id,E.sent))){
      if(!await ask({title:now==='지움'?'다른 화면에서 지운 시험':'다른 화면에서 먼저 고친 시험',msg:now==='지움'?'편집하는 동안 다른 화면에서 이 시험을 지웠습니다. 저장하면 시험이 다시 만들어지지만, 지워진 답안은 돌아오지 않습니다.':'편집을 연 뒤에 다른 화면(휴대폰이나 다른 컴퓨터)에서 이 시험을 고쳤습니다. 저장하면 그 내용이 지금 화면의 내용으로 바뀝니다. 다른 화면의 내용을 보려면 취소를 누르고 편집을 닫았다가 다시 여세요.',ok:'그래도 저장',danger:true}))return;
      E.base=now}
  }finally{S.editSaving=false}
  const id=E.id||(E.newId=E.newId||newUuid());// 저장이 중간에 실패해 다시 눌러도 같은 시험으로
  const items=E.items.map(it=>({no:String(it.no||'').trim()||'?',area:it.area||'기타',type:(it.type||'').trim(),pts:+it.pts||2,set:(it.set||'').trim()}));
  const nat=E.nat.some(Boolean)?items.map((_,i)=>E.nat[i]||null):null;
  const ex=E.ex.some(Boolean)?items.map((_,i)=>E.ex[i]||null):null;
  const tags=E.tags.some(Boolean)?items.map((_,i)=>E.tags[i]||null):null;
  // 응시 중이면 아직 아무도 안 냈어도 묻는다: 지금 답을 쓰는 학생은 제출이 한 번 막히고 새로고침해야 낼 수 있다
  {const old=E.id&&D().tests[E.id],n0=old?.items?.length,had=old?recordsFor(E.id,'',true).length:0,on=old?liveClasses().filter(c=>isOpen(old,c)):[];
  if(old&&n0!==items.length&&(had||on.length)&&!await ask({title:had?'답안이 있는 시험의 문항 수':'응시 중인 시험의 문항 수',msg:`${had?`이미 ${had}명이 답을 낸 시험입니다. `:''}${on.length?`지금 ${on.join(', ')}에서 응시 중입니다. 답을 쓰던 학생은 새로고침한 뒤 다시 확인하고 내야 합니다. `:''}문항을 ${n0}개에서 ${items.length}개로 바꾸면, ${had?'낸':'쓰던'} 답은 1번부터 차례대로 맞춥니다. 중간 문항을 빼면 그 뒤 답이 한 칸씩 밀려 채점됩니다. 저장할까요?`,ok:'문항 수 바꿔 저장',danger:true}))return}
  // 공개한 시험의 정답이 비면 그 문항은 채점에서 빠지고, 학생에게는 틀린 문항이 없는 것처럼 보인다
  const T0=E.id&&D().tests[E.id],relTo=T0?allClasses().filter(c=>isRel(T0,c)):[],k0=relTo.length?keyOf(E.id):[],gone=relTo.length?items.filter((_,i)=>(E.key[i]||'0')==='0'&&k0[i]&&k0[i]!=='0').map(x=>x.no):[];
  if(gone.length&&!await ask({title:'공개한 시험의 정답이 비었습니다',msg:`이미 결과를 공개한 반(${relTo.join(', ')})이 있는데 ${noRange(gone)}의 정답이 비어 있습니다. 저장하면 이 문항은 맞게 답한 학생도 점수를 받지 못하고, 학생의 맞음·틀림 목록에서도 빠집니다. 그래도 저장할까요?`,ok:'비운 채로 저장',danger:true}))return;
  const was=scoreSig(E.id),sent=editSig(E);
  const mine=E.sent={top:canon([E.title.trim(),E.date||'',items]),key:canon([E.key.join(''),nat,ex,tags]),top0:topSig(id),key0:keySig(id)};
  const ok=await api(async()=>{
    chk(await sb.from('tests').upsert({id,title:E.title.trim(),test_date:E.date||null,items,updated_at:nowIso()}));
    chk(await sb.from('test_keys').upsert({test_id:id,answers:E.key.join(''),nat,ex,tags,updated_at:nowIso()}));
  },'저장했습니다',()=>savedAll(id,mine),true);
  if(ok){
    // 저장을 기다리는 사이 더 고쳤으면 편집을 닫지 않는다. 다른 시험 편집을 열었으면 그 편집을 건드리지 않는다.
    if(S.edit===E&&editSig(E)!==sent){E.id=id;E.sig0=sent;if(D().tests[id])E.base=editSig(editFrom(id));toast('저장했습니다. 그 뒤에 고친 내용은 아직 저장되지 않았으니 저장을 한 번 더 눌러 주세요')}
    else if(S.edit===E){S.edit=null;S.selTest=id;S.importTest=id}
    render();await relIfRescored(id,was)}
}
/* 채점에 쓰이는 것(정답·배점)만 모은 글. 결과를 공개한 뒤 정답을 고치면 학생 점수는 바로 바뀌지만 반 평균·문항 정답률은
   공개할 때 저장한 값이라, 고친 정답으로 다시 계산해 둔다(relIfRescored). */
const scoreSig=id=>{const t=id&&D().tests[id];return t?keyOf(id).join('')+'|'+t.items.map(x=>x.pts||2).join(''):null};
/* quiet: 안내를 띄우지 않고 글로 돌려준다(파일 등록은 여러 시험의 안내를 한 번에 모아 띄운다) */
async function relIfRescored(id,was,quiet){
  const t=D().tests[id];if(was==null||!t||S.demo||scoreSig(id)===was)return '';
  const cs=allClasses().filter(c=>isRel(t,c));if(!cs.length)return '';
  // 이미 다시 푼 학생은 새로 틀린 문항을 다시 풀 수 없다(다시 풀기는 한 번): 선생님이 설명할 수 있게 몇 명·몇 번인지 알린다
  let nw=0;const nos=new Set();if(was.split('|')[0]!==keyOf(id).join(''))for(const c of cs)if(!frKeyRel(id,c))for(const r of recordsFor(id,c)){const x=frNewWrong(id,keyOf(id),r);if(x.length){nw++;x.forEach(i=>nos.add(i))}}
  const late=nw?`. 이미 다시 푼 ${nw}명은 새로 틀린 문항(${noRange([...nos].sort((a,b)=>a-b).map(i=>t.items[i].no))})을 다시 풀 수 없으니 수업에서 설명해 주세요`:'';
  // 저장해 둔 한마디에 정답이 바뀐 문항 번호가 적혀 있으면 내용이 맞지 않을 수 있다
  const k0=was.split('|')[0],k1=keyOf(id),ch=t.items.filter((x,i)=>(k0[i]||'0')!==(k1[i]||'0')).map(x=>x.no),fbn=ch.length?Object.entries(FR.fb).filter(([k,v])=>k.startsWith(id+'|')&&ch.some(n=>new RegExp(`(^|\\D)${String(n).replace(/[^0-9A-Za-z가-힣]/g,'\\$&')}\\s*번`).test(v.body||''))).length:0;
  const fbm=fbn?`. 정답이 바뀐 문항 번호가 적힌 한마디가 ${fbn}개 있으니 내용을 확인해 주세요`:'';
  const msg=`정답·배점이 바뀌어 이미 공개한 반(${cs.join(', ')})의 반 평균도 다시 계산했습니다${late}${fbm}`;
  const ok=await api(()=>saveRelStats(id,cs),quiet?undefined:'저장했습니다. '+msg);if(ok)return msg;
  const no="반 평균은 다시 계산하지 못했으니, 인터넷 연결을 확인하고 반 분석에서 '반 평균 다시 계산'을 눌러 주세요";
  if(!quiet&&S.session){render();toast('시험은 저장했습니다. '+no)}
  return no;
}
/* 저장하지 않은 글(시험 편집, 종이 답안, 선생님 한마디)이 있을 때 창을 닫거나 새로고침하면 브라우저가 먼저 묻는다 */
window.addEventListener('beforeunload',e=>{if(S.demo)return;if(editDirty()||S.importText.trim()||Object.keys(FR.draft).some(fbDirty)){e.preventDefault();e.returnValue=''}});
/* parseNat·parseEx는 js/logic.js에 있다(테스트에서도 같은 코드를 쓴다). */
function parseTags(E,text){
  let n=0;const bad=[],onKey=[],dup=[],got={};// got: 이 글에서 이미 읽은 문항(한 문항을 두 줄에 나눠 적으면 합친다)
  for(const raw of tidy(text).split(/\n/)){const line=raw.trim();if(!line)continue;const no=line.slice(0,12);
    const m=line.match(/^\[?\s*(\d{1,2})\s*\]?\s*번?\s*[.:：]?\s*(?=[\s①-⑤])(.+)$/);const i=m?E.items.findIndex(it=>String(it.no)===m[1]&&!it.el):-1;
    if(i<0){bad.push(no);continue}
    const rest=m[2].replace(/(^|[\s,;\/])([1-5])\s*[:：)]\s*/g,(x,p,d)=>p+CIR[+d]);const o={};let wait=[];// wait: '①② 과잉 추론'처럼 꼬리표 하나를 함께 쓰는 앞 선지들
    for(const part of rest.split(/(?=[①②③④⑤])/)){const k=CIR.indexOf(part[0]);if(k<1)continue;const tg=part.slice(1).replace(/^[\s:：·ㆍ,;\/]+/,'').replace(/[\s·ㆍ,;\/]+$/,'').trim();wait.push(k);if(!tg)continue;
      for(const x of wait){if(String(x)===E.key[i]){if(!onKey.includes(m[1]))onKey.push(m[1])}else{const was=o[x]||got[i]?.[x];if(was&&was!==tg&&!dup.includes(m[1]))dup.push(m[1]);o[x]=tg}}wait=[]}
    if(wait.length&&Object.keys(o).length)bad.push(no);// 꼬리표 없이 남은 선지
    if(Object.keys(o).length){if(!got[i])n++;got[i]=E.tags[i]={...got[i],...o}}else if(!onKey.includes(m[1]))bad.push(no)}
  return {n,bad,onKey,dup};
}
/* 종이 답안 미리 보기: 줄마다 판정은 js/tools-logic.js importPlan(명단의 실제 반, 명단에 없는 학번·같은 학번 두 줄은 ✗).
   명단 = 반이 있는 학생(rosterIndex) + 반 없는 학생(S.idx, 실제 자료일 때). */
function impRoster(){const o={};for(const x of Object.values(S.idx.studentById||{}))o[x.sid]={name:x.name,cls:''};
  for(const [sid,p] of Object.entries(rosterIndex()))o[sid]={name:p.name,cls:p.cls};return o}
function parseImport(text,tid){
  const tests={};for(const [id,t] of Object.entries(D().tests))tests[id]={title:t.title,items:t.items};
  return importPlan(text,{tid,tests,roster:impRoster(),decode:x=>JSON.parse(unb64u(x))});
}
/* 이미 낸 답안이 있는 학생이면, 저장할 때 바뀐다는 것을 줄마다 알린다(학번을 잘못 적어 다른 학생 답을 덮는 일 막기) */
function impHad(o){
  const old=recordsFor(o.tid,'',true).find(r=>r.name.split(' ')[0]===o.sid);if(!old)return '';
  return old.a===o.a?' <span class="muted">이미 낸 답과 같음</span>':' <span class="imp-warn">이미 낸 답이 이 답으로 바뀝니다.</span>';
}
async function saveImport(){
  const pv=S.importPreview,src=S.importText;if(!pv)return;
  if(S.demo){toast('예시 데이터에서는 저장되지 않습니다');return}
  if(!(await freshLoad()))return;// 그사이 공개된 반인지 지금 상태로 묻는다
  const skipped=pv.bad.map(r=>({sid:r.sid,line:r.line})),rows=[];
  for(const o of pv.ok){const st=S.idx.studentBySid[o.sid];if(!st){skipped.push({sid:o.sid,line:o.line});continue}rows.push({test_id:o.tid,student_id:st.id,answers:o.a,src:'teacher',submitted_at:nowIso()})}
  if(!rows.length){S.impResult=importResultMsg(0,skipped);toast(S.impResult);render();return}
  const rel=await impReleasedAsk(rows);if(rel===null)return;// 결과를 공개한 반 학생이 있으면 먼저 묻는다
  // 결과 알림은 저장(과 공개 자료 갱신)이 모두 끝난 뒤 한 번만: 'N명 저장, M명 건너뜀(학번…)'
  const ok=await api(async()=>chk(await sb.from('submissions').upsert(rows,{onConflict:'test_id,student_id'})));
  if(!ok)return;
  let extra='';if(rel.length)extra=(await api(async()=>{for(const [tid,cs] of rel)await saveRelStats(tid,cs)}))?'공개 자료도 갱신했습니다':'공개 자료는 갱신하지 못했습니다';
  if(S.importText===src)S.importText='';if(S.importPreview===pv)S.importPreview=null;// 기다리는 사이 새로 적은 줄은 남긴다
  S.impResult=importResultMsg(rows.length,skipped,extra);render();toast(S.impResult);
}
/* 이미 결과를 공개한 반의 학생용 반 통계(반 평균·문항 정답률)를 지금 답안으로 다시 계산해 저장한다. 공개 여부·공개 시각은 그대로 둔다. */
async function saveRelStats(tid,cs){
  const t=D().tests[tid];if(!t)return;const key=keyOf(tid);
  for(const c of cs){if(!isRel(t,c))continue;const rs=recordsFor(tid,c);const stats=rs.length?toStats(analyze(t,key,rs)):null;
    chk(await sb.from('test_class').update({stats}).eq('test_id',tid).eq('class_id',clsId(c)))}
}
/* 종이 답안 저장 전: 결과를 이미 공개한 반 학생이 있으면 화면 안 확인 상자로 묻는다(parseImport·saveImport와 따로 둔 도우미).
   돌려주는 값: null=취소, []=그냥 저장(공개한 반이 없거나 '저장만'), [[시험id,[반…]],…]=저장 뒤 그 반들의 공개 자료도 갱신 */
async function impReleasedAsk(rows){
  const hit={};const cName={};for(const [n,id] of Object.entries(S.idx.classByName))cName[id]=n;
  for(const r of rows){const t=D().tests[r.test_id];const c=cName[S.idx.studentById[r.student_id]?.class_id];if(!t||!c||!isRel(t,c))continue;
    const k=r.test_id+'|'+c;const h=hit[k]=hit[k]||{tid:r.test_id,c,n:0,re:0,kr:frKeyRel(r.test_id,c)};h.n++;if(!h.kr&&FR.rt[r.test_id+'|'+S.idx.studentById[r.student_id].sid])h.re++}
  const L=Object.values(hit);if(!L.length)return [];
  const who=L.map(x=>`${x.c} ${x.n}명`).join(', ');const kr=L.some(x=>x.kr);
  const re=L.reduce((a,x)=>a+x.re,0),can=L.reduce((a,x)=>a+(x.kr?0:x.n-x.re),0);// re=이미 다시 푼 학생(다시 풀기는 한 번이라 또 열리지 않는다)
  const a=await ask({title:'결과를 공개한 반의 답안',msg:`이 반은 이미 결과가 공개되어 있어 저장하면 학생에게 바로 점수가 보입니다. ${L.every(x=>x.kr)?'정답·해설까지 공개한 반이라 정답·해설도 바로 보이고, 다시 풀기는 할 수 없습니다.':(can?'틀린 문항 다시 풀기도 열립니다.'+(re?` 이미 다시 푼 ${re}명은 또 풀 수 없습니다.`:''):'이미 다시 푼 학생이라 다시 풀기는 또 열리지 않습니다.')+(kr?' 정답·해설까지 공개한 반은 다시 풀기 대신 정답·해설이 바로 보입니다.':'')} 저장 후 공개 자료도 갱신할까요? (${who})`,ok:'저장하고 공개 자료 갱신',alt:'저장만'});
  if(!a)return null;if(a==='alt')return [];
  const by={};for(const x of L)(by[x.tid]=by[x.tid]||[]).push(x.c);return Object.entries(by);
}
/* ---------- 예시 데이터 (메모리 전용) ---------- */
function makeDemo(){
  let s=20261122;const rnd=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const nrm=()=>Math.sqrt(-2*Math.log(rnd()+1e-9))*Math.cos(2*Math.PI*rnd());
  const d={tests:{},keys:{},stats:{},subs:{},manual:{},config:{main:{classes:['화목반','수금반']}}};
  const studs=Array.from({length:26},(_,i)=>({name:String(20101+i)+' 예시학생'+String(i+1).padStart(2,'0'),th:nrm(),el:'',cls:i%2?'수금반':'화목반'}));
  d.roster={main:{lists:{}}};for(const st of studs){const [id,nm]=st.name.split(' ');(d.roster.main.lists[st.cls]=d.roster.main.lists[st.cls]||[]).push({id,name:nm})}
  [['t_demo1','3월 학력평가 (예시)','2026-03-26'],['t_demo2','6월 학력평가 (예시)','2026-06-04'],['t_demo3','9월 학력평가 (예시)','2026-09-03']].forEach(([id,title,date],ti)=>{
    const items=newItems('single');items.forEach((it,i)=>{const no=i+1;it.area=no<=5?'화법':no<=10?'작문':no<=15?'언어':no<=30?'독서':'문학';it.set=no<=5?'화법 지문':no<=10?'작문 지문':no<=15?'':no<=19?'독서(인문)':no<=24?'독서(사회)':no<=30?'독서(과학)':no<=34?'현대시':no<=38?'고전소설':no<=42?'현대소설':'고전시가';const ts=TYPES[it.area];it.type=ts[Math.floor(rnd()*ts.length)];if(rnd()<.18)it.pts=3});
    const key=items.map(()=>String(1+Math.floor(rnd()*5)));
    const lure=key.map(k=>{let o;do{o=String(1+Math.floor(rnd()*5))}while(o===k);return o});
    const diff=items.map(it=>nrm()*.9-.1+(it.type.includes('보기')?.7:0));
    const nat=items.map((_,i)=>{const r=Math.min(.97,Math.max(.12,1/(1+Math.exp(1.5*(diff[i]-.15)))));const rest=1-r;const d5=[1,2,3,4,5].map(o=>String(o)===key[i]?r:String(o)===lure[i]?rest*.55:rest*.45/3);return {r:Math.round(r*100)/100,d:d5.map(x=>Math.round(x*100)/100)}});
    d.tests[id]={title,date,open:ti===2,released:ti<2,openFor:ti===2?['화목반','수금반']:[],releasedFor:ti<2?['화목반','수금반']:[],closedFor:ti<2?['화목반','수금반']:[],key:'',items};
    const tags=items.map((_,i)=>{const o={};for(let k=1;k<=5;k++){if(String(k)===key[i])continue;o[k]=String(k)===lure[i]&&rnd()<.5?'과잉 추론':ERR[Math.floor(rnd()*ERR.length)]}return o});
    d.keys[id]={a:key.join(''),nat,tags};
    for(const st of studs){if(rnd()<.06)continue;const a=items.map((it,i)=>{if(it.el&&it.el!==st.el)return '0';const p=.2+.8/(1+Math.exp(-1.7*(st.th+ti*.15-diff[i])));if(rnd()<p)return key[i];if(rnd()<.03)return '0';return rnd()<.6?lure[i]:String(1+Math.floor(rnd()*5))}).join('');
      const mid='m_'+fnv(st.name);d.manual[mid]=d.manual[mid]||{name:st.name,answers:{}};d.manual[mid].answers[id]={a,el:st.el,cls:st.cls,at:Date.parse(date),src:'teacher'}}
  });
  const prevDemo=S.demo;S.demo=d;
  for(const id of ['t_demo1','t_demo2']){const t=d.tests[id];const key=d.keys[id].a.split('');const an=analyze(t,key,recordsFor(id));d.stats[id]=buildStats(id);d.stats[id].at=Date.now()+1e9;t.key=key.join('')}
  S.demo=prevDemo;return d;
}



/* ---------- 시작 ---------- */
document.addEventListener('submit',async e=>{
  if(e.target.id!=='loginForm')return;e.preventDefault();
  const msg=$('#lgMsg');const btn=e.target.querySelector('button[type="submit"]');
  if(btn?.disabled)return;// 답이 올 때까지 다시 보내지 않는다(학생 로그인과 같게)
  msg.textContent='로그인하는 중…';if(btn){btn.disabled=true;btn.textContent='확인하는 중…'}
  let em=$('#lgEmail').value.trim();if(!em.includes('@'))em=em.toLowerCase()+'@'+(window.GB_CONFIG.loginDomain||'geunbongukeo.local');
  let r;try{r=await sb.auth.signInWithPassword({email:em,password:$('#lgPw').value})}catch(err){r={error:err}}
  if(r.error){if(btn){btn.disabled=false;btn.textContent='로그인'}const m=teacherLoginMsg(r.error);msg.textContent=m+(/연결하지 못했습니다/.test(m)?' '+SLEEP_MSG:'');return}
  await afterLogin(r.data.session);
});
async function afterLogin(session){
  S.session=session;S.demo=null;S.ready=false;S.loadErr=false;S.lgMsg='';render();
  let r;try{r=await sb.rpc('is_teacher')}catch(e){r={error:e}}
  S.teacher=!!r.data;if(r.error){console.error(r.error);S.loadErr=true}
  if(S.teacher){try{await load()}catch(e){console.error(e);S.loadErr=true}}
  S.ready=true;render();
}
(async function boot(){
  S.cf=lsGet('omr-cf','')||'';S.showHidden=!!lsGet('gb-show-hidden',false);
  loadSite(sb,'teacher').then(x=>{S.site=x});
  const {data}=await sb.auth.getSession();
  if(data.session)await afterLogin(data.session);else{S.ready=true;render()}
})();
