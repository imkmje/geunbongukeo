// 반 명단 붙여넣기 미리보기(js/logic.js rosterPlan). 이름은 모두 지어낸 것.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {rosterPlan}=require('../js/logic.js');

test('맥에서 풀린 한글과 전각 숫자도 읽는다',()=>{
  const P=rosterPlan('２０４０１\u3000'+'가나다'.normalize('NFD')+'\n20101\t'+'가나다'.normalize('NFD'),'화목반',[{uid:'a',sid:'20101',name:'가나다',cls:'화목반'}]);
  assert.deepEqual([P.errors.length,P.skipped.length,P.add.map(x=>[x.sid,x.name]),P.same.length,P.rename.length],[0,0,[['20401','가나다']],1,0]);
});

const NOW=[
  {uid:'a',sid:'20101',name:'가나다',cls:'화목반'},
  {uid:'b',sid:'20102',name:'라마바',cls:'화목반'},
  {uid:'c',sid:'20103',name:'사아자',cls:'화목반'},
  {uid:'d',sid:'20201',name:'차카타',cls:'수금반'},
  {uid:'e',sid:'20301',name:'파하가',cls:''},
];

test('줄마다 추가·옮김·이름 바뀜·그대로·빠짐을 나눈다',()=>{
  const P=rosterPlan(['순번\t학번\t이름\t신청시간',
    '1\t20101\t가나다\t2026-09-16 16:30:02',
    '2\t20102\t라마바바\t2026-09-16 16:30:02',
    '3\t20107\t새학생\t2026-09-16',
    '4\t20201\t차카타',
    '5 20301, 파하가',''].join('\n'),'화목반',NOW);
  assert.deepEqual(P.same.map(x=>x.sid),['20101']);
  assert.deepEqual(P.rename.map(x=>[x.sid,x.oldName,x.name]),[['20102','라마바','라마바바']]);
  assert.deepEqual(P.add.map(x=>[x.sid,x.name]),[['20107','새학생']]);
  assert.deepEqual(P.move.map(x=>[x.sid,x.from]),[['20201','수금반'],['20301','']]);
  assert.deepEqual(P.missing.map(x=>x.sid),['20103']);
  assert.deepEqual(P.skipped.map(x=>x.line),[1],'머리글 줄은 건너뜀');
  assert.equal(P.errors.length,0);
  assert.equal(P.changes,4);
});

test('잘못된 줄은 줄 번호와 이유를 알려 준다',()=>{
  const P=rosterPlan(['20101 가나다','2010 사람이','20108','20101 가나다','201011 너무긴','2026-09-16 신청'].join('\n'),'화목반',NOW);
  assert.deepEqual(P.errors.map(e=>[e.line,e.msg.slice(0,8)]),[[2,'학번은 숫자 5'],[3,'학번 뒤에 이름'],[4,'학번 20101'],[5,'학번은 숫자 5']]);
  assert.match(P.errors[2].msg,/1번째 줄에도/);
  assert.deepEqual(P.skipped.map(x=>x.line),[6],'날짜만 있는 줄은 오류가 아니라 건너뜀');
});

test('빈 글이면 아무것도 바꾸지 않는다',()=>{
  const P=rosterPlan('  \n\n','화목반',NOW);
  assert.equal(P.changes,0);assert.equal(P.errors.length,0);
  assert.equal(P.missing.length,3);
});

const {visibleClasses,loginErrorMsg}=require('../js/logic.js');
test('반 숨기기: 숨긴 반은 기본으로 빠지고, 보기를 켜면 원래 순서대로 나온다',()=>{
  assert.deepEqual(visibleClasses(['화목반','수금반','토요반'],['수금반'],false),['화목반','토요반']);
  assert.deepEqual(visibleClasses(['화목반','수금반','토요반'],['수금반'],true),['화목반','수금반','토요반']);
  assert.deepEqual(visibleClasses(['화목반'],[],false),['화목반']);
  assert.deepEqual(visibleClasses([],null,false),[]);
});
test('학생 로그인 실패 문구',()=>{
  assert.match(loginErrorMsg('class_hidden'),/수업이 끝난 반/);
  assert.match(loginErrorMsg('locked'),/10분/);
  assert.match(loginErrorMsg('wrong'),/맞지 않습니다/);
  assert.match(loginErrorMsg(undefined),/맞지 않습니다/);
});

