"use strict";
/* 모의 실행(교사 로그인이 풀렸을 때, 문항 수를 바꿀 때): 먼저 start.sh로 새로 띄운다. 자료는 모두 지어낸 것. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const U='http://127.0.0.1:8099/';let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sql=q=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
(async()=>{
  sql(`insert into submissions(test_id,student_id,answers) select t.id,s.id,'3152411111' from tests t,students s where t.title ~ '국어 [12]차시' and s.sid like '101%'`);
  const br=await chromium.launch();const errs=[],outs=[];const c=await br.newContext({viewport:{width:1280,height:900}});await c.route(/fonts\.g/,r=>r.abort());const p=await c.newPage();p.setDefaultTimeout(4000);p.on('pageerror',e=>errs.push(String(e)));p.on('request',r=>{if(/auth\/v1\/logout/.test(r.url()))outs.push(r.url())});
  const login=async()=>{await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main')};
  const text=async()=>(await p.locator('#app').innerText()).replace(/\s+/g,' ');
  const drop=()=>p.evaluate(()=>{for(const k of Object.keys(localStorage))if(/auth-token/.test(k))localStorage.removeItem(k)});
  await p.goto(U+'teacher.html');await login();await p.click('[data-act=tab][data-v=manage]');
  // 문항 수: 답이 있는 시험이면 시험마다 묻고, 취소하면 저장하지 않는다
  const n=k=>+sql(`select jsonb_array_length(items) from tests where title ~ '국어 ${k}차시'`);
  for(const k of [1,2]){
    await p.locator('.mt-row',{hasText:`국어 ${k}차시`}).locator('[data-act=edit]').click();await p.fill('#tplN','8');await p.click('[data-act=tpl][data-v=n]').catch(()=>{});await p.waitForTimeout(300);if(await p.locator('#gbDlg[open]').count())await p.click('#gbDlgOk');await p.waitForTimeout(200);
    await p.click('[data-act=edit-save]');await p.waitForTimeout(500);const asked=await p.locator('dialog[open]').count();
    ok(asked===1&&n(k)===10,`${k}차시: 문항 수가 바뀌면 저장 전에 물음 (물음 ${asked}, 저장된 문항 ${n(k)})`);
    if(asked)await p.locator('dialog[open] button[value=no]').click();
    await p.click('[data-act=edit-cancel]').catch(()=>{});await p.waitForTimeout(200);if(await p.locator('#gbDlgOk').isVisible().catch(()=>false))await p.click('#gbDlgOk');await p.waitForTimeout(200);if(await p.locator('#edTitle').count())await p.evaluate(()=>{S.edit=null;render()});
  }
  // 쓰던 글이 있는 채로 로그인이 풀림
  await p.locator('.mt-row',{hasText:'국어 3차시'}).locator('[data-act=edit]').click();await p.fill('#edTitle','근본국어 3차시 고친 이름');await drop();await p.click('[data-act=edit-save]');await p.waitForTimeout(900);
  let t=await text();ok(await p.locator('#loginForm').count()===1&&/로그인이 풀렸습니다/.test(t)&&!await p.locator('dialog[open]').count(),'편집 중에 풀리면 다시 로그인하라고 알림: '+t.slice(0,90));
  if(await p.locator('#loginForm').count()){await login();ok(await p.locator('#edTitle').inputValue().catch(()=>'')==='근본국어 3차시 고친 이름','다시 로그인하면 쓰던 편집이 그대로');await p.click('[data-act=edit-save]');await p.waitForTimeout(800);ok(sql(`select count(*) from tests where title='근본국어 3차시 고친 이름'`)==='1','이어서 저장됨')}
  await p.click('[data-act=tab][data-v=class]').catch(()=>{});await drop();await p.click('[data-act=reload]').catch(()=>{});await p.waitForTimeout(900);t=await text();ok(!/아직 만든 시험이 없습니다/.test(t)&&await p.locator('#loginForm').count()===1,'새로고침 때 풀려 있으면 빈 화면이 아니라 로그인 화면: '+t.slice(0,60));
  if(await p.locator('#loginForm').count())await login();await p.click('[data-act=logout]').catch(()=>{});await p.waitForTimeout(500);ok(outs.length===1&&/scope=local/.test(outs[0]),'로그아웃은 이 기기만 '+(outs[0]||'').split('?')[1]);
  t=await text();ok(!/풀렸습니다/.test(t),'직접 로그아웃하면 안내 없음');
  // 결과 공개가 중간에 끊김: 응시만 닫힌 상태를 화면에 맞게 보이고 쉬운 말로 알린다
  await login();sql(`insert into test_class(test_id,class_id,is_open) select t.id,c.id,true from tests t,classes c where t.title ~ '국어 1차시' and c.name='가상1반' on conflict(test_id,class_id) do update set is_open=true,released=false`);
  await p.click('[data-act=reload]');await p.waitForTimeout(500);await p.click('[data-act=tab][data-v=class]');await p.evaluate(()=>{S.cf='가상1반';S.selTest=testList()[0].id;render()});let k=0;await p.route(/rest\/v1\/test_class/,r=>r.request().method()==='POST'&&++k===2?r.abort():r.continue());
  await p.locator('[data-act=fr-release]').first().click();await p.click('#gbDlgOk');await p.waitForTimeout(800);const m=(await p.locator('.toast').allInnerTexts()).join();ok(/응시는 닫혔지만/.test(m)&&!/fetch/.test(m)&&!/응시 중/.test(await p.locator('.test-picker').innerText()),'결과 공개가 끊기면: '+m);
  await p.locator('[data-act=fr-release]').first().click();await p.click('#gbDlgOk');await p.waitForTimeout(800);ok(sql(`select stats->>'n' from test_class where released`)==='34','다시 누르면 공개됨');await p.click('[data-act=logout]');await p.waitForTimeout(400);
  // 느린 인터넷: 기다리라는 안내가 뜨고, 두 번 눌러도 한 번만 저장한다
  await login();{await p.route(/rest\/v1\//,async r=>{await new Promise(x=>setTimeout(x,900));await r.continue().catch(()=>{})});let w=0;const h=r=>{if(r.method()==='POST'&&/v1\/(classes|students)/.test(r.url()))w++};p.on('request',h);const ts=async()=>(await p.locator('.toast:visible').allInnerTexts()).join();
  await p.click('[data-act=tab][data-v=classes]');await p.click('[data-act=mg-panel][data-v=new]');await p.fill('#mgNewName','노을반');const b='#mgNewForm button[type=submit]';await p.click(b);await p.waitForTimeout(300);await p.click(b);await p.waitForTimeout(500);const mid=await ts();await p.waitForSelector('#rosterText');const end=await ts();
  ok(w===1&&/처리하는 중/.test(mid)&&/만들었습니다/.test(end),'느린 인터넷에서 반 만들기를 두 번 눌러도 한 번만: '+w+' '+mid+' → '+end);
  w=0;await p.click('[data-act=mg-panel][data-v=add]');await p.fill('#mgAddSid','10388');await p.fill('#mgAddName','가상노을');const a='#mgAddForm button[type=submit]';await p.click(a);await p.waitForTimeout(400);await p.click(a);await p.waitForFunction(()=>/저장했습니다/.test(document.querySelector('.toast')?.textContent),null,{timeout:9000}).catch(()=>{});
  ok(w===1&&/저장했습니다/.test(await ts()),'학생 추가를 두 번 눌러도 한 번만: '+w);p.off('request',h);await p.unroute(/rest\/v1\//);sql("delete from students where sid='10388'");sql("delete from classes where name='노을반'");await p.click('[data-act=logout]');await p.waitForTimeout(400)}
  // 저장은 됐는데 그 뒤가 끊김: '저장하지 못했다'고 하지 않는다
  await login();{let wrote=false;await p.route(/rest\/v1\//,async r=>{if(r.request().method()!=='GET'){await r.continue();wrote=true}else if(wrote)await r.abort();else await r.continue()});
  await p.click('[data-act=tab][data-v=classes]');await p.click('[data-act=mg-panel][data-v=new]');await p.fill('#mgNewName','새벽반');const t0=Date.now();await p.click('#mgNewForm button[type=submit]');await p.waitForFunction(()=>/저장은 되|저장하지 못/.test([...document.querySelectorAll('.toast')].map(x=>x.innerText).join()),null,{timeout:15000}).catch(()=>{});const took=Date.now()-t0;await p.waitForTimeout(200);const back=await p.locator('#rosterText').count()===0;const m2=(await p.locator('.toast').allInnerTexts()).join();
  ok(back===true&&/저장은 되었습니다/.test(m2)&&!/저장하지 못/.test(m2)&&sql("select count(*) from classes where name='새벽반'")==='1','저장 뒤 읽기만 끊기면 저장됐다고 알리고, 다른 반에 명단 칸을 열지 않음 '+took+'ms');await p.unroute(/rest\/v1\//);sql("delete from classes where name='새벽반'");
  // 공개는 됐는데 답만 못 받음: 다시 읽어 확인하고 성공으로 알린다
  sql(`update test_class set is_open=true,released=false,stats=null where test_id=(select id from tests where title ~ '국어 1차시')`);let l=true;await p.route(/rest\/v1\/test_class/,async r=>{if(l&&/"stats"/.test(r.request().postData()||'')){l=false;await r.fetch();return r.abort()}return r.continue()});
  const rel=await p.evaluate(()=>{const id=Object.keys(D().tests).find(i=>/국어 1차시/.test(D().tests[i].title));return api(()=>releaseClasses(id,['가상1반']),'공개했습니다')});ok(!l&&rel===true&&sql("select released from test_class where stats is not null")==='t','공개의 답만 못 받으면 확인해서 성공으로 알림');
  await p.unroute(/rest\/v1\/test_class/);await p.click('[data-act=logout]');await p.waitForTimeout(400)}
  // 인터넷이 나쁠 때 로그아웃: 공용 컴퓨터에 로그인이 남으면 안 된다
  await login();await fetch(U+'__sim',{method:'POST',body:JSON.stringify({fail:'logout'})});await p.click('[data-act=logout]');await p.waitForTimeout(1500);await fetch(U+'__sim',{method:'POST',body:'{}'});await p.reload();await p.waitForTimeout(900);
  ok(await p.locator('#loginForm').count()===1,'인터넷이 끊긴 채 로그아웃해도 다시 열면 로그인 화면');
  // 서버가 쉬는 상태(무료 요금제)면 교사에게 다시 켜는 법을 알린다
  {const q=await br.newPage();await q.route(/(rest|auth)\/v1/,r=>r.fulfill({status:540,contentType:'application/json',body:'{"message":"Project paused"}'}));await q.goto(U+'teacher.html');await q.fill('#lgEmail','t');await q.fill('#lgPw','x');await q.click('#loginForm button');await q.waitForFunction(()=>/Resume project/.test(document.querySelector('#lgMsg')?.textContent||''),null,{timeout:15000}).catch(()=>{});ok(/Resume project/.test(await q.locator('#lgMsg').innerText()),'서버가 쉬면 교사 로그인 화면에 다시 켜는 법');await q.setViewportSize({width:360,height:780});await q.screenshot({path:process.env.SIM+'/sleep.png'});await q.close()}
  // 프로그램 파일을 못 받으면 '불러오는 중'에 멈추지 않고 까닭과 단추를 보인다
  for(const pg of ['','teacher.html']){const q=await c.newPage();await q.route(/supabase-2/,r=>r.abort());await q.goto(U+pg);await q.waitForTimeout(400);ok(/다 받지 못했습니다/.test(await q.locator('#app').innerText())&&await q.locator('#boot button').count()===1,(pg||'학생')+' 파일을 못 받으면 까닭과 다시 불러오기');await q.close()}
  {const x=await br.newContext(),q=await x.newPage();await q.route(/logout/,async r=>{await new Promise(z=>setTimeout(z,1500));await r.continue().catch(()=>{})});await q.goto(U+'teacher.html');await q.fill('#lgEmail','t');await q.fill('#lgPw','x');await q.click('#loginForm button');await q.waitForSelector('.tabs-main');await q.click('[data-act=tab][data-v=classes]');await q.waitForTimeout(500);
    await q.click('[data-act=logout]');await q.waitForTimeout(300);ok(!await q.locator('.tabs-main').count()&&/로그아웃하는 중/.test(await q.locator('#app').innerText()),'교사 로그아웃: 인터넷이 느려도 화면을 바로 가림');await q.waitForSelector('#lgEmail');await q.reload();await q.waitForTimeout(600);ok(await q.locator('#lgEmail').count()===1,'교사 로그아웃: 새로고침해도 풀린 채');await x.close()}
  // 로그인이 풀린 채 누른 단추: 영어 오류나 'SQL을 실행하라'가 아니라, 처리되지 않았다고 알리고 쓰던 글을 남긴다
  {const c2=await br.newContext({viewport:{width:1280,height:900}});await c2.route(/fonts\.g/,r=>r.abort());const t=await c2.newPage();t.setDefaultTimeout(5000);await t.goto(U+'teacher.html');
    const lin=async()=>{await t.fill('#lgEmail','t');await t.fill('#lgPw','x');await t.click('#loginForm button');await t.waitForSelector('.tabs-main')},off=()=>t.evaluate(()=>{for(const k of Object.keys(localStorage))if(/auth-token/.test(k))localStorage.removeItem(k)}),said=async()=>{await t.waitForSelector('#lgEmail');return /방금 누른 것은 처리되지 않았으니/.test(await t.locator('#lgMsg').innerText())};
    await lin();await t.evaluate(()=>{const s=Object.values(D().subs).length&&testList().find(x=>recordsFor(x.id,'',true).length);S.tab='student';S.selTest=s.id;S.cf='';render()});await t.locator('.fb-text').first().fill('남아야 할 글');await off();await t.locator('[data-act=fb-save]').first().click();const a=await said().catch(()=>false);await lin();await t.waitForTimeout(300);
    ok(a&&await t.locator('.fb-text').first().inputValue()==='남아야 할 글','로그인이 풀린 채 한마디를 저장하면 처리되지 않았다고 알리고 글을 남김');
    await off();await t.evaluate(()=>{unlockStu(S.idx.studentBySid['10101'].id)});ok(await said().catch(()=>false),'로그인이 풀린 채 잠금을 풀면 SQL 안내가 아니라 다시 로그인하라고 알림');await lin();await off();await t.evaluate(()=>{resetPw(S.idx.studentBySid['10101'].id)});ok(await said().catch(()=>false),'비밀번호 초기화도 같음');
    // 한마디 읽기만 잠깐 실패: 있던 한마디가 사라진 것처럼 보이지 않고, SQL을 실행하라고 하지 않는다
    await lin();await t.waitForTimeout(300);await t.evaluate(()=>{FR.fb['x|1']={body:'있던 글',at:''}});const busy=r=>r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({code:'57014',message:'canceling statement due to statement timeout'})});await t.route(/rest\/v1\/feedback/,busy);
    ok(await t.evaluate(async()=>{const r=await freshLoad();return r===false&&!!FR.fb['x|1']&&!FR.err}),'한마디를 잠깐 읽지 못해도 있던 글을 비우지 않음');await t.unroute(/rest\/v1\/feedback/,busy);await c2.close()}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(String(e).slice(0,900));process.exit(2)});
