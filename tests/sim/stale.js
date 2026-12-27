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
  const text=()=>p.evaluate(()=>document.querySelector('#app').innerText.replace(/\s+/g,' ')+' '+(document.querySelector('.toast')?.textContent||'')),poll=async()=>{await p.evaluate(()=>poll());await p.waitForTimeout(300)};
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
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
