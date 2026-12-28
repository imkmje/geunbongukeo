"use strict";
/* 모의 실행(파일로 시험 만들기): 저장이 중간에 실패한 뒤 다시 저장, 옛 한글 방식(CP949)으로 저장된 파일. 먼저 start.sh로 새로 띄운다. 파일 내용은 지어낸 것. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const U='http://127.0.0.1:8099/';let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sim=o=>fetch(U+'__sim',{method:'POST',body:JSON.stringify(o||{})});
const sql=q=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
const stat='# 정답: 31524\n# 영역: 독서 1-3, 문학 4-5\n# 세트: 1-3 가상지문, 4-5 가상시\n';
const f=(n,t=stat)=>({name:`${n}차시_사이트등록_통계.txt`,mimeType:'text/plain',buffer:Buffer.isBuffer(t)?t:Buffer.from(t)});
(async()=>{
  const br=await chromium.launch();const errs=[];const c=await br.newContext({viewport:{width:1280,height:900}});await c.route(/fonts\.g/,r=>r.abort());const p=await c.newPage();p.on('pageerror',e=>errs.push(String(e)));
  await p.goto(U+'teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');await p.click('[data-act=tab][data-v=manage]');
  const n=k=>+sql(`select count(*) from tests where title like '근본국어 ${k}차시%'`);
  await p.click('[data-act=reg-open]');await p.setInputFiles('#rgFile',[f(21),f(22)]);await p.waitForSelector('[data-act=reg-save]');
  ok(/경고가 있는 차시: 21~22차시/.test(await p.locator('.rg-sum').innerText().catch(()=>'')),'경고가 있는 차시를 저장 단추 위에 알림');
  // 22차시의 정답 저장만 실패하게: 두 번째 test_keys 요청을 끊는다
  let k=0;await p.route(/rest\/v1\/test_keys/,r=>r.request().method()==='POST'&&++k===2?r.abort():r.continue());
  await p.click('[data-act=reg-save]');await p.getByText(/저장하지 못함/).first().waitFor({timeout:5000});ok(n(21)===1,'한 차시만 실패하면 나머지는 저장됨');
  await p.waitForTimeout(300);await p.locator('[data-act=reg-save]:not([disabled])').click({timeout:2000}).catch(()=>{});await p.waitForTimeout(900);
  ok(n(21)===1&&n(22)===1,`다시 저장해도 같은 시험이 두 개가 되지 않음 (21차시 ${n(21)}개, 22차시 ${n(22)}개)`);
  ok(sql(`select count(*) from tests t join test_keys x on x.test_id=t.id where t.title like '근본국어 22차시%' and x.answers='31524'`)==='1','실패했던 차시의 정답도 들어감');
  // 옛 한글 방식 파일
  const cp=execFileSync('iconv',['-f','UTF-8','-t','CP949'],{input:stat});
  await p.locator('[data-act=reg-close]').click({timeout:800}).catch(()=>{});await p.click('[data-act=reg-open]');await p.setInputFiles('#rgFile',[f(23,cp)]);await p.waitForSelector('.rg-table');
  const row=await p.locator('.rg-table tbody tr').innerText();ok(/31524/.test(row)&&!/정답: 줄이 없음/.test(row),'옛 한글 방식(ANSI)으로 저장한 파일도 읽음');
  // 낸 답안이 있는 시험을 정답 줄이 빠진 파일로 덮어쓰기: 먼저 묻고, 취소하면 그대로
  {const id=sql(`select id from tests where title like '근본국어 21차시%'`),k21=()=>sql(`select answers from test_keys where test_id='${id}'`);sql(`insert into submissions(test_id,student_id,answers) select '${id}',id,'31524' from students where sid='10101'`);
    await p.click('[data-act=reg-close]');await p.click('[data-act=reg-open]');await p.setInputFiles('#rgFile',[f(21,'# 영역: 독서 1-3, 문학 4-5\n')]);await p.selectOption('.rg-choice','over');await p.click('[data-act=reg-save]');await p.waitForSelector('#gbDlg[open]',{timeout:4000}).catch(()=>{});
    const d=await p.locator('#gbDlg').innerText().catch(()=>'');ok(/정답이 비게 됨/.test(d),'덮어쓰기: 답안이 있는 시험의 정답이 비게 되면 물음');await p.click('#gbDlg [value=no]').catch(()=>{});await p.waitForTimeout(400);
    ok(k21()==='31524'&&await p.locator('[data-act=reg-save]').isEnabled(),'덮어쓰기: 취소하면 정답이 그대로이고 다시 고를 수 있음')}
  // 응시 중인데 아직 낸 학생이 없는 시험을 문항 수가 다른 파일로 덮어쓰기: 먼저 묻는다
  {const id=sql(`select id from tests where title like '근본국어 21차시%'`),len=()=>sql(`select jsonb_array_length(items) from tests where id='${id}'`);sql(`delete from submissions where test_id='${id}'`);sql(`insert into test_class(test_id,class_id,is_open) select '${id}',id,true from classes where name='가상1반'`);
    await p.click('[data-act=reg-close]');await p.click('[data-act=reg-open]');await p.setInputFiles('#rgFile',[f(21,'# 정답: 3152\n# 영역: 독서 1-4\n')]);await p.selectOption('.rg-choice','over');await p.click('[data-act=reg-save]');await p.waitForSelector('#gbDlg[open]',{timeout:4000}).catch(()=>{});
    const d=await p.locator('#gbDlg').innerText().catch(()=>'');await p.click('#gbDlg [value=no]').catch(()=>{});await p.waitForTimeout(400);ok(/가상1반 응시 중/.test(d)&&/새로고침/.test(d)&&!/점수가 달라집니다/.test(d)&&len()==='5','덮어쓰기: 응시 중이면 낸 학생이 없어도 문항 수가 바뀔 때 묻고, 취소하면 그대로')}
  // 새 시험 만들기: 정답 저장만 실패한 뒤 다시 저장
  await p.click('[data-act=reg-close]');await p.click('[data-act=new-test]');await p.fill('#edTitle','가상 새 시험');k=1;await p.click('[data-act=edit-save]');await p.getByText(/저장하지 못했습니다/).first().waitFor({timeout:5000});
  await p.click('[data-act=edit-save]');await p.waitForTimeout(900);const m=sql(`select count(*) from tests where title='가상 새 시험'`);ok(m==='1',`새 시험도 두 개가 되지 않음 (${m}개)`);
  // 다른 기기에서 이미 결과를 공개한 시험에 응시 열기
  {const id=sql("select id from tests where title like '%4차시%' limit 1");sql(`insert into test_class(test_id,class_id,released) select '${id}',id,true from classes where name='가상1반' on conflict(test_id,class_id) do update set released=true`);
    await p.evaluate(i=>{S.edit=null;S.tab='manage';render();const b=document.createElement('button');b.dataset.act='open';b.dataset.v=i+'|가상1반';document.querySelector('#app').append(b);b.click()},id);await p.waitForTimeout(1200);
    ok(/이미 결과를 공개했습니다/.test(await p.locator('.toast').innerText()),'다른 기기에서 공개한 시험은 응시를 열지 않고 알림');
    sql(`update test_class set released=false where test_id='${id}'`);await p.evaluate(()=>stageSync());ok(await p.evaluate(i=>!isRel(D().tests[i],'가상1반'),id),'다른 기기에서 바꾼 공개 상태를 따라감')}
  // 응시 열기: 서버는 열었는데 응답만 끊긴 경우, 열렸다고 알리고 화면도 열린 상태로
  {const id=sql("select id from tests where title like '%3차시%' limit 1");await p.route(/rest\/v1\/test_class/,async r=>{if(r.request().method()==='GET')return r.continue();await r.fetch();await r.abort()});
    const r=await p.evaluate(async i=>{const f=async()=>chk(await sb.from('test_class').upsert({test_id:i,class_id:clsId('가상1반'),is_open:true},{onConflict:'test_id,class_id'}));const a=await api(f,'응시를 열었습니다',()=>isOpen(D().tests[i],'가상1반'));return [a,isOpen(D().tests[i],'가상1반'),document.querySelector('.toast').textContent]},id);
    await p.unroute(/rest\/v1\/test_class/);ok(r[0]&&r[1]&&r[2]==='응시를 열었습니다','응답이 끊겨도 실제로 열렸으면 열렸다고 알림 '+r);
    await p.route(/rest\/v1\/test_class/,r=>r.request().method()==='GET'?r.continue():r.abort());
    const q=await p.evaluate(async i=>[await api(async()=>chk(await sb.from('test_class').update({is_open:false}).eq('test_id',i)),'닫음',()=>!isOpen(D().tests[i],'가상1반')),document.querySelector('.toast').textContent],id);await p.unroute(/rest\/v1\/test_class/);
    ok(!q[0]&&/저장하지 못했습니다/.test(q[1]),'정말 저장되지 않았으면 못 했다고 알림')}
  // 개인정보 정리: 서버는 끝냈는데 응답만 끊긴 경우
  await p.evaluate(async()=>{await sb.rpc('teacher_set_class_hidden',{p_class:clsId('소수반'),p_hidden:true});await load();S.edit=null;S.tab='data';render()});
  await p.click('[data-act=dx-anon-cls]');ok(await p.locator('#dxTyped').isDisabled(),'기록을 받거나 건너뛰기를 고르기 전에는 정리할 수 없음');
  await p.check('#dxSkip');await p.fill('#dxTyped','소수반');await p.route(/teacher_anonymize_class/,async r=>{await r.fetch();await r.abort()});await p.click('#dxGo');await p.waitForTimeout(1200);
  const at=await p.locator('.toast').innerText(),left=sql("select count(*) from students where sid like '103%'");ok(/정리했습니다/.test(at)&&left==='0','응답이 끊겨도 실제로 정리됐으면 그렇게 알림');
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
