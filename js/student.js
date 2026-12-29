"use strict";
/* 근본국어 학생 화면: 학번 + 비밀번호로 로그인(처음 비밀번호는 학번, 첫 로그인 때 새로 정함) → 답안 제출, 내 결과, 누적 기록 */
const sb=window.supabase.createClient(window.GB_CONFIG.url,window.GB_CONFIG.key,{auth:{persistSession:false},global:{fetch:fetchLimited}});
const T={token:null,me:null,who:null,mustChange:false,view:'home',cur:null,draft:{},results:null,confirm:false,busy:false,msg:'',pwMsg:'',notice:'',netErr:false,resErr:false,sendErr:''};
/* 앞서 보낸 답안의 답을 못 받은 채(약한 와이파이) 응시가 닫힘: 서버에는 들어갔을 수 있으므로 '저장되지 않았다'고 단정하지 않는다 */
const CLOSED_UNSURE='응시가 닫혔습니다. 앞서 보낸 답안이 저장되었는지 이 화면에서는 알 수 없습니다. 냈는지 선생님께 확인해 주세요.';
const lostSend={};// 답을 못 받은 제출이 있던 시험
const CLOSED_NOTICE='응시가 닫혀 답안이 제출되지 않았습니다. 고른 답은 이 기기에 남아 있으니 선생님께 말씀드리세요.';
const CLOSED_EDIT='응시가 닫혀 고친 답안은 저장되지 않았습니다. 먼저 낸 답안은 그대로 있습니다. 꼭 고쳐야 하면 선생님께 말씀드리세요.';
const TOKEN_KEY='gb-student-token';

function saveToken(tok,who){
  // 다른 창에서 새로 로그인한 학생의 기록은 지우지 않는다(이 창의 것일 때만 비움)
  const keep=!tok&&T.token&&(lsGet(TOKEN_KEY,null)||{}).tok!==T.token;
  T.token=tok;T.who=tok?(who||null):null;if(!keep)lsSet(TOKEN_KEY,tok?{tok,exp:Date.now()+11*3600e3,who:T.who}:null);
}
/* 같은 기기의 다른 창에서 로그아웃하거나 다른 학생이 로그인하면 이 창도 앞 학생 화면을 닫는다 */
window.addEventListener('storage',e=>{
  if(e.key!==TOKEN_KEY||!T.token)return;const v=lsGet(TOKEN_KEY,null);
  if(v&&v.tok&&v.who?.sid===(T.me||T.who||{}).sid)return;
  signOut(v&&v.tok?'다른 창에서 다른 학생이 로그인해 이 창은 로그아웃했습니다.':'다른 창에서 로그아웃했습니다. 다시 로그인해 주세요.');render();
});
function loadToken(){const v=lsGet(TOKEN_KEY,null);if(!(v&&v.exp>Date.now()))return null;T.who=v.who||null;return v.tok}
// 임시 답안은 학번별로 따로 둔다(같은 기기를 여러 학생이 쓰는 경우 남의 마킹이 보이지 않게).
const dkey=tid=>(T.me?.sid||T.who?.sid||'')+':'+tid;
const fmtTime=s=>s?new Date(s).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';

/* 로그인을 끊고 로그인 화면으로: 앞 학생의 결과·한마디가 같은 기기의 다음 학생에게 남지 않게 함께 비운다(임시 답안은 학번별이라 둔다). */
function signOut(msg){saveToken(null);T.me=null;T.mustChange=false;T.results=null;T.cur=null;T.confirm=false;T.notice='';T.netErr=false;T.resErr=false;T.sendErr='';T.view='home';T.msg=msg||'';if(typeof RT!=='undefined')RT.note=undefined}
/* 학생 함수 부르기. 로그인 문제(rpcErrorKind: js/student-logic.js)는 여기서 화면까지 처리하고, 오류에 handled 표시를 붙여 다시 던진다. */
/* 답이 끝내 오지 않는 요청(약한 와이파이)은 RPC_MS 뒤에 끊어, 단추가 잠긴 채로 멈춰 있지 않게 한다 */
const RPC_MS=20000;
/* 고른 답이 남는 곳: 저장이 막힌 브라우저에서는 창을 닫거나 새로고침하면 사라지므로 그렇게 말한다 */
const kept=()=>lsWorks()?'이 기기에 남아 있습니다.':'이 창에만 남아 있으니 창을 닫거나 새로고침하지 마세요.';
const keepWarn=()=>lsWorks()?'':'<p class="send-err keep-warn" role="note" style="margin:0">이 브라우저는 답을 저장해 두지 못합니다. 제출할 때까지 창을 닫거나 새로고침하지 마세요.</p>';
/* 로그인이 끊겼을 때의 말: 답을 내던 중이면 제출되지 않았고 답은 남아 있음을, 쓰던 중이면 답이 남아 있음을 함께 알린다 */
/* 답을 내던 중인가: 다시 푼 답은 내기 직전에 결과를 한 번 더 읽으므로 그때도 '내던 중'이다 */
const sending=fn=>/_submit$/.test(fn)||(typeof RT!=='undefined'&&RT.busy&&!!RT.sending);
const lostMsg=fn=>sending(fn)?'로그인이 끊겨 답안이 제출되지 않았습니다. 다시 로그인해 한 번 더 제출해 주세요. 고른 답은 '+kept():'로그인이 끊겼습니다. 다시 로그인해 주세요.'+(T.view==='take'||T.view==='retry'?' 고른 답은 '+kept():'');
async function rpc(fn,args){
  const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),RPC_MS);
  let r;try{r=await sb.rpc(fn,args).abortSignal(ac.signal)}finally{clearTimeout(tm)}
  if(r.error){
    const kind=rpcErrorKind(r.error);
    // 로그아웃한 앞 학생의 요청이 늦게 실패한 것이면, 지금 로그인한 학생을 내보내지 않는다
    if(args&&args.p_token&&args.p_token!==T.token){try{r.error.handled=true}catch(_){}throw r.error}
    if(kind==='session')signOut(lostMsg(fn));
    else if(kind==='class_hidden')signOut((sending(fn)?'답안이 제출되지 않았습니다. 고른 답은 '+kept()+' ':'')+loginErrorMsg('class_hidden'));
    else if(kind==='must_change'){T.mustChange=true;T.pwMsg=''}
    if(kind){try{r.error.handled=true}catch(_){}render()}
    throw r.error;
  }
  return r.data;
}
/* 이미 화면에 안내한 오류(로그인 끊김 등)면 true: 따로 '문제가 생겼습니다'를 띄우지 않는다 */
const errHandled=err=>!!(err&&(err.handled||rpcErrorKind(err)));
/* 시험 목록 읽기. 늦게 도착한 옛 답이 새 목록을 덮지 않게 순서를 세고, 그 사이 로그아웃했으면 버린다. */
let homeSeq=0,homeDone=0;
async function refreshHome(){const n=++homeSeq,tok=T.token;const d=await rpc('student_home',{p_token:tok});if(tok!==T.token||n<homeDone)return;homeDone=n;T.me=d;T.netErr=false;reopened()}
/* '응시가 닫혀 못 냈다'는 안내가 떠 있는데 선생님이 그 시험을 다시 열었으면, 다시 내라는 안내로 바꾼다 */
function reopened(){if(!T.closedOf||T.closedOf!==T.noticeOf||!T.notice)return;const t=(T.me?.tests||[]).find(x=>x.id===T.closedOf);if(!t?.is_open)return;T.closedOf=null;T.notice=`${sessionLabel(t.title,20)} 응시가 다시 열렸습니다. 고른 답이 남아 있으니 시험을 열어 확인하고 제출해 주세요.`}

