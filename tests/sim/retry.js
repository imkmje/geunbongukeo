/* 학생 '틀린 문항 다시 풀기'(한 번만 낼 수 있음): 나갔다 오기·새로고침·창 두 개, 내는 도중 옮김·끊김, 푸는 도중 정답 공개.
   먼저 bash tests/sim/start.sh. 실행: node tests/sim/retry.js */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(c?'  ok ':'FAIL ',m)};
(async()=>{
  const errs=[];const b=await chromium.launch();const Ts=q("select id from tests order by title").split('\n'),C=q("select id from classes where name='가상1반'");q("update students set must_change_pw=false");
for(const i of [0,1]){const k=q(`select answers from test_keys where test_id='${Ts[i]}'`);const w=[...k].map((c,j)=>j<4?String(c%5+1):c).join('');q(`insert into submissions(test_id,student_id,answers) select '${Ts[i]}',id,'${w}' from students where class_id='${C}'`);q(`insert into test_class(test_id,class_id,is_open,closed_once) values('${Ts[i]}','${C}',false,true)`)}
const tp=await (await b.newContext()).newPage();await tp.route(/fonts\./,r=>r.abort());await tp.goto('http://127.0.0.1:8099/teacher.html');await tp.fill('#lgEmail','t');await tp.fill('#lgPw','x');await tp.click('#loginForm button');await tp.waitForSelector('.tabs-main');
const idle=()=>tp.waitForFunction(()=>!working&&!FR.staging);
const act=async(a,t)=>{await idle();await tp.evaluate(([a,v])=>{const x=document.createElement('button');x.dataset.act=a;x.dataset.v=v;document.querySelector('#app').appendChild(x);x.click()},[a,t+'|가상1반']);await tp.waitForSelector('#gbDlg[open]');await tp.click('#gbDlgOk');await tp.waitForTimeout(900);await idle()};
for(const i of [0,1])await act('fr-release',Ts[i]);
const x=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await x.route(/fonts\./,r=>r.abort());let mode='',slow=0;
await x.route(/student_retry_submit/,async r=>{if(slow)await new Promise(z=>setTimeout(z,slow));if(mode==='before')return r.abort();if(mode==='after'){await r.fetch();return r.abort()}await r.continue()});
const open=async()=>{const s=await x.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');return s};
const login=async(s,sid)=>{await s.waitForSelector('#lgSid');await s.fill('#lgSid',sid);await s.fill('#lgCode',sid);await s.click('#stuLogin button[type=submit]');await s.waitForSelector('[data-act=result]')};
const go=async(s,i)=>{await s.locator(`[data-act=result][data-v="${Ts[i]}"]`).first().click();await s.locator('[data-act=rt-start]').first().click();await s.waitForSelector('.rt-row');await s.waitForTimeout(150)};
const mark=async(s,n,v)=>{for(let i=0;i<n;i++)await s.locator(`.bub[data-i="${i}"][data-v="${v}"]`).click()},cnt=s=>s.locator('.rt-row .bub[aria-pressed=true]').count(),home=async s=>{await s.evaluate(()=>{const x=document.createElement('button');x.dataset.act='home';document.querySelector('#app').appendChild(x);x.click()});await s.waitForTimeout(500)};
const send=async s=>{await s.click('[data-act=rt-submit]');await s.click('[data-act=rt-yes]')},txt=async s=>(await s.locator('#app').innerText()).replace(/\n+/g,' / ').slice(30,430),toast=s=>s.evaluate(()=>document.querySelector('.toast')?.textContent||''),srv=()=>q("select string_agg(s.sid||':'||r.answers,',') from retries r join students s on s.id=r.student_id");
  const s=await open(),all=async()=>(await s.locator('#app').innerText())+await toast(s);await login(s,'10101');await go(s,0);await mark(s,3,'1');await home(s);await go(s,1);ok(await cnt(s)===0,'다른 시험에 섞이지 않음');await mark(s,2,'2');await home(s);await s.reload();await s.waitForSelector('[data-act=result]');await go(s,0);ok(await cnt(s)===3,'나갔다 오고 새로고침해도 그대로');
  const s2=await open();await s2.waitForSelector('[data-act=result]');await go(s2,1);await mark(s2,2,'3');await mark(s,1,'2');await s2.close();await s.reload();await s.waitForTimeout(700);await home(s);await go(s,1);ok(await s.evaluate(()=>Object.values(RT.draft).sort().join())==='2110000000,3300000000','창 두 개에서 골라도 둘 다 남음');
  await home(s);await go(s,0);slow=1200;mode='before';await send(s);await home(s);await go(s,1);await mark(s,3,'5');await s.waitForTimeout(1800);ok(await cnt(s)===3&&!/제출되지 않았을/.test(await all()),'내는 도중 옮겨 다른 시험을 고름: 엉뚱한 실패 안내 없음');await home(s);ok(/1차시 다시 푼 답이 제출됐는지 확인하지 못했습니다/.test(await all()),'목록에서 어느 시험인지 알림');
  mode='';await go(s,0);await send(s);await home(s);await go(s,1);await s.waitForTimeout(1800);slow=0;ok(srv()==='10101:2110------'&&await cnt(s)===3&&/1차시 다시 푼 답을 냈습니다/.test(await all()),'늦게 저장돼도 보던 화면과 답이 그대로');
  mode='after';await send(s);await s.waitForTimeout(700);ok(/제출되지 않았을 수 있습니다/.test(await all()),'저장됐는데 답만 끊기면 다시 누르라고 알림');mode='';await send(s);await s.waitForTimeout(900);ok(/이미 다시 푼 답을 냈습니다/.test(await all())&&/맞았는지는 선생님이/.test(await all())&&q('select count(*) from retries')==='2','다시 누르면 이미 냈다고 알리고 두 번 저장되지 않음');
  await s.click('[data-act=logout]');await login(s,'10102');await go(s,0);ok(await cnt(s)===0,'다음 학생에게 보이지 않음');await mark(s,2,'1');await act('fr-key',Ts[0]);await send(s);await s.waitForTimeout(1000);ok(/정답이 이미 공개되어 다시 풀 수 없습니다/.test(await all())&&/정답 ③/.test(await all()),'푸는 도중 정답이 공개되면 알리고 정답을 보임');
  // 푸는 사이에 선생님이 정답을 고쳐 5번이 새로 틀린 문항이 됨: 내지 않고 바뀐 문항을 보인 뒤, 다시 내면 저장된다
  {const rows=()=>s.locator('.rt-row').count(),got=()=>q(`select coalesce((select r.answers from retries r join students u on u.id=r.student_id where u.sid='10103' and r.test_id='${Ts[1]}'),'')`),k=q(`select answers from test_keys where test_id='${Ts[1]}'`);
  await s.click('[data-act=logout]');await login(s,'10103');await go(s,1);const n0=await rows();await mark(s,4,'2');q(`update test_keys set answers=overlay(answers placing '${+k[4]%5+1}' from 5 for 1) where test_id='${Ts[1]}'`);
  await send(s);await s.waitForTimeout(900);ok(await rows()===n0+1&&got()===''&&/다시 풀 문항이 바뀌었습니다/.test(await all())&&await cnt(s)===4,'푸는 사이에 정답이 바뀌면 내지 않고 바뀐 문항을 보임');
  await s.click('.bub[data-i="4"][data-v="1"]');await send(s);await s.waitForTimeout(900);ok(got()==='22221-----','바뀐 문항까지 고른 뒤 다시 내면 저장됨');q(`update test_keys set answers='${k}' where test_id='${Ts[1]}'`)}
  // 내기 직전 확인을 기다리는 사이 로그아웃하고 다음 학생이 로그인: 앞 학생의 답이 다음 학생 이름으로 들어가지 않는다
  {let hold=0;await x.route(/student_results/,async r=>{if(!hold)return r.continue();hold=0;const response=await r.fetch();await new Promise(z=>setTimeout(z,2500));await r.fulfill({response})});const n=()=>q('select count(*) from retries'),n0=n();await s.click('[data-act=logout]');await login(s,'10104');await go(s,1);await mark(s,4,'2');hold=1;await send(s);await s.click('[data-act=logout]');await login(s,'10105');await s.waitForTimeout(3000);
  ok(n()===n0&&await s.locator('#lgSid').count()===0,'내는 도중 다음 학생이 로그인해도 답이 섞이지 않음')}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
