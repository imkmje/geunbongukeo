"use strict";
/* 근본국어 교사 도구(실시간 현황·내보내기·익명화·파일로 시험 만들기)의 순수 함수. 화면(DOM) 없이 돌아가며 tests/tools.test.js가 확인한다.
   브라우저에서는 logic.js 다음에 불러온다(parseNat·parseEx를 그대로 쓴다). */
const TL_LOGIC=(typeof parseNat==='function')?{rangeWarn,rnd,nfc,tidy,toDigits,parseNat,parseEx,sessionLabel,oddText,noRange,exMismatch}:require('./logic.js');

/* ---------- 채점 (core.js의 grade와 같은 규칙: 정답이 비어 있거나 '0'이면 오답, 선택과목이 다르면 제외) ---------- */
function tlApplicable(items,el){return items.map((it,i)=>(!it.el||it.el===el)?i:-1).filter(i=>i>=0)}
function tlGrade(items,key,a,el){
  let score=0,max=0;const res={};const ans=String(a||'');
  for(const i of tlApplicable(items,el||'')){const p=+items[i].pts||2;max+=p;const k=key[i];const ok=!!k&&k!=='0'&&ans[i]===k;res[i]=ok;if(ok)score+=p}
  return {score,max,res};
}

/* ---------- CSV ---------- */
/* 엑셀에서 수식으로 읽히지 않게 =,+,-,@로 시작하는 글자에는 ' 를 붙인다(숫자는 그대로). */
function csvCell(v){
  if(v==null)return '';
  if(typeof v==='number')return Number.isFinite(v)?String(v):'';
  let s=String(v);
  if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;
  return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}