const {testOrder}=require('../js/logic.js');
test('시험 순서: 시행일 → 제목(숫자 인식) → 만든 시각',()=>{
  const ts=[10,1,15,2,11,9].map((n,i)=>({title:`근본국어 ${n}차시`,date:'',created:String(100+i)}));
  assert.deepEqual(ts.sort(testOrder).map(t=>t.title.match(/\d+/)[0]),['1','2','9','10','11','15']);
  const d=[{title:'B',date:'2026-06-04'},{title:'A',date:'2026-09-03'},{title:'C',date:''}].sort(testOrder);
  assert.deepEqual(d.map(x=>x.title),['C','B','A'],'시행일이 먼저(비어 있으면 맨 앞)');
  const same=[{title:'같음',date:'',created:'2'},{title:'같음',date:'',created:'1'}].sort(testOrder);
  assert.deepEqual(same.map(x=>x.created),['1','2']);
});

test('신청시간(날짜)이 있는 줄의 4자리 학번 오타도 고칠 줄로 알려 준다',()=>{
  const P=rosterPlan(['순번\t학번\t이름\t신청시간',
    '1\t2010\t가나다\t2026-09-16 16:30:02',
    '2026-09-16 신청 마감'].join('\n'),'화목반',[]);
  assert.deepEqual(P.errors.map(x=>x.line),[2]);
  assert.deepEqual(P.skipped.map(x=>x.line),[1,3],'머리글·날짜만 있는 줄은 건너뜀');
});

const {rosterName}=require('../js/logic.js');
test('이름 규칙: 한글·영문·띄어쓰기·가운뎃점·붙임표, 2~30자',()=>{
  const P=rosterPlan(['순번\t학번\t이름',
    '1\t20111\t마리아 로페즈\t2026-09-16',  // 칸이 나뉜 줄: 띄어 쓴 이름 통째로
    '20112 Kim Minsu',                         // 로마자 이름은 이어지는 로마자 낱말까지
    '20113 가나다 신청완료',                    // 띄어쓰기 줄의 한글 이름은 예전처럼 첫 낱말만
    '20114\tAnne-Marie Dupont',
    '20115\t왕·리우',
    '20116 José Núñez 2026-09-16',
    '20117 가나다(전학)',
    '20118\t가나다#',
    '20119\t가',
    '20120\t'+'가'.repeat(31),
    '20121\t'+'가'.repeat(30)].join('\n'),'화목반',[]);
  assert.deepEqual(P.add.map(x=>[x.sid,x.name]),[['20111','마리아 로페즈'],['20112','Kim Minsu'],['20113','가나다'],['20114','Anne-Marie Dupont'],['20115','왕·리우'],['20116','José Núñez'],['20117','가나다'],['20121','가'.repeat(30)]]);
  assert.deepEqual(P.errors.map(e=>[e.line,e.msg.slice(0,6)]),[[9,'이름에는 한'],[10,'이름은 2자'],[11,'이름이 너무']]);
  assert.deepEqual(P.skipped.map(x=>x.line),[1],'머리글 줄은 그대로 건너뜀');
  assert.equal(rosterName(' 김하늘 ',false).name,'김하늘');
  assert.equal(rosterName('  ',false).err,'학번 뒤에 이름이 없습니다');
  assert.equal(rosterName('Lee  Ji-ho',false).name,'Lee Ji-ho','띄어쓰기는 하나로');
  assert.equal(rosterName('왕・리우',true).name,'왕·리우','일본식 가운뎃점은 ·로 바꾼다');
});

