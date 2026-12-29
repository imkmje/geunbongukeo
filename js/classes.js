"use strict";
/* 근본국어 교사 화면 '반 관리' 탭: 반 고르기 → 반 요약(학생 수·비밀번호 상태) → 학생 표(찾기·거르기·줄마다 할 일).
   teacher.js보다 먼저 불러온다. 이 파일의 맨 위에서는 S 같은 teacher.js 값을 바로 쓰지 않고, 함수 안에서만 쓴다. */
const NONE='__none';// '반 없음' 학생 모음을 가리키는 값
function MG(){return S.mg||(S.mg={cls:lsGet('gb-mg-cls','')||'',q:'',f:'all',panel:null,text:'',plan:null,drop:false,open:{}})}

/* 지금 학생 목록 [{uid,sid,name,cls,must,locked,until}] (cls ''=반 없음, until=잠금이 풀리는 시각 ms) */
function mgStudents(){
  if(S.demo){const out=[];for(const [c,l] of Object.entries(rosterLists()))for(const p of l)out.push({uid:p.id,sid:p.id,name:p.name,cls:c,must:false,locked:false});return out}
  const nameOf={};for(const [n,id] of Object.entries(S.idx.classByName))nameOf[id]=n;
  return Object.values(S.idx.studentById).map(x=>({uid:x.id,sid:x.sid,name:x.name,cls:nameOf[x.class_id]||'',must:x.must_change_pw!==false,locked:!!x.locked_until&&Date.parse(x.locked_until)>Date.now(),until:Date.parse(x.locked_until||'')||0})).sort((a,b)=>a.sid.localeCompare(b.sid));
}
const BADGE={must:['warn','아직 학번 그대로'],own:['good','직접 정함'],locked:['bad','잠김']};
const badge=k=>`<span class="badge ${BADGE[k][0]}">${BADGE[k][1]}</span>`;
const hhmm=ms=>new Date(ms).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false});
const pwBadges=s=>isAnon(s)?'<span class="badge">지워짐</span>':(s.must?badge('must'):badge('own'))+(s.locked?' '+badge('locked')+(s.until?` <span class="sub">잠금 해제 예정 ${esc(hhmm(s.until))}</span>`:''):'');
/* 잠긴 학생: 비밀번호는 그대로 두고 잠금만 푼다(서버 teacher_unlock_student). 함수가 아직 없으면(SQL 실행 전) 안내만 한다. */
async function unlockStu(uid){
  if(S.demo){toast('예시 데이터에서는 바꾸지 않습니다');return}
  if(await loginGone(true))return;
  const s=stu(uid);const done=waitNote();
  try{
  const r=await sb.rpc('teacher_unlock_student',{p_student:uid});
  if(r.error){const missing=fnMissing(r.error);
    toast(missing?UNLOCK_MISSING:'잠금을 풀지 못했습니다: '+errKo(r.error));return}
  if(!r.data?.ok){toast('잠금을 풀지 못했습니다: 명단에서 학생을 찾지 못했습니다');return}
  await afterSave((s?who(s):'학생')+'의 잠금을 풀었습니다. 비밀번호는 그대로입니다',null,true);
  }finally{done()}
}
const who=s=>`${s.name}(${s.sid})`;
const UNLOCK_MISSING='잠금만 풀기는 서버 준비가 필요합니다. Supabase SQL Editor에서 supabase/migrations/2026-11-ux-state.sql을 실행해 주세요. 지금은 비밀번호 초기화로도 잠금이 풀립니다';
/* 이 반 잠긴 학생 모두: 같은 teacher_unlock_student를 4명씩 나눠 부른다(진행 표시 → 결과 한 줄). 함수가 없으면 바로 멈추고 안내. */
async function unlockAll(c){
  const M=MG();if(S.demo){toast('예시 데이터에서는 바꾸지 않습니다');M.unlockAsk=false;render();return}
  const L=mgStudents().filter(s=>s.cls===c&&s.locked);M.unlockAsk=false;if(!L.length){render();return}
  if(await loginGone(true))return;
  M.unlockBusy={done:0,total:L.length};render();
  let ok=0,missing=false;const fail=[];
  for(let i=0;i<L.length&&!missing;i+=4){
    await Promise.all(L.slice(i,i+4).map(async s=>{
      try{const r=await sb.rpc('teacher_unlock_student',{p_student:s.uid});
        if(r.error){if(fnMissing(r.error))missing=true;else fail.push(s)}
        else if(r.data?.ok)ok++;else fail.push(s)}catch(e){fail.push(s)}
      M.unlockBusy.done++;const el=document.getElementById('mgUnlockProg');if(el)el.textContent=`잠금 푸는 중 ${M.unlockBusy.done}/${L.length}명…`}));
  }
  M.unlockBusy=null;
  if(missing&&!ok){render();toast(UNLOCK_MISSING);return}
  M.unlockMsg=`${ok}명 잠금 해제`+(fail.length?`, ${fail.length}명은 풀지 못함(${fail.map(x=>x.sid).join(', ')})`:'')+(missing?' · '+UNLOCK_MISSING:'');
  try{await load()}catch(e){}render();toast(M.unlockMsg);
}

/* ---------- 확인 상자 (Esc·취소 = 아니오) ----------
   돌려주는 값: true(ok 버튼) / false(취소·Esc). alt를 주면 버튼이 하나 더 생기고, 그것을 누르면 'alt'. */
