"use strict";
/* 근본국어 교사 화면 '실시간 현황' 탭: 수업 중 제출 현황(명단) + 프로젝터용 해설 화면(학생 이름 없음).
   - 이 탭이 보이고 브라우저 창이 앞에 있을 때만 10초마다 그 시험의 답안만 다시 읽는다(다른 탭이거나 창을 내리면 멈춤).
   - teacher.js보다 먼저 불러온다. S·D() 같은 teacher.js 값은 함수 안에서만 쓴다. 계산은 js/tools-logic.js의 liveBoard. */
const LIVE_MS=10000;
function LV(){return S.lv||(S.lv={tid:null,proj:false,showKey:false,list:window.innerWidth>560,sort:'no',at:0,busy:false,err:''})}
const lvClasses=()=>S.cf?[S.cf]:classes();
const lvWhen=ms=>{const d=new Date(ms);return d.toDateString()===new Date().toDateString()?d.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}):d.toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})};
const lvTime=ms=>ms?new Date(ms).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'';
function lvOpenTests(){const cs=lvClasses();return testList().filter(t=>cs.some(c=>isOpen(t,c)))}
function lvTest(){
  const L=LV();if(L.tid&&D().tests[L.tid])return {id:L.tid,...D().tests[L.tid]};
  // 응시 중인 시험, 없으면 반 분석과 같이 가장 최근에 답안이 들어왔거나 공개한 시험(응시를 닫고 다시 들어와도 그 시험의 해설 화면을 바로 열 수 있게)
  const open=lvOpenTests();const all=testList();const id=defaultTestId(lvClasses());const t=open[open.length-1]||all.find(x=>x.id===id)||all[all.length-1];
  L.tid=t?t.id:null;return t||null;
}
/* 명단과 제출 기록. 명단은 이 시험을 열었거나 닫았거나 결과를 공개한 반만(teacher.js subStatus: 반 분석 '제출 현황'과 같은 수).
   한 번도 안 연 반 학생은 '아직 안 냄'으로 세지 않는다. 결과를 공개한 반에서 못 낸 학생은 late('공개 전에 못 냄'). */
function lvRoster(t){
  const SS=subStatus(t);
  const recs=recordsFor(t.id,S.cf);const bySid={};for(const r of recordsFor(t.id,'',true))bySid[ident(r.name)]=r;
  const rows=SS.rows.map(p=>({...p,rec:p.done?bySid[p.sid]||null:null}));
  const ri=rosterIndex();const extra=recs.filter(r=>!ri[ident(r.name)]);
  return {rows,recs,done:SS.n,extra,miss:SS.miss,late:SS.late,classes:SS.classes};
}

