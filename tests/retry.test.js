// 틀린 문항 다시 풀기 · 선생님 한마디 · 설명할 문항 순서 (js/retry.js, js/logic.js explainPriority). 자료는 모두 지어낸 것.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('../js/retry.js');
const {explainPriority}=require('../js/logic.js');

test('pseudoKey: 맞은 문항은 내 답, 틀리거나 비운 문항은 ? (정답이 들어가지 않음)',()=>{
  assert.equal(R.pseudoKey('OXBO.','31044'),'3??40','채점 안 하는 문항(.)은 0');
  // 정답 31524, 내 답 31000 → OOBBB
  assert.equal(R.pseudoKey('OOBBB','31000'),'31???');
  assert.equal(R.pseudoKey(null,'123'),'');
});

test('pseudoKey로 채점하면 실제 정답으로 채점한 점수와 같다',()=>{
  const key='31524',ans='31525';
  const ox=Array.from(key,(k,i)=>ans[i]===k?'O':ans[i]==='0'?'B':'X').join('');
  const pk=R.pseudoKey(ox,ans);
  const score=k=>Array.from(k).filter((c,i)=>ans[i]===c).length;
  assert.equal(score(pk),score(key));
  assert.ok(!pk.includes('4')||ans.includes('4'),'틀린 문항의 정답(4)이 새지 않는다');
});

test('retryTargets · retryString: 틀린/비운 자리만 답, 나머지는 -',()=>{
  const tg=R.retryTargets('OXB.O');
  assert.deepEqual(tg,[1,2]);
  assert.equal(R.retryString(5,tg,'55521'),'-55--');
  assert.equal(R.retryString(5,tg,''),'-00--','고르지 않은 자리는 0');
  assert.equal(R.retryString(3,[0],'x'),'0--');
});

test('retryOutcome · retryMessage: 실수형/개념형 나누기',()=>{
  const o=R.retryOutcome('31524','--521');
  assert.deepEqual(o.targets,[2,3,4]);
  assert.deepEqual(o.fixed,[2,3]);
  assert.deepEqual(o.again,[4]);
  assert.equal(Math.round(o.rate*100),67);
  assert.match(R.retryMessage(o),/맞힌 2문항은 '실수형', 아직 맞히지 못한 1문항은 '개념형'/);
  assert.match(R.retryMessage(R.retryOutcome('123','-23')),/모두 맞혔습니다.*실수형/);
  assert.match(R.retryMessage(R.retryOutcome('123','-31')),/아직 맞히지 못했습니다.*개념형/);
  assert.equal(R.retryMessage(R.retryOutcome('123','---')),'');
  assert.equal(R.retryOutcome(['1','2'],'-2').fixed.length,1,'정답이 배열이어도 된다');
});

test('fbClean · fbLen: 서버와 같은 규칙(줄바꿈 통일, 앞뒤 빈칸 제거, 글자 단위)',()=>{
  assert.equal(R.fbClean('  잘했어요\r\n다음엔 3번!  \n'),'잘했어요\n다음엔 3번!');
  assert.equal(R.fbLen('가나다'),3);
  assert.equal(R.fbLen('👍'),1);
  assert.equal(R.FB_MAX,500);
});

test('stageSteps: 응시 중 → 결과 공개 → 다시 풀기 진행 → 정답·해설 공개',()=>{
  const st=s=>R.stageSteps(s).map(x=>x.state).join(',');
  assert.equal(st({open:false,rel:false,kr:false}),'todo,todo,todo,todo');
  assert.equal(st({open:true,rel:false,kr:false}),'now,todo,todo,todo');
  assert.equal(st({open:false,closed:true,rel:false,kr:false}),'done,todo,todo,todo');
  assert.equal(st({open:false,rel:true,kr:false,done:3,due:5}),'done,done,now,todo');
  assert.equal(R.stageSteps({rel:true,done:3,due:5})[2].label,'다시 풀기 진행 (3/5명 완료)');
  assert.equal(st({open:false,rel:true,kr:true}),'done,done,done,done');
});

test('다시 푼 뒤 정답을 고치면: 처음 답이 맞게 된 문항은 다시 푼 문항에서 뺀다',()=>{
  // 처음 '2413', 옛 정답 '1123'이라 1·2번을 다시 풀어 '3', '1'을 고름. 정답을 '2123'으로 고침 → 1번은 처음부터 맞은 문항
  assert.equal(R.retryStill('2123','31--','2413'),'-1--');
  const o=R.retryOutcome('2123','31--','2413');assert.deepEqual([o.targets,o.fixed,o.again],[[1],[1],[]]);
  assert.deepEqual(R.retryOutcome('2123','31--').again,[0],'처음 답을 주지 않으면 예전과 같음');
  assert.equal(R.retryStill('2123',undefined,'2413'),'');
});