/* ---------- 화면 ---------- */
const pwShow='<label class="pw-show"><input type="checkbox" data-pwshow> 비밀번호 보이기</label>';
const SEND_FAIL=()=>'제출되지 않았을 수 있습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. 마킹한 답은 '+kept();
const sendErrBox=()=>T.sendErr?`<p class="send-err" id="sendErr" role="alert">${esc(T.sendErr)}</p>`:'';
/* 못 낸 까닭이 길어 화면 아래로 넘치면 다 보이게 올린다 */
const seeSendErr=()=>see('#sendErr');
function viewNetErr(){return `<div class="card empty" style="max-width:460px;margin:32px auto"><h2>서버에 연결하지 못했습니다</h2><p>인터넷 연결을 확인하고 다시 시도해 주세요. 로그인과 쓰던 답안은 그대로 남아 있습니다.</p><div class="row" style="justify-content:center"><button class="btn primary" data-act="retry-boot">다시 시도</button><button class="btn ghost" data-act="logout">로그아웃</button></div></div>`}
function viewResErr(act){return `<div class="card empty"><h2>결과를 불러오지 못했습니다</h2><p>인터넷 연결을 확인하고 다시 눌러 주세요.</p><button class="btn primary" data-act="${act}" data-v="${esc(T.cur||'')}">다시 불러오기</button></div>`}
const viewLoading=()=>`<div class="card empty loading"><h2>결과를 불러오는 중입니다</h2></div>`;
/* 로그인이 끊긴 까닭(T.msg)은 작은 휴대폰에서도 바로 보이게 맨 위에, 로그인 실패는 단추 밑(#lgMsg)에 */
function viewLogin(){
  return `<div class="card" style="max-width:420px;margin:32px auto"><h2>학생 로그인</h2>${T.msg?`<p class="send-err" id="lostMsg" role="alert">${esc(T.msg)}</p>`:''}<p class="sub">학번과 비밀번호를 입력하세요. 처음 로그인할 때 비밀번호는 <b>학번</b>이고, 들어가자마자 새 비밀번호를 정합니다.</p>
  <form id="stuLogin" class="stack" style="margin-top:14px"><label class="f">학번<input type="text" id="lgSid" inputmode="numeric" maxlength="5" autocomplete="username" placeholder="예: 10515" required></label>
  <label class="f">비밀번호<input type="password" id="lgCode" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="처음에는 학번" required></label>
  ${pwShow}
  <button class="btn primary" type="submit">로그인</button><p class="sub" id="lgMsg" role="status"></p></form></div>
  <p class="sub" style="text-align:center"><a href="teacher.html" style="color:var(--ink2);display:inline-block;padding:10px 14px">교사 화면</a></p>`;
}
function head(){const on=v=>T.view===v?' primary':'';
  return `<div class="card stu-head"><div class="stu-id"><h2>${esc(T.me.name)}</h2><p class="sub">${esc(T.me.sid)}${T.me.class?' · '+esc(T.me.class):''}</p></div>
  <div class="row stu-main"><button class="btn${on('home')}" data-act="home">시험 목록</button><button class="btn${on('history')}" data-act="history">내 누적 기록</button></div>
  <div class="row stu-util"><button class="btn ghost${on('pw')}" data-act="pw"><span class="wide">비밀번호 바꾸기</span><span class="narrow">비밀번호</span></button><button class="btn ghost" data-act="logout">로그아웃</button></div></div>`}