/* ---------- 화면 ---------- */
function viewLive(){
  const L=LV();const t=lvTest();
  if(!t)return noTests();
  const open=lvOpenTests();const key=keyOf(t.id);
  const R=lvRoster(t);const M=R.rows.length;
  // 해설 화면은 선지 비율로 정답이 드러나므로, 고른 반의 응시를 모두 닫은 뒤에만 연다.
  const stillOpen=lvClasses().filter(c=>!isHiddenCls(c)&&isOpen(t,c));
  if(L.proj&&stillOpen.length)L.proj=false;
  if(L.proj)return viewProjector(t,key,R);// 해설 화면만 그린다(아래 명단의 이름이 화면에 남지 않게)
  const others=testList().filter(x=>!open.some(o=>o.id===x.id));
  const away=S.cf&&!open.length?classes().filter(c=>c!==S.cf&&testList().some(x=>isOpen(x,c))):[];// 앞 수업의 반이 골라진 채면 다른 반이 응시 중이어도 여기에 안 보이므로 알린다
  let h=`<div class="stack"><div class="card"><h3>${open.length?'지금 응시가 열린 시험':(S.cf?esc(S.cf)+'에서 ':'')+'지금 응시가 열린 시험이 없습니다'}</h3>${away.length?`<p class="note" id="lvAway"><b>응시 중인 다른 반: ${away.map(esc).join(', ')}</b> · 보려면 맨 위에서 반을 바꾸세요.</p>`:''}
    ${open.length?tpGrid(open,t.id,'lv-test','응시 중인 시험'):'<p class="sub">아래에서 시험을 고르고, 오른쪽 위 <b>응시 열기</b>를 누르면 학생 화면에 답안지가 나타납니다.</p>'}
    ${others.length?`<details class="lv-more tp-more" ${open.length&&!others.some(x=>x.id===t.id)?'':'open'}><summary>다른 시험 ${others.length}개</summary>${tpGrid(others,t.id,'lv-test','다른 시험')}</details>`:''}</div>`;
  const pctDone=M?rnd(R.done/M*100):0;
  const ocs=lvClasses().filter(c=>!isHiddenCls(c));
  h+=`<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><h2>${esc(t.title)}</h2><p class="sub">${S.cf?esc(S.cf):(classes().length?'보이는 모든 반':'')}${S.cf||classes().length?' · ':''}문항 ${t.items.length}개</p></div>
      <div class="row" style="gap:6px">${ocs.map(c=>'<span class="lv-one">'+(isOpen(t,c)?`<span class="pill open">${esc(c)} 응시 중</span><button class="btn small" data-act="close" data-v="${t.id}|${esc(c)}" aria-label="${esc(c)} 응시 닫기">응시 닫기</button>`:isRel(t,c)?`<span class="badge good">${esc(c)} 결과 공개됨</span>`:openCtl(t,c))+'</span>').join('')}</div></div>
    <div class="lv-count" role="status" aria-live="polite">${!M&&R.recs.length?`<span class="big num">${R.recs.length}<small>개</small></span><span class="lbl">입력한 답안</span>`:`<span class="big num">${R.done}<small>/${M}명</small></span><span class="lbl">제출</span>`}</div>
    <div class="lv-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${M}" aria-valuenow="${R.done}" aria-label="제출한 학생 비율"><i style="width:${pctDone}%"></i></div>
    <div class="row" style="margin-top:12px;justify-content:space-between">
      <span class="sub">${S.demo?'예시 데이터라 자동으로 바뀌지 않습니다.':`마지막 확인 ${esc(lvTime(L.at)||'–')} · 이 탭을 보고 있는 동안 10초마다 자동으로 다시 확인합니다.`}${L.err?` <span style="color:var(--bad)">${esc(L.err)}</span>`:''}</span>
      <div class="row" style="gap:6px"><button class="btn" data-act="lv-refresh" ${L.busy?'disabled':''}>${L.busy?'확인하는 중…':'지금 새로고침'}</button><span class="lv-proj-wrap">${stillOpen.length?'<span class="sub lv-proj-why" id="lvProjWhy">응시를 닫은 뒤에 열 수 있습니다</span>':''}<button class="btn primary" data-act="lv-proj" ${stillOpen.length?'disabled aria-describedby="lvProjWhy"':''}>해설 화면 열기</button></span></div></div></div>`;
  if(!M)h+=R.classes.length?`<div class="card empty"><h3>${S.cf?esc(S.cf)+'에 ':''}학생 명단이 없습니다</h3><p>반 관리에서 명단을 넣으면 누가 냈는지 여기에 보입니다.</p></div>`
    :`<div class="card empty"><h3>${S.cf?esc(S.cf)+'에서 ':''}이 시험의 응시를 연 적이 없습니다</h3><p>${R.recs.length&&lvClasses().filter(c=>recordsFor(t.id,c).length).every(c=>notYet(t,c))?`지금 있는 답안 ${R.recs.length}개는 종이로 넣었거나 다른 반에서 옮겨 온 학생의 것입니다. 이 반이 시험을 볼 차례면 위에서 <b>응시 열기</b>를 누르세요.`:R.recs.length?'종이 답안만 입력되어 있습니다. 해설 화면은 이대로 열 수 있고, 결과 공개는 반 분석에서 합니다.':'위에서 <b>응시 열기</b>를 누르면, 그 반 명단으로 누가 냈는지 여기에 보입니다.'}</p></div>`;
  else{
    const miss=R.miss,late=R.late;
    h+=`<div class="card"><h3>아직 안 낸 학생 ${miss.length}명</h3>${miss.length?`<div class="lv-miss">${miss.map(r=>`<span class="badge warn">${esc(r.sid+' '+r.name)}${S.cf?'':' · '+esc(r.cls)}</span>`).join('')}</div>`:late.length?'':'<p class="sub" style="color:var(--good)"><b>명단 전원이 냈습니다.</b></p>'}
      ${late.length?`<p class="sub" style="margin-top:8px">공개 전에 못 냄 ${late.length}명 (결과를 공개한 반이라 더 낼 수 없습니다. 종이 답안으로만 넣을 수 있습니다)</p><div class="lv-miss">${late.map(r=>`<span class="badge">${esc(r.sid+' '+r.name)}${S.cf?'':' · '+esc(r.cls)}</span>`).join('')}</div>`:''}
      ${R.extra.length?`<p class="sub" style="margin-top:8px;color:var(--warn)">명단에 없는 답안 ${R.extra.length}개가 있습니다(다른 반에서 옮긴 학생일 수 있습니다).</p>`:''}</div>
    <div class="card"><details class="lv-list" ${L.list?'open':''}><summary>명단 전체 ${M}명</summary><div class="tbl-wrap"><table class="lv-table"><thead><tr><th>학번</th><th>이름</th>${S.cf?'':'<th>반</th>'}<th>상태</th><th>제출 시각</th></tr></thead><tbody>
      ${R.rows.map(r=>`<tr><td class="mono">${esc(r.sid)}</td><td>${esc(r.name)}</td>${S.cf?'':`<td>${esc(r.cls)}</td>`}<td>${r.done?'<span class="badge good">제출함</span>':r.late?'<span class="badge">공개 전에 못 냄</span>':'<span class="badge warn">아직 안 냄</span>'}</td><td class="num muted">${r.rec?esc(lvWhen(r.rec.at))+(r.rec.src==='student'?'':' (교사 입력)'):''}</td></tr>`).join('')}
    </tbody></table></div></details></div>`;
  }
  return h+'</div>';
}

