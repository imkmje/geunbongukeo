"use strict";
/* 근본국어 학생 화면에서만 쓰는 순수 함수(화면 없음). tests/student-logic.test.js가 함께 쓴다.
   - score100: 원점수를 100점 환산(반올림)
   - blankList · blankNos · blankSentence: 빈 문항 번호 목록과 확인 문장
   - classStats: 서버가 준 반 통계를 화면용으로 고르기(응시 인원이 적으면 서버가 null을 준다)
   - studentTestSort: 학생 시험 목록 순서
   - rpcErrorKind: 학생 함수 오류를 종류별로 나누기
   - newDeviceId · deviceIdOk · rpcMissing: 로그인 기기 번호와 '서버에 그 함수가 없음' 알아보기 */

/* 원점수 → 100점 환산 점수(정수, 반올림). 만점이 없으면 null */
function score100(score,max){
  const s=Number(score),m=Number(max);
  if(!m||!isFinite(s)||!isFinite(m))return null;
  return Math.round(s*100/m);
}
/* 비율(0~1) → 100점 환산 점수(정수). 없으면 null */
function pct100(p){return p==null||!isFinite(p)?null:(typeof rnd==='function'?rnd:require('./logic.js').rnd)(p*100)}
/* 원점수 한 자리 소수(반 평균 원점수용): 16 → '16', 16.25 → '16.3' */
function oneDec(v){if(v==null||!isFinite(v))return '–';const r=Math.round(v*10)/10;return String(r)}

/* 빈 문항: idx(채점하는 문항 자리 목록) 중 답이 '0'이거나 없는 자리 → [{i,no}] */
function blankList(items,answers,idx){
  const a=String(answers||'');
  const list=idx||(items||[]).map((_,i)=>i);
  return list.filter(i=>!/[1-5]/.test(a[i]||'')).map(i=>({i,no:String(items?.[i]?.no??(i+1))}));
}
/* '7번, 9번' (max개를 넘으면 '… 외 N문항'). fmt로 번호 하나를 다르게 쓸 수 있다(화면에서는 누르는 단추). 단추는 테두리로 나뉘므로 쉼표 없이 띄어 쓴다(쉼표가 다음 줄 맨 앞으로 밀리지 않게) */
function blankNos(list,max=10,fmt){
  const n=(list||[]).length;if(!n)return '';
  const shown=list.slice(0,max).map(fmt||(x=>x.no+'번')).join(fmt?' ':', ');
  return n>max?`${shown} 외 ${n-max}문항`:shown;
}
/* 제출 확인 문장: '7번, 9번이 비어 있습니다. 그대로 낼까요?' */
function blankSentence(list,max=10,fmt){
  if(!(list||[]).length)return '그대로 낼까요?';
  return `${blankNos(list,max,fmt)}이 비어 있습니다. 그대로 낼까요?`;
}


/* 반 통계: 응시 인원이 적으면(5명 미만) 서버가 stats 전체나 avgPct·ir·dist 같은 칸을 null로 준다.
   NaN·undefined가 화면에 새지 않게 숫자가 아닌 값은 null로 바꾸고, 반 평균이 없으면 반 통계 전체를 숨긴다(hidden).
   (반 평균을 가리면서 문항별 반 정답률만 보여 주면 이상하고, 적은 인원에서는 그것도 개인 정보가 되므로) */
const CLS_HIDDEN_MSG='응시 인원이 적어 반 평균을 보여 드리지 않습니다.';
const finOrNull=v=>typeof v==='number'&&isFinite(v)?v:null;
function classStats(stats){
  const s=stats&&typeof stats==='object'?stats:{};
  const avgPct=finOrNull(s.avgPct);const n=finOrNull(s.n)||0;
  if(avgPct==null||s.hidden===true)return {n,avgPct:null,ir:[],dist:[],area:{},type:{},hidden:true};
  const obj=o=>{const out={};if(o&&typeof o==='object')for(const k of Object.keys(o)){const v=finOrNull(o[k]);if(v!=null)out[k]=v}return out};
  return {n,avgPct,
    ir:Array.isArray(s.ir)?s.ir.map(finOrNull):[],
    dist:Array.isArray(s.dist)?s.dist.map(d=>Array.isArray(d)?d.map(finOrNull):null):[],
    area:obj(s.area),type:obj(s.type),hidden:false};
}

/* 학생 시험 목록 순서: 지금 할 일이 있는 시험(응시 중 → 틀린 문항 다시 풀기 남음)을 맨 위에,
   나머지 끝난 시험은 최근 것부터(시행일·차시 번호의 거꾸로: 10차시 → 2차시). 할 일이 있는 시험끼리는 차시 순서. 원래 배열은 바꾸지 않는다. */