/* 비밀번호 정하기: forced=첫 로그인·초기화 직후(지금 비밀번호를 묻지 않음, 다른 화면으로 못 감) */
function viewPw(forced){
  const who=T.me||T.who||{};
  return `${forced?'':head()}<div class="card" style="max-width:460px;${forced?'margin:32px auto':''}"><h2>${forced?'새 비밀번호 정하기':'비밀번호 바꾸기'}</h2>
  <p class="sub">${forced?`${esc(who.name||'')} 학생, 지금 비밀번호는 학번이라 친구도 알 수 있습니다. 시험을 보기 전에 나만 아는 비밀번호로 바꿔 주세요.`:'지금 비밀번호를 확인한 뒤 새 비밀번호로 바꿉니다.'}</p>
  <p class="sub" style="margin-top:6px">규칙: ${PW_MIN}자 이상, 학번과 다르게. 글자 종류는 상관없습니다.</p>
  <form id="stuPw" class="stack" style="margin-top:14px">${forced?'':'<label class="f">지금 비밀번호<input type="password" id="pwOld" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>'}
  <label class="f">새 비밀번호<input type="password" id="pwNew" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
  <label class="f">새 비밀번호 한 번 더<input type="password" id="pwNew2" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
  ${pwShow}
  <button class="btn primary" type="submit">${forced?'저장하고 시작하기':'비밀번호 바꾸기'}</button><p class="sub" id="pwMsg" role="status" style="color:var(--bad)">${esc(T.pwMsg)}</p></form>
  ${forced?'<div class="row" style="margin-top:6px"><button class="btn ghost small" data-act="logout">로그아웃</button></div>':''}</div>`;
}
/* 시험 목록 맨 위 안내(닫기 단추나 다음 제출 성공 전까지 남음) */
function noticeCard(){return T.notice?`<div class="card stu-notice" role="alert"><p>${esc(T.notice)}</p><button class="btn small ghost" data-act="notice-x">닫기</button></div>`:''}
/* 시험 상태 꼬리표: 정답·해설 공개 > 결과 공개 > 응시 중 */
const statePill=t=>t.key_released?'<span class="pill key">정답·해설 공개</span>':t.released?'<span class="pill rel">결과 공개</span>':t.is_open?'<span class="pill open">응시 중</span>':'';
/* 이 기기에 쓰다 만 답(js/student-logic.js draftStatus): 안 냈으면 몇 문항 썼는지, 낸 뒤 고쳤으면 아직 안 냈다고 알린다 */
function draftPill(t){const d=draftStatus(t,T.draft[dkey(t.id)]);if(!d)return '';
  return d.kind==='writing'?`<span class="pill" style="color:var(--omr-ink)">쓰는 중 ${d.filled}/${d.n}문항</span>`:'<span class="pill" style="color:var(--bad)">고친 답을 아직 내지 않았습니다</span>'}