/* 프로젝터 해설 화면: 큰 글씨, 학생 이름 없음 */
function viewProjector(t,key,R){
  const L=LV();const B=liveBoard(t,key,R.recs);const rows=sortBoard(B.items,L.sort);
  const keyOk=t.items.every((_,i)=>key[i]&&key[i]!=='0');
  const rate=v=>v==null?'–':rnd(v*100)+'%';
  const tone=v=>v==null?'':v>=.5?'hi':v>=.3?'mid':'lo';
  const item=x=>{
    const dist=[1,2,3,4,5].map(o=>{const v=x.n?x.cnt[o]/x.n:0;const isAns=L.showKey&&String(o)===x.ans;const isTop=x.top&&x.top.opts.includes(o);return `<span class="pj-opt${isAns?' ans':''}${isTop?' top':''}"><em>${rnd(v*100)}%</em><span class="pj-col"><i style="height:${Math.max(2,Math.round(v*64))}px"></i></span><b>${CIR[o]}</b></span>`}).join('');
    return `<div class="pj-item"><div class="pj-no">${esc(x.no)}</div>
      <div class="pj-main"><div class="pj-rate ${tone(x.wrongRate)}"><span class="pj-pct">${rate(x.wrongRate)}</span><span class="pj-lbl">오답률</span></div>
        <div class="pj-bar"><i class="${tone(x.wrongRate)}" style="width:${x.wrongRate==null?0:Math.max(1,Math.round(x.wrongRate*100))}%"></i></div>
        <div class="pj-top">${x.top?`<span class="pj-tw">많이 고른 오답</span> <span class="pj-tw"><b>${x.top.opts.length>3?'고르게 나뉨':x.top.opts.map(o=>CIR[o]).join('·')}</b> ${x.top.opts.length>3?'':(x.top.opts.length>1?'각 ':'')+rate(x.top.share)}</span>${x.blank>=.2?` <span class="pj-tw">비움 ${rate(x.blank)}</span>`:''}`:(x.n?(x.wrong?`비운 학생 ${rate(x.blank)}`:'오답을 고른 학생 없음'):'아직 답 없음')}${L.showKey&&x.ans?` <span class="pj-key">정답 ${CIR[+x.ans]}</span>`:''}</div></div>
      <div class="pj-dist" aria-label="선지별 비율">${dist}</div></div>`;
  };
  return `<div class="proj" tabindex="-1" role="dialog" aria-modal="true" aria-label="해설 화면">
   <div class="pj-bar-top"><div class="pj-title"><h2>${esc(t.title)}</h2><span class="pj-sub">${S.cf?`<b>${esc(S.cf)}</b> · `:classes().length>1?'<b>모든 반</b> · ':''}${R.rows.length?`${R.done}/${R.rows.length}명 제출 · `:''}답안 ${B.n}개${B.avgWrong!=null?` · 평균 오답률 ${rate(B.avgWrong)}`:''}${S.demo||!L.at?'':' · '+esc(lvTime(L.at))+' 확인'}</span></div>
     <div class="row pj-ctrl"><div class="seg" role="group" aria-label="정렬"><button data-act="lv-sort" data-v="no" aria-pressed="${L.sort==='no'}">번호순</button><button data-act="lv-sort" data-v="wrong" aria-pressed="${L.sort==='wrong'}">오답률 높은 순</button></div>
       <button class="btn" data-act="lv-key" aria-pressed="${L.showKey}">${L.showKey?'정답 가리기':'정답 보이기'}</button><button class="btn" data-act="lv-full">전체 화면</button><button class="btn" data-act="lv-refresh">새로고침</button><button class="btn primary" data-act="lv-proj-off">닫기 (Esc)</button></div></div>
   ${!keyOk?'<p class="pj-note">정답이 비어 있는 문항은 오답률을 계산하지 않습니다.</p>':''}
   ${B.sets.length||B.loose?.length?`<div class="pj-sets">${B.sets.map(s=>`<div class="pj-set"><span class="pj-set-n" title="${esc(s.name)}">${esc(s.name)}</span><span class="pj-set-q">${esc(noRange(s.nos))}</span><span class="pj-set-v ${tone(s.wrongRate)}"><small>오답률</small> ${rate(s.wrongRate)}</span></div>`).join('')}${(B.loose||[]).map(s=>`<div class="pj-set pj-loose"><span class="pj-set-n">${esc(s.name)}(${esc(s.nos.join(', '))}번)</span><span class="pj-set-q">지문 없는 문항</span><span class="pj-set-v ${tone(s.wrongRate)}"><small>오답률</small> ${rate(s.wrongRate)}</span></div>`).join('')}</div>`:''}
   ${B.n?`<div class="pj-items">${rows.map(item).join('')}</div>`:'<div class="pj-empty">아직 들어온 답안이 없습니다. 닫고 나가서 응시를 열어 답안을 받은 뒤 다시 여세요.</div>'}
  </div>`;
}