function ask({title,msg,ok='확인',danger=false,alt=''}){
  // 이 상자를 모르는 오래된 브라우저(아이폰 iOS 15.3 이하)에서는 브라우저 기본 확인 창으로 묻는다(단추가 아무 반응 없이 멈추지 않게)
  if(typeof HTMLDialogElement==='undefined'||!HTMLDialogElement.prototype.showModal)return Promise.resolve(confirm(title+'\n\n'+msg+(alt?`\n\n확인: ${ok}`:'')));
  let d=document.getElementById('gbDlg');
  if(!d){d=document.createElement('dialog');d.id='gbDlg';d.className='dlg';document.body.appendChild(d)}
  d.innerHTML=`<form method="dialog"><h2 id="gbDlgT"></h2><p id="gbDlgM"></p><div class="row" style="justify-content:flex-end"><button class="btn" value="no" autofocus>취소</button>${alt?'<button class="btn" value="alt" id="gbDlgAlt"></button>':''}<button class="btn ${danger?'red':'primary'}" value="yes" id="gbDlgOk"></button></div></form>`;
  d.setAttribute('aria-labelledby','gbDlgT');d.setAttribute('aria-describedby','gbDlgM');
  d.querySelector('#gbDlgT').textContent=title;d.querySelector('#gbDlgM').textContent=msg;d.querySelector('#gbDlgOk').textContent=ok;if(alt)d.querySelector('#gbDlgAlt').textContent=alt;
  return new Promise(res=>{d.onclose=()=>res(d.returnValue==='yes'?true:alt&&d.returnValue==='alt'?'alt':false);d.returnValue='';d.showModal();d.scrollTop=0});
}

/* ---------- 화면 ---------- */
function viewClasses(){
  if(!S.demo)S.mgSig=lockSig(Object.values(S.idx.studentById),Date.now());// 지금 그린 상태
  const M=MG();const cl=classes();const all=mgStudents();const none=all.filter(s=>!s.cls);
  if(M.ren&&M.cls===M.ren[0]&&cl.includes(M.ren[1]))M.cls=M.ren[1];// 방금 이름을 바꾼 반을 보고 있었으면 새 이름으로 이어 본다
  if(M.cls!==NONE&&!cl.includes(M.cls))M.cls=cl[0]||(none.length?NONE:'');
  if(M.cls===NONE&&!none.length)M.cls=cl[0]||'';
  const cnt=c=>all.filter(s=>s.cls===c).length;
  const newForm=`<form id="mgNewForm" class="row mg-inline" style="margin-top:10px"><label class="f" style="flex:1;min-width:160px">새 반 이름<input type="text" id="mgNewName" maxlength="40" placeholder="예: 화목반" required></label><button class="btn primary" type="submit">반 만들기</button>${cl.length?'<button class="btn ghost" type="button" data-act="mg-panel" data-v="">취소</button>':''}</form>`;
  let h=`<div class="stack"><div class="card"><h2>반 관리</h2>`;
  if(!allClasses().length&&!none.length){
    return h+`<div class="empty" style="padding:20px 8px"><h3>아직 반이 없습니다</h3><p>방과후 반 이름을 적고 <b>반 만들기</b>를 누르세요. 반을 만든 뒤 수강생 명단을 붙여넣으면, 학생은 학번으로 로그인할 수 있습니다.</p><div style="max-width:420px;margin:0 auto;text-align:left">${newForm}</div></div></div></div>`;
  }
  h+=`<p class="sub">반을 고르면 그 반 학생과 비밀번호 상태가 아래에 나옵니다.</p>
   <div class="chips mg-picker" role="group" aria-label="반 고르기" style="margin-top:12px">${cl.map(c=>`<button class="chip${isHiddenCls(c)?' is-hidden':''}" aria-pressed="${M.cls===c}" data-act="mg-cls" data-v="${esc(c)}">${esc(c)} <span class="cnt">${cnt(c)}명</span>${isHiddenCls(c)?' <span class="badge">숨김</span>':''}</button>`).join('')}${none.length?`<button class="chip muted-chip" aria-pressed="${M.cls===NONE}" data-act="mg-cls" data-v="${NONE}">반 없음 <span class="cnt">${none.length}명</span></button>`:''}<button class="btn small" data-act="mg-panel" data-v="new" aria-expanded="${M.panel==='new'}">＋ 새 반</button>${hidToggle()}</div>
   ${M.panel==='new'?newForm:''}</div>`;
  h+=M.cls===NONE?viewNone(none):M.cls?viewOneClass(M.cls,all.filter(s=>s.cls===M.cls)):`<div class="card empty"><h3>보이는 반이 없습니다</h3><p>모든 반을 숨겼습니다. 답안과 결과 기록은 그대로 남아 있습니다. <b>＋ 새 반</b>으로 반을 만들거나, <b>숨긴 반 보기</b>를 눌러 숨긴 반을 다시 보이게 하세요.</p></div>`;
  return h+'</div>';
}