/* 응시를 닫고 결과를 공개하기 전에는 서버가 그 시험을 보내지 않는다. 답을 낸 학생이 사라진 줄 알지 않게 알린다 */
const CLOSED_NOTE='<p class="muted home-note">응시가 끝난 시험은 결과를 공개할 때까지 보이지 않습니다. 이미 낸 답안은 그대로 있습니다.</p>';
function viewHome(){
  const ts=studentTestSort(T.me.tests||[]);const top=head()+noticeCard();
  if(!T.me.class)return top+`<div class="card empty"><h2>아직 반이 정해지지 않았습니다</h2><p>선생님께 방과후 반 명단에 넣어 달라고 말씀드려 주세요.</p></div>`;
  if(!ts.length)return top+`<div class="card empty"><h2>지금 볼 수 있는 시험이 없습니다</h2><p>선생님이 응시를 열거나 결과를 공개하면 여기에 나타납니다.</p>${CLOSED_NOTE}</div>`;
  return top+`<div class="card"><h3>시험</h3><div class="focus-list">${ts.map(t=>`<div class="focus-item" style="grid-template-columns:1fr auto"><div style="min-width:0"><b>${esc(t.title)}</b><div class="why">${statePill(t)}${t.retry_due?'<span class="pill" style="color:var(--omr-ink)">틀린 문항 다시 풀기</span>':''}${t.submitted_at?`<span class="pill draft">제출함 ${esc(fmtTime(t.submitted_at))}</span>`:`<span class="pill closed">${t.released?'공개 전에 못 냄':'아직 안 냄'}</span>`}${draftPill(t)}</div></div><div class="row">${t.is_open?`<button class="btn red" data-act="take" data-v="${t.id}">${t.submitted_at?'답안 고치기':'답안 쓰기'}</button>`:''}${t.released?`<button class="btn" data-act="result" data-v="${t.id}">결과 보기</button>`:''}</div></div>`).join('')}</div>${CLOSED_NOTE}</div>`;
}
function viewTake(){
  const t=(T.me.tests||[]).find(x=>x.id===T.cur);
  if(!t||!t.is_open){T.view='home';return viewHome()}
  const n=t.items.length;const dk=dkey(t.id);
  const dr=T.draft[dk]=draftFor(t,T.draft[dk]);// js/student-logic.js
  const list=takeBlanks(t,dr);
  return head()+keepWarn()+omrCard(t,dr,null,false)+`<div class="card"><div class="row" style="justify-content:space-between"><div><b>${t.submitted_at?'이미 냈습니다. 고쳐서 다시 낼 수 있습니다.':'다 마킹했으면 제출하세요.'}</b><p class="sub blank-info" id="blankInfo">${takeInfoHtml(list,t,dr)}</p>${sendErrBox()}</div>
  <div class="row">${T.confirm?`<span class="confirm"><span id="blankConfirm">${blankSentence(list,10,blankBtn('omr-r'))}</span> <button class="btn small red" data-act="submit-yes" ${T.busy?'disabled':''}>제출</button><button class="btn small ghost" data-act="submit-no">계속 마킹</button></span>`:`<button class="btn red" data-act="submit" ${T.busy?'disabled':''}>${T.busy?'내는 중…':'답안 제출'}</button>`}<button class="btn ghost" data-act="home">목록으로</button></div></div></div>`;
}
/* 답안지의 빈 문항: 번호 목록(누르면 그 줄로), 빈 줄 번호는 빨간 바탕 */
const takeBlanks=(t,dr)=>blankList(t.items,dr.a,applicable(t,dr.el));
const takeInfoHtml=(list,t,dr)=>`<b class="num">${applicable(t,dr.el).length-list.length}/${applicable(t,dr.el).length}문항</b> 마킹 · `+(list.length?`빈 문항: ${blankNos(list,10,blankBtn('omr-r'))}`:'빈 문항 없음');
/* 빈 문항 안내는 답을 고를수록 짧아진다. 맨 아래까지 내려 보고 있을 때 쪽이 짧아지면 답안지가 한 줄 가까이 밀려 다음 문항을 잘못 누를 수 있어, 한 번 잡은 높이는 줄이지 않는다 */
function holdHtml(el,html){if(!el)return;const h=el.getBoundingClientRect().height;el.innerHTML=html;if(el.getBoundingClientRect().height<h)el.style.minHeight=h+'px'}
function paintTake(){
  const t=(T.me?.tests||[]).find(x=>x.id===T.cur);const dr=t&&T.draft[dkey(t.id)];if(!dr)return;
  const list=takeBlanks(t,dr);const bl=new Set(list.map(x=>x.i));
  document.querySelectorAll('.omr-row').forEach(r=>{const b=r.querySelector('.bub[data-i]');if(!b)return;const i=+b.dataset.i;r.id='omr-r'+i;r.classList.toggle('is-blank',bl.has(i))});
  holdHtml($('#blankInfo'),takeInfoHtml(list,t,dr));
  holdHtml($('#blankConfirm'),blankSentence(list,10,blankBtn('omr-r')));
  return list;
}
/* 반 통계(classStats: js/student-logic.js). 응시 인원이 적으면 hidden=true, 반 숫자는 모두 비어 있다 */
function clsOf(row){return {...classStats(row.stats),nat:row.nat||null}}
function allPicks(){const out=[];for(const row of T.results||[]){if(!row.answers||!row.tags||!row.key)continue;out.push(...tagPicks({items:row.items},row.key.split(''),row.tags,{a:row.answers,el:''},row.id))}return out}
function viewResult(){
  const row=(T.results||[]).find(x=>x.id===T.cur);
  if(!row)return head()+(T.resErr?viewResErr('result'):T.results?`<div class="card empty"><h2>이 시험 결과는 지금 볼 수 없습니다</h2><p>선생님이 결과 공개를 취소했거나 반이 바뀌었을 수 있습니다.</p><button class="btn" data-act="home">시험 목록으로</button></div>`:viewLoading());
  if(!row.answers)return head()+`<div class="card empty"><h2>${esc(row.title)}: 낸 답안이 없습니다</h2><p>종이로 냈다면 선생님이 입력하신 뒤에 결과가 보입니다.</p></div>`;
  if(row.keyHidden)return head()+viewResultPre(row);// js/student-retry.js: 정답·해설 공개 전
  const t={title:row.title,items:row.items};const key=(row.key||'').split('');const cls=clsOf(row);
  const r=report(t,key,{a:row.answers,el:''},cls);
  const blanks=r.wrong.filter(x=>x.mine==='0').length;
  // 많은 학생이 맞혔는데 내가 놓친 문항 · 드물게 고른 오답: 따로 카드 대신 문항에 작은 꼬리표로
  const easy=new Set(r.missedEasy.map(x=>x.i)),rare=new Set(r.rare.map(x=>x.i));
  const easyTag=x=>!easy.has(x.i)?'':x.rate!=null&&x.rate>=.7?`<span class="pill tag-easy">반 ${pct(x.rate)}가 맞힌 문항</span>`:`<span class="pill tag-easy">전국 ${pct(x.nr)}가 맞힌 문항</span>`;
  const rareTag=x=>rare.has(x.i)?'<span class="pill tag-rare" tabindex="0" data-tip="다른 응시자가 거의 고르지 않은 답입니다. 발문(적절한 것/적절하지 않은 것)을 거꾸로 읽지 않았는지, 마킹을 잘못하지 않았는지 확인해 보세요.">드물게 고른 답</span>':'';
  const card=x=>`<div class="focus-item"><div class="qno">${esc(x.no)}</div><div style="min-width:0">${esc(x.area)}${x.type?' · '+esc(x.type):''}<div class="why"><span class="pill" style="color:var(--bad)">내 답 ${x.mine==='0'?'비움':CIR[+x.mine]}</span><span class="pill" style="color:var(--s1)">정답 ${CIR[+x.ans]}</span>${easyTag(x)}${rareTag(x)}${retryPill(row,x.i)}</div>${exBlock(row.ex?.[x.i])}</div><div class="num${easy.has(x.i)&&x.nr==null?' dup':''}" style="text-align:right">${x.rate!=null?'반 정답률 '+pct(x.rate):''}${x.nr!=null?`<br><span class="muted">전국 정답률 ${pct(x.nr)}</span>`:''}</div></div>`;
  const tags=tagCard(allPicks(),null,'s');
  return head()+`<div class="card"><h2>${esc(row.title)} 결과</h2>${scoreTiles(r,cls,`<div class="tile"><div class="k">틀린 문항</div><div class="v">${r.wrong.length}<small>개${blanks?` (비움 ${blanks})`:''}</small></div></div>`)}</div>
  ${resultExtras(row)}
  ${r.wrong.length?`<div class="card"><h3>틀린 문항 정답·해설</h3>${r.missedEasy.length?`<p class="sub" style="margin-bottom:4px">'N%가 맞힌 문항' 표시는 많은 학생이 맞혔는데 내가 놓친 문항입니다. 정답의 근거 문장을 지문에서 찾아 표시해 보세요. 문법 문항은 어떤 개념을 묻는지 다시 확인해 보세요.</p>`:''}<div class="focus-list">${r.wrong.map(card).join('')}</div></div>`:`<div class="card"><h3>모든 문항을 맞혔습니다</h3><p class="sub">풀이 시간을 줄이는 연습으로 넘어가 봅시다.</p></div>`}
  ${omrCard(t,{a:row.answers,el:''},key,true)}
  <details class="card more"><summary>영역·지문 세트 분석 보기</summary><div class="stack" style="margin-top:14px">
   <div>${areaBars(r,cls)}</div>
   ${setList(r)}${tags}</div></details>`;
}
function viewHistory(){
  if(!T.results)return head()+(T.resErr?viewResErr('history'):viewLoading());
  const rows=resultSort(T.results).filter(x=>x.answers&&x.key);
  if(!rows.length)return head()+overallFbCard()+`<div class="card empty"><h2>${T.results.length?'아직 내 결과가 없습니다':'아직 공개된 결과가 없습니다'}</h2><p>${T.results.length?'결과가 공개된 시험 가운데 내가 답을 낸 시험이 없습니다. 종이로 냈다면 선생님이 입력하신 뒤에 보입니다.':'결과가 공개된 시험이 쌓이면 회차별 변화를 여기서 볼 수 있습니다.'}</p></div>`;
  const data=rows.map(row=>{const t={items:row.items};const key=row.key.split('');const g=grade(t,key,{a:row.answers,el:''});const cls=clsOf(row);const nat=row.nat||[];const hi=g.idx.filter(i=>nat[i]?.r!=null);
    return {label:row.title,id:row.id,me:g.pct,score:g.score,max:g.max,cls:cls.avgPct,hm:hi.length>=2?hi.filter(i=>g.res[i]).length/hi.length:null,hn:hi.length>=2?hi.reduce((a,i)=>a+nat[i].r,0)/hi.length:null}});
  // 반 평균이 없는 회차(응시 인원이 적음)는 반 평균 선에서 그 점만 건너뛴다. 한 번도 없으면 선을 그리지 않고, 안내는 한 번만.
  const noCls=data.filter(x=>x.cls==null).length;
  const series=[{name:'나',color:'var(--s2)',values:data.map(x=>x.me)}];if(noCls<data.length)series.push({name:'반 평균',color:'var(--s1)',values:data.map(x=>x.cls)});
  const clsNote=noCls?`<p class="sub cls-hidden">${noCls===data.length?'':'반 평균이 빈 회차는 '}${esc(CLS_HIDDEN_MSG)}</p>`:'';
  return head()+overallFbCard()+`<div class="grid2"><div class="card"><h3>회차별 점수 (100점 환산)</h3>${lineChart(data.map(x=>x.label),series)}${clsNote}</div>
  ${data.some(x=>x.hm!=null)?`<div class="card"><h3>어려운 문항 정답률 (전국 오답률 상위 15문항)</h3>${natTrendChart(data.map(x=>x.label),[{name:'나',color:'var(--s2)',values:data.map(x=>x.hm)},{name:'전국',color:'var(--muted)',values:data.map(x=>x.hn)}])}<p class="sub">시험마다 난도가 달라서, 전국에서 많이 틀린 문항만 따로 모아 전국 정답률과 비교합니다. 한 시험에 몇 문항뿐일 때가 많아 값이 크게 오르내리니, 여러 시험을 묶어서 보세요.</p></div>`:''}</div>
  ${tagCard(allPicks(),null,'s')}
  <div class="card"><h3>시험별 결과</h3><div class="tbl-wrap"><table class="hist-tbl"><thead><tr><th>시험</th><th class="n">내 점수<br><small>(100점 환산)</small></th><th class="n">반 평균<br><small>(100점 환산)</small></th><th class="hist-more"></th></tr></thead><tbody>${data.map(x=>{const av=pct100(x.cls);return `<tr><td><button type="button" class="hist-link" data-act="result" data-v="${x.id}">${esc(x.label)}</button></td><td class="n" title="${x.max}점 만점에 ${x.score}점"><b>${score100(x.score,x.max)??'–'}점</b><div class="raw">${x.score}/${x.max}</div></td><td class="n"${av!=null?` title="${x.max}점 만점에 ${oneDec(x.cls*x.max)}점"`:''}>${av!=null?`${av}점<div class="raw">${oneDec(x.cls*x.max)}/${x.max}</div>`:'–'}</td><td class="hist-more"><button class="btn small" data-act="result" data-v="${x.id}">자세히</button></td></tr>`}).join('')}</tbody></table></div></div>`;
}
/* 다시 그린 뒤, 보는 화면이 바뀌었을 때만 들어오는 움직임(js/motion.js) */
const VG=viewGuard();
/* 목록이나 누적 기록에서 결과를 보러 갔다가 바로 돌아오면 보던 자리로 온다(차시가 쌓이면 맨 위에서 다시 찾아 내려가야 하므로).
   지금 할 일(안내, 안 낸 시험, 다시 풀기)이 목록에 있으면 그것이 보이게 맨 위로 온다. */