/* ---------- 새로 읽기 (그 시험의 답안만) ---------- */
function lvActive(){return S.tab==='live'&&document.visibilityState==='visible'&&S.session&&S.teacher&&!S.demo&&S.ready}
async function lvRefresh(){
  const L=LV();
  if(S.demo){L.at=Date.now();schedule();return}
  const tid=L.tid;if(!tid||L.busy||!S.session)return;
  L.busy=true;const X=S.live;let again=false;// 읽는 사이 다른 시험을 고르거나 전체를 새로 읽었으면(X가 바뀜) 이 답은 옛것이라 다시 읽는다
  try{
    const rows=[];for(let from=0;;from+=1000){const r=await sb.from('submissions').select('test_id,student_id,answers,src,submitted_at').eq('test_id',tid).order('id').range(from,from+999);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<1000)break}
    if(S.live===X)lvPatch(tid,rows);
    again=S.live!==X||L.tid!==tid;if(!again){L.at=Date.now();L.err=''}
  }catch(e){console.error(e);if(L.tid!==tid)again=true;else L.err='확인하지 못했습니다. 인터넷 연결을 확인해 주세요.'}
  finally{L.busy=false}
  if(again&&lvActive())return lvRefresh();
  if(S.tab==='live')schedule();
}
/* load()가 만드는 모양(S.live.manual)과 똑같이 그 시험 답안만 바꿔 끼운다 → 다른 탭도 같은 자료를 본다. */
function lvPatch(tid,rows){
  const X=S.live;const nameOf={};for(const [n,id] of Object.entries(S.idx.classByName))nameOf[id]=n;
  for(const m of Object.values(X.manual))delete m.answers[tid];
  for(const x of rows){const s0=S.idx.studentById[x.student_id];if(!s0)continue;
    const m=X.manual[s0.id]=X.manual[s0.id]||{name:s0.sid+' '+s0.name,answers:{}};
    m.answers[tid]={a:x.answers,at:Date.parse(x.submitted_at)||0,cls:nameOf[s0.class_id]||'',src:x.src}}
}
setInterval(()=>{if(lvActive())lvRefresh()},LIVE_MS);
document.addEventListener('visibilitychange',()=>{if(lvActive())lvRefresh()});

