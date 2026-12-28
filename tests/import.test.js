// 실행: node --test tests/
// 실제 차시 파일(NN차시_사이트등록_통계.txt / _해설.txt)은 저장소에 넣지 않는다(시험 문항 저작물).
// GB_SAMPLES 폴더(기본: 저장소 옆 ../winter-edit)가 있으면 그 파일들을 읽어 확인하고, 없으면 그 부분만 건너뛴다.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parseNat,parseEx,parseRanges,pwProblem}=require('../js/logic.js');

// 교사 화면 '새 시험 만들기'와 같은 45문항 기본 틀
function newEdit(n=45){const items=[];for(let i=1;i<=n;i++)items.push({no:String(i),area:i<=17?'독서':i<=34?'문학':'기타',type:'',pts:2,el:''});return {items,key:Array(n).fill('0'),nat:[],ex:[],tags:[]}}

/* ---------- 합성 자료(실제 시험 내용 없음) ---------- */
const SYN_STAT=['﻿# 근본국어 0차시 · 출처: 예시',
  '# 정답: 1234512',
  '# 배점 3점 문항: 3, 7',
  '# 영역: 1 언어 / 2~4 독서 / 5~7 문학',
  '# 세트: 2~4 인문 가상의 지문 A/B 비교 / 5~7 현대시 가상의 작품',
  '# 전국 정답률은 오답률 상위 15문항만 있음',
  '2 58.5 58.5 26.0 6.7 7.9 0.9',
  '6 0.41 0.41 0.2 0.19 0.1 0.1',
  '7 39.7 3.6 5.0 39.9 11.9 39.7',''].join('\r\n');
const SYN_EX=['[1] 정답 ① (출제 의도: 가상)','정답 해설: 예시 문장.','오답 풀이: ② 예시.','',
  '[2] 정답 ③ (출제 의도: 가상)','정답 해설: 예시.','오답 풀이: ','',
  '[10] 정답 ① (출제 의도: 없는 문항)','정답 해설: 무시되어야 함.'].join('\n');

test('통계 파일(합성): 문항 수·정답·3점·영역·세트·전국 비율',()=>{
  const E=newEdit(45);const r=parseNat(E,SYN_STAT);
  assert.equal(E.items.length,7,'정답 개수에 맞춰 문항 수를 줄인다');
  assert.equal(E.key.join(''),'1234512');
  assert.deepEqual(E.items.filter(x=>x.pts===3).map(x=>x.no),['3','7']);
  assert.deepEqual(E.items.map(x=>x.area),['언어','독서','독서','독서','문학','문학','문학']);
  assert.equal(E.items[0].set||'','');
  assert.equal(E.items[1].set,'인문 가상의 지문 A/B 비교','세트 이름 안의 / 는 나누지 않는다');
  assert.equal(E.items[6].set,'현대시 가상의 작품');
  assert.equal(r.ok,3);assert.equal(r.bad.length,0);
  assert.equal(E.nat[1].r,0.585);
  assert.equal(E.nat[1].d[4],0.009,'0.9%를 90%로 읽으면 안 된다');
  assert.equal(E.nat[5].r,0.41,'소수 비율 줄은 그대로');
  assert.equal(E.nat[6].d[4],0.397);
  assert.match(r.meta,/문항 수 45→7/);
});

test('통계 파일(합성): 문항 수가 이미 맞으면 다른 칸은 건드리지 않는다',()=>{
  const E=newEdit(7);E.items[0].type='음운';E.ex[0]='기존 해설';
  parseNat(E,SYN_STAT);
  assert.equal(E.items.length,7);assert.equal(E.items[0].type,'음운');assert.equal(E.ex[0],'기존 해설');
});

test('통계 파일(합성): # 유형: 줄을 문항 유형으로 읽고, 줄이 없으면 유형을 건드리지 않는다',()=>{
  const E=newEdit(45);parseNat(E,SYN_STAT+'# 유형: 1 음운 / 2~3 추론 / 4 <보기> 적용 / 5 내용 이해\n');
  assert.deepEqual(E.items.map(x=>x.type),['음운','추론','추론','<보기> 적용','내용 이해','','']);
  const F=newEdit(7);F.items[0].type='기존';parseNat(F,SYN_STAT);assert.equal(F.items[0].type,'기존');
});