let viewKey='',listPos=null;
const homeTodo=()=>!!T.notice||(T.me?.tests||[]).some(t=>t.retry_due||(t.is_open&&!t.submitted_at));
function render(){
  const k=studentViewKey(T),y=window.scrollY,inRes=x=>/^(result|retry):/.test(x);let to=0;
  if(k!==viewKey){
    if(inRes(k)){if(!inRes(viewKey))listPos=viewKey==='home'||viewKey==='history'?{k:viewKey,y}:null}
    else{if(listPos&&listPos.k===k&&inRes(viewKey)&&!(k==='home'&&homeTodo()))to=listPos.y;listPos=null}
    viewKey=k}
  renderView();const ch=VG.next(k);if(ch)window.scrollTo(0,to);enterView($('#app'),ch);navSync()}
/* 휴대폰 '뒤로 가기': 시험 목록이 아닌 화면에 있을 때만 방문 기록을 하나 더 쌓아 두고, 뒤로 가면 사이트를 나가지 않고 목록으로 온다
   (다시 풀기에서는 결과 화면으로). 목록에서 한 번 더 누르면 원래대로 사이트를 나간다. 새로고침하면 보던 화면으로 돌아온다. */
let navBack=false;
function navSync(){
  if(navBack||(T.token&&!T.me))return;
  const v=T.token&&T.me&&!T.mustChange?T.view:'home';const st=history.state;const on=!!(st&&st.gb);
  if(v==='home'){if(on){navBack=true;history.back()}return}
  const nx={gb:1,v,cur:T.cur};
  if(!on)history.pushState(nx,'');else if(st.v!==v||st.cur!==T.cur)history.replaceState(nx,'');
}
window.addEventListener('popstate',()=>{
  if(navBack){navBack=false;navSync();return}
  const st=history.state;if(!T.me)return;
  if(st&&st.gb){if(T.view==='home')openView(st.v,st.cur);return}// 앞으로 가기
  if(T.view==='retry'){T.view='result';T.sendErr='';render()}else if(T.view!=='home')goHome().catch(err=>{if(!errHandled(err))console.error(err)});// 인터넷이 끊겨도 아는 목록은 이미 보인다
});
if('scrollRestoration' in history)history.scrollRestoration='manual';
function renderView(){
  const app=$('#app');
  if(T.token&&T.mustChange){app.innerHTML=viewPw(true);return}
  if(T.token&&!T.me&&T.netErr){app.innerHTML=viewNetErr();return}
  if(!T.token||!T.me){app.innerHTML=viewLogin();return}
  if(T.view==='pw'){app.innerHTML=`<div class="stack">${viewPw(false)}</div>`;return}
  app.innerHTML=`<div class="stack">${({home:viewHome,take:viewTake,result:viewResult,history:viewHistory,retry:viewRetry}[T.view]||viewHome)()}</div>`;
  if(T.view==='take')paintTake();
}