/* 명단을 접거나 편 상태를 기억한다(10초마다 다시 그려도 그대로) */
document.addEventListener('toggle',e=>{if(e.target.classList?.contains('lv-list'))LV().list=e.target.open},true);

/* ---------- 동작 ---------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const L=LV();const v=b.dataset.v;
  switch(b.dataset.act){
    case 'tab':if(v==='live')setTimeout(()=>{if(S.tab==='live'&&!S.demo)lvRefresh()},0);else if(L.proj)L.proj=false;break;
    case 'lv-test':if(L.tid!==v)L.err='';L.tid=v;L.at=0;render();lvRefresh();break;
    case 'lv-refresh':lvRefresh();if(!S.demo)renderKeep();break;// 보던 문항에서 맨 위로 튀지 않게
    case 'lv-proj':{const t=lvTest();if(t&&lvClasses().some(c=>!isHiddenCls(c)&&isOpen(t,c))){toast('응시를 닫은 뒤에 해설 화면을 열 수 있습니다');break}L.proj=true;L.showKey=false;render();break}// 열 때마다 정답은 가린 채로(앞 시험·앞 반에서 보이게 둔 것이 이어지지 않게)
    case 'lv-proj-off':if(document.fullscreenElement)document.exitFullscreen?.();projOff();break;
    case 'lv-sort':L.sort=v;render();break;
    case 'lv-key':L.showKey=!L.showKey;renderKeep();break;
    case 'lv-full':if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.().catch(()=>toast('이 브라우저에서는 전체 화면을 쓸 수 없습니다. F11 키를 눌러 보세요'));break;
  }
});
/* 해설 화면을 닫으면 열었던 단추 자리로 돌아온다(폰에서 맨 위로 튀거나 키보드 초점을 잃지 않게) */
function projOff(){S.lv.proj=false;render();const b=document.querySelector('[data-act=lv-proj]');if(b){b.scrollIntoView({block:'nearest',behavior:'instant'});b.focus({preventScroll:true})}}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.lv?.proj&&S.tab==='live'&&!document.querySelector('dialog[open]'))projOff()});
