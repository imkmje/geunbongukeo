/* 인터넷이 느릴 때 교사가 저장을 기다리는 사이 다른 곳을 누르거나 더 적어도, 글이 다른 학생에게 가거나 지워지지 않는지.
   먼저 bash tests/sim/start.sh. 실행: node tests/sim/wait.js */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(c?'  ok ':'FAIL ',m)};
(async()=>{
  const b=await chromium.launch();const errs=[];const Ts=q("select id from tests order by title").split('\n'),C=q("select id from classes where name='가상1반'");
  for(const t of Ts.slice(0,2)){q(`insert into submissions(test_id,student_id,answers) select '${t}',id,'1152413521' from students where class_id='${C}'`);q(`insert into test_class(test_id,class_id,is_open,closed_once) values('${t}','${C}',false,true)`)}
  const x=await b.newContext({viewport:{width:1280,height:900}});await x.route(/fonts\./,r=>r.abort());
  // 저장(쓰기) 요청 하나를 붙잡아 두었다가 놓는다
  let hold=null,held=null;await x.route(/rest\/v1|\/rpc\/|:54330/,async r=>{const m=r.request().method();if(hold&&hold.test(m+' '+r.request().url())){hold=null;await new Promise(z=>{held=z})}await r.continue().catch(()=>{})});
  const caught=async()=>{for(let i=0;i<60&&!held;i++)await p.waitForTimeout(50);return !!held},free=async()=>{const h=held;held=null;h&&h();await p.waitForTimeout(1200)};
  const p=await x.newPage();p.on('pageerror',e=>errs.push(String(e)));await p.goto('http://127.0.0.1:8099/teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');
  const pick=async sid=>{await p.selectOption('#stuSel',await p.locator('#stuSel option',{hasText:sid}).getAttribute('value'));await p.waitForTimeout(150)},fb=()=>p.locator('.fb-text').nth(0);
  await p.evaluate(t=>{S.tab='student';S.cf='가상1반';S.selTest=t;S.selStudent=null;render()},Ts[0]);await pick('10101');await fb().fill('가');
  hold=/POST .*teacher_save_feedback/;await p.locator('[data-act=fb-next]').click();const h1=await caught();await p.evaluate(()=>{S.selStudent=recordsFor(S.selTest).find(r=>r.name.startsWith('10120')).name;render()});await fb().focus();await p.keyboard.type('쓰는중');await free();await p.keyboard.type('이어서');
  ok(h1&&/^10120/.test(await p.evaluate(()=>S.selStudent))&&await fb().inputValue()==='쓰는중이어서','한마디: 저장을 기다리는 사이 고른 학생에게 이어서 적힘');ok(q(`select string_agg(s.sid||f.body,',') from feedback f join students s on s.id=f.student_id`)==='10101가','한마디: 처음 학생 것만 저장됨');
  await p.evaluate(()=>{FR.draft={};render()});await fb().fill('나');await p.locator('[data-act=fb-next]').click();await p.waitForTimeout(900);ok(/^10121/.test(await p.evaluate(()=>S.selStudent)),'한마디: 가만히 있으면 다음 학생으로 넘어감');
  const ed=(t,n)=>p.evaluate(t=>{S.tab='manage';startEdit(t);render()},t).then(()=>p.fill('#edTitle',n)),save=()=>p.locator('[data-act=edit-save]').first().click(),now=()=>p.evaluate(()=>S.edit?S.edit.title:'닫힘'),name=t=>q(`select title from tests where id='${t}'`);
  await ed(Ts[0],'근본국어 1차시 가');hold=/POST .*\/tests/;await save();const h2=await caught();await p.fill('#edTitle','근본국어 1차시 가나');await free();ok(h2&&name(Ts[0])==='근본국어 1차시 가'&&await now()==='근본국어 1차시 가나','시험 저장: 기다리는 사이 더 고친 내용이 남음');
  await save();await p.waitForTimeout(1200);ok(name(Ts[0])==='근본국어 1차시 가나'&&await now()==='닫힘','시험 저장: 한 번 더 누르면 묻지 않고 저장');
  await ed(Ts[0],'근본국어 1차시 다');hold=/POST .*\/tests/;await save();await caught();await ed(Ts[1],'고치는 중');await free();ok(name(Ts[0])==='근본국어 1차시 다'&&await now()==='고치는 중','시험 저장: 기다리는 사이 연 다른 편집이 닫히지 않음');
  await p.evaluate(t=>{S.edit=null;S.importTest=t;render()},Ts[2]);await p.fill('#impText','10101 1111111111');await p.click('[data-act=imp-parse]');await p.waitForSelector('[data-act=imp-save]');hold=/POST .*\/submissions/;await p.click('[data-act=imp-save]');await caught();await p.fill('#impText','10102 2222222222');await free();
  ok(await p.locator('#impText').inputValue()==='10102 2222222222'&&q(`select count(*) from submissions where test_id='${Ts[2]}'`)==='1','종이 답안: 기다리는 사이 적은 줄이 남음');
  await p.evaluate(t=>{S.importTest=t;render()},Ts[0]);hold=/GET .*\/submissions/;await p.locator('#subBox [data-act=rm]').first().click();await caught();await p.selectOption('#impTest',Ts[1]);await free();ok(/^1차시 답안 지우기/.test(await p.locator('#gbDlg').innerText()),'답안 지우기: 누른 차시의 답안으로 물음');
  // 반 관리: 기다리는 사이 다른 반을 누름
  await p.evaluate(()=>{const d=document.querySelector('#gbDlg');if(d.open)d.close()});
  const cls=n=>p.evaluate(n=>{S.tab='classes';const M=MG();M.cls=n;M.panel=null;M.plan=null;render()},n),go=n=>p.locator('[data-act=mg-cls]',{hasText:n}).first().click(),of=sid=>q(`select c.name from students s join classes c on c.id=s.class_id where sid='${sid}'`),at=()=>p.evaluate(()=>MG().cls),panel=n=>p.locator(`[data-act=mg-panel][data-v=${n}]`).first().click();
  await cls('가상1반');await panel('add');await p.fill('#mgAddSid','10199');await p.fill('#mgAddName','모의새학생');hold=/GET .*\/students/;await p.click('#mgAddForm button[type=submit]');const h3=await caught();await go('가상2반');await free();ok(h3&&of('10199')==='가상1반'&&await at()==='가상2반','학생 추가: 누를 때 보던 반에 들어감');
  await cls('가상1반');await panel('paste');await p.fill('#rosterText','10198 모의둘째');hold=/GET .*\/students/;await p.click('[data-act=mg-plan]');await caught();await go('가상2반');await free();ok(await p.evaluate(()=>!MG().plan)&&await at()==='가상2반','명단 확인: 기다리는 사이 옮긴 반에 앞 반 명단이 붙지 않음');
  await cls('소수반');await panel('rename');await p.fill('#mgRename','소수반새');hold=/PATCH .*\/classes/;await p.click('#mgRenameForm button[type=submit]');await caught();await go('가상2반');await free();ok(await at()==='가상2반'&&q("select count(*) from classes where name='소수반새'")==='1','반 이름 바꾸기: 보던 반으로 끌려가지 않음');
  await cls('소수반새');await panel('rename');await p.fill('#mgRename','소수반');await p.click('#mgRenameForm button[type=submit]');await p.waitForTimeout(1000);ok(await at()==='소수반'&&!await p.locator('#mgRenameForm').count(),'반 이름 바꾸기: 가만히 있으면 그 반에 그대로');
  await panel('add');await p.fill('#mgAddSid','10397');await p.fill('#mgAddName','모의셋째');await p.click('#mgAddForm button[type=submit]');await p.waitForTimeout(1000);ok(of('10397')==='소수반'&&!await p.locator('#mgAddForm').count(),'학생 추가: 가만히 있으면 저장하고 칸을 닫음');
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
