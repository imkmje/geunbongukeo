"use strict";
/* 모의 실행(결과를 공개하는 순간 늦게 온 옛 답): 먼저 start.sh로 새로 띄운다. 자료는 모두 지어낸 것. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',s]).toString().trim();
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
  const b=await chromium.launch();const errs=[];const T=q('select id from tests order by title').split('\n')[0];
  q(`insert into submissions(test_id,student_id,answers) select '${T}',id,'3152411111' from students where sid between '10101' and '10120';insert into test_class(test_id,class_id,is_open) select '${T}',id,true from classes`);
  const x=await b.newContext({viewport:{width:1280,height:900}});await x.route(/fonts\./,r=>r.abort());const p=await x.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(String(e)));
  await p.goto('http://127.0.0.1:8099/teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');await p.waitForTimeout(400);
  await p.evaluate(T=>{S.tab='class';S.cf='가상1반';S.selTest=T;render()},T);await p.waitForTimeout(400);
  // 자동 읽기가 실패하면 알리고 숫자는 그대로 둔다
  const F=r=>r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({code:'57014',message:'x'})});await p.route(/rest\/v1\/retries/,F);await p.evaluate(()=>frAutoRefresh());
  ok(/읽지 못했습니다/.test(await p.locator('#frAuto').innerText())&&await p.evaluate(T=>recordsFor(T,'가상1반',true).length,T)===20,'자동 읽기가 실패하면 알리고 인원은 그대로');await p.unroute(/rest\/v1\/retries/,F);
  // 자동 읽기의 답을 붙잡아 둔 채 14명이 더 내고, 결과를 공개하는 도중에 그 옛 답이 온다
  let go,held=0;const gate=new Promise(r=>go=r);await p.route(/rest\/v1\/submissions\?.*test_id=eq/,async r=>{if(held++)return r.continue();const a=await r.fetch();await gate;await r.fulfill({response:a})});
  await p.evaluate(()=>{frAutoRefresh()});await p.waitForTimeout(400);
  q(`insert into submissions(test_id,student_id,answers) select '${T}',id,'3152413524' from students where sid between '10121' and '10134'`);
  await p.route(/rest\/v1\/feedback/,async r=>{const a=await r.fetch();await p.waitForTimeout(700);await r.fulfill({response:a})});
  const rel=p.evaluate(T=>releaseClasses(T,['가상1반']).then(()=>recordsFor(T,'가상1반',true).length),T);await p.waitForTimeout(500);go();const n=await rel;
  const st=JSON.parse(q(`select c.stats from test_class c join classes k on k.id=c.class_id where k.name='가상1반' and c.test_id='${T}'`));
  ok(held>0&&n===34&&st.n===34,`결과 공개 도중 늦게 온 옛 답이 반 평균에 섞이지 않음 (화면 ${n}명, 저장 ${st.n}명)`);
  // 비밀번호 초기화 뒤의 전체 읽기가 늦게 끝나는 사이 결과를 공개한다(소수반)
  q(`insert into submissions(test_id,student_id,answers) select '${T}',id,'3152411111' from students where sid in ('10301','10302')`);await p.evaluate(()=>freshLoad());
  let go2,held2=0;const gate2=new Promise(r=>go2=r);await p.route(/rest\/v1\/submissions/,async r=>{if(held2++)return r.fallback();const a=await r.fetch();await gate2;await r.fulfill({response:a})});
  await p.evaluate(()=>{resetPw(S.idx.studentBySid['10301'].id)});await p.waitForTimeout(400);q(`insert into submissions(test_id,student_id,answers) select '${T}',id,'3152413524' from students where sid in ('10303','10304')`);
  const rel2=p.evaluate(T=>api(()=>releaseClasses(T,['소수반']),'공개'),T);await p.waitForTimeout(500);go2();await rel2;await p.waitForTimeout(1200);
  const n2=q(`select c.stats->>'n' from test_class c join classes k on k.id=c.class_id where k.name='소수반' and c.test_id='${T}'`),v2=await p.evaluate(T=>[recordsFor(T,'소수반',true).length,isRel(D().tests[T],'소수반')],T);
  ok(held2>0&&n2==='4'&&v2[0]===4&&v2[1],`겹친 전체 읽기 가운데 늦게 온 옛것을 버림 (저장 ${n2}명, 화면 ${v2[0]}명, 공개 표시 ${v2[1]})`);
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