test('통계 파일(합성): 정답이 원문자여도 읽는다',()=>{
  const E=newEdit(45);parseNat(E,'# 정답: ③①⑤②④');assert.equal(E.key.join(''),'31524');assert.equal(E.items.length,5);
});

test('범위 읽기',()=>{
  assert.deepEqual(parseRanges('1~1 언어 / 2~5 독서 / 6~9 문학').map(x=>[x.a,x.z,x.name]),[[1,1,'언어'],[2,5,'독서'],[6,9,'문학']]);
  assert.deepEqual(parseRanges('1 언어/2-3 독서').map(x=>[x.a,x.z,x.name]),[[1,1,'언어'],[2,3,'독서']]);
});

test('해설 파일(합성): 번호별로 나누고, 정답 불일치를 알려 준다',()=>{
  const E=newEdit(45);parseNat(E,SYN_STAT);const r=parseEx(E,SYN_EX);
  assert.equal(r.n,2);
  assert.match(E.ex[0],/^정답 ① \(출제 의도: 가상\)\n정답 해설: 예시 문장\.\n오답 풀이: ② 예시\.$/);
  assert.deepEqual(r.mismatch,['2'],'2번 키는 2인데 해설은 ③');
  assert.equal(E.ex[9],undefined,'없는 문항 번호는 무시');
});

test('학생 새 비밀번호 규칙',()=>{
  assert.match(pwProblem('abc12','20315'),/6자 이상/);
  assert.match(pwProblem('20315 ','20315'),/6자 이상/);
  assert.match(pwProblem('203150','203150'),/학번과 같은/);
  assert.equal(pwProblem('hello1','20315'),'');
  assert.equal(pwProblem('하늘바다별님','20315'),'','한글도 된다');
  assert.equal(pwProblem('203151','20315'),'','학번이 들어 있기만 한 것은 허용');
  assert.match(pwProblem('x'.repeat(73),'20315'),/너무 깁니다/);
  assert.match(pwProblem('가'.repeat(25),'20315'),/너무 깁니다/,'한글 25자 = 75바이트(bcrypt 한계 초과)');
  assert.equal(pwProblem('가'.repeat(24),'20315'),'');
});

/* ---------- 실제 차시 파일 (있을 때만) ---------- */
const DIR=process.env.GB_SAMPLES||path.join(__dirname,'..','..','winter-edit');
const have=fs.existsSync(DIR);
const pairs=have?fs.readdirSync(DIR).filter(f=>/^\d+차시_사이트등록_통계\.txt$/.test(f)).sort().map(f=>({n:f.slice(0,2),stat:path.join(DIR,f),ex:path.join(DIR,f.replace('통계','해설'))})):[];