function viewOneClass(c,list){
  const M=MG();const hid=isHiddenCls(c);if(hid&&['paste','add'].includes(M.panel))M.panel=null;
  const n={all:list.length,must:list.filter(s=>s.must&&!isAnon(s)).length,own:list.filter(s=>!s.must).length,anon:list.filter(isAnon).length,locked:list.filter(s=>s.locked).length};
  if(n[M.f]===undefined)M.f='all';
  const tile=(k,label,tone)=>`<button class="mg-tile ${tone}" aria-pressed="${M.f===k}" data-act="mg-f" data-v="${k}"><span class="k">${label}</span><span class="v">${n[k]}<small>명</small></span></button>`;
  let h=`<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">${esc(c)}</h2>
    <div class="row" style="gap:6px">${hid?'<button class="btn small primary" data-act="mg-unhide">다시 보이기</button><button class="btn small" data-act="dx-go" data-v="'+esc(c)+'">개인정보 정리…</button>':'<button class="btn small" data-act="mg-hide">반 숨기기</button>'}<button class="btn small ghost" data-act="mg-panel" data-v="rename" aria-expanded="${M.panel==='rename'}">이름 바꾸기</button><button class="btn small ghost danger" data-act="mg-del-cls">반 삭제</button></div></div>
    ${hid?`<p class="note" style="margin-top:10px"><span class="badge">숨김</span> 수업이 끝나 숨긴 반입니다. 이 반 학생은 로그인할 수 없고, 시험 응시도 열 수 없습니다. 답안과 결과 기록은 그대로 남아 있어서, 반 분석·누적 추이에서 <b>숨긴 반 보기</b>를 켜면 볼 수 있습니다.</p>`:''}
    ${M.panel==='rename'?`<form id="mgRenameForm" class="row mg-inline" style="margin-top:10px"><label class="f" style="flex:1;min-width:160px">새 이름<input type="text" id="mgRename" maxlength="40" value="${esc(c)}" required></label><button class="btn primary" type="submit">이름 저장</button><button class="btn ghost" type="button" data-act="mg-panel" data-v="">취소</button></form>`:''}
    <div class="mg-tiles" role="group" aria-label="비밀번호 상태로 거르기">${tile('all','학생','')}${tile('must','아직 학번 그대로','warn')}${tile('own','직접 정함','good')}${tile('locked','잠김','bad')}</div>
    ${n.locked&&!hid||M.unlockBusy||M.unlockMsg?`<div class="mg-unlock" role="status">${M.unlockBusy?`<span id="mgUnlockProg" class="sub"><b>잠금 푸는 중 ${M.unlockBusy.done}/${M.unlockBusy.total}명…</b></span>`
      :M.unlockAsk?`<span class="confirm" role="alert">잠긴 학생 ${n.locked}명의 잠금을 풉니다. 비밀번호는 그대로입니다. <span class="row" style="gap:6px"><button class="btn small primary" data-act="mg-unlock-all-yes">모두 풀기</button><button class="btn small" data-act="mg-unlock-all-no">취소</button></span></span>`
      :`${n.locked&&!hid?`<button class="btn small primary" data-act="mg-unlock-all">이 반 잠금 모두 풀기 (${n.locked}명)</button>`:''}${M.unlockMsg?` <span class="sub">${esc(M.unlockMsg)}</span>`:''}`}</div>`:''}
    ${n.anon?`<p class="note" style="margin-top:10px"><span class="badge good">정리됨</span> 개인정보를 정리한 학생 ${n.anon}명은 이름·학번이 번호로 바뀌고 비밀번호가 지워져 로그인할 수 없습니다. 답안 기록만 남아 있습니다.</p>`:''}${n.all&&n.anon===n.all?'':`<p class="sub" style="margin-top:8px">학생은 학번과 비밀번호로 로그인합니다. 처음 비밀번호는 <b>학번</b>이고, 처음 로그인하면 새 비밀번호를 정해야 시험을 볼 수 있습니다. 칸을 누르면 그 상태의 학생만 보입니다.</p>`}
    ${hid?'':`<div class="row" style="margin-top:12px"><button class="btn primary" data-act="mg-panel" data-v="paste" aria-expanded="${M.panel==='paste'}">명단 붙여넣기</button><button class="btn" data-act="mg-panel" data-v="add" aria-expanded="${M.panel==='add'}">학생 한 명 추가</button></div>`}
    ${M.panel==='paste'?pastePanel(c):''}${M.panel==='add'?addPanel():''}
  </div>`;
  if(!list.length)return h+(hid?`<div class="card empty"><h3>${esc(c)}에 학생이 없습니다</h3></div>`:`<div class="card empty"><h3>${esc(c)}에 아직 학생이 없습니다</h3><p><b>명단 붙여넣기</b>로 수강생 표를 통째로 붙여넣거나, <b>학생 한 명 추가</b>를 누르세요.</p></div>`);
  const shown=list.filter(s=>M.f==='all'||(M.f==='must'&&s.must&&!isAnon(s))||(M.f==='own'&&!s.must)||(M.f==='locked'&&s.locked));
  const others=liveClasses().filter(x=>x!==c);
  return h+studentTable(shown,list.length,s=>`${s.locked&&!hid?`<button class="btn small primary" data-act="mg-unlock" data-v="${esc(s.uid)}">잠금만 풀기</button>`:''}${hid||isAnon(s)?'':`<button class="btn small" data-act="mg-reset" data-v="${esc(s.uid)}">비밀번호 초기화</button>`}${others.length?`<select class="mg-move" data-uid="${esc(s.uid)}" aria-label="${esc(who(s))} 다른 반으로 옮기기"><option value="">다른 반으로…</option>${others.map(o=>`<option>${esc(o)}</option>`).join('')}</select>`:''}${hid?'':`<button class="btn small ghost danger" data-act="mg-out" data-v="${esc(s.uid)}">반에서 빼기</button>`}`);
}

function viewNone(list){
  return `<div class="card"><h2 style="margin:0 0 4px">반 없음</h2><p class="sub">반이 지워졌거나 반에서 뺀 학생입니다. 답안 기록은 남아 있지만, 반에 넣기 전에는 시험을 볼 수 없습니다.</p></div>`+
    studentTable(list,list.length,s=>`${liveClasses().length?`<select class="mg-move" data-uid="${esc(s.uid)}" aria-label="${esc(who(s))} 반에 넣기"><option value="">반에 넣기…</option>${liveClasses().map(o=>`<option>${esc(o)}</option>`).join('')}</select>`:''}${isAnon(s)?'':`<button class="btn small" data-act="mg-reset" data-v="${esc(s.uid)}">비밀번호 초기화</button>`}`);
}