function toCsv(rows){return rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'}
const CSV_BOM='﻿';// 엑셀이 한글을 UTF-8로 읽게 하는 표시
function safeFileName(s){return String(s||'').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'자료'}

const ansCell=d=>d&&d!=='0'?+d:'';
const pickCell=d=>ansCell(d)||'비움';// 학생 답: 비운 문항은 빈칸이 아니라 '비움'(화면과 같은 말)
const fmtAt=ms=>{if(!ms)return '';const d=new Date(ms);const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
const SRC_LABEL={student:'학생 직접',teacher:'교사 입력'};

/* (가) 한 시험 × 한 반: 학생마다 한 줄. 아직 안 낸 학생도 넣는다(점수 칸 비움).
   test {title,items}, key ['1'..'5'|'0'], students [{sid,name,cls}], subs {sid:{a,el,at,src}} */
/* notYet: 아직 응시를 연 적 없는 반 이름들. 그 반에서 답안이 없는 학생은 '미제출'이 아니라 '응시 전'이다 */
function testCsvRows(test,key,students,subs,notYet){
  const items=test.items||[];
  const head=['학번','이름','반','제출','제출 시각','점수','만점',...items.map(it=>`${it.el?it.el+' ':''}${it.no}번 답`),...items.map(it=>`${it.el?it.el+' ':''}${it.no}번 정답 여부`)];
  const rows=[head];
  const keyRow=['','(정답)','','','','','',...items.map((_,i)=>ansCell(key[i])),...items.map(()=>'')];
  for(const s of [...students].sort((a,b)=>a.sid.localeCompare(b.sid))){
    const r=subs[s.sid];
    if(!r){rows.push([s.sid,s.name,s.cls||'',(notYet||[]).includes(s.cls)?'응시 전':'미제출','','',tlGrade(items,key,'','').max,...items.map(()=>''),...items.map(()=>'')]);continue}
    const g=tlGrade(items,key,r.a,r.el);
    rows.push([s.sid,s.name,s.cls||'',SRC_LABEL[r.src]||'제출',fmtAt(r.at),g.score,g.max,
      ...items.map((_,i)=>i in g.res?pickCell(r.a[i]):''),
      ...items.map((_,i)=>i in g.res&&ansCell(key[i])?(g.res[i]?'O':'X'):'')]);// 정답이 빈 문항은 맞고 틀림을 적지 않는다
  }
  rows.splice(1,0,keyRow);
  return rows;
}

/* (나) 한 반 누적: 학생 × 회차 점수 + 응시 횟수 + 평균(100점 환산). 맨 아래에 회차별 반 평균.
   tests [{id,title,items,key}] (보여 줄 순서대로), subsByTest {testId:{sid:{a,el}}} */
function classCumRows(tests,students,subsByTest){
  const used=tests.filter(t=>students.some(s=>subsByTest[t.id]?.[s.sid]));
  const head=['학번','이름',...used.map(t=>`${t.title} (만점 ${tlGrade(t.items,t.key,'','').max})`),'응시 횟수','평균 (100점 환산)'];
  const rows=[head];const colSum=used.map(()=>({s:0,n:0}));
  for(const s of [...students].sort((a,b)=>a.sid.localeCompare(b.sid))){
    let pSum=0,n=0;
    const cells=used.map((t,k)=>{const r=subsByTest[t.id]?.[s.sid];if(!r)return '';const g=tlGrade(t.items,t.key,r.a,r.el);if(g.max){pSum+=g.score/g.max;n++}colSum[k].s+=g.score;colSum[k].n++;return g.score});
    rows.push([s.sid,s.name,...cells,n,n?TL_LOGIC.rnd(pSum/n*1000)/10:'']);
  }
  rows.push(['','반 평균',...colSum.map(c=>c.n?TL_LOGIC.rnd(c.s/c.n*10)/10:''),'','']);
  return rows;
}

/* (다) 한 반의 모든 답안을 한 표로(익명화 전에 받아 두는 기록): 학생 × 회차마다 한 줄, 문항 칸은 가장 긴 시험에 맞춘다. */
function classAnswerRows(tests,students,subsByTest){
  const width=Math.max(0,...tests.map(t=>t.items.length));
  const rows=[['학번','이름','시험','제출','제출 시각','점수','만점','틀린 문항',...Array.from({length:width},(_,i)=>`${i+1}번째 문항 답`)]];
  for(const s of [...students].sort((a,b)=>a.sid.localeCompare(b.sid)))for(const t of tests){
    const r=subsByTest[t.id]?.[s.sid];if(!r)continue;const g=tlGrade(t.items,t.key,r.a,r.el);
    const wrong=Object.keys(g.res).filter(i=>!g.res[i]&&ansCell(t.key[i])).map(i=>t.items[i].no).join(' ');
    rows.push([s.sid,s.name,t.title,SRC_LABEL[r.src]||'제출',fmtAt(r.at),g.score,g.max,wrong,...Array.from({length:width},(_,i)=>i<t.items.length&&i in g.res?pickCell(r.a[i]):'')]);
  }
  return rows;
}

/* ---------- 익명화 계획 (supabase/schema.sql의 teacher_anonymize_class와 같은 규칙) ----------
   - 이름: 반 안에서 학번 순서대로 '학생01', '학생02'… (학생이 100명 이상이면 세 자리)
   - 학번: 9로 시작하는 5자리 번호(90001부터, 이미 쓰인 9xxxx 다음 번호). 고등학교 학번은 9로 시작하지 않으므로
     내년에 같은 학번을 받은 새 학생과 섞이지 않는다.
   - 이미 익명화된 학생(학번 9xxxx이고 이름이 '학생NN')은 그대로 두고, 새로 붙는 번호는 그 뒤부터.
   classStudents [{uid,sid,name}], allSids: 전체 학생 학번 */
const ANON_NAME=/^학생[0-9]+$/,ANON_SID=/^9[0-9]{4}$/;
const isAnon=s=>ANON_SID.test(s.sid)&&ANON_NAME.test(s.name);
function anonPlan(classStudents,allSids){
  const list=[...classStudents].sort((a,b)=>a.sid.localeCompare(b.sid));
  const done=list.filter(isAnon),todo=list.filter(s=>!isAnon(s));
  const width=Math.max(2,String(list.length).length);
  let next=Math.max(90000,...(allSids||[]).filter(x=>ANON_SID.test(x)).map(Number));
  return todo.map((s,k)=>{next++;if(next>99999)throw new Error('anon_sid_full');return {uid:s.uid,sid:s.sid,name:s.name,newSid:String(next),label:'학생'+String(done.length+k+1).padStart(width,'0')}});
}

/* ---------- 실시간 해설 화면: 문항별 오답률·가장 많이 고른 오답, 세트별 요약 (학생 이름 없음) ----------
   recs [{a,el}] */
function liveBoard(test,key,recs){
  const items=(test.items||[]).map((it,i)=>({i,no:it.no,set:it.set||'',area:it.area||'',ans:key[i]&&key[i]!=='0'?key[i]:'',n:0,wrong:0,cnt:[0,0,0,0,0,0]}));
  for(const r of recs)for(const i of tlApplicable(test.items,r.el||'')){const ch=+(String(r.a||'')[i]||0)||0;const x=items[i];x.n++;x.cnt[ch]++;if(!x.ans||String(ch)!==x.ans)x.wrong++}
  for(const x of items){
    x.wrongRate=x.n&&x.ans?x.wrong/x.n:null;
    let best=0,opt=0;for(let o=1;o<=5;o++)if(String(o)!==x.ans&&x.cnt[o]>best){best=x.cnt[o];opt=o}
    x.top=x.ans&&opt?{opt,opts:[1,2,3,4,5].filter(o=>String(o)!==x.ans&&x.cnt[o]===best),share:best/x.n}:null;x.blank=x.n?x.cnt[0]/x.n:0;
  }
  const sm={};for(const x of items){if(!x.set||x.wrongRate==null)continue;const s=sm[x.set]=sm[x.set]||{name:x.set,nos:[],sum:0,k:0};s.nos.push(x.no);s.sum+=x.wrongRate;s.k++}
  const sets=Object.values(sm).map(s=>({name:s.name,nos:s.nos,wrongRate:s.sum/s.k}));
  // 지문 세트가 없는 문항(예: 언어 1번)은 영역별로 따로 묶는다 → 화면에는 '언어(1번)'
  const lm={};for(const x of items){if(x.set||x.wrongRate==null)continue;const k=x.area||'기타';const s=lm[k]=lm[k]||{name:k,nos:[],sum:0,k:0};s.nos.push(x.no);s.sum+=x.wrongRate;s.k++}
  const loose=Object.values(lm).map(s=>({name:s.name,nos:s.nos,wrongRate:s.sum/s.k}));
  const scored=items.filter(x=>x.wrongRate!=null);
  return {n:recs.length,items,sets,loose,avgWrong:scored.length?scored.reduce((a,x)=>a+x.wrongRate,0)/scored.length:null};
}
function sortBoard(items,by){const a=[...items];if(by==='wrong')a.sort((x,y)=>(y.wrongRate??-1)-(x.wrongRate??-1)||x.i-y.i);else a.sort((x,y)=>x.i-y.i);return a}

/* ---------- 파일로 시험 만들기 ---------- */
/* 글 파일 읽기: 보통은 UTF-8, 메모장의 옛 방식(ANSI)으로 저장한 한글 파일은 CP949로 읽는다 */
function decodeText(buf){
  try{return new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){return new TextDecoder('euc-kr').decode(buf)}
}
/* 파일 이름 목록 → 차시 번호로 짝짓기. 'NN차시_사이트등록_통계.txt' / 'NN차시_사이트등록_해설.txt' */
function pairSessionFiles(names){
  const by={};const other=[],dup=[];
  for(const nm of names){
    const m=TL_LOGIC.nfc(nm).match(/(\d{1,3})\s*차시[^\\/]*?(통계|해설)[^\\/]*\.txt$/i);
    if(!m){other.push(nm);continue}
    const n=parseInt(m[1],10);const k=m[2]==='통계'?'stat':'ex';
    const p=by[n]=by[n]||{n,stat:null,ex:null};
    if(p[k]){dup.push(nm);continue}
    p[k]=nm;
  }
  return {pairs:Object.values(by).sort((a,b)=>a.n-b.n),other,dup};
}
/* 시험 제목: "근본국어 N차시 · 독서(사회) · 문학(고전소설) · 문법"
   영역별로 그 영역 세트 이름의 첫 낱말(갈래)을 괄호에 넣는다. 독서 → 문학 → 그 밖의 영역 순서, 언어 영역은 맨 뒤에 '문법'. */
function sessionTitle(n,items){
  const order=['독서','문학','화법','작문','매체','기타'];const parts=[];
  const areas=[...new Set((items||[]).map(it=>it.area).filter(Boolean))];
  const rank=a=>a==='언어'?99:(order.indexOf(a)<0?50:order.indexOf(a));
  for(const a of areas.sort((x,y)=>rank(x)-rank(y))){
    if(a==='언어'){parts.push('문법');continue}
    const g=[...new Set(items.filter(it=>it.area===a&&it.set).map(it=>String(it.set).trim().split(/\s+/)[0]).filter(Boolean))];
    parts.push(g.length?`${a}(${g.join('·')})`:a);
  }
  return [`근본국어 ${n}차시`,...parts].join(' · ');
}
/* 한 차시 파일 한 쌍 → 저장할 시험 내용과 경고. 편집기의 '새 시험 만들기'와 같은 45문항 틀에서 시작해 parseNat·parseEx를 그대로 쓴다. */
function sessionEntry(n,statText,exText){
  const items=[];for(let i=1;i<=45;i++)items.push({no:String(i),area:i<=17?'독서':i<=34?'문학':'기타',type:'',pts:2,el:''});
  const E={items,key:Array(45).fill('0'),nat:[],ex:[],tags:[]};const warn=[];
  if(statText==null)warn.push('통계 파일 없음');
  if(exText==null)warn.push('해설 파일 없음');
  let nat={ok:0,bad:[],odd:[],meta:''},ex={n:0,mismatch:[],cut:[]};
  if(statText!=null){
    nat=TL_LOGIC.parseNat(E,statText);
    if(!/^\s*[#＃]\s*정답\s*[:：]/m.test(statText))warn.push('# 정답: 줄이 없음');
    if(!/^\s*[#＃]\s*영역\s*[:：]/m.test(statText))warn.push('# 영역: 줄이 없음');
    const rw=TL_LOGIC.rangeWarn(nat);if(rw)warn.push(rw);
    // 줄이 통째로 없는 것: 배점이 없으면 모두 2점이 되어 총점이 달라진다(적었지만 못 읽은 줄은 위에서 알렸다)
    const no=(re,k)=>!re.test(statText)&&!nat.lost.some(x=>x.startsWith(k));
    if(no(/^\s*[#＃]\s*(배점|3)/m,'배점'))warn.push('# 배점 3점 문항: 줄이 없음(모두 2점으로 들어감)');
    const miss=['세트','유형'].filter(k=>no(new RegExp('^\\s*[#＃]\\s*'+k,'m'),k));if(miss.length)warn.push(miss.map(k=>'# '+k+':').join(', ')+' 줄이 없음');
    if(nat.bad.length)warn.push(`읽지 못한 줄 ${nat.bad.length}개`);
    if(nat.odd.length)warn.push('전국 자료 확인: '+TL_LOGIC.oddText(nat.odd));
  }
  if(statText==null&&exText!=null){const m=String(exText).match(/^\s*\[\s*(\d{1,2})\s*\]/gm);const k=m?Math.max(...m.map(x=>+x.replace(/\D/g,''))):0;if(k){E.items=E.items.slice(0,k);E.key=E.key.slice(0,k)}}
  if(exText!=null){ex=TL_LOGIC.parseEx(E,exText);
    if(ex.mismatch.length)warn.push(`해설의 정답이 다른 문항: ${ex.mismatch.join(', ')}번`);
    if(ex.cut.length)warn.push(`해설이 너무 길어 자른 문항: ${ex.cut.join(', ')}번`);
    if(ex.stray.length)warn.push(`번호가 두 번 나오거나 시험에 없어 앞 문항 해설에 붙은 글: ${ex.stray.join(', ')}번`);
    if(!ex.n)warn.push("해설의 문항 번호를 읽지 못함(줄 첫머리를 '[1]'이나 '1.'처럼 적어 주세요)");
    else if(ex.n<E.items.length)warn.push(`해설 없는 문항 ${E.items.length-ex.n}개`)}
  const blank=E.key.filter(k=>!k||k==='0').length;if(blank)warn.push(`정답 빈 문항 ${blank}개`);
  const items2=E.items.map(it=>({no:String(it.no),area:it.area||'기타',type:(it.type||'').trim(),pts:+it.pts||2,set:(it.set||'').trim()}));
  return {n,title:sessionTitle(n,items2),items:items2,key:E.key.join(''),
    nat:E.nat.some(Boolean)?items2.map((_,i)=>E.nat[i]||null):null,
    ex:E.ex.some(Boolean)?items2.map((_,i)=>E.ex[i]||null):null,
    natN:E.nat.filter(Boolean).length,typeN:items2.filter(it=>it.type).length,exN:E.ex.filter(Boolean).length,
    pts3:items2.filter(it=>it.pts===3).map(it=>it.no),warn};
}

/* 이미 있는 시험을 파일로 덮어쓸 때 e(sessionEntry)를 고친다: 해설 파일이 없으면 있던 해설을 지우지 않고 그대로 두고, 바뀌는 정답을 경고에 적는다.
   낸 답안이 있는데 문항 수가 바뀌거나 정답이 비면 e.risk에도 적는다(저장 전에 묻는다). 응시 중(old.on)이면 낸 답안이 없어도 문항 수는 묻는다. 있던 전국 자료가 지워지는 것도 경고한다.
   old {key:'3152…', ex:[…]|null, nat:[…]|null, items 있던 문항들, len 문항 수, subs 낸 답안 수}. 있던 영역이 바뀌거나 유형이 지워지는 것도 경고한다. */
function overwriteEntry(e,old){
  const n=e.items.length,had=(old.ex||[]).filter(Boolean).length;
  if(!e.ex&&had){e.ex=e.items.map((_,i)=>old.ex[i]||null);e.exKept=e.ex.filter(Boolean).length;
    e.warn=e.warn.filter(w=>w!=='해설 파일 없음');e.warn.push(`해설 파일 없음: 있던 해설 ${e.exKept}개를 그대로 둠`);
    const mis=TL_LOGIC.exMismatch({items:e.items,key:e.key.split(''),ex:e.ex});if(mis.length)e.warn.push(`있던 해설의 정답이 다른 문항: ${mis.join(', ')}번`)}
  if(old.subs&&old.len!==n)e.warn.push(`이미 낸 답안 ${old.subs}개가 있는데 문항 수가 ${old.len}→${n}로 바뀜`);
  const chg=e.items.filter((_,i)=>/[1-5]/.test(old.key?.[i]||'')&&old.key[i]!==e.key[i]).map(it=>it.no);
  const natHad=(old.nat||[]).filter(Boolean).length;if(!e.nat&&natHad)e.warn.push(`파일에 전국 자료가 없어 있던 ${natHad}문항 자료가 지워짐`);
  const oi=(old.items||[]).slice(0,n),dif=oi.filter((it,i)=>it.area&&it.area!==e.items[i].area).map(it=>it.no),tyLost=oi.filter((it,i)=>(it.type||'').trim()&&!e.items[i].type).length;
  if(dif.length)e.warn.push(`영역이 바뀌는 문항: ${TL_LOGIC.noRange(dif)}`);
  if(tyLost)e.warn.push(`파일에 유형이 없어 있던 ${tyLost}문항 유형이 지워짐`);
  const lost=e.items.filter((_,i)=>/[1-5]/.test(old.key?.[i]||'')&&!/[1-5]/.test(e.key[i]||'')).map(it=>it.no);
  e.risk=old.subs||old.on?.length?[old.len!==n&&`문항 수가 ${old.len}개에서 ${n}개로 바뀜`,old.subs&&lost.length&&`${TL_LOGIC.noRange(lost)} 정답이 비게 됨`].filter(Boolean):[];
  if(chg.length)e.warn.push(`정답이 바뀌는 문항: ${TL_LOGIC.noRange(chg)}`+(old.subs?` (이미 낸 답안 ${old.subs}개의 점수도 바뀜)`:''));
  return e;
}

/* ---------- 반마다 시험 상태 (교사 화면 전체가 같은 규칙을 쓴다) ----------
   t {openFor,closedFor,releasedFor}: 반 이름 목록(teacher.js load()가 test_class 줄에서 반마다 만든다).
   서버(student_submit·student_home)와 같은 규칙: 결과를 공개한 반은 is_open이 남아 있어도 응시 중이 아니다(학생이 더 낼 수 없음). */
const clsRel=(t,c)=>(t.releasedFor||[]).includes(c);
const clsOpen=(t,c)=>(t.openFor||[]).includes(c)&&!clsRel(t,c);
const clsClosed=(t,c)=>(t.closedFor||[]).includes(c);
/* 상태 칩 [종류, 글]: 고른 반 cs가 모두 공개 → '결과 공개', 일부 공개 → '공개 k/n', 응시 중 → '응시 중(k/n)',
   그 반에서 열었다 닫음 → '마감', 아무것도 안 함 → '준비 중'. 다른 반에서 닫은 것은 이 반 상태에 섞지 않는다. */
function testStatus(t,cs){
  cs=cs&&cs.length?cs:[''];
  const rel=cs.filter(c=>clsRel(t,c)).length,op=cs.filter(c=>clsOpen(t,c)).length,cl=cs.filter(c=>clsClosed(t,c)&&!clsRel(t,c)&&!clsOpen(t,c)).length;
  if(rel&&rel===cs.length)return['rel','결과 공개'];if(rel)return['rel',`공개 ${rel}/${cs.length}`];
  if(op)return['open',cs.length>1?`응시 중 ${op}/${cs.length}`:'응시 중'];
  if(cl)return['closed',cs.length>1&&cl<cs.length?`마감 ${cl}/${cs.length}`:'마감'];
  return['draft','준비 중'];
}
/* '미제출'을 셀 대상 반: 이 시험이 지금 열렸거나, 열었다 닫았거나, 결과를 공개한 반(주어진 순서). 한 번도 안 연 반은 넣지 않는다. */
function submitTargets(t,classes){return (classes||[]).filter(c=>c&&(clsOpen(t,c)||clsClosed(t,c)||clsRel(t,c)))}
/* 제출 현황(반 분석 '제출 현황'·'지금 할 일'·실시간 현황이 모두 이것으로 센다).
   classes: 고른 반 목록, lists {반:[{id:학번,name}]}, doneSids: 이 시험 답안이 있는 학번(Set 또는 배열).
   돌려주는 값: rows [{sid,name,cls,done,late,open}] (학번순), n 낸 학생 / m 대상 학생,
   miss 아직 안 냄(응시 중이거나 닫은 반), late 결과 공개 전에 못 냄(공개한 반이라 더 낼 수 없음),
   openMiss 응시 중인 반에서 아직 안 낸 학생, classes 대상 반, openClasses 응시 중인 반 */
function submitStatus(t,classes,lists,doneSids){
  const done=doneSids instanceof Set?doneSids:new Set(doneSids||[]);
  const cs=submitTargets(t,classes);const rows=[];
  for(const c of cs)for(const p of (lists&&lists[c])||[]){const d=done.has(p.id);rows.push({sid:p.id,name:p.name,cls:c,done:d,late:!d&&clsRel(t,c),open:clsOpen(t,c)})}
  rows.sort((a,b)=>a.sid<b.sid?-1:a.sid>b.sid?1:0);
  const left=rows.filter(r=>!r.done);
  return {classes:cs,openClasses:cs.filter(c=>clsOpen(t,c)),rows,n:rows.length-left.length,m:rows.length,
    miss:left.filter(r=>!r.late),late:left.filter(r=>r.late),openMiss:left.filter(r=>r.open)};
}

/* ---------- 시험 고르기 (반 분석·학생 리포트 칩, 기본 선택) ---------- */
/* 고른 반(들)에서 응시가 열렸거나, 열었다 닫았거나, 결과를 공개했거나, 답안이 하나라도 있는 시험은 위에(main), 나머지는 '준비 중인 시험'으로 접는다(more).
   tests [{id,openFor,closedFor,releasedFor}] (보여 줄 순서), classes: 고른 반 이름 목록, hasRecs(test)→bool */
function splitTestChips(tests,classes,hasRecs){
  const cs=(classes||[]).filter(c=>c!=null);const main=[],more=[];
  for(const t of tests||[]){
    const live=cs.some(c=>clsOpen(t,c)||clsClosed(t,c)||clsRel(t,c))||(hasRecs?!!hasRecs(t):false);
    (live?main:more).push(t);
  }
  return {main,more};
}
/* 기본으로 고를 시험: 지금 응시 중인 시험 → 가장 최근에 결과를 공개했거나 답안이 들어온 시험 → (아무 활동이 없으면) 목록의 처음: 첫 수업 전에는 1차시다.
   rows [{id,open:bool,relAt:ms,lastAt:ms}] (목록 순서). 같으면 목록에서 뒤에 있는 것. */
function pickDefaultTest(rows){
  const L=rows||[];if(!L.length)return null;
  const act=r=>Math.max(+r.relAt||0,+r.lastAt||0);
  let best=null;
  for(const r of L){
    if(!best){best=r;continue}
    const a=[r.open?1:0,act(r)],b=[best.open?1:0,act(best)];
    if(a[0]>b[0]||(a[0]===b[0]&&a[1]>=b[1]))best=r;
  }
  if(!best.open&&!act(best))best=L[0];
  return best.id;
}
/* 정답 미리 보기: 5개씩 띄어 쓴다 '5254234515' → '52542 34515' */
function groupKey(key,n=5){const s=String(key||'');const out=[];for(let i=0;i<s.length;i+=n)out.push(s.slice(i,i+n));return out.join(' ')}
/* 정답 풀어 쓰기(마우스를 올리거나 누르면): '1번 5, 2번 2, …'. items가 있으면 그 문항 번호를 쓴다. */
function keyTip(key,items){return Array.from(String(key||''),(d,i)=>`${items&&items[i]?items[i].no:i+1}번 ${d==='0'?'?':d}`).join(', ')}

/* ---------- 시험 칩 (반 분석·학생 리포트·실시간 현황이 같은 칩을 쓴다) ---------- */
/* 칩 글: 'N차시'만. 차시가 없으면 끝의 괄호 메모를 떼고 짧게('3월 학력평가 (예시)' → '3월 학력평가'). 전체 제목은 칩의 title·data-tip으로. */
function chipLabel(title,max=12){
  const s=String(title??'').trim();if(/\d+\s*차시/.test(s))return TL_LOGIC.sessionLabel(s);
  const t=s.replace(/\s*[\(\[][^\)\]]*[\)\]]\s*$/,'').trim()||s;
  return t.length>max?t.slice(0,max)+'…':t;
}
/* 칩 상자(2줄 높이, 안에서 위아래로 넘김)에서 고른 칩이 보이게 할 scrollTop. 이미 보이면 지금 값 그대로.
   cur: 지금 scrollTop, viewH: 상자 보이는 높이, top·h: 상자 안에서 칩의 위치·높이 */
function revealScroll(cur,viewH,top,h){
  if(top<cur)return Math.max(0,top);
  if(top+h>cur+viewH)return Math.max(0,top+h-viewH);
  return cur;
}

/* ---------- 종이 답안 입력 미리 보기 ---------- */
/* text: 붙여넣은 글. 한 줄에 '학번 이름 답안' 또는 '학번 답안'(선택과목 시험은 화작/언매도), 또는 학생 화면이 만든 'KORA1.' 코드.
   o.tid: 고른 회차 id, o.tests {id:{title,items}}, o.roster {학번:{name,cls}} (반 없는 학생은 cls ''),
   o.decode: 'KORA1.' 뒤 글 → {n,t,a,e,at} (브라우저에서 넘겨 준다), o.now: 시각(ms).
   돌려주는 값 rows(줄 순서) [{line,ok,sid,name,cls,tid,a,el,at,cnt,typed,msg}], ok(저장할 줄), bad(저장하지 않을 줄), dup(두 번 이상 나온 학번).
   - 명단에 없는 학번, 학번이 없는 줄은 ✗(저장하지 않음). 반은 고른 반이 아니라 그 학생의 실제 반.
   - 같은 시험에 같은 학번이 두 줄 이상이면 어느 쪽이 맞는지 알 수 없으므로 그 줄을 모두 ✗로 두고 줄 번호를 알려 준다(한 줄만 남기고 다시 확인). */
/* 답이 칸마다 나뉜 줄(엑셀 표, 쉼표, 띄어쓰기): 빈 칸이나 '-'·'x'는 답을 비운 자리다. 그냥 이어 붙이면 뒤의 답이 한 칸씩 밀리고,
   점수·맞은 수 칸까지 함께 복사했을 때는 개수가 우연히 맞아 그대로 저장된다. 그래서 칸을 세어 문항 수와 같을 때만 읽는다.
   raw: 한 줄(양 끝을 자르지 않은 것), n: 필요한 답 수. 돌려주는 값: null(칸으로 나뉜 줄이 아님) | {line: 빈 자리를 '.'으로 채운 줄} | {msg: 막는 까닭} */
function answerCells(raw,n){
  const cs=raw.replace(/[\r\n]+$/,'').split(raw.includes('\t')?'\t':/,.*,.*,/.test(raw)?',':/\s+/).map(x=>x.trim()==='비움'?'.':x.trim());// '비움'은 내보낸 CSV에서 답하지 않은 문항
  const no=/^[-–—−xX×.]$/;let k=cs.length;while(k>0&&(/^[\d.]*$/.test(cs[k-1])&&!/^\d{5}$/.test(cs[k-1])||no.test(cs[k-1])))k--;
  if(!cs.slice(0,k).some(x=>/(?:^|\D)\d{5}(?!\d)/.test(x)))return null;
  const c=cs.slice(k);
  if(raw.includes('\t')&&c.length===2&&n>2&&c[0].length===n-1&&c[1].length===1)return {msg:`답안 ${n-1}개 뒤에 다른 칸의 숫자(${c[1]})가 있습니다. 점수 칸이면 빼고, 빈 답은 0으로 적어 주세요`};
  const one=c.filter(x=>x.length===1).length;if(one<3||one<c.filter(x=>x.length>1).length*2||!c.some(x=>x===''||no.test(x)))return null;
  while(c.length>n&&c[c.length-1]==='')c.pop();
  if(c.length!==n)return {msg:`빈 칸까지 세면 답안 ${c.length}칸, 필요한 수 ${n}칸. 점수·번호 칸이나 빈 열을 빼고 답안 칸만 붙여 넣어 주세요`};
  const w=c.find(x=>x.length>1);if(w)return {msg:`답안 칸에 답이 아닌 숫자(${w})가 있습니다`};
  return {line:cs.slice(0,k).join(' ')+' '+c.map(x=>x===''||no.test(x)?'.':x).join(' ')};
}
function importPlan(text,o){
  const tests=o.tests||{},roster=o.roster||{},now=o.now||Date.now();
  const rows=[];
  TL_LOGIC.toDigits(TL_LOGIC.tidy(text)).replace(/^﻿/,'').split(/\r?\n/).forEach((raw,k)=>{
    const line=raw.trim();if(!line)return;const no=k+1;const short=line.length>24?line.slice(0,24)+'…':line;
    const bad=(msg,x)=>rows.push({line:no,ok:false,text:short,msg,...(x||{})});
    let tid=o.tid,typed='',a='',el='',at=now,cnt=0;
    if(line.startsWith('KORA1.')){
      let c;try{c=o.decode(line.slice(6))}catch(e){c=null}
      if(!c||typeof c!=='object'){bad('학생 화면 코드를 읽지 못했습니다');return}
      const t=tests[c.t];if(!t){bad('없는 시험의 코드입니다');return}
      tid=c.t;typed=String(c.n||'').trim().replace(/\s+/g,' ');el=c.e||'';at=+c.at||now;
      const ap=tlApplicable(t.items,el);const ans=String(c.a||'');
      a=ans.slice(0,t.items.length).padEnd(t.items.length,'0');cnt=ap.filter(i=>ans[i]&&ans[i]!=='0').length;
    }else{
      const t=tests[tid];if(!t){bad('회차를 먼저 고르세요');return}
      const cl=answerCells(raw,tlApplicable(t.items,/화작|화법과작문/.test(line)?'화작':/언매|언어와매체/.test(line)?'언매':'').length);
      if(cl&&cl.msg){bad(cl.msg,{sid:(line.match(/(?:^|\D)(\d{5})(?!\d)/)||[])[1]||''});return}
      const toks=(cl?cl.line:line).split(/[\s,\t]+/);
      const ei=toks.findIndex(x=>/^(화작|언매|화법과작문|언어와매체)$/.test(x));if(ei>=0){el=/화/.test(toks[ei])?'화작':'언매';toks.splice(ei,1)}
      let ans=toks.pop()||'';
      // '31524 13524'처럼 답을 띄어 적은 줄: 앞에 학번이 남아 있는 동안 숫자 묶음을 이어 붙인다
      while(toks.length>1&&/^[0-5.]+$/.test(ans)&&/^[0-5.]+$/.test(toks[toks.length-1])&&toks.slice(0,-1).some(x=>/(?:^|\D)\d{5}(?!\d)/.test(x)))ans=toks.pop()+ans;
      // 6~9가 섞인 답: 개수가 모자란다거나 숫자가 없다고 하지 않고 어느 숫자가 잘못인지 알린다
      const bd=[ans,toks[toks.length-1]].find((x,j)=>/^[\d.]+$/.test(x||'')&&/[6-9]/.test(x)&&toks.slice(0,j?-1:undefined).some(y=>/(?:^|\D)\d{5}(?!\d)/.test(y)));
      if(bd){bad(`답안에 1~5가 아닌 숫자(${[...new Set(bd.match(/[6-9]/g))].join(', ')})가 있습니다`,{sid:(toks.join(' ').match(/\d{5}/)||[])[0]||''});return}
      typed=toks.join(' ').trim();
      if(!typed||!/^[0-5.]+$/.test(ans)){bad('학번 뒤에 답안 숫자가 필요합니다');return}
      const ap=tlApplicable(t.items,el);const hasEl=t.items.some(it=>it.el);
      if(hasEl&&!el){bad('화작 또는 언매를 적어 주세요',{sid:(typed.match(/\d{5}/)||[])[0]||''});return}
      const ds=ans.replace(/\./g,'0');
      if(ds.length!==ap.length){bad(`답안 ${ds.length}개, 필요한 수 ${ap.length}개`,{sid:(typed.match(/\d{5}/)||[])[0]||''});return}
      const arr=Array(t.items.length).fill('0');ap.forEach((i,j)=>arr[i]=ds[j]);a=arr.join('');cnt=ap.length;
    }
    const m=typed.match(/(?:^|\D)(\d{5})(?!\d)/);const sid=m?m[1]:'';
    if(!sid){bad('학번(숫자 5자리)이 없습니다');return}
    const ro=roster[sid];if(!ro){bad('명단에 없는 학번',{sid});return}
    const nm=typed.replace(sid,'').trim();
    const blank=tlApplicable(tests[tid].items,el).filter(i=>a[i]==='0').map(i=>tests[tid].items[i].no);
    rows.push({line:no,ok:true,sid,blank,name:sid+' '+ro.name,cls:ro.cls||'',tid,a,el,at,cnt,typed:nm&&nm!==ro.name?nm:''});
  });
  const seen={};for(const r of rows)if(r.ok)(seen[r.tid+'|'+r.sid]=seen[r.tid+'|'+r.sid]||[]).push(r.line);
  const dup=[];
  for(const r of rows){if(!r.ok)continue;const ls=seen[r.tid+'|'+r.sid];if(ls.length<2)continue;
    if(!dup.includes(r.sid))dup.push(r.sid);
    Object.assign(r,{ok:false,msg:`같은 학번이 ${ls.join('·')}번째 줄에 있습니다. 한 줄만 남기고 다시 확인해 주세요`})}
  return {rows,ok:rows.filter(r=>r.ok),bad:rows.filter(r=>!r.ok),dup};
}
/* 종이 답안 저장 결과 한 줄: '3명 저장, 2명 건너뜀(91999, 20315)'. skipped: 건너뛴 줄 [{sid,line}] */
function importResultMsg(saved,skipped,extra){
  const L=skipped||[];const ids=[...new Set(L.map(x=>x.sid||(x.line+'번째 줄')))];
  return `${saved}명 저장`+(ids.length?`, ${ids.length}명 건너뜀(${ids.join(', ')})`:'')+(extra?' · '+extra:'');
}

/* ---------- 여러 반 한꺼번에 (시험 관리·반 분석 '전체') ---------- */
/* act: 'open' 응시 열기 | 'close' 응시 닫기 | 'release' 결과 공개(응시도 닫힘) | 'key' 정답·해설 공개(결과 공개한 반만).
   classes: 대상 후보 반, o {recs:{반:답안 수}, lists:{반:[{id,name}]}, done:Set(답안 있는 학번), keyRel(반)→bool, hidden:[반], keyMissing:bool}
   돌려주는 값 [{cls,ok,why,n,miss,size}] — ok=이 동작을 할 수 있는 반(확인 상자에서 처음부터 체크), why=못 하는 까닭, miss=아직 안 낸 학생 수(submitStatus). */
function bulkPlan(act,t,classes,o){
  o=o||{};const done=o.done instanceof Set?o.done:new Set(o.done||[]);
  return (classes||[]).map(c=>{
    const rel=clsRel(t,c),op=clsOpen(t,c),kr=rel&&!!(o.keyRel&&o.keyRel(c)),n=(o.recs&&o.recs[c])||0;
    const SS=submitStatus(t,[c],o.lists||{},done);const size=((o.lists&&o.lists[c])||[]).length;
    let why='';
    if((o.hidden||[]).includes(c))why='숨긴 반';
    else if(act==='open')why=rel?'이미 결과 공개':op?'이미 응시 중':'';
    else if(act==='close')why=op?'':'응시 중이 아님';
    else if(act==='release')why=rel?'이미 결과 공개':o.keyMissing?'정답이 비어 있음':!n?'낸 답안 없음':'';
    else if(act==='key')why=!rel?'결과 공개 전':kr?'이미 정답·해설 공개':'';
    return {cls:c,ok:!why,why,n,miss:SS.miss.length,size};
  });
}
/* 시험 관리 표의 순서: 지금 쓰는 차시가 맨 위, 그 아래로 지난 차시(최근 것부터), 아직 쓸 때가 안 된 차시는 맨 아래에 차례대로.
   그냥 뒤집으면 미리 만들어 둔 마지막 차시가 맨 위로 온다. L: 차시 순서대로 [{used, rel, open}]. 마지막으로 쓴 차시의 결과를 공개했으면 다음 차시가 맨 위다.
   응시 중인 차시가 있으면 그것이 맨 위다(뒤 차시를 잘못 열었다 닫은 적이 있어도 지금 하는 차시가 밀리지 않게). */
function recentFirst(L){
  let k=-1;L.forEach((x,i)=>{if(x.used)k=i});
  if(k>=0&&L[k].rel&&k+1<L.length)k++;
  const o=L.map(x=>!!x.open).lastIndexOf(true);if(o>=0)k=o;
  return [...L.slice(0,k+1).reverse(),...L.slice(k+1)];
}
const BULK_LABEL={open:'응시 열기',close:'응시 닫기',release:'결과 공개',key:'정답·해설 공개'};

if(typeof module!=='undefined'&&module.exports)module.exports={recentFirst,decodeText,bulkPlan,BULK_LABEL,chipLabel,revealScroll,importPlan,importResultMsg,clsOpen,clsRel,clsClosed,testStatus,submitTargets,submitStatus,splitTestChips,pickDefaultTest,groupKey,keyTip,tlGrade,csvCell,toCsv,CSV_BOM,safeFileName,testCsvRows,classCumRows,classAnswerRows,anonPlan,isAnon,liveBoard,sortBoard,pairSessionFiles,sessionTitle,sessionEntry,overwriteEntry};