/* ---------- 동작 ---------- */
/* 로그인 기기 번호(newDeviceId: js/student-logic.js). 서버 student_login_dev가 없으면(새 SQL을 실행하기 전) 예전 student_login으로. */
const DEVICE_KEY='gb-device';
function deviceId(){let d=lsGet(DEVICE_KEY,null);if(!deviceIdOk(d)){d=newDeviceId();lsSet(DEVICE_KEY,d)}return d}
let loginOld=false;
async function callLogin(sid,pw){
  if(!loginOld){const r=await sb.rpc('student_login_dev',{p_sid:sid,p_password:pw,p_device:deviceId()});if(!rpcMissing(r.error))return r;loginOld=true}
  return sb.rpc('student_login',{p_sid:sid,p_password:pw});
}
let loggingIn=false;
document.addEventListener('submit',async e=>{
  if(e.target.id!=='stuLogin')return;e.preventDefault();
  if(loggingIn)return;// 한 번 누르면 답이 올 때까지(많이 몰리면 몇 초) 다시 보내지 않는다
  const msg=$('#lgMsg');const btn=e.target.querySelector('button[type="submit"]');
  loggingIn=true;msg.textContent='확인하는 중…';if(btn){btn.disabled=true;btn.textContent='확인하는 중…'}
  let r;
  try{r=await callLogin(tidy($('#lgSid').value).trim(),$('#lgCode').value.trim())}
  catch(err){r={error:err}}
  finally{loggingIn=false;if(btn){btn.disabled=false;btn.textContent='로그인'}}
  if(r.error){tell(msg,'서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');return}
  const d=r.data||{};
  if(!d.ok){tell(msg,loginErrorMsg(d.error,d.until));return}
  saveToken(d.token,{sid:d.sid,name:d.name});T.msg='';T.pwMsg='';T.view='home';
  if(d.must_change){T.mustChange=true;render();return}
  await enterHome();
});
let pwSending=false;
document.addEventListener('submit',async e=>{
  if(e.target.id!=='stuPw')return;e.preventDefault();const tok=T.token;if(pwSending===tok)return;// 두 번 눌러도 한 번만 보낸다(앞 학생이 보낸 것은 세지 않음)
  const forced=T.mustChange;const nw=$('#pwNew').value,nw2=$('#pwNew2').value;const msg=$('#pwMsg');
  const sid=(T.me||T.who||{}).sid||'';
  const bad=pwProblem(nw,sid)||(nw!==nw2?'새 비밀번호 두 칸이 서로 다릅니다.':'');
  if(bad){T.pwMsg=bad;tell(msg,bad);return}
  msg.textContent='저장하는 중…';const btn=e.target.querySelector('button[type="submit"]');pwSending=tok;if(btn)btn.disabled=true;
  try{
    const d=await rpc('student_change_password',forced?{p_token:T.token,p_new:nw}:{p_token:T.token,p_new:nw,p_old:$('#pwOld').value});
    if(tok!==T.token)return;// 기다리는 사이 로그아웃함: 다음 학생 화면을 건드리지 않는다
    // 처음 정하기인데 '지금 비밀번호가 다르다'는 답은, 앞서 보낸 것이 이미 저장됐는데 답만 못 받았다는 뜻이다(약한 와이파이). 가두지 않고 들여보낸다.
    if(!d.ok&&forced&&d.error==='wrong_old'){T.mustChange=false;T.pwMsg='';T.view='home';T.notice='비밀번호는 처음 저장을 눌렀을 때 이미 바뀌었습니다. 다음에는 그때 적은 비밀번호로 로그인하세요.';await enterHome();return}
    if(!d.ok){T.pwMsg={wrong_old:'지금 비밀번호가 맞지 않습니다.',too_short:`비밀번호는 ${PW_MIN}자 이상이어야 합니다.`,too_long:'비밀번호가 너무 깁니다. 조금 짧게 정해 주세요.',same_as_sid:'학번과 같은 비밀번호는 쓸 수 없습니다.'}[d.error]||'바꾸지 못했습니다. 다시 시도해 주세요.';tell(msg,T.pwMsg);return}
    T.mustChange=false;T.pwMsg='';T.view='home';toast('새 비밀번호를 저장했습니다');
    await enterHome();
  }catch(err){if(!errHandled(err))tell(msg,forced?'서버의 답을 받지 못했습니다. 다시 눌러 주세요. 이미 바뀌었을 수도 있으니 지금 적은 비밀번호를 기억해 두세요.':'서버의 답을 받지 못했습니다. 이미 바뀌었을 수도 있으니, 다시 눌러서 안 되면 새 비밀번호로 로그인해 보세요.')}
  finally{if(pwSending===tok)pwSending=false;if(btn)btn.disabled=false}
});
document.addEventListener('change',e=>{if(e.target.dataset?.pwshow==null)return;e.target.closest('form').querySelectorAll('input[autocomplete$="password"]').forEach(x=>x.type=e.target.checked?'text':'password')});
/* 로그인 직후·다시 열었을 때: 시험 목록을 읽어 들어간다. 인터넷 문제면 로그인은 그대로 두고 '다시 시도' 화면을 보인다. */
async function enterHome(){
  try{await refreshHome()}catch(err){if(!errHandled(err))T.netErr=true}
  render();
}
/* 시험 목록으로: 지금 아는 목록을 먼저 보여 주고 새로 읽는다 */
async function goHome(){const had=homeTodo();T.view='home';T.confirm=false;T.sendErr='';render();await refreshHome();if(T.view==='home'){render();if(!had&&homeTodo())window.scrollTo(0,0)}}// 그 사이 새로 할 일이 생겼으면 보이게
let viewSeq=0;
async function openView(v,cur){
  const n=++viewSeq,tok=T.token,old=()=>n!==viewSeq||tok!==T.token;// 기다리는 사이 다른 결과를 열었거나 로그아웃했으면 늦게 온 답은 버린다
  T.confirm=false;T.sendErr='';T.cur=cur;T.view=v==='retry'?'result':v;T.resErr=false;
  if(v!=='result'&&v!=='history'&&v!=='retry'){render();return}
  render();
  try{const [rows]=await Promise.all([loadResults(),v==='history'?loadNote():null]);if(old())return;T.results=rows}
  catch(err){if(old()||errHandled(err))return;console.error(err);if(T.results)toast('새 결과를 불러오지 못해 전에 본 결과를 보여 드립니다');else T.resErr=true}
  if(T.view!=='take')render();
}
/* 시험 목록 저절로 새로 읽기: 목록이나 '정답 공개 전 결과' 화면을 보고 있을 때만, 40~60초마다와 화면을 다시 켰을 때.
   (한꺼번에 몰리지 않게 학생마다 간격이 다르다. 답안을 쓰는 동안에는 하지 않는다.) 바뀐 것이 있을 때만 다시 그린다. */