test('nextAfter: 다음 학생, 마지막이면 null',()=>{
  assert.equal(R.nextAfter(['a','b','c'],'a'),'b');
  assert.equal(R.nextAfter(['a','b','c'],'c'),null);
  assert.equal(R.nextAfter(['a'],'z'),null);
});

test('explainPriority: 또 틀린 수 → 처음 오답률 순, 이름 없이 숫자만',()=>{
  const items=[1,2,3,4].map(n=>({no:String(n),area:'독서',type:'추론'}));
  const key='1234';
  // 학생 4명(지어낸 답안)
  const subs=['1234','2234','2334','3314'];
  // 처음 틀린 수: 1번 3명, 2번 2명, 3번 1명, 4번 0명
  // 다시 풀기: 1번은 3명이 다시 풀어 1명만 맞힘(또 틀림 2), 2번은 1명이 다시 풀어 맞힘
  const retries=['----','1---','2---',{answers:'22--'}];
  const out=explainPriority(items,key,subs.map(a=>({a,name:'가상'})),retries);
  assert.deepEqual(out.map(x=>x.no),['1','2','3'],'틀린 학생이 없는 문항은 빠진다');
  assert.equal(out[1].fixed,1);assert.equal(out[1].again,0);assert.equal(out[1].notRetried,1);
  const q1=out[0];
  assert.equal(q1.wrong,3);assert.equal(q1.retried,3);assert.equal(q1.fixed,1);assert.equal(q1.again,2);assert.equal(q1.notRetried,0);
  assert.equal(Math.round(q1.wrongRate*100),75);
  assert.deepEqual(q1.topWrong,{opt:2,count:2,share:.5});
  assert.ok(!JSON.stringify(out).includes('가상'),'학생 이름이 결과에 없다');
});

test('explainPriority: 또 틀린 수가 같으면 처음 오답률이 높은 문항이 먼저',()=>{
  const items=[{no:'1'},{no:'2'},{no:'3',el:'언매'}];
  const out=explainPriority(items,['1','2','3'],['2100','3100','1200'],[]);
  // 1번: 2명 틀림, 2번: 2명 틀림(무응답 포함) → 같으면 번호 순. 3번은 선택과목이라 빠짐
  assert.deepEqual(out.map(x=>x.no),['1','2']);
  assert.equal(out[1].topWrong.opt,1,'무응답은 오답 선지로 세지 않는다');
  assert.equal(out[0].notRetried,2);
  // 1번 1/3 틀림, 2번 2/3 틀림 → 오답률이 높은 2번이 먼저
  const out2=explainPriority([{no:'1'},{no:'2'}],'12',['21','11','12'],[]);
  assert.deepEqual(out2.map(x=>x.no),['2','1']);
  // 또 틀린 수가 오답률보다 먼저
  const out3=explainPriority([{no:'1'},{no:'2'}],'12',['21','11','12'],['3-']);
  assert.deepEqual(out3.map(x=>x.no),['1','2']);
});

test('retryOutcome: 다시 풀 때 비워 둔 문항은 개념형(또 틀림)이 아니라 blank',()=>{
  const o=R.retryOutcome('31524','-0521');
  assert.deepEqual(o.targets,[1,2,3,4],'targets는 예전처럼 다시 풀 기회가 있던 자리 전체');
  assert.deepEqual(o.fixed,[2,3]);
  assert.deepEqual(o.again,[4],'비운 1번 자리는 again에 없다');
  assert.deepEqual(o.blank,[1]);
  assert.equal(o.rate,2/4,'rate는 예전과 같이 fixed/targets');
  assert.equal(o.triedRate,2/3,'triedRate는 실제로 고른 문항 중 맞힌 비율');
  const all=R.retryOutcome('123','-00');
  assert.deepEqual(all.again,[]);assert.deepEqual(all.blank,[1,2]);assert.equal(all.triedRate,null);
  assert.match(R.retryMessage(all),/모두 비워 두었습니다/);
  assert.doesNotMatch(R.retryMessage(all),/개념형/);
  const m=R.retryMessage(R.retryOutcome('123','-20'));
  assert.match(m,/다시 풀어서 1문항을 맞혔습니다/);assert.doesNotMatch(m,/모두 맞혔/);assert.match(m,/비워 둔 1문항/);
  assert.deepEqual(R.retryOutcome('12','--').blank,[]);
});