test('실제 차시 파일 15쌍',{skip:have?false:'샘플 폴더 없음: '+DIR},async t=>{
  assert.equal(pairs.length,15,'통계 파일 15개');
  for(const p of pairs)await t.test(p.n+'차시',()=>{
    const st=fs.readFileSync(p.stat,'utf8'),ext=fs.readFileSync(p.ex,'utf8');
    const want=st.match(/^# 정답:\s*([1-5]+)/m)[1];
    const want3=st.match(/^# 배점 3점 문항:\s*(.*)$/m)[1].match(/\d+/g);
    const rows=st.split('\n').filter(l=>l.trim()&&!l.startsWith('#'));
    const exHeads=(ext.match(/^\[\d+\]/gm)||[]).length;
    const E=newEdit(45);
    const r=parseNat(E,st);
    // 정답 길이 = 문항 수
    assert.equal(E.items.length,want.length,'문항 수');
    assert.equal(E.key.join(''),want,'정답');
    // 3점
    assert.deepEqual(E.items.filter(x=>x.pts===3).map(x=>x.no),want3,'3점 문항');
    // 영역: 모든 문항이 독서/문학/언어 중 하나로 덮인다
    for(const it of E.items)assert.ok(['독서','문학','언어'].includes(it.area),`${it.no}번 영역 ${it.area}`);
    const areaCover=parseRanges(st.match(/^# 영역:\s*(.*)$/m)[1]).reduce((a,x)=>a+x.z-x.a+1,0);
    assert.equal(areaCover,want.length,'영역 범위가 모든 문항을 덮음');
    // 세트: 세트 줄에 적힌 범위의 문항에만 세트 이름이 붙는다
    const sets=parseRanges(st.match(/^# 세트:\s*(.*)$/m)[1]);assert.ok(sets.length>=1,'세트 1개 이상');
    for(const it of E.items){const s=sets.find(x=>+it.no>=x.a&&+it.no<=x.z);assert.equal(it.set||'',s?s.name:'',`${it.no}번 세트`)}
    // 유형: # 유형: 줄이 있으면 모든 문항에 유형이 붙는다(줄이 없는 예전 파일은 건너뜀)
    const ty=st.match(/^# 유형:\s*(.*)$/m);
    if(ty){const tr=parseRanges(ty[1]);for(const it of E.items){const x=tr.find(q=>+it.no>=q.a&&+it.no<=q.z);assert.ok(it.type,`${it.no}번 유형이 비어 있음`);assert.equal(it.type,x.name,`${it.no}번 유형`)}}
    // TOP15 줄: 모두 읽히고, 값은 0~1, 정답 선지 비율 = 정답률
    assert.equal(r.bad.length,0,'읽지 못한 줄: '+r.bad.join(' | '));
    assert.equal(r.ok,rows.length,'전국 줄 수');
    for(const [i,v] of E.nat.entries()){if(!v)continue;
      assert.ok(v.r>0&&v.r<=1,'정답률 범위');assert.equal(v.d.length,5);
      for(const d of v.d)assert.ok(d>=0&&d<=1,'선지 비율 범위');
      assert.ok(Math.abs(v.d[+E.key[i]-1]-v.r)<0.0001,`${i+1}번: 정답 선지 비율과 정답률이 같아야 함`);
      const sum=v.d.reduce((a,b)=>a+b,0);assert.ok(sum>0.95&&sum<1.05,`${i+1}번 비율 합 ${sum}`)}
    // 해설: 모든 문항에 하나씩, 잘림 없음, 해설의 정답 = 통계의 정답
    const x=parseEx(E,ext);
    assert.equal(exHeads,want.length,'해설 블록 수 = 문항 수');
    assert.equal(x.n,want.length,'해설이 들어간 문항 수');
    assert.deepEqual(x.mismatch,[],'해설 정답 불일치');
    assert.deepEqual(x.cut,[],'잘린 해설');
    for(const e of E.ex)assert.match(e,/^정답 [①②③④⑤]/);
  });
});

test('parseEx: 해설 본문 속 번호 목록을 다른 문항의 해설로 읽지 않는다',()=>{
  const mk=(n=5)=>({items:Array.from({length:n},(_,i)=>({no:String(i+1)})),key:['3','1','2','4','5'],ex:[]});
  const run=t=>{const E=mk();const r=parseEx(E,t);return {ex:E.ex,...r}};
  let r=run('1. 정답 ③ 하나\n2. 정답 ① 둘\n1) 첫째\n2) 둘째\n3) 셋째\n3. 정답 ② 셋\n4. 정답 ④ 넷\n5. 정답 ⑤ 다섯');
  assert.equal(r.ex[0],'정답 ③ 하나');assert.equal(r.ex[1],'정답 ① 둘\n1) 첫째\n2) 둘째\n3) 셋째');assert.equal(r.ex[2],'정답 ② 셋');assert.deepEqual(r.none,[]);
  r=run('1. 정답 ③ 하나\n2. 정답 ① 둘\n1. 첫째\n2. 둘째\n3. 정답 ② 셋\n4. 넷 해설만\n5. 정답 ⑤ 다섯');
  assert.equal(r.ex[0],'정답 ③ 하나');assert.equal(r.ex[1],'정답 ① 둘\n1. 첫째\n2. 둘째');assert.equal(r.ex[3],'넷 해설만','정답이라는 말이 없는 문항도 차례가 맞으면 읽는다');
  r=run('1. 하나\n2. 둘\n1. 첫째\n2. 둘째\n3. 셋째\n3. 셋\n4. 넷');
  assert.equal(r.ex[0],'하나');assert.equal(r.ex[1],'둘\n1. 첫째\n2. 둘째\n3. 셋째');assert.equal(r.ex[2],'셋');assert.deepEqual(r.none,['5']);
  r=run('1. 하나\n2. 둘\n1. 첫째\n2. 둘째\n3. 셋\n4. 넷');assert.equal(r.ex[2],'셋');assert.equal(r.ex[0],'하나');
  r=run('4. 정답 ④ 넷\n1) 첫째\n2) 둘째\n5. 정답 ⑤ 다섯');assert.equal(r.ex[0],undefined);assert.equal(r.n,2);assert.equal(r.ex[3],'정답 ④ 넷\n1) 첫째\n2) 둘째');
  r=run('3. 셋\n1. 하나\n2. 둘');assert.deepEqual(r.ex.slice(0,3),['하나','둘','셋'],'순서가 섞여도 겹치지 않으면 읽는다');
  r=run('[1] 정답 ③ 하나\n[2] 정답 ① 둘\n[1] 문단에서 밝혔듯이\n[3] 정답 ② 셋');assert.equal(r.ex[0],'정답 ③ 하나');assert.equal(r.ex[1],'정답 ① 둘\n[1] 문단에서 밝혔듯이');
  r=run('1번 하나\n2번 둘\n3번 셋');assert.equal(r.n,3);
  r=run('1. 정답: 3 하나\n1) 정답 해설 첫째\n2) 오답 해설 둘째\n2. 정답은 ① 둘');assert.equal(r.ex[0],'정답: 3 하나\n1) 정답 해설 첫째\n2) 오답 해설 둘째');assert.equal(r.ex[1],'정답은 ① 둘');
  r=run('번호 없는 글');assert.equal(r.n,0);
});

test('parseNat: 번호가 밀렸거나 숫자가 빠진 줄을 알려 준다',()=>{
  const {oddText}=require('../js/logic.js');
  const run=t=>{const E={items:[1,2,3].map(n=>({no:String(n)})),key:['3','1','2'],nat:[]};return parseNat(E,t).odd};
  assert.deepEqual(run('1 72 5 10 72 8 5\n2 60 60 10 10 10 10\n3 40 20 40 20 10 10'),[]);
  assert.deepEqual(run('1 72\n2 60'),[],'정답률만 있어도 된다');
  assert.equal(oddText(run('1 60 60 10 10 10 10\n2 40 20 40 20 10 10\n3 72 5 10 72 8 5')),'정답 선지 비율과 정답률이 다름: 1~3번');
  assert.match(oddText(run('1 72 5 10 72 8')),/다섯 개가 아님: 1번/);
  assert.match(oddText(run('1 40 5 10 40 8 5')),/합이 100%가 아님/);
  assert.match(oddText(run('1 72\n1 40')),/두 줄/);assert.match(oddText(run('1 720')),/100%가 넘는/);
});

test('다른 차시 파일을 잘못 붙였다가 다시 붙이면 앞 파일의 값이 남지 않는다',()=>{
  const L=require('../js/logic.js');const f=(k,key,nat,set,type)=>`# 근본국어 ${k}차시 · 출처: 가상\n# 정답: ${key}\n# 세트: ${set}\n# 유형: ${type}\n${nat}`;
  const E=newEdit(5);const a=f(3,'12345','1 58 58 20 10 6 6\n2 60 20 60 10 5 5','1~5 셋째 지문','1 추론 / 2 추론'),b=f(1,'14321','5 40 40 30 10 10 10','2~5 첫째 지문','3 어휘');
  parseNat(E,a);const r=parseNat(E,b);
  assert.deepEqual(Array.from(E.nat,x=>x?x.r:null),[null,null,null,null,.4]);
  assert.equal(E.items[0].set,'');assert.equal(E.items[0].type,'');assert.equal(E.items[2].type,'어휘');
  assert.match(r.meta,/이미 있던 정답이 바뀐 문항: 2, 4~5번|이미 있던 정답이 바뀐 문항: 2, 4, 5번/);
  // 전국 정답률 줄만 따로 붙이면 있던 것에 더한다
  parseNat(E,'1 70');assert.equal(E.nat[4].r,.4);assert.equal(E.nat[0].r,.7);
  assert.deepEqual(L.wrongSession('근본국어 1차시 · 독서',a),{file:3,test:1});assert.equal(L.wrongSession('근본국어 3차시',a),null);assert.equal(L.wrongSession('3월 학평',a),null);assert.equal(L.wrongSession('1차시','1 58 3차시'),null);
  E.ex=['정답 ① 가상','정답 ② 가상'];assert.deepEqual(L.exMismatch(E),['2']);
});

test('통계 파일: 물결표·줄표·번·콜론·쉼표·전각이 섞여도 범위를 읽고, 일부만 못 읽어도 알린다',()=>{
  const go=h=>{const E={items:Array.from({length:10},(_,i)=>({no:String(i+1),area:'독서',type:'',pts:2,el:''})),key:[],nat:[],ex:[],tags:[]};const r=parseNat(E,'# 정답: 3152413524\n'+h);return {set:E.items.map(x=>x.set||'-').join(''),p3:E.items.filter(x=>x.pts===3).map(x=>x.no).join(),dead:r.dead.join()}};
  for(const h of ['1~5 가 / 6~10 나','1∼5 가 / 6〜10 나','1—5 가 / 6–10 나','1~5번 가 / 6번~10번 나','1~5: 가 / 6~10： 나','1~5 가, 6~10 나','１～５ 가 / ６～１０ 나'])assert.deepEqual(go('# 세트: '+h),{set:'가가가가가나나나나나',p3:'',dead:''},h);
  assert.equal(go('# 배점 3점 문항: 2~4, 8').p3,'2,3,4,8');assert.equal(go('# 배점 3점 문항: 2∼4번, ８').p3,'2,3,4,8');assert.equal(go('# 배점 3점 문항: 2 5 8').p3,'2,5,8');
  assert.deepEqual(go('# 세트: 가 1~5 / 6~10 나'),{set:'-----나나나나나',p3:'',dead:'세트'});
});

test('통계 글: 정답 줄에 다른 숫자가 섞여도 뒤 정답이 밀리지 않고, 못 읽은 줄 이름을 알린다',()=>{
  const {parseNat,rangeWarn}=require('../js/logic.js');const go=t=>{const E={items:Array.from({length:5},(_,i)=>({no:String(i+1),area:'독서',type:'',pts:2,el:''})),key:[],nat:[],ex:[],tags:[]};const r=parseNat(E,t);return [E.key.join(''),E.items.length,rangeWarn(r)]};
  assert.deepEqual(go('# 정답: 31624').slice(0,2),['31024',5]);assert.match(go('# 정답: 31624')[2],/비워 둔 문항: 3번/);
  assert.equal(go('# 정답: 31524\n# 배점 3점 문항: 없음\n# 전국 정답률은 상위 15문항만\n# 정답률 참고')[2],'');
  assert.equal(go('# 유형 이름은 임시로 붙임\n# 정답: 31524\n# 유형: 1~5 추론')[2],'');
  assert.match(go('# 정답: 31524\n# 유형 1 추론')[2],/읽지 못한 줄: # 유형/);assert.match(go('# 정답: 31524\n# 3점: 2')[2],/읽지 못한 줄: # 3점/);assert.match(go('# 정답: 31524\n# 배점 3점 문항: 다섯')[2],/# 배점 3점 문항/);
});