let polling=false,pollAt=Date.now();const POLL_MS=40000+Math.random()*20000;
const pollable=()=>document.visibilityState==='visible'&&T.token&&T.me&&!T.mustChange&&!T.busy&&(T.view==='home'||(T.view==='result'&&(T.results||[]).find(x=>x.id===T.cur)?.keyHidden));
async function poll(){
  if(polling||!pollable())return;polling=true;pollAt=Date.now();const v=T.view,cur=T.cur,old=JSON.stringify(T.me.tests);
  try{await refreshHome();
    if(!T.me||T.view!==v||T.cur!==cur||JSON.stringify(T.me.tests)===old)return;
    if(v==='result'){if(!(T.me.tests||[]).find(x=>x.id===cur)?.key_released)return;const tok=T.token,rows=await loadResults();if(tok!==T.token||T.view!==v||T.cur!==cur)return;T.results=rows;toast('정답·해설이 공개되었습니다')}
    render();
  }catch(err){}finally{polling=false}
}
setInterval(()=>{if(Date.now()-pollAt>=POLL_MS)poll()},5000);
/* 방금(3초 안에) 읽었으면 건너뛰지 않고 조금 뒤에 읽는다 */
let pollT;document.addEventListener('visibilitychange',()=>{clearTimeout(pollT);pollT=setTimeout(poll,Math.max(0,3000-(Date.now()-pollAt)))});
/* 빠르게 두 번 누르면 첫 누름으로 화면이 바뀌고, 둘째 누름이 같은 자리에 새로 온 단추에 닿는다(빈 답 확인을 건너뛰고 제출, 답이 저절로 칠해짐).
   방금 누른 자리에 다른 단추가 와 있으면 그 누름은 버린다. 답 번호를 잇달아 누르는 것은 막지 않는다. */