function studentTable(rows,total,actions){
  const M=MG();
  const hit=s=>nameHit(s.sid+' '+s.name,M.q);
  const vis=rows.filter(hit).length;
  return `<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-end;margin-bottom:10px"><label class="f" style="flex:1;max-width:280px">학번·이름 찾기<input type="search" id="stuQ" value="${esc(M.q)}" placeholder="예: 20315 또는 김하늘" autocomplete="off"></label><span class="sub" id="stuQn" role="status" data-all="${rows.length<total?total:''}">${rows.length<total?`${total}명 중 `:''}${vis}명</span></div>
   ${rows.length?`<div class="tbl-wrap mg-wrap"><table class="mg-table"><thead><tr><th>학번</th><th>이름</th><th>비밀번호</th><th><span class="sr">할 일</span></th></tr></thead><tbody>${rows.map(s=>`<tr class="${M.open[s.uid]||s.locked?'open':''}" data-q="${esc(s.sid+' '+s.name)}" ${hit(s)?'':'hidden'}><td class="mono" data-l="학번">${esc(s.sid)}</td><td class="nm" data-l="이름">${esc(s.name)}</td><td data-l="비밀번호">${pwBadges(s)}<button class="btn small ghost mg-row" data-act="mg-row" data-v="${esc(s.uid)}" aria-expanded="${!!(M.open[s.uid]||s.locked)}" aria-label="${esc(who(s))} 관리">관리</button></td><td class="acts"><div class="acts-in">${actions(s)}</div></td></tr>`).join('')}</tbody></table></div><p class="muted" id="stuQe" ${vis?'hidden':''} style="margin-top:10px">찾는 학생이 없습니다.</p>`:'<p class="muted">이 상태의 학생이 없습니다. 위의 <b>학생</b> 칸을 누르면 모두 보입니다.</p>'}</div>`;
}

function pastePanel(c){
  const M=MG();const P=M.plan;
  let h=`<div class="mg-panel"><h3>명단 붙여넣기 · ${esc(c)}</h3>
   <p class="sub">한 줄에 한 명씩, <b>5자리 학번 뒤에 이름</b>을 적습니다. 예: <span class="mono">20315 김하늘</span><br>이름에는 한글·영문·띄어쓰기·가운뎃점(·)·붙임표(-)를 쓸 수 있습니다(30자까지). 띄어 쓴 이름(예: 마리아 로페즈)은 엑셀 표처럼 칸을 나눠 붙여넣거나 '학생 한 명 추가' 단추로 넣으세요.<br>수강생 표를 통째로 복사해 붙여넣어도 됩니다. 순번·신청시간·머리글 줄은 알아서 건너뜁니다.</p>
   <label class="f" style="margin-top:8px"><span class="sr">명단</span><textarea id="rosterText" rows="7" placeholder="20315 김하늘&#10;20316 이바다">${esc(M.text)}</textarea></label>
   <div class="row" style="margin-top:8px"><button class="btn" data-act="mg-plan">미리 보기</button><button class="btn ghost" data-act="mg-panel" data-v="">닫기</button></div>`;
  if(!P)return h+'</div>';
  const sum=[['add','새로 추가','good'],['move','다른 반에서 옮겨 옴','warn'],['rename','이름 바뀜','warn'],['same','그대로',''],['errors','고칠 줄','bad'],['skipped','건너뛴 줄','']];
  h+=`<div id="mgPlan" style="margin-top:12px"><div class="row" style="gap:6px">${sum.map(([k,l,t])=>`<span class="badge ${t}">${l} ${P[k].length}</span>`).join('')}</div>`;
  if(P.errors.length)h+=`<div class="mg-errs" role="alert"><b>아래 줄은 읽지 못해 저장되지 않습니다. 고친 뒤 다시 미리 보기를 누르세요.</b><ul>${P.errors.map(e=>`<li><b>${e.line}번째 줄</b> <span class="mono">${esc(e.text)}</span> → ${esc(e.msg)}</li>`).join('')}</ul></div>`;
  const ch=[...P.add.map(x=>({...x,what:'새로 추가'})),...P.move.map(x=>({...x,what:`${x.from||'반 없음'} → ${c}`+(x.oldName!==x.name?` (이름 ${x.oldName} → ${x.name})`:'')})),...P.rename.map(x=>({...x,what:`이름 ${x.oldName} → ${x.name}`}))].sort((a,b)=>a.line-b.line);
  if(ch.length)h+=`<div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th class="n">줄</th><th>학번</th><th>이름</th><th>바뀌는 것</th></tr></thead><tbody>${ch.map(x=>`<tr><td class="n muted">${x.line}</td><td class="mono">${esc(x.sid)}</td><td style="white-space:nowrap">${esc(x.name)}</td><td>${esc(x.what)}</td></tr>`).join('')}</tbody></table></div>`;
  {const w=swapNote(P);if(w.n)h+=`<p class="note" id="mgSwap" style="margin-top:10px">${esc(w.msg)}</p>`}
  if(P.same.length)h+=`<details class="ex"><summary>그대로인 학생 ${P.same.length}명</summary><div>${P.same.map(x=>esc(x.sid+' '+x.name)).join(', ')}</div></details>`;
  if(P.skipped.length)h+=`<details class="ex"><summary>학번이 없어 건너뛴 줄 ${P.skipped.length}개 (머리글 등)</summary><div>${P.skipped.map(x=>`${x.line}번째 줄: ${esc(x.text)}`).join('\n')}</div></details>`;
  if(P.missing.length)h+=`<label class="mg-check"><input type="checkbox" id="mgDrop" ${M.drop?'checked':''}> 붙여넣은 명단에 없는 ${P.missing.length}명(${esc(P.missing.slice(0,5).map(x=>x.name).join(', '))}${P.missing.length>5?' 등':''})을 이 반에서 빼기<br><span class="sub">빼도 답안 기록은 남고, 학생은 '반 없음'으로 옮겨집니다.</span></label>`;
  const nSave=P.changes+(M.drop?P.missing.length:0);
  h+=`<div class="row" style="margin-top:10px"><button class="btn primary" data-act="mg-save" ${nSave?'':'disabled'}>${nSave?`${nSave}명 저장`:'바뀌는 학생이 없습니다'}</button>${P.add.length?'<span class="sub">새로 추가한 학생의 처음 비밀번호는 학번입니다.</span>':''}</div></div>`;
  return h+'</div>';
}