test('한글 입력기의 가운뎃점(ㆍ)과 닮은 점도 같은 가운뎃점으로 읽어 이름이 잘리지 않는다',()=>{
  for(const d of ['·','ㆍ','・','‧','•','∙'])for(const sep of ['\t',' ']){
    const P=rosterPlan(`20401${sep}가나${d}다라`,'화목반',[]);
    assert.deepEqual([P.errors.length,P.add.map(x=>x.name)],[0,['가나·다라']],d+JSON.stringify(sep));
  }
});
test('조사: 앞말의 받침에 맞춰 붙는다',()=>{
  const {josa}=require('../js/logic.js');const ro=w=>w+josa(w,'으로/로');
  assert.deepEqual(['백운반','화목','토요일','수요 A','1','2','3','10','특강(오후)'].map(ro),['백운반으로','화목으로','토요일로','수요 A로','1로','2로','3으로','10으로','특강(오후)로']);
  assert.equal('10103'+josa('10103','은/는'),'10103은');assert.equal('10102'+josa('10102','이/가'),'10102가');assert.equal(josa('청반','을/를'),'을');assert.equal(josa('','을/를'),'을(를)');
});

test('학생 리포트 찾기: 찾은 학생이 아닌 리포트가 보이면 알린다',()=>{
  const {findNote}=require('../js/logic.js');const cur='10102 가상나';
  assert.equal(findNote('',[cur],[],cur),'');assert.equal(findNote('가상나',[cur],[],cur),'');
  assert.equal(findNote('10101',[],['10101 가상가'],cur),'10101 가상가: 이 시험에 낸 답안이 없습니다. 아래는 아직 10102 가상나 학생의 리포트입니다.');
  assert.equal(findNote('99999',[],[],cur),'찾는 학생이 없습니다. 아래는 아직 10102 가상나 학생의 리포트입니다.');
  assert.equal(findNote('10105',['10105 가상마'],[],cur),"찾은 학생을 '학생 선택'에서 고르세요. 아래는 아직 10102 가상나 학생의 리포트입니다.");
  assert.equal(findNote('10102',[],[cur],cur),'10102 가상나: 이 시험에 낸 답안이 없습니다.');// 보던 학생이 바로 그 결석생
  assert.match(findNote('가',[cur],['a','b','c','d'],cur),/^a, b, c 외 1명: 이 시험에/);
});

test('학번·이름 찾기: 빈칸 수·차례·붙여쓰기와 상관없이 찾고, 찾은 수를 전체와 함께 적는다',()=>{
  const {nameHit,findCount}=require('../js/logic.js');const n='10102 가상나';
  for(const q of ['','  ','10102','상나',' 10102 ','10102  가상나','가상나 10102','10102가상나','102\t가상'])assert.ok(nameHit(n,q),q);
  for(const q of ['10103','10102 가상다','나가'])assert.ok(!nameHit(n,q),q);
  assert.equal(findCount('',33,33,30),'33명 중 30명 보임');assert.equal(findCount('10101',33,0,0),'33명 중 0명 찾음');assert.equal(findCount('가',68,40,30),'68명 중 40명 찾음 (30명 보임)');
});

test('두 단으로 된 명단: 뒤 학생이 말없이 빠지지 않게 알린다',()=>{
  const P=rosterPlan('20109 가나다\t20110\t라마바\n20111\t사아자\t30412\n1 20112 차카타 2\n20113 하하하 12345 가상시 가상구 가상로길동네\n10114 거너더 10234 가상시 가상구\n10115\t러머버\t10023\t보호자','가반',[]);
  assert.deepEqual(P.errors.map(e=>[e.line,/두 명 이상/.test(e.msg)]),[[1,true]]);assert.deepEqual(P.add.map(x=>x.sid).sort(),['20111','20112','20113','10114','10115'].sort());
});