let lastTap=null;
document.addEventListener('click',e=>{
  if(!e.detail)return;// 키보드로 누른 것
  const b=e.target.closest?.('[data-act],button,a'),k=b?[b.dataset.act||b.id||b.textContent,b.dataset.i,b.dataset.v].join('|'):'',p=lastTap;
  if(p&&k&&k!==p.k&&e.timeStamp-p.t<600&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<30){p.t=e.timeStamp;e.stopImmediatePropagation();e.preventDefault();return}
  lastTap=k&&!/^(rt-)?mark\|/.test(k)?{k,t:e.timeStamp,x:e.clientX,y:e.clientY}:null;
},true);
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const v=b.dataset.v;
  try{switch(b.dataset.act){
    case 'notice-x':T.notice='';T.noticeOf=null;render();break;
    case 'home':await goHome();break;
    case 'retry-boot':b.disabled=true;b.textContent='연결하는 중…';await enterHome();break;
    case 'take':await openView('take',v);break;
    case 'pw':T.view='pw';T.pwMsg='';render();break;
    case 'mark':{if(T.busy&&T.sending===T.cur)break;const dr=T.draft[dkey(T.cur)];const i=+b.dataset.i;const arr=dr.a.split('');arr[i]=arr[i]===v?'0':v;dr.a=arr.join('');b.parentElement.querySelectorAll('.bub').forEach(x=>x.setAttribute('aria-pressed',arr[i]===x.dataset.v));if(arr[i]===v)pop(b);saveDraft(dkey(T.cur));paintTake();break}
    case 'submit':{const t=(T.me.tests||[]).find(x=>x.id===T.cur);const dr=T.draft[dkey(T.cur)];if(t&&takeBlanks(t,dr).length){T.confirm=true;render();break}await submit();break}
    case 'goto':{const row=document.getElementById(b.dataset.t);if(!row)break;row.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});row.querySelector('.bub')?.focus({preventScroll:true});row.classList.add('flash');setTimeout(()=>row.classList.remove('flash'),1500);break}
    case 'submit-yes':await submit();break;
    case 'submit-no':T.confirm=false;render();break;
    case 'result':await openView('result',v);break;
    case 'history':await openView('history',null);break;
    case 'logout':{const tok=T.token;signOut('');render();sb.rpc('student_logout',{p_token:tok}).then(()=>{},()=>{});break}// 인터넷이 느려도 화면은 바로 나가고, 서버의 로그인 기록은 뒤에서 지운다
  }}catch(err){console.error(err);if(!errHandled(err))toast('문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.')}
});
/* 임시 답안 저장: 다른 창에서 쓰던 다른 시험의 답을 덮지 않게, 저장소에서 이 시험 것만 바꾼다 */
function saveDraft(k){const o=lsGet('gb-draft',{})||{};if(T.draft[k])o[k]=T.draft[k];else delete o[k];lsSet('gb-draft',o)}
/* 같은 기기의 다른 창에서 답을 고르면 이 창도 그 답으로 맞춘다 */
window.addEventListener('storage',e=>{if(e.key!=='gb-draft'||T.busy)return;T.draft=lsGet('gb-draft',{})||{};if(T.me&&!T.mustChange&&(T.view==='home'||T.view==='take'))render()});
async function submit(){
  if(T.busy)return;
  // 답을 기다리는 사이에 다른 시험을 열거나 로그아웃할 수 있으므로, 어느 학생의 어느 시험을 내는지 먼저 적어 둔다
  const tid=T.cur,k=dkey(tid),sid=T.me.sid,dr=T.draft[k];const here=()=>T.view==='take'&&T.cur===tid,same=()=>T.me?.sid===sid;
  const mine=(T.me.tests||[]).find(x=>x.id===tid),name=sessionLabel(mine?.title||'',20),had=!!mine?.submitted_at,cls0=T.me.class||'';// had: 이미 한 번 낸 답안을 고치는 중
  T.busy=true;T.sending=tid;T.confirm=false;T.sendErr='';render();
  try{const d=await rpc('student_submit',{p_token:T.token,p_test:tid,p_answers:dr.a});
    if(d.ok){delete lostSend[k];delete T.draft[k];saveDraft(k);if(!same())return;
      toast(here()?'제출했습니다':name+' 답안을 제출했습니다');if(!T.noticeOf||T.noticeOf===tid){T.notice='';T.noticeOf=null}// 다른 시험을 못 냈다는 안내는 지우지 않는다
      if(here())T.view='home';try{await refreshHome()}catch(err){if(errHandled(err))throw err;markSubmitted(tid,dr.a,d.submitted_at)}}
    else if(!same())return;
    else if(d.error==='closed'){
      // 쓰는 사이에 응시가 닫힘: 목록으로 돌아가 닫을 때까지 남는 안내를 띄운다. 임시 답안은 지우지 않는다(선생님이 다시 열면 이어서 낼 수 있게).
      T.closedOf=T.noticeOf=tid;T.notice=(here()?'':name+': ')+(lostSend[k]?CLOSED_UNSURE:had?CLOSED_EDIT:CLOSED_NOTICE);if(here()){T.view='home';T.confirm=false}
      try{await refreshHome()}catch(err){if(!errHandled(err))console.error(err)}
      // 닫힌 것이 아니라 쓰는 사이에 반이 바뀌거나 빠진 것이면 그렇게 말한다
      if(same()&&T.closedOf===tid&&T.notice&&(T.me.class||'')!==cls0)T.notice=T.notice.replace('응시가 닫혀','반이 바뀌어');
      if(T.view==='home')window.scrollTo(0,0);
    }
    else if(here())T.sendErr='제출되지 않았습니다. 선생님이 시험을 고쳤을 수 있습니다. 새로고침한 뒤 답안을 확인하고 다시 내 주세요.';
    else{T.closedOf=null;T.noticeOf=tid;T.notice=name+' 답안이 제출되지 않았습니다. 그 시험을 다시 열어 답안을 확인하고 내 주세요.'}
  }catch(err){if(!errHandled(err)){lostSend[k]=1;console.error(err);if(here())T.sendErr=SEND_FAIL();else if(same()){T.noticeOf=tid;T.notice=name+' 답안이 제출됐는지 확인하지 못했습니다. 그 시험을 다시 열어 한 번 더 내 주세요.'}}}
  finally{T.busy=false;T.sending=null;render();seeSendErr()}
}
/* 제출은 됐는데 목록을 새로 못 읽었을 때: 화면의 목록에만 낸 답을 적어 둔다(다음에 읽으면 서버 것으로 바뀐다) */
function markSubmitted(tid,a,at){const t=(T.me?.tests||[]).find(x=>x.id===tid);if(t){t.answers=a;t.submitted_at=at||new Date().toISOString()}}
(async function boot(){
  T.draft=lsGet('gb-draft',{})||{};
  for(const k of Object.keys(T.draft))if(!k.includes(':'))delete T.draft[k];// 예전 형식(학번 없는) 임시 답안은 버림
  loadSite(sb,'student');
  const tok=loadToken();
  if(!tok){render();return}
  const st=history.state;T.token=tok;
  try{await refreshHome()}catch(err){if(!errHandled(err))T.netErr=true;render();return}
  if(st&&st.gb&&st.v!=='home')await openView(st.v,st.cur);else render();
})();
