"use strict";
/* 모의 실행(교사 화면): 불러오기 실패, 정답 정정 뒤 반 평균, 제출 현황 표, 저장 안 한 편집. 먼저 start.sh로 새로 띄운다. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const U='http://127.0.0.1:8099/';let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sim=o=>fetch(U+'__sim',{method:'POST',body:JSON.stringify(o||{})});
const sql=q=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
(async()=>{
  const br=await chromium.launch();const c=await br.newContext({viewport:{width:1280,height:900},timezoneId:'Asia/Seoul'});await c.route(/fonts\.g/,r=>r.abort());
  const errs=[];const t=await c.newPage();t.on('pageerror',e=>errs.push(String(e)));
  const has=async(x,ms=5000)=>{try{await t.locator('body').getByText(x).first().waitFor({timeout:ms});return true}catch(e){return false}};
  sql(`insert into submissions(test_id,student_id,answers) select t.id,s.id,substr('3152413524',1,5)||lpad((s.sid::int%6)::text,5,'1') from tests t,students s join classes c on c.id=s.class_id where t.title like '%국어 1차시%' and c.name<>'소수반'`);
  await t.goto(U+'teacher.html');await t.fill('#lgEmail','t');await t.fill('#lgPw','x');await t.click('#loginForm button');await t.waitForSelector('.tabs-main');
  await sim({fail:'rest/v1/tests'});await t.reload();ok(await has(/자료를 불러오지 못했습니다/,25000),'자료를 못 읽으면 "시험이 없습니다" 대신 다시 불러오기');
  await sim();await t.click('[data-act=reload]');ok(await has('반 분석')&&await has(/1차시/),'다시 불러오기');
  // 제출 현황 표
  await t.click('[data-act=tab][data-v=manage]');await t.selectOption('#impTest',{index:0});
  ok(await t.locator('#subBox tbody tr').count()===30,'제출 현황 30줄부터');
  await t.locator('#subQ').pressSequentially('1020');ok(await t.locator('#subBox tbody tr').count()===9&&await t.inputValue('#subQ')==='1020','제출 현황 찾기(칸이 안 사라짐)');
  await t.fill('#subQ','');await t.click('[data-act=sub-more]');ok(await t.locator('#subBox tbody tr').count()===60,'더 보기');
  // 결과 공개 뒤 정답 정정
  await t.click('[data-act=tab][data-v=class]');await t.locator('[data-act=sel-test]').first().click();await t.click('[data-act=cf][data-v="가상1반"]');await t.click('[data-act=fr-release]');await t.locator('dialog[open] button.primary, dialog[open] button.red').first().click();await has('결과 공개했습니다',2000);await t.waitForTimeout(500);
  const avg=()=>+sql(`select stats->>'avgPct' from test_class x join classes c on c.id=x.class_id where c.name='가상1반' and released`);const a0=avg();
  await t.click('[data-act=tab][data-v=manage]');await t.locator('[data-act=edit]').first().click();
  await t.fill('#bulk-c','③①⑤②④1111');await t.click('[data-act=bulk]');ok(await has(/읽은 정답 9개, 문항 10개/),'정답 개수가 모자라면 알려 줌(동그라미 숫자도 읽음)');
  await t.click('[data-act=edit-cancel]');ok(await has('저장하지 않고 나가기'),'고친 채 취소하면 먼저 물음');await t.keyboard.press('Escape');
  await t.fill('#bulk-c','3152411111');await t.click('[data-act=bulk]');await t.click('[data-act=edit-save]');await has(/반 평균도 다시 계산/);await t.waitForTimeout(400);
  const a1=avg();ok(a1>a0+.1,`정답을 고치면 공개한 반 평균도 갱신 (${a0.toFixed(2)} → ${a1.toFixed(2)})`);
  await t.click('[data-act=new-test]');ok(await t.inputValue('#edDate')===new Date(Date.now()+9*3600e3).toISOString().slice(0,10),'새 시험 날짜가 한국 날짜');
  for(const v of ['live','student','trend','classes','data','class','manage']){await t.click(`[data-act=tab][data-v=${v}]`);await t.waitForTimeout(80)}
  // 잠김 표시가 새로고침 없이 나타나고 사라짐
  await t.click('[data-act=tab][data-v=classes]');await t.click('[data-act=mg-cls][data-v="가상1반"]');
  const lk=()=>t.locator('.mg-table .badge.bad').count();const n0=await lk();
  sql(`update students set locked_until=now()+interval '10 minutes' where sid='10105'`);await t.evaluate(()=>mgRefresh());await t.waitForTimeout(200);ok(n0===0&&await lk()===1,'잠긴 학생이 새로고침 없이 나타남');
  await t.locator('#stuQ').pressSequentially('101');sql(`update students set locked_until=null where sid='10105'`);await t.evaluate(()=>mgRefresh());await t.waitForTimeout(200);ok(await t.inputValue('#stuQ')==='101','찾는 글이 사라지지 않음');
  await t.fill('#stuQ','');await t.locator('#stuQ').blur();await t.waitForTimeout(900);ok(await lk()===0,'잠금이 풀리면 표시도 사라짐');
  await t.setViewportSize({width:390,height:844});
  sql(`update students set locked_until=now()+interval '10 minutes' where sid='10105'`);await t.evaluate(()=>mgRefresh());await t.waitForTimeout(300);
  ok((await t.locator('.mg-table tr:has(.badge.bad) td.nm').boundingBox())?.width>40,'휴대폰: 잠긴 학생도 이름이 보임');
  const row=t.locator('.mg-table tbody tr').nth(1);ok(!await row.locator('[data-act=mg-reset]').isVisible(),'휴대폰: 학생 단추는 접혀 있음');
  await row.locator('[data-act=mg-row]').click();ok(await row.locator('[data-act=mg-reset]').isVisible(),'휴대폰: 관리를 누르면 펼쳐짐');
  console.log('  반 관리 길이(휴대폰):',await t.evaluate(()=>document.documentElement.scrollHeight));
  await t.click('[data-act=tab][data-v=live]');await t.waitForTimeout(300);await t.locator('[data-act=lv-test]').first().click().catch(()=>{});await t.waitForTimeout(500);
  if(await t.locator('.lv-list').count()){const o0=await t.locator('.lv-list').evaluate(x=>x.open);await t.locator('.lv-list>summary').click();await t.waitForTimeout(100);await t.evaluate(()=>render());ok(await t.locator('.lv-list').evaluate(x=>x.open)!==o0,'명단을 접고 편 상태가 유지됨')}else ok(false,'실시간 명단이 있어야 함');
  await t.click('[data-act=tab][data-v=manage]');await t.click('[data-act=edit-cancel]').catch(()=>{});await t.waitForTimeout(200);
  console.log('  시험 관리 길이(휴대폰):',await t.evaluate(()=>document.documentElement.scrollHeight),'가로 넘침:',await t.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