function addPanel(){
  return `<form id="mgAddForm" class="mg-panel"><h3>학생 한 명 추가</h3><div class="row" style="align-items:flex-end"><label class="f">학번 (5자리)<input type="text" id="mgAddSid" inputmode="numeric" maxlength="9" pattern="\\s*[0-9]{5}\\s*" title="학번은 숫자 5자리입니다" required style="width:110px"></label><label class="f">이름<input type="text" id="mgAddName" maxlength="30" required style="width:140px"></label><button class="btn primary" type="submit">추가</button><button class="btn ghost" type="button" data-act="mg-panel" data-v="">닫기</button></div><p class="sub" style="margin-top:6px">처음 비밀번호는 학번입니다. 다른 반에 있는 학번이면 이 반으로 옮길지 물어봅니다.</p></form>`;
}

/* ---------- 저장 ---------- */
async function setHidden(c,on){
  if(S.demo){toast('예시 데이터에서는 저장되지 않습니다');return}
  if(await loginGone(true))return;
  const done=waitNote();
  try{
  const r=await sb.rpc('teacher_set_class_hidden',{p_class:clsId(c),p_hidden:on});
  const did=on?`'${c}' 반을 숨겼습니다. 다시 보려면 '숨긴 반 보기'를 누르세요`:`'${c}' 반을 다시 보이게 했습니다`;
  if(r.error&&await lostOk(r.error,()=>isHiddenCls(c)===on)){if(on&&!S.showHidden&&MG().cls===c)MG().cls='';repickTest();render();toast(did);return}
  if(r.error||!r.data?.ok){toast('바꾸지 못했습니다: '+(r.error?errKo(r.error):'반을 찾지 못했습니다. 최신 schema.sql을 실행했는지 확인해 주세요'));return}
  if(on&&!S.showHidden&&MG().cls===c)MG().cls='';
  repickTest();await afterSave(did);repickTest();render();// 다시 읽은 자료로 한 번 더 고른다
  }finally{done()}
}
const stu=uid=>mgStudents().find(s=>s.uid===uid);
/* 반이 바뀌면 지금 열린 시험을 못 내게 되는 차시들. to: 옮겨 갈 반(없으면 반에서 빼기) */
const cutTests=(from,to,uid)=>from&&!isHiddenCls(from)?testList().filter(t=>isOpen(t,from)&&!(to&&isOpen(t,to))&&!(uid&&recordsFor(t.id,from,true).some(r=>ident(r.name)===stu(uid)?.sid))).map(t=>sessionLabel(t.title)):[];
// 묻기 전에 최신 상태를 읽는다: 화면을 열어 둔 사이 낸 학생에게 '아직 안 냈다'고 하지 않게(빼기·삭제·숨기기도 같다)
async function moveTo(uid,c){if(!(await freshLoad())){render();return}const s=stu(uid);if(!s){render();return}const cut=cutTests(s.cls,c,uid);
  if(!await ask({title:s.cls?'다른 반으로 옮기기':'반에 넣기',msg:`${who(s)} 학생을 ${c}${josa(c,'으로/로')} 옮깁니다.${cut.length?` 지금 응시 중인 ${cut.join('·')} 답안을 아직 내지 않았고, ${c}에서 응시를 열기 전에는 낼 수 없습니다.`:''} 답안 기록은 그대로이고, 앞으로 ${c} 시험을 보게 됩니다. 학생 화면에서 지난 결과는 ${c}에 공개한 시험만 보입니다.`,ok:s.cls?'옮기기':'반에 넣기'})){render();return}
  if(!await api(async()=>chk(await sb.from('students').update({class_id:clsId(c)}).eq('id',uid)),`${s.name} 학생을 ${c}${josa(c,'으로/로')} 옮겼습니다`,()=>S.idx.studentById[uid]?.class_id===clsId(c)))render()}// 못 옮겼으면 고르는 칸을 처음으로 되돌린다
/* 저장을 기다리는 사이 다른 반을 눌러도, 확인할 때 보던 반(c)에 저장하고 지금 보는 반 화면은 건드리지 않는다 */
/* 명단으로 옮겨 오는 학생 가운데 지금 응시 중인 시험을 아직 안 내서, 옮기면 못 내게 되는 학생 수와 차시 */
function cutMoves(P,c){let n=0;const ts=new Set();for(const x of P.move){const id=S.idx.studentBySid[x.sid]?.id;const t=id?cutTests(x.from,c,id):[];if(t.length){n++;t.forEach(k=>ts.add(k))}}return {n,ts:[...ts].join('·')}}
/* 학번은 같은데 이름이 다른 학생(해가 바뀌어 같은 학번을 다른 학생이 쓸 때): 저장하면 옛 학생의 답안·한마디·비밀번호가 새 학생 것이 된다.
   같은 반에서 답안이 있고 한 글자만 다르면 오타를 고친 것으로 본다 */
