/* 여러 반 한꺼번에(응시 열기·닫기·결과 공개·정답 공개): 인터넷이 끊겨도 고른 반에만 적용되고, 실패하면 다시 누를 수 있는지.
   먼저 bash tests/sim/start.sh. 실행: node tests/sim/bulk.js */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(c?'  ok ':'FAIL ',m)};
(async()=>{
  const b=await chromium.launch();const errs=[];const Ts=q("select id from tests order by title").split('\n');
  // 반마다 열·닫·공·답 (시험 순번 포함)
  const st=()=>q("select coalesce(string_agg(substr(t.title,6,1)||left(c.name,3)||case when is_open then '열' else '' end||case when closed_once and not is_open and not released then '닫' else '' end||case when released then '공' else '' end||case when key_released then '답' else '' end,' ' order by t.title,c.name),'') from test_class x join tests t on t.id=x.test_id join classes c on c.id=x.class_id");
  q(`insert into submissions(test_id,student_id,answers) select '${Ts[0]}',id,'3152111111' from students`);
  // mode: before=서버에 안 닿음, after=저장됐는데 답만 끊김(nth번째 저장)
  let mode='',nth=1,hit=0,slow=0;const x=await b.newContext({viewport:{width:1280,height:900}});await x.route(/fonts\./,r=>r.abort());
  await x.route(/:54330|rest\/v1/,async r=>{if(slow)await new Promise(z=>setTimeout(z,slow));if(mode&&/(POST|PATCH) .*test_class/.test(r.request().method()+' '+r.request().url())&&++hit===nth){const m=mode;mode='';if(m==='after')await r.fetch();return r.abort()}await r.continue().catch(()=>{})});
  const p=await x.newPage();p.on('pageerror',e=>errs.push(String(e)));await p.goto('http://127.0.0.1:8099/teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');await p.evaluate(t=>{S.tab='manage';S.mtExp=t;render()},Ts[0]);
  const toast=()=>p.evaluate(()=>document.querySelector('.toast')?.textContent||''),said=async re=>{for(let i=0;i<80;i++){if(re.test(await toast()))return true;await p.waitForTimeout(50)}console.log('   안내:',await toast());return false},cut=(m,n=1)=>{mode=m;nth=n;hit=0},wipe=()=>p.evaluate(()=>{const t=document.querySelector('.toast');if(t)t.textContent=''});
  const ask=async(a,off)=>{await wipe();await p.locator(`[data-act=bulk-ask][data-v="${Ts[0]}|${a}"]`).first().click();await p.waitForSelector('[data-act=bulk-go]:enabled');if(off)await p.locator(`[data-bulk-cls="${off}"]`).uncheck()},go=async()=>{await wipe();await p.click('[data-act=bulk-go]')},FAIL=/저장하지 못했습니다/;
  // 한 반
  await p.locator('.mt-cls-act [data-act=open-ask]').first().click();cut('before');await p.click('.mt-cls-act [data-act=open]');const f1=await said(FAIL);await p.waitForTimeout(200);await wipe();await p.click('.mt-cls-act [data-act=open]');ok(f1&&await said(/응시를 열었습니다/)&&st()==='1가상1열','한 반 응시 열기: 실패하면 그 자리에서 다시 누를 수 있음');
  // 여러 반
  await ask('open','소수반');cut('before');await go();const f2=await said(FAIL);await p.waitForTimeout(200);ok(f2&&st()==='1가상1열'&&!await p.locator('[data-bulk-cls="소수반"]').isChecked(),'여러 반 응시 열기: 실패하면 고른 반이 그대로 남음');await go();ok(await said(/1개 반\(가상2반\)에 응시를 열었습니다/)&&st()==='1가상1열 1가상2열','다시 누르면 고른 반만 열림');
  await ask('close');cut('after');await go();ok(await said(/2개 반.*응시를 닫았습니다/)&&st()==='1가상1닫 1가상2닫','응시 닫기: 저장됐는데 답만 끊기면 다시 읽어 성공으로 알림');
  await ask('open','소수반');await go();await said(/열었습니다/);await p.waitForTimeout(200);await ask('release');for(const c of ['가상1반','가상2반'])await p.locator(`[data-bulk-cls="${c}"]`).check();if(await p.locator('[data-bulk-cls="소수반"]').isChecked())await p.locator('[data-bulk-cls="소수반"]').uncheck();
  cut('after');await go();ok(await said(/응시는 닫혔지만 결과는 아직 공개되지 않았습니다/)&&st()==='1가상1닫 1가상2닫'&&await p.evaluate(t=>!isOpen(D().tests[t],'가상1반')&&!document.querySelector('.mt-cls .pill.open'),Ts[0]),'결과 공개: 닫기까지만 되면 그렇게 알리고 화면도 맞춤');
  await p.waitForTimeout(200);cut('after',2);await go();ok(await said(/2개 반.*결과를 공개했습니다/)&&st()==='1가상1공 1가상2공'&&q('select count(*) from test_class where stats is not null')==='2','결과 공개: 다시 누르면 고른 반만 공개');
  q(`insert into retries(test_id,student_id,answers) select '${Ts[0]}',id,'0000222222' from students where sid='10101'`);
  await p.waitForTimeout(200);await ask('key');ok(await p.locator('[data-bulk-cls="가상1반"]').isChecked()&&!await p.locator('[data-bulk-cls="가상2반"]').isChecked()&&/가상2반\s*아직 아무도 다시 풀지 않음/.test(await p.locator('.bulk-box').innerText()),'정답 공개: 아무도 다시 풀지 않은 반은 체크를 빼 두고 알림');cut('before');await go();const f3=await said(FAIL);await p.waitForTimeout(200);await go();ok(f3&&await said(/정답·해설을 공개했습니다/)&&st()==='1가상1공답 1가상2공','정답 공개: 실패한 뒤 다시 누르면 고른 반에만 공개');
  // 기다리는 사이 다른 시험을 보러 감
  await p.evaluate(t=>{S.mtExp=t;S.importTest=t;S.importText='10101 1111111111';render()},Ts[2]);await p.locator(`[data-act=bulk-ask][data-v="${Ts[2]}|open"]`).first().click();await p.waitForSelector('[data-act=bulk-go]:enabled');slow=250;await wipe();await p.click('[data-act=bulk-go]');await p.evaluate(t=>{S.tab='class';S.selTest=t;render()},Ts[1]);await said(/열었습니다/);await p.waitForTimeout(400);slow=0;ok(await p.evaluate(([a,c])=>S.selTest===a&&S.importTest===c,[Ts[1],Ts[2]]),'응시 열기를 기다리는 사이 고른 시험에서 끌려오지 않음');
  await p.evaluate(t=>{S.tab='manage';S.importTest=t;render()},Ts[1]);await p.evaluate(([t])=>{S.mtExp=t;render()},[Ts[3]]);await p.locator(`[data-act=bulk-ask][data-v="${Ts[3]}|open"]`).first().click();await p.waitForSelector('[data-act=bulk-go]:enabled');await wipe();await p.click('[data-act=bulk-go]');await said(/열었습니다/);await p.waitForTimeout(300);ok(await p.evaluate(([a,b])=>S.selTest===a&&S.importTest===b,[Ts[3],Ts[1]]),'연 시험이 지금 시험이 되되, 적던 종이 답안의 시험은 그대로');
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
