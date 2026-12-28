#!/usr/bin/env node
/* 모의 실행(한글 치기): 찾기·한마디·종이 답안·시험 이름 칸에 한글을 조합하는 중에 화면이 다시 그려져도 글자가 겹치거나 빠지지 않는지. 먼저 start.sh로 새로 띄운다. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');
const q=s=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-At','-c',s]).toString().trim();
let n=0,bad=0;const ok=(c,m)=>{c?n++:bad++;console.log((c?'  ok  ':'FAIL  ')+m)};
(async()=>{const b=await chromium.launch(),errs=[];const Ts=q("select id from tests order by title").split('\n');
q(`insert into submissions(test_id,student_id,answers) select '${Ts[0]}',id,'3152111111' from students;insert into test_class(test_id,class_id,is_open,closed_once,released) select '${Ts[0]}',id,false,true,true from classes`);
const x=await b.newContext({viewport:{width:1280,height:900}});await x.route(/fonts\./,r=>r.abort());const p=await x.newPage();p.setDefaultTimeout(5000);p.on('pageerror',e=>errs.push(String(e)));const c=await x.newCDPSession(p);
await p.goto('http://127.0.0.1:8099/teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main');
const comp=t=>c.send('Input.imeSetComposition',{text:t,selectionStart:t.length,selectionEnd:t.length}),fix=t=>c.send('Input.insertText',{text:t}),draw=()=>p.evaluate(()=>render());
// '모의'를 두벌식으로 치는 순서. mid: 첫 글자를 조합하는 중에 일어나는 일
const type=async(sel,mid)=>{const l=p.locator(sel).first();await l.fill('');await l.focus();for(const s of ['ㅁ','모'])await comp(s);if(mid)await mid();await comp('몽');await fix('모');for(const s of ['ㅇ','으','의'])await comp(s);await fix('의');await p.waitForTimeout(150);return await p.locator(sel).first().inputValue()==='모의'&&await p.evaluate(s=>document.activeElement.matches(s),sel)};
const go=code=>p.evaluate(([code,A,B])=>{S.edit=null;S.cf='';eval(code);render()},[code,Ts[0],Ts[1]]);
await go("S.tab='class';S.selTest=A");
ok(await type('#frTq'),'반 분석 학번·이름 찾기: 한글이 그대로 적힘');
await p.locator('#frTq').fill('1010');await p.waitForTimeout(150);const card=()=>p.evaluate(()=>document.querySelector('#frTq').closest('.card').innerHTML.replace(/ value="[^"]*"/g,'')),a=await card(),rows=await p.locator('.fb-tbl tbody tr').count();await draw();
ok(rows===9&&a===await card(),'찾는 동안 바꾼 표가 새로 그린 표와 같음');
await p.locator('#frTq').fill('');await p.waitForTimeout(150);ok(await p.locator('[data-act=fr-tmore]').count()===1,"찾기를 지우면 '더 보기'까지 돌아옴");
await go("S.tab='student'");ok(await type('.fb-text',draw),'한마디를 치는 중에 저장이 끝나도 글자가 겹치지 않음');
await go("S.tab='manage';S.importTest=A");ok(await type('#impText',draw),'종이 답안을 치는 중에 다시 그려도 그대로');
await go("S.tab='classes';MG().cls='가상1반'");ok(await type('#stuQ',draw),'반 관리 찾기도 그대로');
await go("S.tab='class';S.cf='';FR.tf.q='';FR.tf.cls=''");await p.locator('#frTq').fill('99999');await p.waitForTimeout(150);ok(/찾는 학생이 없습니다/.test(await p.locator('.fr-tf + .note').innerText())&&/명 중 0명 찾음/.test(await p.locator('.fr-tf').innerText()),'없는 학생을 찾으면 빈 표 대신 알림');
await p.locator('[data-act=cf][data-v="가상1반"]').first().click();await p.waitForTimeout(250);ok(await p.evaluate(()=>FR.tf.q===''&&document.querySelectorAll('.fb-tbl tbody tr').length>1),'반을 바꾸면 앞 반에서 찾던 말이 지워지고 표가 비지 않음');
await go("S.tab='manage';S.cf='가상1반';S.importText=''");await p.locator('[data-act=open-ask]').first().click();await p.waitForTimeout(150);const asked=await p.locator('[data-act=open]').count();await p.locator('[data-act=cf][data-v="가상2반"]').first().click();await p.waitForTimeout(150);
ok(asked===1&&await p.evaluate(()=>S.confirm===null&&stageOk()),'응시 열기를 묻는 중에 반을 바꾸면 물음이 끝나고 저절로 새로 읽기도 이어짐');await p.locator('[data-act=cf][data-v="가상1반"]').first().click();
await go("S.tab='classes';MG().cls='가상1반'");
await go("S.tab='manage';startEdit(B)");ok(await type('#edTitle',draw),'시험 이름도 그대로');
await go("S.tab='manage';S.importTest=A;S.importText=''");await p.locator('#impText').focus();await comp('모');await p.evaluate(()=>{document.querySelector('#subBox').textContent='옛것';render()});
const held=await p.locator('#subBox').textContent()==='옛것';await fix('모');await p.waitForTimeout(150);ok(held&&await p.locator('#subBox table').count()===1,'미룬 그리기는 글자가 끝나면 바로 함');
q(`update test_class set is_open=true,released=false,stats=null where test_id='${Ts[0]}'`);await p.setViewportSize({width:390,height:740});await p.evaluate(async t=>{await freshLoad();S.tab='live';S.cf='';render();S.lv.tid=t;render()},Ts[0]);
ok(await p.evaluate(()=>{const L=[...document.querySelectorAll('.lv-one')];return L.length===3&&L.every(e=>{const r=[...e.children].map(c=>c.getBoundingClientRect());return r[0].bottom>r[1].top&&r[1].bottom>r[0].top})}),'휴대폰 실시간 현황: 반 이름과 그 반의 응시 닫기 단추가 한 줄에 붙어 있음');
ok(await p.evaluate(()=>{const e=document.createElement('p');e.dataset.tip='본인 60% (6/10)';e.textContent='칸';document.querySelector('#app').append(e);const T=document.querySelector('#tip'),go=(t,k)=>e.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerType:k,clientX:50,clientY:300}));T.hidden=true;go('pointerup','touch');const a=!T.hidden&&T.textContent;T.hidden=true;go('pointerdown','touch');go('pointercancel','touch');const b=T.hidden;go('pointerup','mouse');const c=T.hidden;e.remove();return a==='본인 60% (6/10)'&&b&&c}),'손가락으로 칸을 누르면 도움말이 뜨고, 화면을 밀 때는 뜨지 않음');
ok(await p.evaluate(()=>tipMs('1차시')===2000&&tipMs('가'.repeat(85))>=8000&&tipMs('가'.repeat(900))===12000),'손가락 기기의 도움말은 글이 길수록 오래 보임');
// 적어 두고 아직 누르지 않은 글은 저절로 다시 그려도 남는다(다른 학생이 비밀번호를 바꿔 명단이 새로 그려질 때)
await go("S.tab='classes';MG().cls='가상1반';MG().panel='add'");await p.fill('#mgAddSid','10140');await p.fill('#mgAddName','나중이');await p.evaluate(()=>document.activeElement.blur());q("update students set must_change_pw=not must_change_pw where sid='10102'");
await p.evaluate(()=>{window._ad=document.getElementById('mgAddSid');return mgRefresh()});await p.waitForTimeout(150);ok(await p.evaluate(()=>{const e=document.getElementById('mgAddSid');return e!==window._ad&&e.value==='10140'&&document.getElementById('mgAddName').value==='나중이'}),'적어 두고 아직 안 누른 학번·이름은 명단이 저절로 새로 그려져도 남음');await p.evaluate(()=>{MG().panel=null;render()});
// 고르기 칸: 펼친 동안에는 다시 그리지 않고(목록이 닫히지 않게), 고르지 않고 닫으면 다시 그린다
await go("S.tab='class';S.selTest=A");await p.click('#frTcls');await p.evaluate(()=>{window._k=document.getElementById('frTcls');dirty=true;fieldAt=0});await p.waitForTimeout(2300);const k1=await p.evaluate(()=>window._k.isConnected);await p.keyboard.press('Escape');await p.evaluate(()=>{fieldAt=0});await p.waitForTimeout(2300);ok(k1&&await p.evaluate(()=>!window._k.isConnected&&document.activeElement.id==='frTcls'),'고르기 칸을 펼친 동안은 기다리고, 닫으면 새로 그림');
// 다른 단추를 눌러도 옆 칸에 적어 둔 글은 남고, 그 단추가 쓴 칸은 비워진다
await go("S.tab='manage';S.cf='가상1반'");await p.locator('[data-act=edit]').first().click();await p.waitForTimeout(200);const ev=()=>p.evaluate(()=>['bulk-c','rgFrom','rgArea','rgType'].map(i=>document.getElementById(i).value).join());
await p.fill('#bulk-c','12345');await p.fill('#rgFrom','4');await p.selectOption('#rgArea',{index:3});await p.fill('#rgType','추론');const e0=await ev();await p.locator('[data-act=pts]').first().click();await p.waitForTimeout(150);const e1=await ev();await p.locator('[data-act=range]').click();await p.waitForTimeout(150);const e2=await ev();await p.locator('[data-act=bulk]').click();await p.waitForTimeout(150);const e3=await ev();
ok(e0===e1&&e2==='12345,1,화법,'&&e3===',1,화법,','시험 편집: 배점을 바꿔도 적어 둔 정답·범위가 남고, 쓴 칸은 비워짐 '+[e0,e1,e2,e3].join(' | '));await p.evaluate(()=>{S.edit=null;render()});
// 저절로 새로 읽기: 찾기 칸에 커서만 두면 새 숫자로 바뀌고 커서·적은 글은 그대로, 한마디를 쓰는 중이면 기다리며 새 답이 있다고 적는다
{const go2=c=>p.evaluate(([c,A])=>{S.edit=null;S.cf='';eval(c);render()},[c,Ts[0]]),plus=()=>q(`update submissions set submitted_at=submitted_at+interval '1 second',answers=case when answers like '3%' then '1152111111' else '3152111111' end where test_id='${Ts[0]}' and student_id=(select id from students where sid='10101')`);
const sc=()=>p.evaluate(()=>[...document.querySelectorAll('.fb-tbl tbody tr')].find(r=>/^10101/.test(r.innerText))?.cells[1].innerText);
await go2("S.tab='class';S.selTest=A;FR.tf.q=''");await p.evaluate(()=>frAutoRefresh());await p.waitForTimeout(300);await p.locator('#frTq').fill('1010');const s0=await sc();plus();await p.evaluate(()=>frAutoRefresh());await p.waitForTimeout(200);const mid=await sc(),note=await p.locator('#frAuto').innerText();
await p.evaluate(()=>{fieldAt=0});await p.waitForTimeout(2300);const s1=await sc();ok(s0===mid&&/새로 들어온 답이 있습니다/.test(note)&&s1!==s0&&await p.evaluate(()=>document.activeElement.id==='frTq'&&document.activeElement.value==='1010'&&document.activeElement.selectionStart===4),'찾기 칸에 커서를 둔 채 있어도 새 숫자로 바뀌고 커서는 그대로 '+[s0,mid,s1].join('|'));
await p.locator('[data-act=fr-open]').first().click();await p.waitForTimeout(200);await p.locator('.fb-text').first().focus();const k0=await sc();plus();await p.evaluate(()=>{fieldAt=0;return frAutoRefresh()});await p.waitForTimeout(2300);ok(await sc()===k0&&/새로 들어온 답이 있습니다/.test(await p.locator('#frAuto').innerText()),'한마디를 쓰는 중에는 기다리고, 새 답이 있다고 적음');}
ok(!errs.length,'화면 오류 없음 '+errs.join(' / '));
await b.close();console.log(`\n${n} ok, ${bad} fail`);process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