test('explainPriority: 다시 풀 때 비운 답은 또 틀림이 아니라 안 다시 품(retryBlank로 따로 셈)',()=>{
  const items=[{no:'1'},{no:'2'}];
  // 1번: 3명 모두 틀림. 다시 풀기: 1명 맞힘, 1명 또 틀림, 1명 비움
  const out=explainPriority(items,'12',['22','32','42'],['1-','3-','0-']);
  const q=out[0];
  assert.equal(q.no,'1');
  assert.equal(q.wrong,3);assert.equal(q.retried,2);assert.equal(q.fixed,1);assert.equal(q.again,1);
  assert.equal(q.retryBlank,1);assert.equal(q.notRetried,1,'비운 학생은 안 다시 품에 들어간다');
  assert.equal(q.fixed+q.again+q.notRetried,q.wrong);
});

test('errKo: 인터넷 오류를 쉬운 말로, 모르는 오류는 그대로',()=>{
  const {errKo}=require('../js/logic.js');
  for(const m of ['Failed to fetch','TypeError: Load failed','NetworkError when attempting to fetch resource.','AbortError: signal is aborted'])assert.match(errKo({message:m}),/인터넷 연결/);
  assert.match(errKo({code:'23505',message:'duplicate key value'}),/이미 있습니다/);assert.equal(errKo(new Error('이상한 오류')),'이상한 오류');assert.ok(errKo(null));
});

test('explainPriority early · retryKind: 다시 푼 학생이 적으면 한두 명이 순서와 판단을 정하지 않는다',()=>{
  const {explainPriority,retryEarly,retryKind}=require('../js/logic.js');const items=[{no:'1'},{no:'2'}];
  // 1번은 1명만, 2번은 3명이 틀림. 1번을 틀린 학생만 다시 풀어 또 틀림
  const subs=['22','13','14','15'],rts=['3-'];
  assert.deepEqual(explainPriority(items,'12',subs,rts,true).map(x=>x.no),['2','1']);
  assert.deepEqual(explainPriority(items,'12',subs,rts).map(x=>x.no),['1','2'],'절반이 풀면 예전 규칙대로');
  assert.equal(retryEarly({done:1,due:25}),true);assert.equal(retryEarly({done:13,due:25}),false);assert.equal(retryEarly({done:0,due:0}),false);
  assert.equal(retryKind({wrong:9,retried:1,fixed:0,again:1})[1],'아직 1명만 다시 풂');
  assert.equal(retryKind({wrong:9,retried:4,fixed:1,again:3})[1],'개념형 많음');
  assert.equal(retryKind({wrong:1,retried:1,fixed:0,again:1})[1],'개념형');
  assert.equal(retryKind({wrong:4,retried:4,fixed:4,again:0})[1],'실수형');assert.equal(retryKind({wrong:4,retried:0,fixed:0,again:0})[1],'다시 푼 학생 없음');
});

test('setState: 비운 문항이 많으면 지문 이해 탓으로 단정하지 않고, 2문항 중 하나로도 단정하지 않는다',()=>{
  const {setState}=require('../js/logic.js');
  assert.equal(setState(0,0,5),'ok');assert.equal(setState(3,0,5),'collapse');assert.equal(setState(3,3,3),'blank');assert.equal(setState(4,2,5),'blank');assert.equal(setState(4,1,5),'collapse');
  assert.equal(setState(1,0,5),'slip');assert.equal(setState(1,0,2),'part');assert.equal(setState(1,1,5),'part');assert.equal(setState(2,0,5),'part');
});
test('retryKind: 처음에 비웠다가 맞힌 문항은 실수형이라 하지 않는다',()=>{
  const {retryKind}=require('../js/logic.js');
  assert.equal(retryKind({wrong:3,blank:3,retried:3,fixed:3,again:0})[1],'비웠다가 맞힘');
  assert.equal(retryKind({wrong:3,blank:1,retried:3,fixed:3,again:0})[1],'실수형');
});
test('retryMessage: 처음에 비웠다가 맞힌 문항은 실수형이라 하지 않는다',()=>{
  const o=R.retryOutcome('123','12-','003');assert.deepEqual(o.late,[0,1]);
  const m=R.retryMessage(o);assert.match(m,/2문항을 모두 맞혔습니다/);assert.doesNotMatch(m,/실수형/);
  const m2=R.retryMessage(R.retryOutcome('123','121','031'));assert.match(m2,/다시 풀어서 맞힌 1문항은 '실수형'|1문항은 '실수형'/);assert.match(m2,/처음에 비웠다가 맞힌 1문항/);
  assert.deepEqual(R.retryOutcome('12','1-').late,[],'처음 답안을 모르면 따로 나누지 않는다');
});

