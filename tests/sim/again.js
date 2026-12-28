/* 저장이 인터넷 때문에 실패한 뒤, 적은 글이 남고 그 자리에서 다시 누르면 되는지(시험 편집·종이 답안·한마디·반 관리·공개 취소).
   먼저 bash tests/sim/start.sh. 실행: node tests/sim/again.js */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(c?'  ok ':'FAIL ',m)};
(async()=>{
  const b=await chromium.launch();const errs=[];const Ts=q("select id from tests order by title").split('\n');
  q(`insert into submissions(test_id,student_id,answers) select '${Ts[0]}',id,'3152111111' from students`);q(`insert into test_class(test_id,class_id,is_open,closed_once,released,key_released) select '${Ts[0]}',id,false,true,true,true from classes`);
  // cut(정규식,방식): 맞는 쓰기 요청 한 번을 끊는다. before=서버에 안 닿음, after=저장됐는데 답만 끊김
  let re=null,how='';const x=await b.newContext({viewport:{width:1280,height:900}});await x.route(/fonts\./,r=>r.abort());
  await x.route(/:54330|rest\/v1/,async r=>{if(re&&re.test(r.request().method()+' '+r.request().url())){re=null;if(how==='after')await r.fetch();return r.abort()}await r.continue().catch(()=>{})});
  const cut=(a,h='before')=>{re=a;how=h};
  const p=await x.newPage();p.setDefaultTimeout(5000);p.on('pageerror',e=>errs.push(String(e)));await p.goto('http://127.0.0.1:8099/teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');
  const toast=()=>p.evaluate(()=>document.querySelector('.toast')?.textContent||''),wipe=()=>p.evaluate(()=>{const t=document.querySelector('.toast');if(t)t.textContent=''}),said=async r=>{for(let i=0;i<70;i++){if(r.test(await toast()))return true;await p.waitForTimeout(50)}console.log('   안내:',await toast());return false};
  const FAIL=/못했습니다/,dlg=()=>p.locator('#gbDlg[open]').count(),yes=async()=>{await p.waitForSelector('#gbDlg[open]');await p.click('#gbDlgOk')};
  // 두 번 하기: 끊긴 채 누르고 → 실패 안내 → 같은 단추를 다시 누름
  const twice=async(name,rx,press,done,keep)=>{try{await wipe();cut(rx);await press();const f=await said(FAIL);await p.waitForTimeout(250);const k=keep?await keep():true;await wipe();await press();let d=false;for(let i=0;i<40&&!(d=done());i++)await p.waitForTimeout(60);ok(f&&k&&d,`${name}: 실패를 알리고, 다시 누르면 됨${keep?' (적은 글도 남음)':''}`)}catch(e){ok(false,name+': '+String(e).split('\n')[0]);await p.evaluate(()=>{const d=document.querySelector('#gbDlg');if(d?.open)d.close();render()})}await p.waitForTimeout(400)};
  const W=t=>new RegExp('(POST|PATCH|DELETE) .*\\/'+t),val=s=>p.locator(s).inputValue();
  // 시험 편집
  const ed=(t,n)=>p.evaluate(([t,n])=>{S.tab='manage';startEdit(t);S.edit.title=n;render()},[t,n]);
  await ed(Ts[1],'근본국어 2차시 가');await twice('시험 저장',W('tests'),()=>p.locator('[data-act=edit-save]').first().click(),()=>q(`select title from tests where id='${Ts[1]}'`)==='근본국어 2차시 가',async()=>await val('#edTitle')==='근본국어 2차시 가');
  await ed(Ts[1],'근본국어 2차시 나');await p.evaluate(()=>{S.edit.key[0]='5';render()});await wipe();cut(W('test_keys'));await p.locator('[data-act=edit-save]').first().click();await said(FAIL);await wipe();await p.locator('[data-act=edit-save]').first().click();await p.waitForTimeout(900);ok(!await dlg()&&q(`select t.title||left(k.answers,1) from tests t join test_keys k on k.test_id=t.id where t.id='${Ts[1]}'`)==='근본국어 2차시 나5','시험 저장이 절반만 됐어도 다시 누르면 엉뚱한 물음 없이 마저 저장');
  if(await dlg())await yes();await p.waitForTimeout(500);
  await ed(Ts[1],'근본국어 2차시 다');await wipe();cut(W('test_keys'),'after');await p.locator('[data-act=edit-save]').first().click();ok(await said(/^저장했습니다/)&&await p.evaluate(()=>!S.edit),'시험 저장: 저장됐는데 답만 끊기면 성공으로 알림');await p.evaluate(()=>{S.edit=null;render()});
  // 종이 답안
  await p.evaluate(t=>{S.importTest=t;render()},Ts[2]);await p.fill('#impText','10101 1111111111');await p.click('[data-act=imp-parse]');await p.waitForSelector('[data-act=imp-save]');await twice('종이 답안 저장',W('submissions'),()=>p.click('[data-act=imp-save]'),()=>q(`select count(*) from submissions where test_id='${Ts[2]}'`)==='1',async()=>await val('#impText')==='10101 1111111111');
  await twice('답안 지우기',W('submissions'),async()=>{await p.locator('#subBox [data-act=rm]').first().click();await yes()},()=>q(`select count(*) from submissions where test_id='${Ts[2]}'`)==='0');
  // 한마디
  await p.evaluate(t=>{S.tab='student';S.cf='가상1반';S.selTest=t;S.selStudent=null;render()},Ts[0]);await p.selectOption('#stuSel',await p.locator('#stuSel option',{hasText:'10101'}).getAttribute('value'));await p.waitForTimeout(200);await p.locator('.fb-text').first().fill('잘했음');await twice('한마디',/POST .*teacher_save_feedback/,()=>p.locator('[data-act=fb-save]').first().click(),()=>q('select count(*) from feedback')==='1',async()=>await p.locator('.fb-text').first().inputValue()==='잘했음');
  // 긴 글을 붙여넣어도 뒷부분이 말없이 잘리지 않고, 몇 자인지 그대로 보인다
  {const f=p.locator('.fb-text').first();await f.fill('');await p.keyboard.insertText('가'.repeat(1000)+'끝');const v=await f.inputValue(),c=await p.locator('.fb-count').first().innerText();ok(v.endsWith('끝')&&c==='1001/500','한마디: 긴 글이 말없이 잘리지 않음 '+c);await p.evaluate(()=>{FR.draft={};render()})}
  // 공개 취소
  const btn=(a,v)=>p.evaluate(([a,v])=>{const e=document.createElement('button');e.dataset.act=a;e.dataset.v=v;document.querySelector('#app').append(e);e.click()},[a,v]);await p.evaluate(()=>{S.tab='class';render()});
  await twice('정답 공개 취소',W('test_class'),async()=>{await btn('fr-key-undo',Ts[0]+'|가상1반');await yes()},()=>q("select count(*) from test_class where key_released")==='2');
  await twice('결과 공개 취소',W('test_class'),async()=>{await btn('fr-unrelease',Ts[0]+'|가상1반');await yes()},()=>q("select count(*) from test_class where released")==='2');
  // 공개한 시험의 정답을 고쳤는데 반 평균 다시 계산만 끊김
  const avg=()=>q(`select string_agg(round((stats->>'avgPct')::numeric,3)::text,',' order by class_id) from test_class where released`),note=()=>p.evaluate(t=>{S.edit=null;S.tab='class';S.cf='';S.selTest=t;render();return document.querySelector('.fr-stale')?.innerText||''},Ts[0]);
  await wipe();const m0=await note();await p.click('[data-act=fr-restat]');ok(await said(/다시 계산했습니다/)&&/아직 계산하지 않음/.test(m0),'공개했는데 저장된 반 평균이 없으면 알리고 다시 계산');await p.waitForTimeout(400);const a0=avg(),n0=await note();await p.evaluate(t=>{S.tab='manage';startEdit(t);S.edit.key[0]='1';render()},Ts[0]);await wipe();cut(W('test_class'));await p.locator('[data-act=edit-save]').first().click();
  ok(await said(/시험은 저장했습니다. 반 평균은 다시 계산하지 못했으니/)&&!n0&&avg()===a0&&/정답이나 답안이 바뀐 뒤 아직 다시 계산하지 않음/.test(await note()),'정답은 고쳤는데 반 평균 계산만 끊기면 알리고 안내가 남음');
  await wipe();await p.click('[data-act=fr-restat]');ok(await said(/다시 계산했습니다/)&&avg()!==a0&&!await note(),'다시 계산하면 반 평균이 맞고 안내가 사라짐');
  // 반 관리
  const cls=n=>p.evaluate(n=>{S.tab='classes';const M=MG();M.cls=n;M.panel=null;M.plan=null;render()},n),panel=n=>p.locator(`[data-act=mg-panel][data-v=${n}]`).first().click(),of=s=>q(`select coalesce(c.name,'없음') from students s left join classes c on c.id=s.class_id where sid='${s}'`),uid=s=>q(`select id from students where sid='${s}'`);
  await cls('소수반');await panel('add');await p.fill('#mgAddSid','10399');await p.fill('#mgAddName','모의새학생');await twice('학생 추가',W('students'),()=>p.click('#mgAddForm button[type=submit]'),()=>q("select count(*) from students where sid='10399'")==='1',async()=>await val('#mgAddName')==='모의새학생');
  await cls('소수반');await panel('paste');await p.fill('#rosterText','10398 모의둘째');await p.click('[data-act=mg-plan]');await p.waitForSelector('[data-act=mg-save]');await twice('명단 넣기',W('students'),()=>p.click('[data-act=mg-save]'),()=>q("select count(*) from students where sid='10398'")==='1',async()=>await val('#rosterText')==='10398 모의둘째');
  await cls('소수반');const mv=p.locator(`.mg-move[data-uid="${uid('10398')}"]`);await twice('다른 반으로 옮기기',W('students'),async()=>{await mv.selectOption('가상1반');await yes()},()=>of('10398')==='가상1반',async()=>await mv.inputValue()==='');
  await cls('소수반');await twice('반에서 빼기',W('students'),async()=>{await btn('mg-out',uid('10399'));await yes()},()=>of('10399')==='없음');
  q("update students set must_change_pw=false where sid='10301'");await twice('비밀번호 초기화',/reset_password/,async()=>{await btn('mg-reset',uid('10301'));await yes()},()=>q("select must_change_pw from students where sid='10301'")==='t');
  await cls('소수반');await panel('rename');await p.fill('#mgRename','작은반');await twice('반 이름 바꾸기',W('classes'),()=>p.click('#mgRenameForm button[type=submit]'),()=>q("select count(*) from classes where name='작은반'")==='1',async()=>await val('#mgRename')==='작은반');
  await panel('new').catch(()=>{});await p.fill('#mgNewName','새반');await twice('반 만들기',W('classes'),()=>p.click('#mgNewForm button[type=submit]'),()=>q("select count(*) from classes where name='새반'")==='1',async()=>await val('#mgNewName')==='새반');
  await cls('작은반');await twice('반 숨기기',/class_hidden/,async()=>{await btn('mg-hide','');await yes()},()=>q("select hidden from classes where name='작은반'")==='t');
  await cls('새반');await twice('반 삭제',W('classes'),async()=>{await btn('mg-del-cls','');await yes()},()=>q("select count(*) from classes where name='새반'")==='0');
  await p.evaluate(t=>{S.tab='manage';S.confirm='del:'+t;render()},Ts[5]);await twice('시험 지우기',W('tests'),()=>p.click('[data-act=del-yes]'),()=>q(`select count(*) from tests where id='${Ts[5]}'`)==='0');
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
