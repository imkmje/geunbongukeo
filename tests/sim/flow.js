"use strict";
/* 모의 실행: 한 반의 수업 한 번(응시 열기 → 제출 → 결과 공개 → 다시 풀기 → 정답·해설 공개)과 인터넷이 끊기는 경우를 진짜 화면으로 눌러 본다.
   먼저 tests/sim/start.sh로 환경을 새로 띄운 뒤: node tests/sim/flow.js */
const {chromium}=require('playwright');
const sql=q=>require('child_process').execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
const U='http://127.0.0.1:8099/';let pass=0,fail=0;
const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sim=o=>fetch(U+'__sim',{method:'POST',body:JSON.stringify(o||{})});
const T=async(p,s)=>(await p.locator(s).first().innerText().catch(()=>''))||'';
(async()=>{
  const br=await chromium.launch();const errs=[];
  const page=async(o={})=>{const c=await br.newContext({viewport:{width:390,height:844},...o});await c.route(/fonts\.g/,r=>r.abort());const p=await c.newPage();p.on('pageerror',e=>errs.push(String(e)));return p};
  const app=p=>p.locator('#app');
  const has=async(p,t,ms=4000)=>{try{await app(p).getByText(t).first().waitFor({timeout:ms});return true}catch(e){return false}};
  // 교사
  const t=await page({viewport:{width:1280,height:900}});await t.goto(U+'teacher.html');
  await t.fill('#lgEmail','t');await t.fill('#lgPw','x');await t.click('#loginForm button');await t.waitForSelector('.tabs-main');
  await t.click('[data-act=tab][data-v=manage]');await t.click('[data-act=cf][data-v="소수반"]');
  await t.locator('.mt-row').first().locator('[data-act=open-ask]').click();await t.click('[data-act=open]');
  ok(await has(t,'응시 중'),'교사: 소수반 1차시 응시 열기');
  // 학생
  const login=async(p,sid,pw)=>{await p.goto(U);await p.fill('#lgSid',sid);await p.fill('#lgCode',pw);await p.click('#stuLogin button[type=submit]')};
  const setPw=async(p,pw)=>{await p.waitForSelector('#pwNew');await p.fill('#pwNew',pw);await p.fill('#pwNew2',pw);await p.click('#stuPw button[type=submit]')};
  const s=await page({hasTouch:true,isMobile:true});await login(s,'10301','10301');await setPw(s,'gasang1');
  ok(await has(s,'답안 쓰기'),'학생: 첫 로그인 → 새 비밀번호 → 시험 보임');
  const mark=async(p,a)=>{for(let i=0;i<a.length;i++)if(a[i]!=='0')await p.click(`.bub[data-i="${i}"][data-v="${a[i]}"]`)};
  await s.click('[data-act=take]');await mark(s,'315');
  await s.goBack().catch(()=>{});ok(s.url().startsWith(U)&&await has(s,'내 누적 기록',1500),'학생: 휴대폰 뒤로 가기를 눌러도 사이트를 벗어나지 않음');
  ok(await has(s,/3문항|3\/10/,1500),'학생: 목록에 쓰다 만 답안 표시');
  if(!s.url().startsWith(U))await s.goto(U);
  await s.click('[data-act=take]');await mark(s,'0002413511');
  await sim({fail:'student_submit'});await s.click('[data-act=submit]');
  ok(await has(s,/제출되지 않았을 수 있습니다/),'학생: 제출 중 인터넷이 끊기면 안 냈다고 화면에 남음');
  await s.waitForTimeout(3000);ok(await has(s,/제출되지 않았을 수 있습니다/,300),'학생: 그 안내가 3초 뒤에도 남아 있음');
  await sim();await s.click('[data-act=submit]');ok(await has(s,/제출함/),'학생: 다시 눌러 제출');
  await s.click('[data-act=take]');await s.click('.bub[data-i="0"][data-v="1"]');await s.click('[data-act=home]');
  ok(await has(s,/고친 답.*내지 않/),'학생: 낸 뒤 고치고 안 낸 상태를 목록에서 알려 줌');
  await s.click('[data-act=take]');await s.click('.bub[data-i="0"][data-v="3"]');await s.click('[data-act=home]');
  // 교사 공개 → 학생 화면이 저절로 바뀌는지
  await t.click('[data-act=tab][data-v=class]');await t.click('[data-act=fr-release]');await t.locator('dialog[open] button.primary, dialog[open] button.red, dialog[open] [value=ok]').first().click();
  ok(await t.locator('[data-act=fr-key]').first().waitFor({timeout:5000}).then(()=>true,()=>false),'교사: 결과 공개');// 저장이 끝나야 이 단추가 나온다
  await s.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  ok(await has(s,'결과 보기',6000),'학생: 새로고침하지 않아도 결과 공개가 목록에 나타남');
  if(!await has(s,'결과 보기',100))await s.click('[data-act=home]');
  await sim({fail:'student_results'});await s.click('[data-act=result]');
  ok(await has(s,/다시 (불러오기|시도)/),'학생: 결과를 못 불러오면 다시 시도 단추');
  await sim();await s.locator('[data-act=result]').first().click();
  ok(await has(s,/틀린 문항 다시 풀기/),'학생: 결과 화면');
  await s.click('[data-act=rt-start]');await s.locator('.rt-row .bub').nth(1).click();
  await sim({fail:'student_retry_submit'});await s.click('[data-act=rt-submit]');await s.click('[data-act=rt-yes]');
  ok(await has(s,/제출되지 않았을 수 있습니다/),'학생: 다시 풀기 제출 실패도 화면에 남음');
  await sim();await s.click('[data-act=rt-submit]');await s.click('[data-act=rt-yes]');ok(await has(s,'다시 푼 답을 냈습니다'),'학생: 다시 풀기 제출');
  await t.click('[data-act=reload]');ok(await has(t,/설명을 마치면 정답·해설 공개를/),'교사: 모두 다시 풀면 다음 할 일을 알려 줌');await t.click('[data-act=fr-key]');await t.locator('dialog[open] button.primary, dialog[open] button.red').first().click();ok(await has(t,'정답·해설 공개됨'),'교사: 정답·해설 공개');
  await s.click('[data-act=home]');await s.click('[data-act=result]');ok(await has(s,'다시 풀기 결과'),'학생: 정답·해설과 다시 풀기 결과');
  {const h=await s.evaluate(()=>[...document.querySelectorAll('#app summary')].filter(e=>e.offsetHeight).map(e=>e.offsetHeight));ok(h.length>0&&h.every(x=>x>=36),'학생: 폰에서 펼침 줄(해설 보기 등)의 누르는 높이 36px 이상 '+JSON.stringify([...new Set(h)]))}
  await s.click('[data-act=history]').catch(()=>{});await sim({fail:'student_home'});await s.goBack();ok(await has(s,'결과 보기'),'학생: 끊긴 채 뒤로 가도 목록이 보임');await sim();
  // 끊긴 채로 다시 열기 · 로그인 직후 끊김
  await sim({fail:'student_home'});await s.reload();ok(await has(s,/다시 시도/),'학생: 인터넷 없이 다시 열면 로그아웃 대신 다시 시도 단추');
  await sim();await s.locator('[data-act=retry-boot]').click({timeout:1000}).catch(()=>{});ok(await has(s,'시험 목록'),'학생: 다시 시도로 이어서 씀');
  // 교사: 서버가 안 될 때
  await sim({fail:'rest/v1/tests'});await t.reload();ok(await has(t,/불러오지 못했습니다/,25000),'교사: 자료를 못 읽으면 빈 화면 대신 안내');
  await sim();
  // 첫 비밀번호를 저장했는데 답만 못 받은 경우(약한 와이파이): 다시 눌러도 갇히지 않는다
  {const c2=await br.newContext({viewport:{width:390,height:800}});await c2.route(/fonts\.g/,r=>r.abort());const q=await c2.newPage();await q.goto(U);const sid=sql("select sid from students where must_change_pw and class_id is not null order by sid desc limit 1");
  await q.fill('#lgSid',sid);await q.fill('#lgCode',sid);await q.click('#stuLogin button[type=submit]');await q.waitForSelector('#pwNew');let k=0;await q.route(/student_change_password/,async r=>{if(k++===0){await r.fetch();await r.abort()}else await r.continue()});
  await q.fill('#pwNew','abc123');await q.fill('#pwNew2','abc123');await q.click('#stuPw button[type=submit]');await q.waitForTimeout(500);await q.click('#stuPw button[type=submit]');await q.waitForSelector('.stu-notice',{timeout:4000}).catch(()=>{});ok(/이미 바뀌었습니다/.test(await q.locator('#app').innerText()),'첫 비밀번호: 답을 못 받고 다시 눌러도 들어감');await c2.close()}
  // 느린 인터넷에서 첫 비밀번호 저장을 두 번 누름: 한 번만 보낸다
  {const c4=await br.newContext({viewport:{width:390,height:800}});await c4.route(/fonts\.g/,r=>r.abort());const q=await c4.newPage();const sid=sql("select sid from students where must_change_pw and class_id is not null order by sid desc limit 1");await q.goto(U);await q.fill('#lgSid',sid);await q.fill('#lgCode',sid);await q.click('#stuLogin button[type=submit]');await q.waitForSelector('#pwNew');
  let n=0;await q.route(/student_change_password/,async r=>{n++;await new Promise(x=>setTimeout(x,700));await r.continue()});await q.fill('#pwNew','abc123');await q.fill('#pwNew2','abc123');await q.click('#stuPw button[type=submit]');await q.waitForTimeout(150);await q.evaluate(()=>document.querySelector('#stuPw').requestSubmit());await q.waitForSelector('#stuPw',{state:'detached'});await q.waitForTimeout(300);ok(n===1&&await q.locator('.stu-notice').count()===0,'첫 비밀번호 저장을 두 번 눌러도 한 번만: '+n);await c4.close()}
  // 답안은 서버에 들어갔는데 답을 못 받은 사이 선생님이 응시를 닫음: '저장되지 않았다'고 잘못 알리지 않는다
  {const c3=await br.newContext({viewport:{width:390,height:800}});await c3.route(/fonts\.g/,r=>r.abort());const q=await c3.newPage();const sid=sql("select s.sid from students s join classes c on c.id=s.class_id where c.name='가상2반' order by s.sid desc limit 1");
  sql(`update students set code_hash=extensions.crypt('abcd12',extensions.gen_salt('bf',4)),must_change_pw=false where sid='${sid}'`);const st=o=>sql(`insert into test_class(test_id,class_id,is_open,released) select t.id,c.id,${o},false from tests t,classes c where t.title ~ '국어 5차시' and c.name='가상2반' on conflict(test_id,class_id) do update set is_open=${o},released=false`);st(true);
  await q.goto(U);await q.fill('#lgSid',sid);await q.fill('#lgCode','abcd12');await q.click('#stuLogin button[type=submit]');await q.locator('.focus-item',{hasText:'5차시'}).locator('[data-act=take]').click();for(const r of await q.locator('.omr-row').all())await r.locator('.bub').nth(1).click();
  let k=0;await q.route(/student_submit/,async r=>{if(k++===0){await r.fetch();await r.abort()}else await r.continue()});const go=async()=>{await q.click('[data-act=submit]');await q.waitForTimeout(200);const y=q.locator('[data-act=submit-yes]');if(await y.count())await y.first().click();await q.waitForTimeout(700)};
  await go();st(false);await go();const t3=(await q.locator('#app').innerText()).replace(/\s+/g,' ');ok(/선생님께 확인해 주세요/.test(t3)&&!/(저장|제출)되지 않았습니다/.test(t3),'제출 답을 못 받은 뒤 응시가 닫히면 저장되지 않았다고 단정하지 않음');
  // 그냥 닫힌 경우: 아직 안 낸 학생과 고치던 학생에게 다르게 알린다
  const shut=async had=>{sql(`delete from submissions where student_id=(select id from students where sid='${sid}')`);st(true);await q.evaluate(()=>localStorage.removeItem('gb-draft'));await q.reload();const take=()=>q.locator('.focus-item',{hasText:'5차시'}).locator('[data-act=take]').click();await take();const fill=async n=>{for(const r of await q.locator('.omr-row').all())await r.locator('.bub').nth(n).click()};await fill(1);if(had){await go();await take();await fill(2)}st(false);await go();return(await q.locator('.stu-notice').first().innerText()).replace(/\s+/g,' ')};
  const n1=await shut(false),n2=await shut(true);ok(/답안이 제출되지 않았습니다/.test(n1)&&!/먼저 낸/.test(n1),'안 낸 채 응시가 닫힘: 제출되지 않았다고 알림');ok(/먼저 낸 답안은 그대로/.test(n2),'고치다 응시가 닫힘: 먼저 낸 답안은 그대로라고 알림');await c3.close()}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));
  console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
