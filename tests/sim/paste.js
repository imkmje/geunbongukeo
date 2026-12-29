"use strict";
/* 모의 실행(붙여넣기 실수와 공개 뒤 바뀐 답안): 다른 차시 파일·다른 반 명단을 붙였을 때 먼저 묻는지, 답안 지우기 확인, 반 평균이 옛값일 때의 안내가 하나만 뜨는지. 먼저 start.sh로 새로 띄운다. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sql=q=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
(async()=>{
  const br=await chromium.launch();const errs=[];const c=await br.newContext({viewport:{width:1280,height:900}});await c.route(/fonts\.g/,r=>r.abort());const p=await c.newPage();p.on('pageerror',e=>errs.push(String(e)));
  await p.goto('http://127.0.0.1:8099/teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');
  const T=sql(`select id from tests where title like '%국어 1차시%'`),C=n=>sql(`select id from classes where name='${n}'`);
  const dlg=()=>p.waitForSelector('#gbDlg[open]',{timeout:3000}).then(()=>p.locator('#gbDlg').innerText(),()=>''),no=async()=>{await p.click('#gbDlg [value=no]');await p.waitForTimeout(200);await p.waitForFunction(()=>!working)},yes=async()=>{await p.click('#gbDlgOk');await p.waitForTimeout(700);await p.waitForFunction(()=>!working)};
  const toast=()=>p.evaluate(()=>document.querySelector('.toast')?.textContent||''),key=()=>p.evaluate(()=>S.edit.key.join(''));
  // 가: 시험 편집에 다른 차시 파일
  await p.evaluate(id=>{S.tab='manage';startEdit(id);render()},T);await p.waitForSelector('#natText');
  const f=(n,k,rows)=>`# 근본국어 ${n}차시 · 출처: 가상\n# 정답: ${k}\n${rows}`;
  await p.fill('#natText',f(3,'1234512345','1 58 58 20 8 8 6\n2 60 20 60 8 6 6'));await p.click('[data-act=nat-apply]');
  ok(/다른 차시 파일/.test(await dlg()),'통계: 다른 차시 파일이면 물음');await no();ok(await key()==='3152413524','통계: 취소하면 정답 그대로');
  await p.click('[data-act=nat-apply]');await dlg();await yes();ok(await key()==='1234512345'&&/이미 있던 정답이 바뀐 문항/.test(await toast()),'통계: 바뀐 정답을 알림');
  await p.fill('#natText',f(1,'3152413524','3 40 20 20 10 10 40'));await p.click('[data-act=nat-apply]');await p.waitForTimeout(300);
  ok(!await p.locator('#gbDlg[open]').count()&&await p.evaluate(()=>S.edit.nat.map((x,i)=>x?i+1:0).filter(Boolean).join())==='3','통계: 맞는 파일은 묻지 않고, 앞 파일의 값이 남지 않음');
  await p.evaluate(()=>{S.edit=null;render()});
  // 나: 다른 반 명단
  const n1=()=>sql(`select count(*) from students where class_id='${C('가상1반')}'`);
  await p.evaluate(()=>{S.tab='classes';const M=MG();M.cls='가상2반';M.panel='paste';M.plan=null;M.text=mgStudents().filter(s=>s.cls==='가상1반').map(s=>s.sid+' '+s.name).join('\n');render()});
  await p.click('[data-act=mg-plan]');await p.waitForSelector('#mgPlan');await p.click('[data-act=mg-save]');ok(/'가상1반' 학생 34명/.test(await dlg()),'명단: 다른 반 학생이 여럿 옮겨지면 물음');await no();ok(n1()==='34','명단: 취소하면 그대로');
  // 응시 중에 반을 옮기거나 빼거나 지울 때: 아직 안 낸 학생이 답안을 못 내게 되는 것을 알린다
  sql(`insert into test_class(test_id,class_id,is_open) values('${T}','${C('가상1반')}',true)`);sql(`insert into submissions(test_id,student_id,answers) select '${T}',id,'1152413521' from students where sid='10102'`);
  await p.evaluate(async()=>{await freshLoad();S.tab='classes';const M=MG();M.cls='가상1반';M.panel=null;render()});
  const row=i=>p.locator('.mg-table tbody tr').nth(i);const warn=/1차시 답안을 아직 내지 않았고/;
  await row(0).locator('[data-act=mg-out]').click();const w1=await dlg();await no();await row(1).locator('[data-act=mg-out]').click();const w2=await dlg();await no();
  ok(warn.test(w1)&&!warn.test(w2)&&/반에서 뺍니다/.test(w2),'반에서 빼기: 응시 중인데 안 낸 학생만 답안을 못 낸다고 알림');
  await row(0).locator('.mg-move').selectOption('가상2반');const w3=await dlg();await no();ok(warn.test(w3),'반 옮기기: 응시 중인데 안 낸 학생이면 알림');
  sql(`insert into submissions(test_id,student_id,answers) select '${T}',id,'1152413521' from students where sid='10101'`);await row(0).locator('[data-act=mg-out]').click();const w5=await dlg();await no();ok(/반에서 뺍니다/.test(w5)&&!warn.test(w5),'반에서 빼기: 화면을 열어 둔 사이 낸 학생에게는 안 냈다고 하지 않음');
  await p.evaluate(()=>{const M=MG();M.cls='가상2반';M.panel='add';render()});await p.fill('#mgAddSid','10103');await p.fill('#mgAddName','가나다');await p.click('#mgAddForm button[type=submit]');const w6=await dlg();await no();
  await p.evaluate(()=>{const M=MG();M.cls='가상2반';M.panel='paste';M.plan=null;M.text=mgStudents().filter(s=>['10103','10102'].includes(s.sid)).map(s=>s.sid+' '+s.name).join('\n');render()});await p.click('[data-act=mg-plan]');await p.waitForSelector('#mgPlan');await p.click('[data-act=mg-save]');const w7=await dlg();await no();
  await p.evaluate(()=>{const M=MG();M.cls='가상1반';M.panel='paste';M.plan=null;M.text=mgStudents().filter(s=>s.cls==='가상1반'&&s.sid!=='10103').map(s=>s.sid+' '+s.name).join('\n');render()});await p.click('[data-act=mg-plan]');await p.waitForSelector('#mgDrop');await p.check('#mgDrop');await p.click('[data-act=mg-save]');const w8=await dlg();await no();ok(/없는 1명.*가운데 1명은 지금 응시 중인 1차시/.test(w8)&&n1()==='34','명단에 없는 학생을 뺄 때도 응시 중인데 안 낸 학생이면 알림');
  ok(warn.test(w6)&&/가운데 1명은 지금 응시 중인 1차시/.test(w7)&&n1()==='34','학생 추가·명단으로 옮길 때도 응시 중인데 안 낸 학생이면 알림');await p.evaluate(()=>{const M=MG();M.cls='가상1반';M.panel=null;M.plan=null;M.text='';render()});
  await p.click('[data-act=mg-del-cls]');const w4=await dlg();await no();ok(/되돌릴 수 없습니다/.test(w4)&&/반 숨기기/.test(w4)&&/1차시 답안도 더 낼 수 없/.test(w4)&&n1()==='34','반 삭제: 되돌릴 수 없음과 숨기기를 알리고, 취소하면 그대로');
  sql(`delete from submissions`);sql(`delete from test_class`);
  // 다: 공개 뒤 바뀐 답안
  sql(`insert into submissions(test_id,student_id,answers) select '${T}',id,'1152413521' from students where class_id='${C('가상1반')}' and sid<'10130'`);sql(`insert into test_class(test_id,class_id,is_open,closed_once) values('${T}','${C('가상1반')}',false,true)`);
  await p.evaluate(async()=>{await freshLoad();render()});
  const act=(a,v)=>p.evaluate(([a,v])=>{const x=document.createElement('button');x.dataset.act=a;x.dataset.v=v;document.querySelector('#app').appendChild(x);x.click()},[a,v]);
  await act('fr-release',T+'|가상1반');await dlg();await yes();
  const notes=async()=>{await p.evaluate(id=>{S.tab='class';S.cf='가상1반';S.selTest=id;render()},T);const t=await p.locator('#app').innerText();return [/학생 화면의 반 평균이 지금 답안과 다릅니다/,/정답이나 답안이 바뀐 뒤/].map(x=>x.test(t)?1:0).join('')};
  ok(await notes()==='00','공개 직후: 안내 없음');
  const imp=async line=>{await p.evaluate(id=>{S.tab='manage';S.cf='';S.importTest=id;S.importPreview=null;render()},T);await p.fill('#impText',line);await p.click('[data-act=imp-parse]');await p.waitForSelector('[data-act=imp-save]');const b=await p.locator('[data-act=imp-save]').innerText();await p.click('[data-act=imp-save]');await dlg();await p.click('#gbDlgAlt');await p.waitForTimeout(700);return b};
  ok(await imp('10101 3152413524')==='1차시에 1명 저장','종이 답안: 버튼에 차시 이름');ok(await notes()==='11','답만 고침: 안내가 뜨고 까닭을 적음');
  await imp('10133 3152413524');ok(await notes()==='10','인원이 다름: 인원 안내 하나');await p.click('[data-act=fr-restat]');await p.waitForTimeout(700);ok(await notes()==='00','다시 계산하면 안내가 사라짐');
  // 라: 답안 지우기
  const cnt=()=>sql(`select count(*) from submissions where test_id='${T}'`);await p.evaluate(id=>{S.tab='manage';S.cf='';S.importTest=id;render()},T);
  const rm=()=>p.locator('#subBox tr',{hasText:'10105'}).locator('[data-act=rm]').click();await rm();const m=await dlg();ok(/10105/.test(m)&&/되돌릴 수 없습니다/.test(m)&&/다시 낼 수 없습니다/.test(m),'답안 지우기: 누구 답안인지와 결과를 알림');await no();ok(cnt()==='30','답안 지우기: 취소하면 그대로');
  await rm();await dlg();await yes();ok(cnt()==='29'&&sql(`select count(*) from submissions s join students u on u.id=s.student_id where sid='10105'`)==='0','답안 지우기: 그 학생 것만 지움');ok(await notes()==='10','답안을 지운 뒤: 인원 안내 하나');
  // 마: 공개를 취소하고 응시를 다시 열 때
  await act('fr-unrelease',T+'|가상1반');ok(/답을 고쳐 낼 수 있습니다/.test(await dlg()),'공개 취소: 다시 열면 답을 고칠 수 있음을 알림');await no();
  sql(`insert into retries(test_id,student_id,answers) select '${T}',s.student_id,repeat('1',10) from submissions s join students u on u.id=s.student_id join classes c on c.id=u.class_id where s.test_id='${T}' and c.name='가상1반' and s.answers<>(select answers from test_keys where test_id=s.test_id) order by u.sid limit 1`);await act('fr-unrelease',T+'|가상1반');ok(/이미 다시 푼 1명/.test(await dlg()),'공개 취소: 이미 다시 푼 학생은 또 풀 수 없음을 알림');await no();sql(`delete from retries where test_id='${T}'`);
  // 바: 파일로 덮어쓰기(통계 파일만)
  const exN=()=>sql(`select count(*) from test_keys k, jsonb_array_elements(k.ex) x where k.test_id='${T}' and x<>'null'`),before=exN();
  await p.evaluate(()=>{S.tab='manage';regStart();render()});await p.setInputFiles('#rgFile',[{name:'01차시_사이트등록_통계.txt',mimeType:'text/plain',buffer:Buffer.from(f(1,'3152413521','1 58 8 20 58 8 6'))}]);await p.waitForSelector('.rg-choice');await p.selectOption('.rg-choice','over');
  const w=await p.locator('.rg-table').innerText();ok(/있던 해설 10개를 그대로 둠/.test(w)&&/정답이 바뀌는 문항: 10번 \(이미 낸 답안 29개의 점수도 바뀜\)/.test(w),'파일로 덮어쓰기: 바뀌는 정답과 해설 처리를 알림');
  await p.click('[data-act=reg-save]');await p.waitForTimeout(1200);ok(before==='10'&&exN()==='10'&&sql(`select answers from test_keys where test_id='${T}'`)==='3152413521','파일로 덮어쓰기: 해설 파일이 없으면 있던 해설이 남음');
  ok(/1개 시험을 저장했습니다\. .*반 평균도 다시 계산했습니다/.test(await p.evaluate(()=>document.querySelector('.toast')?.textContent||'')),'파일로 덮어쓰기: 공개한 반의 평균 안내가 덮이지 않음');
  // 이미 다시 푼 학생의 답을 종이로 고칠 때: 다시 풀기가 또 열린다고 하지 않는다
  {sql(`insert into retries(test_id,student_id,answers) select '${T}',id,repeat('-',10) from students where sid='10101'`);const m=async sid=>{await p.evaluate(id=>{S.tab='manage';S.cf='';S.importTest=id;S.importPreview=null;render()},T);await p.fill('#impText',sid+' 1152413524');await p.click('[data-act=imp-parse]');await p.click('[data-act=imp-save]');const x=await dlg();await no();return x};
  const a=await m('10101'),b=await m('10102');ok(/다시 풀기는 또 열리지 않습니다/.test(a)&&/다시 풀기도 열립니다/.test(b),'종이 답안: 이미 다시 푼 학생인지에 따라 다르게 알림');await p.evaluate(()=>{S.importText='';S.importPreview=null;render()});sql('delete from retries')}
  // 사: 다시 풀기를 낸 뒤 정답을 고침 → 풀 기회가 없던 문항을 '비움'이라고 하지 않는다
  sql(`update students set must_change_pw=false where sid='10102'`);sql(`insert into retries(test_id,student_id,answers) select '${T}',id,'---------4' from students where sid='10102'`);
  const c2=await br.newContext({viewport:{width:390,height:844}});await c2.route(/fonts\.g/,r=>r.abort());const s=await c2.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');await s.locator('input').nth(0).fill('10102');await s.locator('input').nth(1).fill('10102');await s.locator('button[type=submit]').first().click();await s.click('[data-act=result]');
  const seen=await s.getByText('다시 푼 답을 냈습니다').waitFor({timeout:3000}).then(()=>s.locator('#app').innerText(),()=>'');ok(/새로 틀린 문항이 된 것: 1번/.test(seen)&&!/→ 비움/.test(seen),'정답을 고친 뒤 학생 화면: 새로 틀린 문항을 따로 알림');
  // 아: 학생 리포트에서 보던 학생이 안 본 시험으로 바꿔도 다른 학생으로 넘어가지 않는다. 다른 반으로 바꾸면 그 반 학생으로.
  const T2=sql(`select id from tests where title like '%국어 2차시%'`);sql(`insert into submissions(test_id,student_id,answers) select '${T2}',id,'1111111111' from students where sid in ('10134','10201')`);sql(`insert into submissions(test_id,student_id,answers) select '${T}',id,'1111111111' from students where sid='10201'`);
  const rep=(t,cf)=>p.evaluate(([t,cf])=>{S.tab='student';S.cf=cf;S.selTest=t;render();return [S.selStudent,document.querySelector('#app').innerText.includes('이 시험에 낸 답안이 없습니다'),!!document.querySelector('#fbText')].join()},[t,cf]);
  await p.evaluate(async()=>{await freshLoad();S.selStudent=Object.keys(allRecords()).find(n=>n.startsWith('10134'))});
  const me=await rep(T2,'가상1반'),ab=await rep(T,'가상1반'),oth=await rep(T,'가상2반');ok(/^10134.*,false,true$/.test(me)&&/^10134.*,true,false$/.test(ab),'학생 리포트: 안 본 시험에서도 보던 학생 그대로');ok(/^10201.*,false,true$/.test(oth),'학생 리포트: 다른 반을 고르면 그 반 학생');
  // 자: 저장하지 않은 한마디. 안 본 시험 화면에서도 묻고, 물은 뒤 시험을 바꾸면 물음을 거두고 글은 남긴다.
  const box=()=>p.locator('.fb-pend').count(),stu=async sid=>{const v=await p.locator('#stuSel option',{hasText:sid}).getAttribute('value');await p.selectOption('#stuSel',v);await p.waitForTimeout(200)};
  await rep(T2,'가상1반');await stu('10134');await p.locator('.fb-text').nth(1).fill('누적 메모');await rep(T,'가상1반');await stu('10103');ok(await box()===1,'한마디: 안 본 시험 화면에서도 저장할지 물음');
  await p.click('[data-act=fr-pend-save]');await p.waitForTimeout(700);ok(sql(`select body from feedback f join students s on s.id=f.student_id where sid='10134' and test_id is null`)==='누적 메모'&&/^10103/.test(await p.evaluate(()=>S.selStudent)),'한마디: 저장하고 넘어감');
  await p.locator('.fb-text').nth(0).fill('적던 글');await stu('10104');const b1=await box();await p.locator('.tp-chip',{hasText:'2차시'}).first().click();await p.waitForTimeout(200);const b2=await box(),t2=await toast();
  await p.locator('.tp-chip',{hasText:'1차시'}).first().click();await p.waitForTimeout(200);ok(b1===1&&b2===0&&/저장하지 않은 한마디가 남아 있습니다: 1차시/.test(t2)&&await p.locator('.fb-text').nth(0).inputValue()==='적던 글','한마디: 시험을 바꾸면 알리고, 돌아오면 글이 남아 있음');
  // 차: 확인한 뒤 고친 종이 답안, 붙여넣고 적용하지 않은 해설
  await p.evaluate(id=>{FR.draft={};S.tab='manage';S.cf='';S.importTest=id;S.importPreview=null;render()},T2);await p.fill('#impText','10110 1111111111');await p.click('[data-act=imp-parse]');await p.waitForSelector('[data-act=imp-save]');
  await p.fill('#impText','10110 1111111111\n10111 2222222222');const g0=await p.locator('[data-act=imp-save],.imp-pv').count();await p.click('[data-act=imp-parse]');await p.waitForSelector('[data-act=imp-save]');await p.click('[data-act=imp-save]');await p.waitForTimeout(700);
  ok(g0===0&&sql(`select count(*) from submissions x join students s on s.id=x.student_id where test_id='${T2}' and sid in ('10110','10111')`)==='2','종이 답안: 확인한 뒤 글을 고치면 다시 확인해야 저장');
  await p.evaluate(id=>{startEdit(id);render()},T2);await p.fill('#exText','[1] 정답 ③\n새로 붙인 해설');await p.locator('[data-act=edit-save]').first().click();ok(/'해설' 칸에 적은 글이 아직/.test(await dlg()),'시험 편집: 적용하지 않은 글이 있으면 저장 전에 물음');await no();
  await p.click('[data-act=ex-apply]');await p.waitForTimeout(200);await p.locator('[data-act=edit-save]').first().click();await p.waitForTimeout(900);ok(!await p.locator('#gbDlg[open]').count()&&/새로 붙인 해설/.test(sql(`select ex->>0 from test_keys where test_id='${T2}'`)),'시험 편집: 적용했으면 묻지 않고 저장');
  // 오류 유형: 같은 선지를 두 번 적으면 뒤의 것만 남으므로 알린다
  {const r=await p.evaluate(()=>{const E={items:[{no:'1'},{no:'2'}],key:['3','1'],tags:[]};return [parseTags(E,'1 ① 과잉 추론 ② 범위 ① 사실 왜곡\n2 ② 범위'),parseTags(E,'1 ① 사실 왜곡')]});ok(r[0].n===2&&r[0].dup.join()==='1'&&!r[1].dup.length,'오류 유형: 같은 선지를 두 번 적은 문항을 알림 '+JSON.stringify(r[0]))}
  // 문항 틀을 새로 만들면 넣어 둔 정답·해설이 비워진다. 공개한 시험의 정답이 비면 저장 전에 묻는다
  const C1=C('가상1반'),saved=()=>sql(`select answers from test_keys where test_id='${T2}'`),k2=saved();
  sql(`insert into test_class(test_id,class_id,is_open,closed_once,released) values('${T2}','${C1}',false,true,true) on conflict(test_id,class_id) do update set is_open=false,released=true`);
  await p.evaluate(async id=>{S.edit=null;await freshLoad();startEdit(id);render()},T2);const tpl=()=>p.click('[data-act=tpl][data-v=n]');await p.fill('#tplN',String(k2.length));
  await tpl();const q1=await dlg();await no();ok(/정답.*해설.*비워집니다/.test(q1)&&await key()===k2,'문항 틀: 넣어 둔 정답·해설이 있으면 묻고, 취소하면 그대로');
  await p.fill('#tplN',String(k2.length));await tpl();await dlg();await yes();ok(/^0+$/.test(await key()),'문항 틀: 확인하면 새로 만듦');
  await p.locator('[data-act=edit-save]').first().click();ok(/정답이 비어 있습니다/.test(await dlg()),'공개한 시험: 정답이 비면 저장 전에 물음');await no();ok(saved()===k2,'공개한 시험: 취소하면 저장된 정답 그대로');
  await p.evaluate(()=>{S.edit=null;render()});
  // 해가 바뀌어 같은 학번을 다른 학생이 쓸 때: 한 명이라도 묻고, 옛 반을 정리하면 새 학생으로 들어간다
  {const P=async()=>{await p.evaluate(()=>{const M=MG();S.tab='classes';M.cls='소수반';M.panel='paste';M.plan=null;M.drop=false;M.text='10105 새학생가';render()});await p.click('[data-act=mg-plan]');await p.waitForSelector('#mgPlan')},own=()=>sql(`select name||'|'||(select count(*) from submissions x where x.student_id=s.id) from students s where sid='10105'`);
    sql('delete from submissions');sql(`insert into submissions(test_id,student_id,answers) select '${T}',id,'1152413521' from students where sid='10105'`);sql('update classes set hidden=true where name=\'가상1반\'');await p.evaluate(()=>load());const o=own();await P();const note=await p.locator('#mgSwap').innerText().catch(()=>'');await p.click('[data-act=mg-save]');const w=await dlg();await no();ok(/이름이 다른 학생이 1명/.test(note)&&/숨긴 옛 반을/.test(note)&&/옛 학생의 답안/.test(w)&&own()===o,'명단: 학번은 같고 이름이 다르면 한 명이라도 묻고, 취소하면 그대로');
    const an=await p.evaluate(async()=>{const r=await sb.rpc('teacher_anonymize_class',{p_class:clsId('가상1반'),p_confirm:'가상1반'});await load();return !!r.data?.ok});await P();const sw=await p.locator('#mgSwap').count();await p.click('[data-act=mg-save]');for(let k=0;k<60&&own()!=='새학생가|0';k++)await p.waitForTimeout(50);await p.waitForFunction(()=>!working&&!MG().panel);ok(an&&!sw&&own()==='새학생가|0','명단: 옛 반의 개인정보를 정리하면 같은 학번이 새 학생으로 들어감 '+own())}
  // 반이 없는 옛 학생이면 '옛 반'이 없으므로, 따로 만든 반으로 옮겨 정리하라고 알린다
  {sql(`update students set class_id=null where sid='10201'`);await p.evaluate(async()=>{await load();const M=MG();S.tab='classes';M.cls='소수반';M.panel='paste';M.plan=null;M.text='10201 새학생나';render()});await p.click('[data-act=mg-plan]');await p.waitForSelector('#mgSwap');const t=await p.locator('#mgSwap').innerText();ok(/새 반을 하나 만들어 옛 학생만/.test(t)&&!/숨긴 옛 반을/.test(t),'명단: 반 없는 옛 학생이면 따로 만든 반에서 정리하라고 알림')}
  // 오답 선지 오류 유형: 두 선지에 꼬리표 하나를 함께 적거나 번호 모양이 달라도 읽고, 못 읽은 것은 알린다
  {const R=await p.evaluate(()=>{const go=t=>{const E={items:[{no:'1',el:''},{no:'2',el:''}],key:['3','1'],tags:[]};const r=parseTags(E,t);return JSON.stringify(E.tags[0]||null)+r.bad.length+r.onKey.length};return ['1 ①가 ②나','1 ①② 나','1 ①, ② 나 ④다','1 ①·②나','[1] ①가','1번: ①가','１ ①가','1 ①가 ②','1 ③④ 나'].map(go)});
    ok(R.join()===['{"1":"가","2":"나"}00','{"1":"나","2":"나"}00','{"1":"나","2":"나","4":"다"}00','{"1":"나","2":"나"}00','{"1":"가"}00','{"1":"가"}00','{"1":"가"}00','{"1":"가"}10','{"4":"나"}01'].join(),'오류 유형: 함께 적은 선지와 번호 모양을 읽음 '+R.join())}
  // 문항 번호가 비었거나 겹치면 저장하기 전에 묻는다(맞으면 묻지 않는다)
  {const nos=()=>sql(`select string_agg(x->>'no',',' order by n) from tests,jsonb_array_elements(items) with ordinality a(x,n) where id='${T}'`),o=nos();await p.click('[data-act=tab][data-v=manage]');await p.locator(`[data-act=edit][data-v="${T}"]`).click();await p.waitForSelector('#no-2');await p.fill('#no-2','');await p.fill('#no-4','4');await p.click('[data-act=edit-save]');const w=await dlg();await no();ok(/3번째 줄은 번호가 비어/.test(w)&&/4번이 두 번 이상/.test(w)&&nos()===o,'문항 번호: 비었거나 겹치면 묻고, 취소하면 저장하지 않음');
    await p.fill('#no-2','3');await p.fill('#no-4','5');await p.click('[data-act=edit-save]');await p.waitForTimeout(900);ok(!await p.locator('#gbDlg[open]').count()&&!await p.locator('#no-2').count()&&nos()===o,'문항 번호: 바로잡으면 묻지 않고 저장')}
  // 응시 중인데 아직 아무도 안 냈어도, 문항 수를 바꾸면 묻는다
  {const n=()=>sql(`select jsonb_array_length(items) from tests where id='${T}'`),o=n();sql(`delete from submissions where test_id='${T}'`);sql(`insert into test_class(test_id,class_id,is_open) values('${T}','${C('가상2반')}',true) on conflict(test_id,class_id) do update set is_open=true,released=false`);
    await p.click('[data-act=tab][data-v=manage]');await p.locator(`[data-act=edit][data-v="${T}"]`).click();await p.waitForSelector('#natText');await p.fill('#natText','# 정답: 31524');await p.click('[data-act=nat-apply]');await p.waitForTimeout(200);await p.click('[data-act=edit-save]');const w=await dlg();await no();ok(/지금 가상2반에서 응시 중/.test(w)&&/새로고침/.test(w)&&n()===o,'문항 수: 응시 중이면 낸 학생이 없어도 묻고, 취소하면 그대로')}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