const nearName=(a,b)=>a.length===b.length&&[...a].filter((x,i)=>x!==b[i]).length<=1;
const hasAns=sid=>testList().some(t=>recordsFor(t.id,'',true).some(r=>ident(r.name)===sid));
function swapNote(P){
  const l=[...P.move.filter(x=>x.oldName!==x.name),...P.rename.filter(x=>!nearName(x.oldName,x.name)&&hasAns(x.sid))];
  return {n:l.length,msg:l.length?`학번은 같고 이름이 다른 학생이 ${l.length}명 있습니다(${l.slice(0,3).map(x=>`${x.sid} ${x.oldName} → ${x.name}`).join(', ')}${l.length>3?' 등':''}). 이름만 바뀐 같은 학생이면 저장해도 됩니다. 다른 학생이면 저장하지 마세요. 옛 학생의 답안·한마디·비밀번호가 새 학생 것이 됩니다. ${l.every(x=>x.from&&isHiddenCls(x.from))?'숨긴 옛 반을':"새 반을 하나 만들어 옛 학생만 '다른 반으로'로 옮기고, 그 반을 숨긴 다음"} '내보내기·정리'에서 기록을 받아 두고 개인정보를 정리하면, 그 학번을 새 학생에게 쓸 수 있습니다. `:''};
}
async function savePlan(P=MG().plan,c=MG().cls,asked){
  const M=MG();if(!P)return;if((P.move.length||(M.drop&&P.missing.length))&&!asked&&!(await freshLoad()))return;const cid=clsId(c);
  const up=[...P.add,...P.move,...P.rename].map(x=>({sid:x.sid,name:x.name,class_id:cid}));
  const out=M.drop?P.missing.map(x=>x.uid):[];
  // 다른 반 명단을 잘못 붙이면 그 반 학생이 통째로 옮겨 온다: 여러 명이 반을 옮길 때는 한 번 더 묻는다
  const by={};for(const x of P.move)if(x.from)by[x.from]=(by[x.from]||0)+1;const mv=Object.entries(by);
  const cut=asked?{n:0}:cutMoves(P,c);// 응시 중에 옮기면 답안을 못 내게 되는 학생이 있으면 한 명이라도 묻는다
  const sw=asked?{n:0,msg:''}:swapNote(P);
  if(!asked&&!mv.length&&sw.n&&!await ask({title:'학번은 같고 이름이 다른 학생',msg:sw.msg,ok:'같은 학생이니 저장',danger:true}))return;
  if(!asked&&mv.length&&(sw.n||cut.n||mv.reduce((n,x)=>n+x[1],0)>=3)&&!await ask({title:'다른 반 학생을 옮기기',msg:`${sw.msg}${mv.map(([k,n])=>`'${k}' 학생 ${n}명`).join(', ')}이 '${c}'${josa(c,'으로/로')} 옮겨집니다. ${cut.n?`그 가운데 ${cut.n}명은 지금 응시 중인 ${cut.ts} 답안을 아직 내지 않았고, ${c}에서 응시를 열기 전에는 낼 수 없습니다. `:''}지금까지 낸 답안도 함께 옮겨지고, 옮긴 학생에게는 새 반에 공개한 시험 결과만 보입니다. 붙여넣은 명단이 '${c}' 명단이 맞나요?`,ok:'옮겨서 저장',danger:true}))return;
  const gone=out.length?cutMoves({move:P.missing.map(x=>({sid:x.sid,from:c}))},''):{n:0};// 명단에 없어 빼는 학생도 응시 중이면 알린다('반에서 빼기'와 같다)
  if(gone.n&&!await ask({title:'명단에 없는 학생 빼기',msg:`붙여넣은 명단에 없는 ${out.length}명을 ${c}에서 뺍니다. 그 가운데 ${gone.n}명은 지금 응시 중인 ${gone.ts} 답안을 아직 내지 않았고, 빼면 낼 수 없습니다.`,ok:'빼고 저장',danger:true}))return;
  const ok=await api(async()=>{
    if(up.length)chk(await sb.from('students').upsert(up,{onConflict:'sid'}));
    if(out.length)chk(await sb.from('students').update({class_id:null}).in('id',out));
  },`${c} 명단을 저장했습니다`+(()=>{const t=[[P.add.length,'추가'],[P.move.length,'옮김'],[P.rename.length,'이름 고침'],[out.length,'뺌']].filter(x=>x[0]).map(([n,l])=>`${l} ${n}명`);return t.length?` (${t.join(', ')})`:''})(),
    ()=>up.every(x=>{const s=S.idx.studentBySid[x.sid];return s&&s.class_id===cid&&s.name===x.name})&&out.every(id=>S.idx.studentById[id]&&!S.idx.studentById[id].class_id));
  if(ok&&M.cls===c){M.plan=null;M.text='';M.drop=false;M.panel=null;render()}
}

