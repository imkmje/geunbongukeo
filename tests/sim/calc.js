"use strict";
/* 모의 실행(계산 검산): 무작위 답안을 넣고, 데이터베이스(SQL)로 따로 계산한 값과 화면·파일·학생 화면의 값이 같은지 견준다. 먼저 start.sh로 새로 띄운다. */
const {chromium}=require('playwright');const {execFileSync}=require('child_process');const fs=require('fs');
const U='http://127.0.0.1:8099/';let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const sql=q=>execFileSync('psql',['-h','127.0.0.1','-p','54329','-U','postgres','-Atc',q]).toString().trim();
const near=(a,b)=>Math.abs(a-b)<1e-9;const OUT=process.env.SHOTS;
(async()=>{
  sql(`select setseed(0.42)`);
  sql(`with r as (select setseed(0.42)) insert into submissions(test_id,student_id,answers) select t.id,s.id,(select string_agg(case when random()<.55 then substr('3152413524',g,1) else floor(random()*6)::int::text end,'' order by g) from generate_series(1,10) g where t.id is not null and s.id is not null) from r,tests t,students s join classes c on c.id=s.class_id where t.title ~ '국어 [1234]차시' and c.name<>'소수반' and (s.sid::int+length(t.title))%13<>0`);
  // 문항마다 한 줄: 배점·영역·유형·맞음
  sql(`create view chk as select t.id tid,t.title,s.sid,c.name cls,g i,coalesce((t.items->(g-1)->>'pts')::int,2) pts,t.items->(g-1)->>'area' area,t.items->(g-1)->>'type' typ,(substr(b.answers,g,1)=substr(k.answers,g,1)) hit from submissions b join tests t on t.id=b.test_id join test_keys k on k.test_id=t.id join students s on s.id=b.student_id join classes c on c.id=s.class_id cross join generate_series(1,10) g`);
  const row=q=>sql(`select coalesce(json_agg(x),'[]') from (${q}) x`);const J=q=>JSON.parse(row(q));
  const br=await chromium.launch();const errs=[];const c=await br.newContext({viewport:{width:1280,height:900}});await c.route(/fonts\.g/,r=>r.abort());const p=await c.newPage();p.on('pageerror',e=>errs.push(String(e)));
  await p.goto(U+'teacher.html');await p.fill('#lgEmail','t');await p.fill('#lgPw','x');await p.click('#loginForm button');await p.waitForSelector('.tabs-main').catch(async e=>{console.log('멈춘 화면:',(await p.locator('body').innerText()).slice(0,300));throw e});
  const ui=await p.evaluate(()=>{const o={};for(const t of testList())for(const c of allClasses()){const rs=recordsFor(t.id,c,true);if(!rs.length)continue;const a=analyze(t,keyOf(t.id),rs);o[t.id+c]={avg:a.avgPct,med:a.medPct,hi:a.hi,lo:a.lo,area:a.area,type:a.type,ir:a.items.map(x=>x.rate)}}return o});
  const per=`(select tid,cls,sid,sum(pts) filter(where hit) sc,sum(pts) mx from chk group by 1,2,3)`;
  let bad=[];
  for(const r of J(`select tid,cls,avg(coalesce(sc,0)::float8/mx) avg,percentile_cont(.5) within group(order by coalesce(sc,0)::float8/mx) med,max(coalesce(sc,0)) hi,min(coalesce(sc,0)) lo from ${per} z group by 1,2`)){const u=ui[r.tid+r.cls];for(const k of ['avg','med','hi','lo'])if(!u||!near(u[k],r[k]))bad.push([r.cls,k,u&&u[k],r[k]])}
  ok(Object.keys(ui).length===8&&!bad.length,'평균·중앙값·최고·최저 '+JSON.stringify(bad.slice(0,3)));
  bad=[];for(const [f,k] of [['area','area'],['typ','type']])for(const r of J(`select tid,cls,${f} f,avg(hit::int)::float8 v from chk group by 1,2,3`))if(!near(ui[r.tid+r.cls][k][r.f],r.v))bad.push(r);
  for(const r of J(`select tid,cls,i,avg(hit::int)::float8 v from chk group by 1,2,3`))if(!near(ui[r.tid+r.cls].ir[r.i-1],r.v))bad.push(r);
  ok(!bad.length,'영역별·유형별·문항별 정답률 '+JSON.stringify(bad.slice(0,2)));
  // 누적 추이 표: 학생×유형 차이(%p)
  await p.click('[data-act=tab][data-v=trend]');await p.click('[data-act=cf][data-v="가상1반"]');await p.waitForTimeout(300);
  const heat=await p.evaluate(()=>{const h=[...document.querySelectorAll('.heat th')].slice(1).map(x=>x.textContent);const o={};for(const tr of document.querySelectorAll('.heat tbody tr')){const td=[...tr.cells];h.forEach((t,i)=>o[td[0].textContent.slice(0,5)+t]=td[i+1].textContent)}return o});
  const exp=J(`select sid,typ,round(((avg(hit::int)-(select avg(hit::int) from chk y where y.cls='가상1반' and y.typ=x.typ))*100)::numeric,6)::float8 d from chk x where cls='가상1반' group by 1,2`);
  bad=exp.filter(r=>Math.abs(+heat[r.sid+r.typ]-r.d)>.5000001);ok(exp.length>30&&!bad.length,`누적 추이 학생×유형 ${exp.length}칸 `+JSON.stringify(bad.slice(0,2)));
  ok(await p.evaluate(()=>{const c=[...document.querySelectorAll('.heat tbody td[style]')],lo=c.filter(x=>+x.textContent<=-10);return lo.length>0&&c.every(x=>x.classList.contains('ht-lo')===(+x.textContent<=-10))}),'누적 추이: 흑백 인쇄용 낮은 칸 표시가 보이는 숫자와 맞음');
  // 옮겨 온 학생 한 명의 답안만 있는 회차: 반 평균으로 읽히지 않게 알린다. 고르게 낸 때는 알리지 않는다
  {const r=await p.evaluate(()=>{const keep=[S.tab,S.cf];S.tab='trend';S.cf='가상1반';render();const a=!!document.querySelector('#trFew');
    const id=testList().filter(t=>recordsFor(t.id).length).at(-1).id,first=ident(recordsFor(id)[0].name),cut=[];
    for(const d of [...Object.values(D().subs),...Object.values(D().manual)])if(d.answers?.[id]&&ident(d.name)!==first){cut.push([d,d.answers[id]]);delete d.answers[id]}
    render();const n=recordsFor(id).length,b=document.querySelector('#trFew')?.innerText||'';cut.forEach(([d,v])=>{d.answers[id]=v});[S.tab,S.cf]=keep;render();return {a,b,n}});
    ok(!r.a&&r.n===1&&/ 1명\./.test(r.b),'누적 추이: 답안이 아주 적은 회차를 알림 '+JSON.stringify(r))}
  // 정답이 빈 문항: '수업에서 다룰 문항'에 정답률 0%로 올리지 않고, 누적 추이에서도 알린다
  {const r=await p.evaluate(()=>{const keep=[S.tab,S.cf,S.selTest],t=testList().find(t=>recordsFor(t.id).length),K=D().keys[t.id],a0=K.a;const see=tab=>{S.tab=tab;S.cf='';S.selTest=t.id;render();return tab==='trend'?!!document.querySelector('#trBlank'):[...document.querySelectorAll('.focus-item')].some(x=>x.innerText.includes('정답률 0%')&&x.querySelector('.qno').textContent===String(t.items[3].no))};
    const t0=see('trend');K.a=a0.slice(0,3)+'0'+a0.slice(4);const out={t0,t1:see('trend'),f:see('class')};K.a=a0;[S.tab,S.cf,S.selTest]=keep;render();return out});ok(!r.t0&&r.t1&&!r.f,'정답이 빈 문항: 다룰 문항에서 빼고 누적 추이에서 알림 '+JSON.stringify(r))}
  // 파일: 누적 점수표
  await p.click('[data-act=tab][data-v=data]');await p.selectOption('#dxCCls','가상1반');const [dl]=await Promise.all([p.waitForEvent('download'),p.click('[data-act=dx-cum]')]);const csv=fs.readFileSync(await dl.path(),'utf8').replace(/^\uFEFF/,'').trim().split(/\r\n/).map(l=>l.split(','));
  if(process.env.SHOW)console.log(csv.slice(0,3),csv.at(-1));
  const cum=J(`select sid,count(*) n,avg(coalesce(sc,0)*100.0/mx)::float8 a from ${per} z where cls='가상1반' group by 1`);
  bad=cum.filter(r=>{const l=csv.find(x=>x.includes(r.sid));return !l||Math.abs(+l.at(-1)-r.a)>.51||+l.at(-2)!==r.n});ok(cum.length>=30&&!bad.length,'내보내기 누적 점수표의 응시 횟수·평균 '+JSON.stringify(bad.slice(0,2)));
  // 학생 화면: 공개한 뒤 내 점수·반 평균
  await p.evaluate(async()=>{for(const t of testList().filter(t=>/[1234]차시/.test(t.title)))await releaseClasses(t.id,['가상1반','가상2반'])});
  sql(`update test_class set key_released=true,is_open=false where released`);sql(`update students set code_hash=extensions.crypt('abcd12',extensions.gen_salt('bf',4)),must_change_pw=false where sid='10112'`);
  const s=await (await br.newContext({viewport:{width:390,height:844}})).newPage();await s.route(/fonts\.g/,r=>r.abort());await s.goto(U);await s.fill('#lgSid','10112');await s.fill('#lgCode','abcd12');await s.click('#stuLogin button[type=submit]');await s.click('[data-act=history]');await s.waitForSelector('.hist-tbl');
  const got=await s.evaluate(()=>[...document.querySelectorAll('.hist-tbl tbody tr')].map(r=>[r.cells[0].textContent,parseInt(r.cells[1].textContent),parseInt(r.cells[2].textContent)]));
  const want=J(`select t.title,round(coalesce(z.sc,0)*100.0/z.mx)::int me,(select round((avg(coalesce(y.sc,0)::float8/y.mx)*100)::numeric)::int from ${per} y where y.tid=z.tid and y.cls='가상1반') av from ${per} z join tests t on t.id=z.tid where z.sid='10112'`);
  bad=want.filter(w=>!got.some(g=>g[0]===w.title&&g[1]===w.me&&g[2]===w.av));ok(want.length>=3&&got.length===want.length&&!bad.length,'학생 누적 기록의 내 점수·반 평균 '+JSON.stringify([bad,bad.length?got:'']));
  if(OUT){await p.click('[data-act=reload]');await p.click('[data-act=tab][data-v=live]');await p.waitForTimeout(500);await p.locator('details.lv-more:not([open]) summary').click().catch(()=>{});await p.locator('[data-act=lv-test]').first().click();await p.waitForTimeout(500);await p.click('[data-act=lv-proj]');await p.click('[data-act=lv-sort][data-v=wrong]');
    for(const [w,h] of [[1024,768],[1280,720],[1920,1080]]){await p.setViewportSize({width:w,height:h});await p.waitForTimeout(200);console.log(w,await p.evaluate(()=>{const x=document.querySelector('.proj');return [x.scrollWidth-x.clientWidth,x.scrollHeight,x.clientHeight]}));await p.screenshot({path:`${OUT}/pj-${w}.png`})}}
  // 종이 답안만 넣은 반(응시를 연 적 없음)과, 앞서 간 반 뒤에 남은 반: '지금 할 일' 문구
  const now=await p.evaluate(()=>{const keep=[S.cf,S.selTest];const t=testList().find(x=>effClasses().some(c=>recordsFor(x.id,c).length));const cs=effClasses().filter(c=>recordsFor(t.id,c).length);const c=cs[0];const T=D().tests[t.id];
    const old=[T.openFor,T.closedFor,T.releasedFor];const say=(o,cl,r,cf)=>{T.openFor=o;T.closedFor=cl;T.releasedFor=r;S.cf=cf;const d=document.createElement('div');d.innerHTML=frNowLine({id:t.id,...T});return d.textContent};
    const blank=()=>{const f=keyOf;keyOf=id=>{const a=[...f(id)];if(id===t.id)a[3]='0';return a};try{return say([],[c],[],c)}finally{keyOf=f}};
    const out={blank:blank(),open:say([c],[],[],c),openAll:say([c],[],[],''),paper:say([],[],[],c),closed:say([],[c],[],c),n:recordsFor(t.id,c).length};[T.openFor,T.closedFor,T.releasedFor]=old;[S.cf,S.selTest]=keep;return out});
  ok(/4번 정답을 먼저 넣으세요/.test(now.blank)&&!/결과 공개를 누르/.test(now.blank),"'지금 할 일': 정답이 비었으면 막힌 단추를 누르라고 하지 않음 "+now.blank);
  ok(/실시간 현황 탭에서 응시를 닫으세요/.test(now.open)&&!/실시간 현황/.test(now.openAll),"'지금 할 일': 한 반만 볼 때 응시 닫는 곳을 알림");
  ok(now.paper.includes('응시를 열지 않고 답안 '+now.n+'개')&&!now.paper.includes('닫았습니다')&&now.closed.includes('응시를 닫았습니다'),"'지금 할 일': 종이 답안만 넣은 반 "+JSON.stringify(now));
  {const w=await p.evaluate(()=>{const L=testList();const f=t=>{const d=document.createElement('div');d.innerHTML=delWarn(t);return d.textContent};const a=L.find(t=>recordsFor(t.id,'',true).length);return {n:recordsFor(a.id,'',true).length,a:f(a),z:f({id:'none',items:[]})}});ok(w.a.includes(`낸 답안 ${w.n}개`)&&w.z.includes('낸 답안이 없는'),'시험 삭제 확인: 답안 수 '+JSON.stringify(w))}
  {const q=await p.evaluate(()=>[toastMs('저장했습니다'),toastMs('가'.repeat(80)),toastMs('가'.repeat(400))]);ok(q[0]===2600&&q[1]>7000&&q[2]===20000,'안내를 띄우는 시간이 글 길이를 따름 '+q)}
  {await p.evaluate(()=>toast('가'.repeat(80)));await p.locator('.toast').click();ok(!await p.locator('.toast').isVisible(),'안내를 누르면 바로 닫힘')}
  {const vp=p.viewportSize();await p.setViewportSize({width:360,height:800});await p.click('[data-act=tab][data-v=class]');await p.waitForTimeout(400);
    const q=await p.evaluate(()=>{const b=document.querySelector('[data-act=fr-open]');if(!b)return null;const w=b.closest('.tbl-wrap');w.scrollLeft=0;return {right:b.getBoundingClientRect().right,wrap:w.getBoundingClientRect().right}});
    ok(q&&q.right<=q.wrap+1,"휴대폰에서 한마디 '쓰기' 단추가 화면 안에 있음 "+JSON.stringify(q));await p.setViewportSize(vp)}
  {await p.click('[data-act=tab][data-v=class]');await p.waitForTimeout(400);const r=await p.evaluate(()=>{const d=[...document.querySelectorAll('details')];d.forEach(x=>x.open=true);scrollTo(0,300);schedule();return [d.length,[...document.querySelectorAll('details')].filter(x=>x.open).length,scrollY]});ok(r[0]>0&&r[0]===r[1]&&r[2]===300,'저절로 다시 그려도 펼친 것과 보던 위치가 그대로 '+r)}
  {const r=await p.evaluate(()=>{S.cf='';S.tab='manage';render();scrollTo(0,250);const a=scrollY;startEdit(testList()[0].id);render();const b=scrollY;S.edit=null;render();const c=scrollY;S.tab='class';render();return [a,b,c]});ok(r[0]>0&&r[1]===0&&r[2]===r[0],'편집은 맨 위부터, 나오면 보던 자리 '+r)}
  // 인쇄: '더 보기'로 접힌 학생도 모두 찍고, 끝나면 화면은 접힌 채로 돌아온다
  {const r=await p.evaluate(()=>{const keep=[S.tab,S.cf];const t=testList().map(t=>[recordsFor(t.id).length,t.id]).sort((a,b)=>b[0]-a[0])[0];S.tab='class';S.cf='';S.selTest=t[1];render();
      const cnt=()=>document.querySelectorAll('.fb-tbl tbody tr').length;const a=cnt();dispatchEvent(new Event('beforeprint'));const b=cnt();dispatchEvent(new Event('afterprint'));const c=cnt();[S.tab,S.cf]=keep;render();return {all:t[0],a,b,c}});
    ok(r.b===r.all&&r.c===r.a&&(r.all<=40||r.a===40),`인쇄에 학생이 모두 나옴 (${r.a} → ${r.b}/${r.all})`)}
  // 자동 피드백 초안: 통째로 놓친 지문의 문항에는 '아는 내용인데 놓쳤다'고 하지 않고, 학번은 넣지 않는다
  {const r=await p.evaluate(()=>{const t={title:'가상',items:[1,2,3,4,5,6].map(i=>({no:String(i),pts:2,area:'독서',type:i<4?'가':'나',set:i<6?'ㄱ':'ㄴ'}))};const cls={n:20,avgPct:.7,ir:[.8,.8,.8,.8,.8,.8],dist:[1,2,3,4,5,6].map(()=>[0,.8,.2,0,0,0]),area:{독서:.7},type:{가:.7,나:.7},nat:null};const f=a=>feedbackText('10101 홍길동',t,report(t,'111111',{a},cls),cls);return [f('222211'),f('111112'),f('000000')]});
    ok(/절반 이상 놓친/.test(r[0])&&!/아는 내용인데/.test(r[0]),'통째로 놓친 지문에 어긋난 진단 없음');ok(/아는 내용인데/.test(r[1])&&/^홍길동 학생/.test(r[1]),'쉬운 문항 하나만 놓치면 근거 확인을 권하고 학번은 뺌');ok(/비워 둔 문항: 전체/.test(r[2]),'모두 비우면 전체라고 씀')}
  // 한 지문에서 하나만 틀렸는데 그 답이 드문 답이면 '지문은 대체로 이해'라고 엇갈리게 말하지 않는다
  {const r=await p.evaluate(()=>{const t={title:'가상',items:[1,2,3,4].map(i=>({no:String(i),pts:2,area:'독서',type:'가',set:'ㄱ'}))};const f=d=>{const c={n:20,avgPct:.7,ir:[.6,.6,.6,.6],dist:[1,2,3,4].map(()=>[0,.6,.4,0,0,0]),area:{},type:{},nat:[{r:.6,d:[.6,d,.1,.1,.1]}]};return feedbackText('홍길동',t,report(t,'1111',{a:'2111'},c),c)};return [f(.03),f(.3)]});
    ok(/거의 고르지 않은/.test(r[0])&&!/대체로 이해/.test(r[0])&&/대체로 이해/.test(r[1]),'드문 답을 고른 문항에 엇갈린 진단 없음')}
  // '전체'로 볼 때는 견주는 말도 '전체'
  {const r=await p.evaluate(()=>{const keep=[S.tab,S.cf,S.selTest,S.selStudent];S.cf='';S.tab='student';S.selStudent='';const seen=[];for(const x of testList().slice(0,3)){S.selTest=x.id;const K=keyOf(x.id);const best=recordsFor(x.id,'',true).slice().sort((a,b)=>grade(D().tests[x.id],K,b).pct-grade(D().tests[x.id],K,a).pct)[0];if(!best)continue;S.selStudent=best.name;render();seen.push(document.querySelector('#fbText').value)}const n0=/정답이 비어 있는 문항이 있습니다/.test(document.body.innerText);[S.tab,S.cf,S.selTest,S.selStudent]=keep;render();return {seen,n0}});
    ok(r.seen.some(x=>/잘한 점/.test(x))&&r.seen.every(x=>!/\(반 \d/.test(x))&&!r.n0,"'전체'로 볼 때 잘한 점도 전체와 견줌")}
  // '드물게 고른 오답'·'고른 오답의 유형'도 '전체'로 볼 때는 반이라고 하지 않는다(전국 자료 없음, 꼬리표 있음)
  {const r=await p.evaluate(()=>{const keep=[S.tab,S.cf,S.selTest,S.selStudent];const x=testList().find(x=>recordsFor(x.id,'',true).length>=8);const t=D().tests[x.id],K=keyOf(x.id).join(''),R=recordsFor(x.id,'',true),k0=D().keys[x.id],r0=R[0];
    const o=['1','2','3','4','5'].find(c=>c!==K[0]);const V=[...Object.values(D().subs),...Object.values(D().manual)].filter(d=>d.answers?.[x.id]).map(d=>[d.name,d.answers[x.id]]),olds=V.map(q=>q[1].a);V.forEach(([n,q])=>{q.a=ident(n)===ident(r0.name)?o+K.slice(1):K});const nat0=k0.nat,tg0=k0.tags;k0.nat=null;k0.tags=t.items.map(()=>({1:'과장',2:'과장',3:'과장',4:'과장',5:'과장'}));
    const see=cf=>{S.cf=cf;S.tab='student';S.selTest=x.id;S.selStudent=r0.name;render();return document.querySelector('#app').innerText};const cls=r0.cls;const all=see(''),one=see(cls);V.forEach((q,i)=>{q[1].a=olds[i]});k0.nat=nat0;k0.tags=tg0;[S.tab,S.cf,S.selTest,S.selStudent]=keep;render();
    const g=s=>[/반에서 혼자/.test(s),/전체에서 혼자/.test(s),/반 전체/.test(s),/드물게 고른 오답/.test(s),/고른 오답의 유형/.test(s)];return {all:g(all),one:g(one)}});
    ok(!r.all[0]&&r.all[1]&&!r.all[2]&&r.all[3]&&r.all[4]&&r.one[0]&&!r.one[1]&&r.one[2],"'전체'로 볼 때 드문 오답·오답 유형도 전체라고 씀 "+JSON.stringify(r))}
  // 오답 꼬리표: 한 문항을 두 줄에 나눠 적으면 합치고 한 문항으로 센다. 전에 있던 꼬리표는 새 글로 바뀐다
  {const r=await p.evaluate(()=>{const E={items:[1,2,3].map(i=>({no:String(i),el:''})),key:['3','1','5'],tags:[null,null,{4:'옛것'}]};const q=parseTags(E,'3 ①가\n3 ②나\n1 ②다');return [q.n,E.tags]});
    ok(r[0]===2&&JSON.stringify(r[1])===JSON.stringify([{2:'다'},null,{1:'가',2:'나'}]),'꼬리표: 두 줄에 나눠 적은 문항을 합침 '+JSON.stringify(r))}
  // 문법 문항만 놓쳤으면 지문을 찾으라고 하지 않고, 40% 문항은 전국·반 가운데 무엇으로 골랐는지 적는다
  {const r=await p.evaluate(()=>{const t={title:'가상',items:[1,2,3,4].map(i=>({no:String(i),pts:2,area:i<2?'언어':'독서',type:'가',set:i<2?'':'ㄱ'}))};const mk=ir=>({n:20,avgPct:.7,ir,dist:ir.map(()=>[0,.8,.2,0,0,0]),area:{},type:{},nat:[null,{r:.3,d:null}]});const f=(a,ir)=>feedbackText('홍길동',t,report(t,'1111',{a},mk(ir)),mk(ir));return [f('2111',[.8,.8,.8,.8]),f('2112',[.8,.8,.8,.8]),f('1221',[.8,.8,.3,.8])]});
    ok(/문법 개념/.test(r[0])&&!/지문에서/.test(r[0])&&/지문에서.*문법 문항은/.test(r[1]),'문법 문항에는 지문을 찾으라고 하지 않음');ok(/전국 정답률이 40%보다 낮은 문항\(2번\)과 반 정답률이 40%보다 낮은 문항\(3번\)은/.test(r[2]),'어려운 문항을 무엇으로 골랐는지 적음')}
  {const r=await p.evaluate(()=>{const t={items:[{set:'가',area:'독서'},{set:'나',area:'문학'}]};return [['가'],['나'],['가','나']].map(L=>setTip(L.map(name=>({name})),t))});
    ok(/^문단마다/.test(r[0])&&!/문단/.test(r[1])&&/독서 지문은 문단.*문학 작품은 화자/.test(r[2]),'문학 작품을 놓쳤을 때는 문단 이야기를 하지 않음')}
  {const r=await p.evaluate(()=>[setNm('사회 가상 계약의 위험 부…'),setNm('인문 가상 이론과 …'),setNm('현대시 가상 작품'),areaLab({name:'언어',n:1})]);
    ok(r.join('|')==='사회 가상 계약의 위험|인문 가상 이론과|현대시 가상 작품|언어 (1문항)','초안: 잘린 지문 이름을 다듬고, 영역별 막대에 문항 수를 적음 '+r.join('|'))}
  // 학생 리포트 찾기: 결석생을 찾으면 다른 학생 리포트임을 알리고, 찾은 수에 보던 학생을 세지 않는다
  {const r=await p.evaluate(()=>{const t=testList().find(x=>recordsFor(x.id).length>12),cf=S.cf;S.cf='';const recs=recordsFor(t.id),me=recs[1];S.stuF={cls:'',q:ident(me.name)};const a=stuFound(recs.filter(r=>r!==me),recs[0].name),b=stuFound(recs,recs[0].name);S.stuF={cls:'',q:''};S.cf=cf;return [a.n,a.note,b.n,b.note]});
    ok(r[0]==='찾은 0명'&&/이 시험에 낸 답안이 없습니다. 아래는 아직/.test(r[1])&&r[2]==='찾은 1명'&&/'학생 선택'에서 고르세요/.test(r[3]),'학생 리포트 찾기: 결석생이면 알림 '+r.join('|'))}
  // 결과 한꺼번에 공개: 아직 풀고 있는 반은 처음에 체크가 빠져 있고, 닫은 반은 체크되어 있다
  const bk=await p.evaluate(()=>{const t=testList().find(x=>effClasses().filter(c=>recordsFor(x.id,c).length).length>1);const cs=effClasses().filter(c=>recordsFor(t.id,c).length);const T=D().tests[t.id];const old=[T.openFor,T.closedFor,T.releasedFor];
    const one=recordsFor(t.id,cs[0])[0];const all=allRecords();const keep=all[one.name][t.id];delete all[one.name][t.id];T.openFor=[cs[0]];T.closedFor=[cs[1]];T.releasedFor=[];
    const tt={id:t.id,...T};const r={sel:bulkStart(tt,'release'),key:bulkStart(tt,'key'),miss:bulkRows(tt,'release').filter(x=>x.ok).map(x=>[x.cls,x.miss]),cs};all[one.name][t.id]=keep;[T.openFor,T.closedFor,T.releasedFor]=old;return r});
  ok(bk.sel[bk.cs[0]]===false&&!(bk.cs[1] in bk.sel)&&!Object.keys(bk.key).length,'한꺼번에 결과 공개: 푸는 중인 반은 체크 빠짐 '+JSON.stringify(bk));
  ok(!errs.length,'화면 오류 없음 '+errs.slice(0,3).join(' | '));console.log(`\n${pass} ok, ${fail} fail`);await br.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