test('explainPriority: 처음에 비운 학생 수(blank)를 따로 센다',()=>{
  const {explainPriority}=require('../js/logic.js');const [q]=explainPriority([{no:'1'}],'1',['0','0','2','1'],[]);
  assert.equal(q.wrong,3);assert.equal(q.blank,2);assert.equal(q.topWrong.opt,2);
});

test('typeGap: 본 시험의 문항끼리만 반 정답률과 견준다',()=>{
  const {typeGap}=require('../js/logic.js');
  // 쉬운 시험(반 정답률 .9)과 어려운 시험(.3). '가'는 쉬운 시험만 보고 평균만큼 함
  const g=(name,ok)=>({name,idx:[0,1],res:{0:ok,1:ok}});
  const r=typeGap([{types:['추론','추론'],rate:[.9,.9],graded:[g('가',true),g('나',true)]},{types:['추론',''],rate:[.3,.3],graded:[g('나',false)]}]);
  const a=r.stu['가'].by['추론'];assert.equal(r.stu['가'].sat,1);assert.equal(Math.round((a.c-a.e)/a.n*100),10,'안 본 어려운 시험 때문에 부풀지 않는다');
  const b=r.stu['나'].by['추론'];assert.equal(r.stu['나'].sat,2);assert.equal(b.n,3);assert.equal(Math.round(b.e*10)/10,2.1);assert.equal(r.tot['추론'],5);assert.equal(r.tot['(미지정)'],1);
});

test('errKo·serverBusy·fnMissing: 서버 오류를 영어나 HTML 그대로 내보내지 않는다',()=>{
  const {errKo,serverBusy,fnMissing}=require('../js/logic.js');
  const busy=[{message:'<html><h1>502 Bad Gateway</h1></html>'},{code:'PGRST002',message:'Could not query the database for the schema cache. Retrying.'},{code:'PGRST003',message:'Timed out acquiring connection from connection pool.'},{code:'57014',message:'canceling statement due to statement timeout'},{message:'Too many requests'}];
  for(const e of busy){assert.ok(serverBusy(e),e.message);assert.match(errKo(e),/서버가 잠시/);assert.equal(fnMissing(e),false)}
  assert.match(errKo({code:'PGRST303',message:'JWT expired'}),/로그인을 확인하지/);assert.match(errKo({code:'42501',message:'permission denied for function x'}),/선생님 아이디로/);
  assert.match(errKo({code:'23514',message:'new row for relation "tests" violates check constraint "tests_title_check"'}),/100자까지/);assert.match(errKo({message:'violates check constraint "x"'}),/너무 길거나/);
  assert.match(errKo({message:''}),/까닭을 알 수 없습니다/);assert.doesNotMatch(errKo({}),/object/);
  assert.ok(fnMissing({code:'PGRST202',message:'Could not find the function public.x in the schema cache'}));assert.equal(serverBusy({code:'PGRST202',message:'Could not find the function public.x in the schema cache'}),false);
  assert.equal(serverBusy(new Error('이상한 오류')),false);assert.equal(serverBusy(null),false);
});

test('newUuid: randomUUID가 없는 브라우저에서도 같은 모양의 번호를 만든다',()=>{
  const {newUuid}=require('../js/logic.js');const re=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const old=Object.getOwnPropertyDescriptor(globalThis,'crypto');const real=globalThis.crypto;
  try{Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:a=>real.getRandomValues(a)}});const L=new Set();for(let i=0;i<200;i++){const u=newUuid();assert.match(u,re);L.add(u)}assert.equal(L.size,200)}
  finally{Object.defineProperty(globalThis,'crypto',old)}
  assert.match(newUuid(),re);
});
test("exShown: 해설 끝에 내용 없이 남은 '오답 풀이:'만 빼고 나머지는 그대로",()=>{
  const {exShown}=require('../js/logic.js');
  assert.equal(exShown('정답 ②\n정답 해설: 까닭\n오답 풀이: '),'정답 ②\n정답 해설: 까닭');
  assert.equal(exShown('정답 ②\n오답 풀이:\n'),'정답 ②');
  for(const t of ['정답 ②\n오답 풀이: ① 아님','정답 ②\n오답 풀이:\n① 아님','오답 풀이가 없는 문항','①은 오답 풀이'])assert.equal(exShown(t),t);
});
test("retryMessage: 한 문항뿐이면 '모두'라고 하지 않는다",()=>{
  for(const r of ['1','0'])assert.doesNotMatch(R.retryMessage(R.retryOutcome('1',r)),/1문항을 모두/);
  assert.match(R.retryMessage(R.retryOutcome('1','1')),/1문항을 맞혔습니다/);
});
