/* 학생이 쓰던 답이 사라지거나 섞이지 않는지: 나갔다 오기, 새로고침, 한 기기를 두 학생이 씀, 내는 도중 다른 시험을 엶, 창 두 개.
   먼저 bash tests/sim/start.sh. 실행: node tests/sim/draft.js */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(c?'  ok ':'FAIL ',m)};
(async()=>{
  const b=await chromium.launch();const errs=[];const Ts=q("select id from tests order by title").split('\n').slice(0,2),C=q("select id from classes where name='가상1반'");
  q("update students set must_change_pw=false");for(const t of Ts)q(`insert into test_class(test_id,class_id,is_open) values('${t}','${C}',true)`);
  const x=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await x.route(/fonts\./,r=>r.abort());
  let slow=0,cut=false;await x.route(/rpc\/student_submit/,async r=>{if(slow)await new Promise(z=>setTimeout(z,slow));if(cut)await r.abort();else await r.continue()});
  const open=async()=>{const s=await x.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');return s};
  const login=async(s,sid)=>{await s.waitForSelector('#lgSid');await s.fill('#lgSid',sid);await s.fill('#lgCode',sid);await s.click('#stuLogin button[type=submit]');await s.waitForSelector('[data-act=take]')};
  const take=async(s,i)=>{await s.locator(`[data-act=take][data-v="${Ts[i]}"]`).click();await s.waitForSelector('.omr-row');await s.waitForTimeout(200)},home=async s=>{await s.locator('[data-act=home]').last().click();await s.waitForTimeout(500)};
  const mark=async(s,n,v)=>{for(let i=0;i<n;i++)await s.locator(`.bub[data-i="${i}"][data-v="${v}"]`).click()},cnt=s=>s.locator('.omr-row .bub[aria-pressed=true]').count(),text=s=>s.locator('#app').innerText();
  const out=async s=>{await home(s);await s.click('[data-act=logout]')},send=async s=>{await s.click('[data-act=submit]');await s.click('[data-act=submit-yes]');await s.locator('[data-act=home]').last().click();await s.waitForTimeout(300)};
  const s=await open();await login(s,'10101');await take(s,0);await mark(s,4,'2');await home(s);await take(s,1);ok(await cnt(s)===0,'다른 시험에 섞이지 않음');await mark(s,6,'3');await home(s);await take(s,0);ok(await cnt(s)===4,'나갔다 와도 그대로');
  await s.reload();await s.waitForSelector('.omr-row');ok(await cnt(s)===4,'새로고침해도 그대로');
  await out(s);await login(s,'10102');await take(s,0);ok(await cnt(s)===0,'같은 기기의 다음 학생에게 보이지 않음');await out(s);await login(s,'10101');await take(s,0);ok(await cnt(s)===4,'앞 학생이 다시 오면 그대로');
  // 1차시를 내는 도중 2차시를 엶: 끊긴 경우, 이어서 늦게 저장된 경우
  slow=1500;cut=true;await send(s);await take(s,1);await mark(s,1,'3');await s.waitForTimeout(2000);ok(await cnt(s)===5&&await s.locator('.omr-row').count()===10,'내는 도중에도 다른 시험은 고를 수 있음');await home(s);ok(/1차시 답안이 제출됐는지 확인하지 못했습니다/.test(await text(s)),'다른 화면에서 못 낸 시험을 알림');
  cut=false;await take(s,0);ok(await cnt(s)===4,'못 낸 답은 남아 있음');await send(s);await take(s,1);await s.waitForTimeout(2000);ok(await cnt(s)===5&&q(`select answers from submissions where test_id='${Ts[0]}'`)==='2222000000','늦게 저장돼도 다른 시험의 답을 지우지 않음');slow=0;
  await home(s);ok(!/확인하지 못했습니다/.test(await text(s)),'내고 나면 못 냈다는 안내가 사라짐');
  // 창 두 개
  const s2=await open();await s2.waitForSelector('[data-act=take]');await take(s,1);await mark(s,2,'1');await take(s2,0);await mark(s2,5,'4');await s.close();await s2.reload();await s2.waitForSelector('.omr-row');await home(s2);await take(s2,1);ok(await cnt(s2)===6,'다른 창에서 쓰던 답을 덮지 않음');
  // 저장이 막힌 브라우저: 내는 데는 문제가 없고, 답이 '이 기기에' 남는다고 하지 않는다
  {q(`update test_class set is_open=true`);const z=await b.newContext({viewport:{width:390,height:844}});await z.route(/fonts\./,r=>r.abort());await z.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')}});await z.route(/rpc\/student_submit/,r=>r.abort());
    const s=await z.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');await login(s,'10130');await take(s,1);for(let i=0;i<10;i++)await s.locator('.bub').nth(i*5+2).click();const w=await s.locator('.keep-warn').innerText().catch(()=>'');await s.locator('[data-act=submit]').click();await s.waitForSelector('.send-err:not(.keep-warn)');const e=await s.locator('.send-err:not(.keep-warn)').innerText();
    ok(/새로고침하지 마세요/.test(w)&&/이 창에만/.test(e)&&!/이 기기에/.test(e),'저장이 막힌 브라우저에서는 창을 닫지 말라고 알림');await z.unroute(/rpc\/student_submit/);await s.locator('[data-act=submit]').click();await s.waitForTimeout(800);ok(q(`select count(*) from submissions s join students t on t.id=s.student_id where t.sid='10130' and test_id='${Ts[1]}'`)==='1','저장이 막혀도 제출은 됨');await z.close()}
  // 맨 아래까지 내려 답을 고를 때 빈 문항 안내가 짧아져도 답안지가 밀리지 않는다(밀리면 다음 문항을 잘못 누른다)
  {q(`update test_class set is_open=true`);const z=await b.newContext({viewport:{width:375,height:667},hasTouch:true,isMobile:true});await z.route(/fonts\./,r=>r.abort());const s=await z.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');await login(s,'10133');await take(s,0);await s.evaluate(()=>scrollTo(0,99999));await s.waitForTimeout(150);
    const mv=[];for(let i=9;i>=0;i--){const l=s.locator(`.bub[data-i="${i}"][data-v="3"]`);const r=s.locator('.omr-row').filter({has:l});/* 단추는 누를 때 살짝 커지므로 줄의 자리를 잰다 */await l.scrollIntoViewIfNeeded();const y=(await r.boundingBox()).y;await l.tap();await s.waitForTimeout(60);mv.push(Math.round((await r.boundingBox()).y-y))}ok(mv.every(d=>Math.abs(d)<=1),'답을 골라도 답안지가 위아래로 밀리지 않음 '+mv.join());await z.close()}
  // 쓰는 사이 닫혀 못 냈는데 선생님이 다시 열면: 안내가 '다시 열렸다'로 바뀌고 쓰던 답을 이어서 낸다
  {q(`update test_class set is_open=true`);const z=await b.newContext({viewport:{width:390,height:844}});await z.route(/fonts\./,r=>r.abort());const s=await z.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');await login(s,'10131');await take(s,0);await mark(s,10,'2');
    q(`update test_class set is_open=false,closed_once=true`);await s.click('[data-act=submit]');await s.waitForTimeout(800);const t1=await text(s);q(`update test_class set is_open=true`);await s.evaluate(()=>{pollAt=0;return poll()});const t2=await text(s);
    ok(/응시가 닫혀 답안이/.test(t1)&&/응시가 다시 열렸습니다/.test(t2)&&!/응시가 닫혀/.test(t2),'닫혔다가 다시 열리면 안내가 바뀜');await take(s,0);const n=await cnt(s);await s.click('[data-act=submit]');await s.waitForTimeout(800);ok(n===10&&!/다시 열렸습니다/.test(await text(s)),'다시 열린 뒤 쓰던 답을 이어서 냄');await z.close()}
  // 답을 쓰는 사이에 반에서 빠지거나 반이 숨겨지면 '응시가 닫혀'가 아니라 사실대로 말하고, 되돌리면 이어서 낸다
  {q(`update test_class set is_open=true`);const z=await b.newContext({viewport:{width:390,height:844}});await z.route(/fonts\./,r=>r.abort());const s=await z.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');await login(s,'10132');await take(s,0);await mark(s,10,'2');
    const c=q("select class_id from students where sid='10132'");q("update students set class_id=null where sid='10132'");await s.click('[data-act=submit]');await s.waitForTimeout(800);const t1=await text(s);q(`update students set class_id='${c}' where sid='10132'`);await s.evaluate(()=>{pollAt=0;return poll()});await take(s,0);const n=await cnt(s);
    q(`update classes set hidden=true where id='${c}'`);await s.setViewportSize({width:320,height:568});await s.click('[data-act=submit]');await s.waitForTimeout(800);const t2=await text(s),box=await s.locator('#lostMsg').boundingBox();q(`update classes set hidden=false where id='${c}'`);
    ok(/반이 바뀌어 답안이 제출되지/.test(t1)&&n===10&&/제출되지 않았습니다\. 고른 답은[^]*수업이 끝난 반/.test(t2),'쓰는 사이 반이 바뀌거나 숨겨지면 사실대로 알리고 답을 남김');ok(box&&box.y>=0&&box.y+box.height<=568,'로그인이 끊긴 까닭이 작은 휴대폰 첫 화면에 보임');await z.close()}
  // 단추 밑에 뜨는 실패 안내가 작은 휴대폰(글자판이 떠 있을 때 포함)에서도 보이는 자리에 온다
  for(const h of [568,330]){const z=await b.newContext({viewport:{width:320,height:h}});await z.route(/fonts\./,r=>r.abort());const s=await z.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');const r=[];
    const low=async(sel,msg)=>{await s.evaluate(q=>{const e=document.querySelector(q);scrollBy({top:e.getBoundingClientRect().bottom-innerHeight+4,behavior:'instant'})},sel);await s.evaluate(q=>document.querySelector(q).click(),sel);await s.waitForTimeout(900);const x=await s.evaluate(q=>{const e=document.querySelector(q),y=e.getBoundingClientRect();return !!e.textContent&&y.top>=0&&y.bottom<=innerHeight},msg);r.push(x)};
    const id=h===568?'10133':'10134';await s.fill('#lgSid',id);await s.fill('#lgCode','x');await low('#stuLogin button[type=submit]','#lgMsg');await login(s,id);await s.click('[data-act=pw]');await s.fill('#pwOld','x1x1x1');await s.fill('#pwNew','abcd1234');await s.fill('#pwNew2','abcd9999');await low('#stuPw button[type=submit]','#pwMsg');
    ok(r.every(Boolean)&&r.length===2,`실패 안내가 보이는 자리에 옴(높이 ${h}) ${r}`);await z.close()}
  // 빠르게 두 번 누르기: 둘째 누름이 같은 자리에 새로 온 단추('시험 목록', 빈 답 확인의 '제출', 답 번호)에 닿지 않는다
  for(const [w,id] of [[320,'10127'],[390,'10128']]){const z=await b.newContext({viewport:{width:w,height:740},hasTouch:true,isMobile:true});await z.route(/fonts\./,r=>r.abort());const s=await z.newPage();s.on('pageerror',e=>errs.push(String(e)));await s.goto('http://127.0.0.1:8099/');await login(s,id);
    const two=async sel=>{const e=s.locator(sel).first();await e.scrollIntoViewIfNeeded();await s.waitForTimeout(700);const c=await e.boundingBox(),X=c.x+c.width/2,Y=c.y+c.height/2;await s.touchscreen.tap(X,Y);await s.waitForTimeout(250);await s.touchscreen.tap(X,Y);await s.waitForTimeout(500)};
    await two(`[data-act=take][data-v="${Ts[0]}"]`);const c0=await cnt(s);await mark(s,9,'1');await two('[data-act=submit]');const n=q(`select count(*) from submissions x join students t on t.id=x.student_id where t.sid='${id}'`);
    ok(c0===0&&n==='0'&&await cnt(s)===9&&await s.locator('[data-act=submit-yes]').count()===1,`빠르게 두 번 눌러도 답이 칠해지거나 제출되거나 목록으로 나가지 않음(너비 ${w})`);await z.close()}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
