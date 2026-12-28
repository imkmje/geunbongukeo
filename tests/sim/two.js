"use strict";
/* 모의 실행(두 기기): 같은 교사가 두 화면을 열어 둔 채 시험을 고치거나, 오래 열어 둔 화면에서 종이 답안을 넣거나 시험을 지울 때. 먼저 start.sh로 새로 띄운다. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const U='http://127.0.0.1:8099/';let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sql=q=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
(async()=>{
  const br=await chromium.launch();const errs=[];
  const open=async()=>{const c=await br.newContext({viewport:{width:1280,height:900}});await c.route(/fonts\.g/,r=>r.abort());const p=await c.newPage();p.on('pageerror',e=>errs.push(String(e)));
    await p.goto(U+'teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');await p.click('[data-act=tab][data-v=manage]');return p};
  const has=(p,x,ms=3000)=>p.locator('body').getByText(x).first().waitFor({timeout:ms}).then(()=>true,()=>false);
  const T1=`(select id from tests where title like '%국어 1차시%')`,key=()=>sql(`select answers from test_keys where test_id=${T1}`);
  const [a,b]=await Promise.all([open(),open()]);
  const save=async(p,k)=>{await p.fill('#bulk-c',k);await p.click('[data-act=bulk]');await p.click('[data-act=edit-save]')};
  // 가: 둘 다 편집을 열어 둠 → 먼저 저장한 정답을 나중 저장이 말없이 덮지 않는다
  for(const p of [a,b]){await p.locator('[data-act=edit]').first().click();await p.waitForSelector('#bulk-c')}
  await save(a,'1111111111');await has(a,/저장했습니다/);await save(b,'2222222222');
  ok(await has(b,'다른 화면에서 먼저 고친 시험')&&key()==='1111111111','두 화면에서 고치면 덮어쓰기 전에 물음');
  await b.locator('dialog[open] button[value=no]').click().catch(()=>{});await b.waitForTimeout(200);ok(await b.locator('#bulk-c').count()===1&&key()==='1111111111','취소하면 고치던 내용이 그대로 남음');
  await b.click('[data-act=edit-save]');await b.locator('#gbDlgOk').click({timeout:3000}).catch(()=>{});await has(b,/저장했습니다/);ok(key()==='2222222222','그래도 저장하기');
  // 나: 편집을 새로 열면 다른 화면에서 고친 최신 정답이 보인다
  await a.locator('[data-act=edit]').first().click();await a.waitForSelector('#bulk-c');ok(await a.evaluate(()=>S.edit.key.join(''))==='2222222222','편집을 열면 최신 정답');await a.click('[data-act=edit-cancel]');await a.waitForTimeout(200);
  // 다: 오래 열어 둔 화면에서 종이 답안 → 그사이 공개된 반인지 최신 상태로 묻는다
  await a.selectOption('#impTest',{index:0});
  sql(`insert into submissions(test_id,student_id,answers) select ${T1},id,'3152413524' from students where sid like '101%' and sid<'10130'`);
  sql(`insert into test_class(test_id,class_id,released,stats) select ${T1},id,true,'{"n":29}' from classes where name='가상1반' on conflict(test_id,class_id) do update set released=true,is_open=false,stats='{"n":29}'`);
  await a.fill('#impText','10130 3152413524');await a.click('[data-act=imp-parse]');await a.waitForSelector('.imp-pv');await a.locator('[data-act=imp-save]').click();
  ok(await has(a,'결과를 공개한 반의 답안'),'종이 답안: 그사이 공개된 반이면 물음');await a.locator('#gbDlgOk').click({timeout:3000}).catch(()=>{});await a.waitForTimeout(700);
  ok(sql(`select stats->>'n' from test_class where released limit 1`)==='30','종이 답안: 반 평균도 갱신');
  // 라: 같은 학생의 한마디를 두 화면에서
  for(const p of [a,b]){await p.click('[data-act=reload]');await p.waitForTimeout(400);await p.click('[data-act=tab][data-v=student]');await p.waitForSelector('.fb-text');await p.evaluate(()=>{S.cf='';S.selTest=testList()[0].id;S.selStudent=recordsFor(S.selTest,'')[0].name;render()})}
  const box=p=>p.locator('.fb-text').first(),body=()=>sql('select body from feedback where test_id is not null');
  await box(a).fill('먼저 적은 글');await a.locator('[data-act=fb-save]').first().click();await a.waitForTimeout(400);await box(b).fill('나중 글');await b.locator('[data-act=fb-save]').first().click();
  ok(await has(b,'다른 화면에서 먼저 적은 한마디')&&body()==='먼저 적은 글','한마디: 덮어쓰기 전에 물음');
  await b.locator('dialog[open] button[value=no]').click().catch(()=>{});await b.waitForTimeout(300);ok(await box(b).inputValue()==='나중 글'&&body()==='먼저 적은 글','한마디: 취소하면 둘 다 남음');
  await b.locator('[data-act=fb-save]').first().click();await b.waitForTimeout(500);ok(body()==='나중 글','한마디: 알고 다시 누르면 저장');
  await box(b).fill('고친 글');await b.locator('[data-act=fb-save]').first().click();await b.waitForTimeout(500);ok(body()==='고친 글'&&!await b.locator('dialog[open]').count(),'한마디: 혼자 고칠 때는 묻지 않음');
  // 마: 한 화면에서 결과 공개를 취소했는데, 예전 상태의 다른 화면에서 '정답·해설 공개'를 누를 때
  {const V=sql(`select ${T1}`)+'|가상1반',put=x=>sql(`update test_class set is_open=false,closed_once=true,released=${x} where class_id=(select id from classes where name='가상1반') and test_id=${T1}`);
    put(true);await b.click('[data-act=reload]');await b.waitForTimeout(500);await b.click('[data-act=tab][data-v=class]');await b.evaluate(t=>{S.cf='가상1반';S.selTest=t;render()},V.split('|')[0]);await b.waitForSelector(`[data-act=fr-key][data-v="${V}"]`);put(false);await b.locator(`[data-act=fr-key][data-v="${V}"]`).first().click();
    ok(await has(b,/다른 화면에서 먼저 바꿔.*공개하지 않은 상태/)&&!await b.locator('#gbDlg[open]').count()&&sql('select count(*) from test_class where key_released')==='0','공개 단계: 다른 화면에서 취소했으면 공개했다고 하지 않고 지금 상태를 알림')}
  // 바: 누르는 사이 다른 화면이 먼저 바꿔 서버에서는 아무것도 안 바뀌었을 때, 됐다고 하지 않는지
  {const NO=/바꾸지 못했습니다\. 다른 화면에서/,t=sql(`select ${T1}`),V=t+'|가상1반',cl=n=>`(select id from classes where name='${n}')`,go=async cf=>{await b.click('[data-act=reload]');await b.waitForTimeout(600);await b.evaluate(([c,x])=>{S.cf=c;S.selTest=x;render()},[cf,t])};
    sql(`delete from test_class where test_id=${T1}`);for(const c of ['가상1반','가상2반'])sql(`insert into test_class(test_id,class_id,closed_once,released) values('${t}',${cl(c)},true,true)`);
    await b.click('[data-act=tab][data-v=class]');await go('가상1반');await b.locator(`[data-act=fr-key][data-v="${V}"]`).first().click();await b.waitForSelector('#gbDlg[open]');sql(`update test_class set released=false where class_id=${cl('가상1반')}`);await b.click('#gbDlgOk');ok(await has(b,NO)&&sql('select count(*) from test_class where key_released')==='0','정답 공개: 묻는 동안 다른 화면에서 취소했으면 됐다고 하지 않음');
    sql('update test_class set released=true');await b.click('[data-act=tab][data-v=manage]');await go('');await b.locator(`[data-act=mt-exp][data-v="${t}"]`).click();await b.locator(`[data-act=bulk-ask][data-v="${t}|key"]`).click();await b.waitForSelector('[data-act=bulk-go]');for(const c of ['가상1반','가상2반'])await b.locator('.bulk-box label,.confirm label,label').filter({hasText:c}).locator('input[type=checkbox]:not(:checked)').first().check({timeout:2500}).catch(()=>{});
    sql(`update test_class set released=false where class_id=${cl('가상1반')}`);await b.locator('[data-act=bulk-go]').click({timeout:3000}).catch(()=>{});await b.waitForTimeout(500);if(await b.locator('#gbDlg[open]').count())await b.click('#gbDlgOk');ok(await has(b,NO)&&sql('select count(*) from test_class where key_released')==='1','여러 반 정답 공개: 한 반이라도 안 됐으면 됐다고 하지 않음');
    await b.evaluate(()=>{S.bulk=null;render()});await b.click('[data-act=tab][data-v=classes]');await b.locator('[data-act=mg-cls][data-v="소수반"]').click();await b.locator('[data-act=mg-panel][data-v=rename]').click();await b.fill('#mgRename','새이름');sql(`delete from classes where name='소수반'`);await b.locator('#mgRenameForm button[type=submit]').click();ok(await has(b,NO),'반 이름: 그사이 반이 지워졌으면 바꿨다고 하지 않음')}
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
