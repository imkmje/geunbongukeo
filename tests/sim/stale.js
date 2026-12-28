/* 학생 화면: 교사가 열고 닫고 공개할 때 따라 바뀌는지, 느린 인터넷에서 늦게 온 답이 새 화면이나 다음 학생을 덮지 않는지.
   먼저 bash tests/sim/start.sh. 실행: node tests/sim/stale.js */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(c?'  ok ':'FAIL ',m)};
(async()=>{
  const b=await chromium.launch();const errs=[];const Ts=q("select id from tests order by title").split('\n'),C=q("select id from classes where name='가상1반'");
  q('update students set must_change_pw=false');q(`insert into submissions(test_id,student_id,answers) select '${Ts[0]}',id,case sid when '10101' then '3152413524' else '1111111111' end from students where class_id='${C}'`);
  const set=(t,w)=>q(`insert into test_class(test_id,class_id,is_open,closed_once,released,key_released) values('${Ts[t]}','${C}',${w}) on conflict(test_id,class_id) do update set is_open=excluded.is_open,closed_once=excluded.closed_once,released=excluded.released,key_released=excluded.key_released`);
  set(0,'false,true,true,false');
  // before: 서버에 닿기 전에 붙잡음, after: 서버 답을 받은 뒤 붙잡음
  let before=null,after=null,held=null;const x=await b.newContext({viewport:{width:390,height:800},hasTouch:true,isMobile:true});await x.route(/fonts\./,r=>r.abort());
  await x.route(/\/rpc\//,async r=>{const u=r.request().url();
    if(after&&after.test(u)){after=null;const resp=await r.fetch();await new Promise(z=>{held=z});return r.fulfill({response:resp}).catch(()=>{})}
    if(before&&before.test(u)){before=null;await new Promise(z=>{held=z})}await r.continue().catch(()=>{})});
  const p=await x.newPage();p.on('pageerror',e=>errs.push(String(e)));const caught=async()=>{for(let i=0;i<60&&!held;i++)await p.waitForTimeout(50);return !!held},free=async()=>{const h=held;held=null;h&&h();await p.waitForTimeout(800)};
  const text=()=>p.evaluate(()=>(document.querySelector('#app')?.innerText||'').replace(/\s+/g,' ')+' '+(document.querySelector('.toast')?.textContent||'')),poll=async()=>{await p.evaluate(()=>poll());await p.waitForTimeout(300)};
  const login=async s=>{await p.waitForSelector('#lgSid');await p.fill('#lgSid',s);await p.fill('#lgCode',s);await p.click('#stuLogin button[type=submit]');await p.waitForSelector('[data-act=logout]')},out=async()=>{await p.click('[data-act=logout]');await p.waitForSelector('#lgSid',{timeout:3000}).catch(()=>{})};
  await p.goto('http://127.0.0.1:8099/index.html');await login('10101');
  // 교사가 바꾸면 따라 바뀜
  const take=()=>p.locator(`[data-act=take][data-v="${Ts[1]}"]`).count();
  const n0=await take();set(1,'true,false,false,false');await poll();const n1=await take();set(1,'false,true,false,false');await poll();ok(!n0&&n1===1&&!await take(),'목록: 응시를 열고 닫으면 저절로 바뀜');
  await p.click(`[data-act=result][data-v="${Ts[0]}"]`);await p.waitForTimeout(500);set(0,'false,true,true,true');await poll();ok(/정답·해설이 공개되었습니다/.test(await text()),'결과: 정답을 공개하면 저절로 바뀌고 알림');
  // 답을 고르는 도중 새로 읽기가 끼어들어도 그대로
  await p.click('[data-act=home]');set(1,'true,true,false,false');await poll();before=/student_home/;await p.evaluate(()=>{poll()});await caught();await p.click(`[data-act=take][data-v="${Ts[1]}"]`);for(let i=0;i<8;i++)await p.locator(`.bub[data-i="${i}"]`).nth(2).click();const y=await p.evaluate(()=>scrollY);await free();ok(await p.locator('.bub[aria-pressed=true]').count()===8&&await p.evaluate(()=>scrollY)===y,'답을 고르는 도중 목록이 늦게 와도 마킹과 위치가 그대로');
  // 늦게 온 옛 목록
  await p.click('[data-act=home]');await p.waitForTimeout(300);after=/student_home/;await p.evaluate(()=>{refreshHome().then(render)});await caught();set(1,'false,true,false,false');await p.evaluate(()=>refreshHome().then(render));await free();ok(!await take(),'늦게 온 옛 목록이 새 목록을 덮지 않음');
  // 늦게 온 앞 학생의 결과
  after=/student_results/;await p.click(`[data-act=result][data-v="${Ts[0]}"]`);await caught();await out();await login('10102');await free();ok(await p.evaluate(()=>T.results===null),'로그아웃 뒤 늦게 온 앞 학생의 결과를 버림');
  before=/student_results/;await p.click(`[data-act=result][data-v="${Ts[0]}"]`);await caught();ok(/불러오는 중/.test(await text()),'다음 학생에게 앞 학생의 결과가 잠깐이라도 보이지 않음');await free();
  // 앞 학생의 요청이 로그아웃 뒤에야 서버에 닿음
  await p.click('[data-act=home]');await p.waitForTimeout(300);before=/student_home/;await p.evaluate(()=>{poll()});await caught();await out();await login('10103');await free();ok(await p.evaluate(()=>T.me?.sid)==='10103'&&!/로그인이 끊겼습니다/.test(await text()),'앞 학생의 늦은 요청 때문에 다음 학생이 로그아웃되지 않음');
  // 로그아웃 요청이 늦음
  if(!await p.locator('[data-act=logout]').count())await login('10103');
  before=/student_logout/;await p.click('[data-act=logout]');await caught();ok(await p.locator('#lgSid').count()===1,'인터넷이 느려도 로그아웃하면 바로 로그인 화면');if(await p.locator('#lgSid').count())await login('10104');await free();ok(await p.evaluate(()=>T.me?.sid)==='10104','로그아웃이 늦게 끝나도 다음 학생은 그대로');
  ok(q("select count(*) from student_sessions s join students t on t.id=s.student_id where t.sid='10103'")==='0','서버의 로그인 기록도 지워짐');
  // 비밀번호 바꾸기가 늦게 끝나는 동안 다음 학생(첫 로그인)이 들어옴
  q("update students set must_change_pw=true where sid='10105'");await p.click('[data-act=pw]');await p.fill('#pwOld','10104');await p.fill('#pwNew','abcd1234');await p.fill('#pwNew2','abcd1234');after=/student_change_password/;await p.click('#stuPw button[type=submit]');await caught();await out();ok(await p.locator('#lgCode').inputValue()===''&&await p.locator('#lgSid').inputValue()==='','로그아웃하면 학번·비밀번호 칸이 비어 있음');
  await p.fill('#lgSid','10105');await p.fill('#lgCode','10105');await p.click('#stuLogin button[type=submit]');await p.waitForSelector('#pwNew');await p.fill('#pwNew','wxyz9876');await free();ok(await p.locator('#pwNew').count()===1&&await p.locator('#pwNew').inputValue()==='wxyz9876','앞 학생의 비밀번호 저장이 늦게 끝나도 다음 학생이 적던 칸은 그대로');
  if(await p.locator('#pwNew').count()){await p.fill('#pwNew2','wxyz9876');await p.click('#stuPw button[type=submit]');await p.waitForTimeout(600)}ok(q("select must_change_pw from students where sid='10105'")==='f','다음 학생의 비밀번호가 저장됨');
  // 뒤로 단추
  await p.goto('http://127.0.0.1:8099/index.html');await p.waitForTimeout(500);if(!await p.locator('[data-act=logout]').count())await login('10106');await p.click(`[data-act=result][data-v="${Ts[0]}"]`);await p.waitForTimeout(400);const nm=await p.evaluate(()=>T.me.name);await out();await p.waitForTimeout(300);await p.goForward().catch(()=>{});await p.waitForTimeout(500);const f1=await text();await p.goBack().catch(()=>{});await p.waitForTimeout(500);ok(/학생 로그인/.test(f1)&&!(f1+await text()).includes(nm),'로그아웃 뒤 앞으로·뒤로 단추를 눌러도 앞 학생 화면이 안 보임');
  // 다른 창
  await p.goto('http://127.0.0.1:8099/index.html');await login('10107');await p.click(`[data-act=result][data-v="${Ts[0]}"]`);await p.waitForTimeout(400);const n7=await p.evaluate(()=>T.me.name);
  const p2=await x.newPage();p2.on('pageerror',e=>errs.push(String(e)));await p2.goto('http://127.0.0.1:8099/index.html');await p2.waitForSelector('[data-act=logout]');await p2.click('[data-act=logout]');await p2.waitForSelector('#lgSid');await p.waitForTimeout(400);ok(!(await text()).includes(n7),'한 창에서 로그아웃하면 다른 창의 결과도 사라짐');
  await p2.fill('#lgSid','10108');await p2.fill('#lgCode','10108');await p2.click('#stuLogin button[type=submit]');await p2.waitForSelector('[data-act=logout]');await p.waitForTimeout(900);await p.evaluate(()=>T.token&&refreshHome().catch(()=>{}));await p.waitForTimeout(300);await p2.reload();await p2.waitForTimeout(700);ok(await p2.evaluate(()=>T.me?.sid)==='10108','옛 창 때문에 새로 로그인한 학생이 새로고침 뒤 로그아웃되지 않음');
  // 같은 학생이 창 두 개: 다른 창에서 다시 로그인해도 이 창은 그대로
  q("update submissions set answers='3152413500' where student_id=(select id from students where sid='10109')");await p2.click('[data-act=logout]');await p2.waitForSelector('#lgSid');await p2.fill('#lgSid','10109');await p2.fill('#lgCode','10109');await p2.click('#stuLogin button[type=submit]');await p2.waitForSelector('[data-act=result]');await p2.click(`[data-act=result][data-v="${Ts[0]}"]`);await p2.waitForTimeout(400);
  await p.goto('http://127.0.0.1:8099/index.html');await p.waitForSelector('[data-act=logout]');const t2=await p2.evaluate(()=>{return T.token});await p.evaluate(()=>saveToken('00000000-0000-4000-8000-000000000000',{sid:'10109',name:'x'}));await p2.waitForTimeout(400);ok(await p2.evaluate(t=>T.token===t&&T.view==='result',t2),'같은 학생이 다른 창에서 다시 로그인해도 보던 창은 그대로');
  ok(/2 ?개 \(비움 2\)/.test(await p2.evaluate(()=>document.querySelector('.tiles').innerText.replace(/\s+/g,' '))),'정답 공개 뒤에도 비운 문항 수를 함께 보임');
  await p2.evaluate(()=>lsSet(TOKEN_KEY,{tok:'11111111-0000-4000-8000-000000000000',exp:Date.now()+1e6,who:{sid:'10110',name:'x'}}));await p.waitForTimeout(400);ok(/다른 학생이 로그인해/.test(await text())&&await p.locator('#lgSid').count()===1,'다른 창에서 다른 학생이 로그인하면 까닭을 알리고 닫음');
  {const x2=await b.newContext({viewport:{width:390,height:740}});await x2.route(/fonts\./,r=>r.abort());const s=await x2.newPage();await s.goto(p.url().replace(/[^/]*$/,'index.html'));await s.fill('#lgSid','10120');await s.fill('#lgCode','10120');await s.click('#stuLogin button[type=submit]');await s.waitForSelector('[data-act=logout]');
  q(`insert into test_class(test_id,class_id,is_open) select '${Ts[4]}',class_id,true from students where sid='10120' on conflict(test_id,class_id) do update set is_open=true,released=false`);await s.evaluate(()=>refreshHome().then(render));await s.click(`[data-act=take][data-v="${Ts[4]}"]`);for(let i=0;i<10;i++)await s.locator('.bub').nth(i*5+2).click();
  q("delete from student_sessions where student_id=(select id from students where sid='10120')");await s.locator('[data-act=submit]').first().click();await s.waitForTimeout(300);if(await s.locator('[data-act=submit-yes]').count())await s.locator('[data-act=submit-yes]').click();await s.waitForSelector('#stuLogin');
  ok(/제출되지 않았습니다.*이 기기에 남아 있습니다/.test(await s.locator('#app').innerText())&&q(`select count(*) from submissions where test_id='${Ts[4]}'`)==='0','로그인이 끊긴 채 제출하면 제출되지 않았고 답은 남아 있다고 알림');
  await s.fill('#lgSid','10120');await s.fill('#lgCode','10120');await s.click('#stuLogin button[type=submit]');await s.waitForSelector('[data-act=logout]');await s.waitForTimeout(400);ok((await s.evaluate(()=>Object.values(T.draft).map(d=>d.a).join())).includes('3333333333'),'다시 로그인하면 고른 답이 그대로 있음');await x2.close()}
  // 결과를 보고 돌아오면 보던 자리로. 안 낸 시험이 열려 있으면 맨 위로
  {q('delete from test_class');q('delete from submissions');q(`insert into submissions(test_id,student_id,answers) select t.id,s.id,'3152413524' from tests t,students s where s.sid='10121'`);q(`insert into test_class(test_id,class_id,closed_once,released) select id,'${C}',true,true from tests`);
    const x=await b.newContext({viewport:{width:390,height:420}}),s=await x.newPage();s.on('pageerror',e=>errs.push(e.message));await s.goto('http://127.0.0.1:8099/index.html');await s.fill('#lgSid','10121');await s.fill('#lgCode','10121');await s.click('#stuLogin button[type=submit]');await s.waitForSelector('[data-act=result]');await s.waitForTimeout(900);
    const go=async back=>{const l=s.locator('[data-act=result]:visible').last();await l.evaluate(e=>e.scrollIntoView({block:'center'}));const y=await s.evaluate(()=>scrollY);await l.evaluate(e=>e.click());await s.waitForTimeout(400);const r=await s.evaluate(()=>scrollY);await back();await s.waitForTimeout(500);return [y>200,r===0,await s.evaluate(()=>scrollY)===y].join()};
    const home=()=>s.evaluate(()=>document.querySelector('[data-act=home]').click()),r=[await go(home),await go(()=>s.goBack())];await s.click('[data-act=history]');await s.waitForTimeout(400);r.push(await go(()=>s.evaluate(()=>document.querySelector('[data-act=history]').click())));
    ok(r.every(v=>v==='true,true,true'),'결과를 보고 돌아오면 보던 자리 '+r.join(' / '));
    await home();await s.waitForTimeout(500);q(`delete from submissions where test_id='${Ts[5]}'`);q(`update test_class set released=false,is_open=true where test_id='${Ts[5]}'`);const t=await go(home);ok(t==='true,true,false'&&await s.evaluate(()=>scrollY)===0,'그 사이 안 낸 시험이 열렸으면 맨 위로 '+t);await x.close()}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