/* ---------- 동작 ---------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act^="mg-"]');if(!b)return;
  const M=MG();const v=b.dataset.v;
  switch(b.dataset.act){
    case 'mg-cls':M.cls=v;M.q='';M.f='all';M.plan=null;M.drop=false;M.unlockAsk=false;M.unlockMsg='';if(M.panel!=='new')M.panel=null;lsSet('gb-mg-cls',v);render();break;
    case 'mg-row':{const on=b.getAttribute('aria-expanded')!=='true';M.open[v]=on;b.setAttribute('aria-expanded',on);b.closest('tr').classList.toggle('open',on);break}// 휴대폰: 그 학생의 단추만 펼친다
    case 'mg-f':M.f=v;render();break;
    case 'mg-panel':M.panel=M.panel===v?null:(v||null);render();{const f={new:'#mgNewName',rename:'#mgRename',paste:'#rosterText',add:'#mgAddSid'}[M.panel];if(f)$(f)?.focus()}break;
    case 'mg-plan':{const c=M.cls;M.text=$('#rosterText').value;b.disabled=true;if(!(await freshLoad())||M.cls!==c){render();break}M.plan=rosterPlan(M.text,M.cls,mgStudents());M.drop=false;render();see('.mg-errs');break}
    case 'mg-save':await savePlan();break;
    case 'mg-unlock-all':MG().unlockAsk=true;MG().unlockMsg='';render();see('.mg-unlock');break;
    case 'mg-unlock-all-no':MG().unlockAsk=false;render();break;
    case 'mg-unlock-all-yes':await unlockAll(MG().cls);break;
    case 'mg-unlock':{const s=stu(v);if(!s)break;if(await ask({title:'잠금만 풀기',msg:`${who(s)} 학생의 잠금을 풉니다. 비밀번호는 바뀌지 않으니 학생은 원래 비밀번호로 바로 로그인할 수 있습니다. (다른 학생이 일부러 틀려서 잠근 경우에 쓰세요)`,ok:'잠금 풀기'}))await unlockStu(v);break}
    case 'mg-reset':{const s=stu(v);if(!s)break;if(await ask({title:'비밀번호 초기화',msg:`${who(s)} 학생의 비밀번호를 학번으로 되돌립니다. 잠금도 풀리고, 지금 로그인해 있으면 로그아웃됩니다.`,ok:'초기화',danger:true}))await resetPw(v);break}
    case 'mg-out':{if(!(await freshLoad()))break;const s=stu(v);if(!s||!s.cls){render();break}const cut=cutTests(s.cls,'',v);if(await ask({title:'반에서 빼기',msg:`${who(s)} 학생을 ${s.cls}에서 뺍니다.${cut.length?` 지금 응시 중인 ${cut.join('·')} 답안을 아직 내지 않았고, 빼면 낼 수 없습니다.`:''} 답안 기록은 남지만, 다시 반에 넣기 전에는 시험도 지난 결과도 볼 수 없습니다.`,ok:'반에서 빼기',danger:true}))await api(async()=>chk(await sb.from('students').update({class_id:null}).eq('id',v)),`${s.name} 학생을 반에서 뺐습니다`,()=>S.idx.studentById[v]&&!S.idx.studentById[v].class_id);break}
    case 'mg-hide':{const c=M.cls;if(!(await freshLoad()))break;const on=testList().filter(t=>isOpen(t,c)).map(t=>sessionLabel(t.title));// 숨기는 순간 풀고 있던 학생도 제출이 막힌다
     const n=mgStudents().filter(s=>s.cls===c).length;
      if(await ask({title:'반 숨기기',msg:`숨기면 '${c}' 학생 ${n}명은 더 이상 로그인할 수 없습니다.${on.length?` 지금 응시 중인 ${on.join('·')} 답안도 더 낼 수 없습니다.`:''} 답안과 결과 기록은 그대로 남고, 언제든 다시 보이게 할 수 있습니다.`,ok:'반 숨기기',danger:true}))
        await setHidden(c,true);break}
    case 'mg-unhide':{if(!(await freshLoad()))break;const c=M.cls,l=mgStudents().filter(s=>s.cls===c),an=l.filter(isAnon).length;const on=testList().filter(t=>isOpen(t,c)).map(t=>sessionLabel(t.title));// 숨길 때 열려 있던 응시는 다시 열린다
      const can=l.length&&an===l.length?'개인정보를 정리한 반이라 학생은 여전히 로그인할 수 없습니다.':'이 반 학생은 다시 로그인할 수 있습니다.'+(an?` 개인정보를 정리한 ${an}명은 로그인할 수 없습니다.`:'')+(on.length?` 숨기기 전에 열어 둔 ${on.join(', ')} 응시도 다시 열립니다. 볼 필요가 없으면 응시를 닫으세요.`:'');
      if(await ask({title:'다시 보이기',msg:`'${c}' 반을 다시 보이게 합니다. ${can}`,ok:'다시 보이기'}))await setHidden(c,false);break}
    case 'mg-del-cls':{const c=M.cls;if(!(await freshLoad()))break;const n=mgStudents().filter(s=>s.cls===c).length;const cut=n?cutTests(c,''):[];
      if(await ask({title:'반 삭제',msg:`'${c}' 반을 지웁니다. ${n?`학생 ${n}명은 '반 없음'으로 옮겨지고 `:''}답안 기록은 남지만, 이 반의 시험 응시·결과 공개 설정은 사라집니다.${cut.length?` 지금 응시 중인 ${cut.join('·')} 답안도 더 낼 수 없습니다.`:''} 되돌릴 수 없습니다.${n&&!isHiddenCls(c)?" 수업이 끝난 반이라면 지우지 말고 '반 숨기기'를 쓰세요. 반별 기록이 그대로 남습니다.":''}`,ok:'반 삭제',danger:true})){
        const ok=await api(async()=>chk(await sb.from('classes').delete().eq('id',clsId(c))),`'${c}' 반을 지웠습니다`,()=>!allClasses().includes(c));if(ok){if(M.cls===c)M.cls='';render()}}break}
  }
});
document.addEventListener('change',async e=>{
  const el=e.target;
  if(el.id==='mgDrop'){MG().drop=el.checked;render();return}
  if(el.classList?.contains('mg-move')&&el.value)await moveTo(el.dataset.uid,el.value);
});
document.addEventListener('input',e=>{
  const el=e.target;if(!S.mg)return;
  if(el.id==='rosterText'&&S.tab==='classes'){S.mg.text=el.value;if(S.mg.plan){S.mg.plan=null;$('#mgPlan')?.remove()}}
  if(el.id==='stuQ'){S.mg.q=el.value;let vis=0,all=0;
    document.querySelectorAll('.mg-table tbody tr').forEach(tr=>{all++;const ok=nameHit(tr.dataset.q,el.value);tr.hidden=!ok;if(ok)vis++});
    const n=$('#stuQn');if(n)n.textContent=(n.dataset.all?n.dataset.all+'명 중 ':'')+vis+'명';const em=$('#stuQe');if(em)em.hidden=!!vis}
});
document.addEventListener('submit',async e=>{
  const f=e.target;const M=S.mg;
  if(f.id==='mgNewForm'){e.preventDefault();const n=normName($('#mgNewName').value);if(!n)return;
    if(allClasses().includes(n)){toast(isHiddenCls(n)?'숨긴 반 가운데 같은 이름이 있습니다. 다른 이름을 적어 주세요':'이미 있는 반 이름입니다');return}
    const ok=await api(async()=>chk(await sb.from('classes').insert({name:n})),`'${n}' 반을 만들었습니다. 이제 명단을 붙여넣으세요`,()=>allClasses().includes(n));
    if(ok&&!allClasses().includes(n)){MG().panel=null;render()}// 저장 뒤 화면을 못 읽음: 새 반이 아직 없으니 다른 반에 명단 칸을 열지 않는다
    else if(ok){MG().cls=n;MG().panel='paste';lsSet('gb-mg-cls',n);repickTest();render();$('#rosterText')?.focus()}}
  if(f.id==='mgRenameForm'){e.preventDefault();const old=M.cls;const n=normName($('#mgRename').value);if(!n||n===old){M.panel=null;render();return}
    if(allClasses().includes(n)){toast(isHiddenCls(n)?'숨긴 반 가운데 같은 이름이 있습니다. 다른 이름을 적어 주세요':'이미 있는 반 이름입니다');return}
    M.ren=[old,n];
    const ok=await api(async()=>chk(await sb.from('classes').update({name:n}).eq('id',clsId(old))),`반 이름을 '${n}'${josa(n,'으로/로')} 바꿨습니다`,()=>allClasses().includes(n));
    if(ok&&!allClasses().includes(n)){M.panel=null;render()}
    else if(ok){M.ren=null;if(M.cls===old||M.cls===n){M.cls=n;M.panel=null;lsSet('gb-mg-cls',n)}if(S.cf===old){S.cf=n;lsSet('omr-cf',n)}render()}}
  if(f.id==='mgAddForm'){e.preventDefault();const c=M.cls,sid=$('#mgAddSid').value.trim(),name=normName($('#mgAddName').value);
    if(!(await freshLoad()))return;// 다른 화면에서 먼저 넣은 학생을 덮어쓰지 않게
    const P=rosterPlan(sid+'\t'+name,c,mgStudents());// 탭으로 이어 '마리아 로페즈'처럼 띄어 쓴 이름도 통째로
    if(P.errors.length||!(P.add.length+P.move.length+P.rename.length+P.same.length)){toast(P.errors[0]?.msg||'학번 5자리와 이름을 적어 주세요');return}
    if(P.same.length){toast('이미 이 반에 있는 학생입니다');return}
    const m=P.move[0],cut=cutMoves(P,c),sw=swapNote(P);if(!m&&sw.n&&!await ask({title:'학번은 같고 이름이 다른 학생',msg:sw.msg,ok:'같은 학생이니 저장',danger:true}))return;
    if(m&&!await ask({title:'다른 반에 있는 학번',msg:`${m.sid}${josa(m.sid,'은/는')} 지금 ${m.from||'반 없음'}의 ${m.oldName} 학생입니다. ${sw.msg}${cut.n?`지금 응시 중인 ${cut.ts} 답안을 아직 내지 않았고, 옮기면 ${c}에서 응시를 열기 전에는 낼 수 없습니다. `:''}${c}${josa(c,'으로/로')} 옮길까요?`,ok:'옮기기'}))return;
    M.drop=false;await savePlan(P,c,true)}
});

/* ---------- 잠김·비밀번호 상태 자동 확인 ----------
   이 탭을 보고 있는 동안 20초마다 학생의 상태 칸만 읽고, 달라졌을 때만 다시 그린다(글을 쓰는 중이면 끝난 뒤에). */
const MG_MS=20000;let mgBusy=false;
const mgActive=()=>S.tab==='classes'&&document.visibilityState==='visible'&&S.session&&S.teacher&&!S.demo&&S.ready&&!S.mg?.unlockBusy;
async function mgRefresh(){
  if(mgBusy||!mgActive())return;mgBusy=true;const idx=S.idx;
  try{
    const rows=[];for(let from=0;;from+=1000){const r=await sb.from('students').select('id,must_change_pw,locked_until').order('id').range(from,from+999);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<1000)break}
    if(S.idx!==idx||!mgActive())return;// 그사이 전체를 새로 읽었으면 버린다
    for(const x of rows){const s=idx.studentById[x.id];if(s){s.must_change_pw=x.must_change_pw;s.locked_until=x.locked_until}}
    if(lockSig(Object.values(idx.studentById),Date.now())!==S.mgSig)schedule();
  }catch(e){console.error(e)}finally{mgBusy=false}
}
setInterval(mgRefresh,MG_MS);
document.addEventListener('visibilitychange',mgRefresh);