function studentTestSort(tests){
  const ord=typeof testOrder==='function'?testOrder:require('./logic.js').testOrder;
  const rank=t=>t.is_open?0:t.retry_due?1:2;
  const key=t=>({date:t.test_date||'',title:t.title||'',created:t.created_at||''});
  return (tests||[]).map((t,i)=>({t,i})).sort((a,b)=>rank(a.t)-rank(b.t)||(rank(a.t)===2?-1:1)*ord(key(a.t),key(b.t))||a.i-b.i).map(x=>x.t);
}

/* 누적 기록 순서: 교사 화면과 같은 차시 순서(1차시 → 15차시). 서버는 시험을 만든 순서로 주므로 여기서 맞춘다. 원래 배열은 바꾸지 않는다. */
function resultSort(rows){
  const ord=typeof testOrder==='function'?testOrder:require('./logic.js').testOrder;
  const key=t=>({date:t.test_date||'',title:t.title||''});
  return (rows||[]).map((t,i)=>({t,i})).sort((a,b)=>ord(key(a.t),key(b.t))||a.i-b.i).map(x=>x.t);
}

/* 답안지에 쓸 임시 답안 {a,el,b}. saved: 이 기기에 저장해 둔 것(없을 수 있음), b: 쓰기 시작할 때 서버의 제출 시각.
   - 저장해 둔 것이 없으면 이미 낸 답(없으면 빈 답안지)에서 시작한다.
   - 쓰기 시작한 뒤에 다른 기기나 선생님이 새로 낸 답이 있으면(제출 시각이 다름) 그 답이 최신이므로 거기서 다시 시작한다.
   - 선생님이 문항 수를 고쳤으면 길이를 맞춘다(다르면 제출이 거절된다). */
function draftFor(t,saved){
  const n=t.items.length;const fit=a=>String(a||'').padEnd(n,'0').slice(0,n);const at=t.submitted_at||null;
  if(!saved||typeof saved.a!=='string'||('b' in saved&&(saved.b||null)!==at))return {a:fit(t.answers),el:'',b:at};
  if(saved.a.length!==n)saved.a=fit(saved.a);
  return saved;
}
/* 시험 목록에 보일 임시 답안 상태: {kind:'writing',filled,n} 안 내고 쓰는 중 | {kind:'unsent'} 낸 뒤 고쳤지만 다시 안 냄 | null */
function draftStatus(t,saved){
  if(!t||!t.is_open||!saved)return null;
  const d=draftFor(t,{...saved}),n=t.items.length;
  if(t.submitted_at)return d.a===String(t.answers||'').padEnd(n,'0').slice(0,n)?null:{kind:'unsent'};
  const filled=(d.a.match(/[1-5]/g)||[]).length;
  return filled?{kind:'writing',filled,n}:null;
}

/* 학생 함수(rpc) 오류 → 'session'(로그인이 끊김·토큰이 망가짐) | 'class_hidden' | 'must_change' | null(그 밖의 오류).
   토큰이 uuid 모양이 아니면 서버는 invalid_session 대신 '22P02 invalid input syntax for type uuid'를 돌려준다. */
function rpcErrorKind(err){
  if(!err)return null;
  const m=String(err.message||'')+' '+String(err.details||'');
  if(/class_hidden/.test(m))return 'class_hidden';
  if(/must_change_password/.test(m))return 'must_change';
  if(/invalid_session/.test(m)||err.code==='22P02'||/invalid input syntax for type uuid/i.test(m))return 'session';
  return null;
}

/* 로그인 기기 번호: 브라우저마다 한 번 만들어 저장해 두는 무작위 32자(16진수). 서버 student_login_dev가 받는다
   (기본 규칙에서는 쓰지 않고, 잠금 방식 D를 고르면 '로그인했던 기기'를 알아보는 데 쓴다). 비밀번호가 아니다.
   rnd(n): 0~255 바이트 n개를 돌려주는 함수(테스트용). 없으면 crypto.getRandomValues, 그것도 없으면 Math.random. */
function newDeviceId(rnd){
  const bytes=rnd?rnd(16):(typeof crypto!=='undefined'&&crypto.getRandomValues)?crypto.getRandomValues(new Uint8Array(16)):Array.from({length:16},()=>Math.floor(Math.random()*256));
  return Array.from(bytes,b=>(b&255).toString(16).padStart(2,'0')).join('');
}
/* 서버가 받는 모양(영문·숫자·_- 16~64자)인지 */
const deviceIdOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(v);
/* rpc 오류가 '서버에 그 함수가 없음'(아직 새 SQL을 실행하지 않은 서버)인지: PostgREST PGRST202 */
function rpcMissing(err){
  if(!err)return false;
  return err.code==='PGRST202'||/could not find the function/i.test(String(err.message||''));
}

if(typeof module!=='undefined'&&module.exports)module.exports={resultSort,draftFor,draftStatus,score100,pct100,oneDec,blankList,blankNos,blankSentence,noRange:require('./logic.js').noRange,CLS_HIDDEN_MSG,classStats,studentTestSort,rpcErrorKind,newDeviceId,deviceIdOk,rpcMissing};
