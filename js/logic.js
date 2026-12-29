"use strict";
/* 근본국어: 화면(DOM) 없이 돌아가는 순수 함수. 교사·학생 화면과 tests/가 함께 쓴다.
   - parseNat: '사이트등록_통계' 파일(# 정답·# 배점 3점 문항·# 영역·# 세트·# 유형 줄 + 전국 정답률 줄)
   - parseEx: '사이트등록_해설' 파일([번호] 정답 ③ … 블록)
   - pwProblem: 학생 새 비밀번호 규칙 */

const PW_MIN=6;
/* 새 비밀번호가 규칙에 맞으면 '' , 아니면 학생에게 보여 줄 이유를 돌려준다. (서버도 같은 규칙으로 다시 확인한다) */
function pwProblem(pw,sid){
  const p=String(pw??'').trim();
  if(p.length<PW_MIN)return `비밀번호는 ${PW_MIN}자 이상이어야 합니다.`;
  if(new TextEncoder().encode(p).length>72)return '비밀번호가 너무 깁니다. 조금 짧게 정해 주세요.';  // bcrypt 한계 72바이트(한글 약 24자)
  if(p===String(sid??'').trim())return '학번과 같은 비밀번호는 쓸 수 없습니다.';
  return '';
}

/* 앞말의 받침에 맞는 조사: josa('백운반','으로/로') → '으로'. 숫자는 읽는 소리로 본다(1 일, 3 삼). 알 수 없으면 '으로(로)'처럼 둘 다. */
function josa(w,pair){
  const [a,b]=pair.split('/'),c=String(w??'').normalize('NFC').replace(/[^가-힣A-Za-z0-9]+$/,'').slice(-1);let k=-1;// 0 받침 없음, 8 ㄹ, 그 밖은 받침 있음
  if(/[가-힣]/.test(c))k=(c.charCodeAt(0)-0xAC00)%28;else if(/\d/.test(c))k=[21,8,0,16,0,0,1,8,8,0][+c];else if(/[A-Za-z]/.test(c))k=/[LR]/i.test(c)?8:/[MN]/i.test(c)?16:0;
  return k<0?`${a}(${b})`:k===0||(k===8&&a==='으로')?b:a;
}
/* 다른 기기에서 온 글을 고르게 한다: 맥에서 자음·모음이 풀린 한글(NFD)은 합치고, 전각 숫자(１２３)·전각 빈칸은 보통 것으로 */
const nfc=s=>String(s??'').normalize('NFC');
const tidy=s=>nfc(s).replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/\u3000/g,' ');
const CIRC_DIGIT={'①':'1','②':'2','③':'3','④':'4','⑤':'5'};
const toDigits=s=>String(s).replace(/[①②③④⑤]/g,c=>CIRC_DIGIT[c]);
/* "1~6 독서 / 7~10 문학" → [{a:1,z:6,name:'독서'},…]. '1 언어'처럼 한 문항만 적어도 읽는다.
   물결표·줄표는 한글(∼)·맥(〜)·전각(～) 모양도 같은 것으로, '1~5번 가'·'1~5: 가'도 읽는다. 쉼표 뒤에 '6~10 …'이 오면 거기서도 나눈다. */
const DASH=s=>tidy(s).replace(/[∼〜～⁓–—―−‐‑]/g,'~');
const rangeParts=s=>tidy(s).replace(/←.*$/,'').split(/\s*\/\s*(?=[\d])|\s*,\s*(?=\d+\s*[~\-∼〜～⁓–—―−‐‑]\s*\d+\s*[번:：]?\s)/).map(x=>x.trim()).filter(Boolean);
function parseRanges(s){
  const out=[];
  for(const part of rangeParts(s)){
    const m=part.match(/^(\d+)(?:\s*번?\s*[~\-∼〜～⁓–—―−‐‑]\s*(\d+))?\s*(?:번\s*[:：]?|[:：])?\s+(.+)$/);if(!m)continue;
    const a=+m[1],z=m[2]?+m[2]:a;out.push({a:Math.min(a,z),z:Math.max(a,z),name:m[3].trim()});
  }
  return out;
}
/* '2, 5~7번' → [2,5,6,7] */
function parseNos(s){
  const out=[];for(const m of DASH(s).matchAll(/(\d+)(?:\s*번?\s*[~\-]\s*(\d+))?/g)){const a=+m[1],z=m[2]?+m[2]:a;for(let n=Math.min(a,z);n<=Math.max(a,z)&&n-Math.min(a,z)<100;n++)if(!out.includes(n))out.push(n)}
  return out;
}
/* 오늘 날짜 'YYYY-MM-DD'(이 컴퓨터의 시간대). toISOString은 영국 시각이라 한국에서 아침 9시 전에는 어제가 된다. */
function localDate(d=new Date()){const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
/* 정답을 이어 적은 글에서 비워 둔 자리 표시(- ? _ * X, 빈 괄호, 쉼표 사이 빈칸)를 0으로 바꾼다. 그냥 버리면 뒤 정답이 한 칸씩 밀린다.
   '31524-13524'처럼 다섯 개씩 끊어 적은 '-', '3-1-5'처럼 숫자마다 넣은 '-', '1-3 2-1'처럼 번호를 붙인 '-'와 다른 글자가 섞인 글은 그대로 둔다. */
function keyBlanks(src){
  let s=String(src).replace(/\(\s*\)/g,' ? ');
  if(/[^\d\s,./|·\-–—―−ㅡ?？_*xX×✕]/.test(s)||/^\s*\d+-\d(?:[\s,]+\d+-\d)+\s*$/.test(s)||/^\s*\d(?:\s*-\s*\d)+\s*$/.test(s))return s;
  s=s.replace(/[?？_*xX×✕]/g,'0').replace(/,(?=\s*,)/g,',0');
  return s.replace(/[-–—―−ㅡ]/g,(m,at)=>{const run=s.slice(0,at).match(/(\d*)(\s*)$/),after=/^\s|^$/.test(s.slice(at+1));
    if(!s.slice(0,at).trim()&&/^\s+\d{5}/.test(s.slice(at+1)))return ' ';// 줄 앞의 '- '는 글머리표
    return run[1].length>=5&&run[1].length%5===0&&!(run[2]&&!after)?' ':'0'});
}
/* '정답 한 번에 넣기': 숫자나 ①~⑤를 이어 붙인 글로 그 과목(el) 문항의 정답을 차례로 채운다(key를 고친다).
   돌려주는 값 {n 채운 수, got 읽은 정답 수, need 문항 수}: got과 need가 다르면 빠지거나 더 적은 것이다. */
function fillKey(items,key,text,el=''){
  const raw=toDigits(tidy(text)),src=raw.includes('\t')?raw:keyBlanks(raw);let ds=src.replace(/[^0-5]/g,'').split('').filter(Boolean);
  const idx=items.map((it,i)=>(it.el||'')===el?i:-1).filter(i=>i>=0);let n=0;
  // 6~9가 있으면(오타이거나 '1.3 2.1'처럼 문항 번호를 함께 적음) 그 뒤가 한 칸씩 밀려 엉뚱한 정답이 되므로 채우지 않는다
  const bad=[...new Set(src.match(/[6-9]/g)||[])].sort();if(bad.length)return {n:0,got:ds.length,need:idx.length,bad};
  // 엑셀 표에서 복사한 칸: 빈 칸은 건너뛰지 않고 그 문항을 비워 둔다(건너뛰면 뒤 정답이 한 칸씩 밀린다)
  if(src.includes('\t')){const c=src.split(/\r?\n/).filter(l=>l.trim()).flatMap(l=>l.split('\t').map(x=>x.trim()));if(c.every(x=>/^[0-5]?$/.test(x))){while(c.length>idx.length&&c[c.length-1]==='')c.pop();ds=c.map(x=>x||'0')}}
  // 문항보다 많으면 번호 줄이나 배점 칸이 함께 온 것이다: 앞에서부터 채우면 '1, 2, 3…'이 정답이 되므로 채우지 않는다
  if(ds.length>idx.length)return {n:0,got:ds.length,need:idx.length,over:true};
  const blank=[];idx.forEach((i,k)=>{if(ds[k]!=null){key[i]=ds[k];if(ds[k]==='0')blank.push(items[i].no);else n++}});
  return {n,got:ds.length,need:idx.length,...(blank.length?{blank}:{})};
}
/* 전국 자료에서 맞지 않는 줄 안내: [{no,why}] → '정답 선지 비율과 정답률이 다름: 1~3번' (이유마다 묶어서) */
function oddText(odd){const by={};for(const o of odd||[])(by[o.why]=by[o.why]||[]).push(o.no);return Object.entries(by).map(([w,n])=>`${w}: ${noRange(n)}`).join(' · ')}
/* 문항 번호 줄여 쓰기: ['2','3','4','5','8'] → '2~5, 8번' */
function noRange(nos){
  const ns=(nos||[]).map(String);if(!ns.length)return '';
  const out=[];let a=0;
  for(let k=1;k<=ns.length;k++){
    const cont=k<ns.length&&/^\d+$/.test(ns[k])&&/^\d+$/.test(ns[k-1])&&+ns[k]===+ns[k-1]+1;
    if(!cont){out.push(k-1>a?`${ns[a]}~${ns[k-1]}`:ns[a]);a=k}
  }
  return out.join(', ')+'번';
}
const blankItem=no=>({no:String(no),area:'독서',type:'',pts:2,el:''});

/* 붙여넣은 글 첫머리의 '# 근본국어 3차시 · …'에서 차시를 읽는다(없으면 0). 시험 이름의 차시와 다르면 다른 차시 파일을 잘못 붙인 것이다. */
function pasteSession(text){const m=String(text||'').replace(/^\uFEFF/,'').match(/^\s*[#＃][^\n]*?(\d{1,2})\s*차시/);return m?+m[1]:0}
function wrongSession(title,text){const a=pasteSession(text),m=String(title||'').match(/(\d+)\s*차시/);return a&&m&&+m[1]!==a?{file:a,test:+m[1]}:null}
/* 해설 첫 줄의 '정답 ③'이 입력한 정답과 다른 문항 번호 */
function exMismatch(E){return E.items.filter((it,i)=>{const a=E.ex?.[i]&&toDigits(E.ex[i].split('\n')[0]).match(/정답\s*[:：]?\s*([1-5])/);return a&&E.key?.[i]&&E.key[i]!=='0'&&E.key[i]!==a[1]}).map(it=>it.no)}
/* parseNat이 돌려준 noArea·dead를 사람에게 알리는 문장(없으면 '') */
const AREA_NAMES=['화법','작문','언어','매체','독서','문학','기타'];// js/core.js의 AREAS와 같다
function rangeWarn(r){const X=[];if(r.keyBad?.length)X.push(`정답 줄에 1~5가 아닌 숫자가 있어 비워 둔 문항: ${noRange(r.keyBad)}`);if(r.lost?.length)X.push(`읽지 못한 줄: ${r.lost.map(k=>'# '+k).join(', ')} (글자나 쌍점이 빠지지 않았는지 보세요)`);const L=[];if(r.noArea?.length)L.push(`영역을 읽지 못한 문항: ${noRange(r.noArea)}`);if(r.dead?.length)L.push(`읽지 못한 곳이 있는 줄: ${r.dead.map(k=>'# '+k+':').join(', ')}`);if(r.oddArea?.length)X.push(`영역 이름 확인: ${r.oddArea.join(', ')} (${AREA_NAMES.join('·')} 가운데 하나로 적어 주세요)`);if(L.length)X.push(L.join(', ')+" ('1~5 독서 / 6~10 문학'처럼 번호를 먼저 쓰고 빗금으로 나눠 주세요)");return X.join('. ')}
/* E: 편집 중인 시험 {items,key,nat,ex,tags}. 붙여넣은 글을 읽어 E를 고친다. */
function parseNat(E,text){
  let ok=0;const bad=[];const meta=[];
  const lines=tidy(text).replace(/^﻿/,'').split(/\r?\n/);
  const H={},lost=[];let keyBad=[];
  for(const raw of lines){const h=raw.trim().match(/^[#＃]\s*(정답|배점\s*3\s*점(?:\s*문항)?|3\s*점\s*문항|영역|세트|유형)\s*[:：]\s*(.*)$/);if(!h){const w=raw.trim().match(/^[#＃]\s*(정답|배점|3\s*점|영역|세트|유형)(?![가-힣])/);if(w)lost.push(w[1]);continue}
    const k=h[1].startsWith('정답')?'정답':h[1].startsWith('영역')?'영역':h[1].startsWith('세트')?'세트':h[1].startsWith('유형')?'유형':'3점';if(!(k in H))H[k]=h[2]}
  // 제대로 적은 줄이 따로 있으면, 같은 낱말로 시작하는 설명 줄('# 유형 이름은 …')은 못 읽은 줄로 치지 않는다
  for(let i=lost.length-1;i>=0;i--)if((/^(배점|3)/.test(lost[i])?'3점':lost[i]) in H)lost.splice(i,1);
  const common=()=>E.items.map((it,i)=>it.el?-1:i).filter(i=>i>=0);
  const byNo=no=>E.items.findIndex(it=>String(it.no)===String(no)&&!it.el);
  // 1) 정답 줄이 먼저: 정답 개수가 곧 문항 수이므로, 선택과목이 없는 시험이면 문항표 길이를 맞춘다.
  if(H['정답']!=null){// 1~5가 아닌 숫자는 빼지 않고 그 자리를 비운다(빼면 뒤 정답이 모두 한 칸씩 밀린다)
    const rawK=keyBlanks(toDigits(H['정답'].replace(/\((?=.*?\S.*?\)).*?\)/g,''))).replace(/[^0-9]/g,''),ds=rawK.replace(/[^1-5]/g,'0');
    if(ds.length){
      const hasEl=E.items.some(it=>it.el);
      // 정답 줄이 있는 글은 그 시험의 자료 전체다: 먼저 붙였던 다른 파일의 값이, 이 글에 없는 문항에 남지 않게 비우고 채운다
      if(pasteSession(text)||lines.some(l=>/^\s*\d+\s*[번.]?\s+\d/.test(l)))E.nat=(E.nat||[]).map((x,i)=>E.items[i]?.el?x:null);
      for(const [k,f] of [['세트','set'],['유형','type']])if(H[k]!=null&&parseRanges(H[k]).length)E.items.forEach(it=>{if(!it.el)it[f]=''});
      const old=(E.key||[]).slice();
      if(!hasEl&&ds.length!==E.items.length){const before=E.items.length;
        E.items=Array.from({length:ds.length},(_,i)=>E.items[i]||blankItem(i+1));
        for(const f of ['nat','ex','tags'])if(Array.isArray(E[f]))E[f]=E[f].slice(0,ds.length);
        meta.push(`문항 수 ${before}→${ds.length}`)}
      E.key=Array.from({length:E.items.length},(_,i)=>E.key?.[i]||'0');
      const ci=common();ds.split('').forEach((d,k)=>{if(k<ci.length){E.key[ci[k]]=d;if(d==='0')keyBad.push(E.items[ci[k]].no)}});
      const chg=ci.filter(i=>old[i]&&old[i]!=='0'&&old[i]!==E.key[i]).map(i=>E.items[i].no);
      meta.push('정답 '+ds.length+'개'+(chg.length?`(이미 있던 정답이 바뀐 문항: ${noRange(chg)})`:''))}}
  if(H['3점']!=null){const ns=parseNos(H['3점']);if(!ns.length&&H['3점'].trim()&&!/없음|^[-–]$/.test(H['3점']))lost.push('배점 3점 문항');if(ns.length){E.items.forEach(it=>{if(!it.el)it.pts=2});let c=0;ns.forEach(n=>{const i=byNo(n);if(i>=0){E.items[i].pts=3;c++}});meta.push('3점 '+c+'문항')}}
  // 적었는데 읽지 못한 것: noArea=영역 줄에서 빠진 문항 번호, dead=못 읽은 곳이 있는 줄 이름(쉼표로 나누거나 이름을 먼저 쓴 경우)
  const noArea=H['영역']==null?[]:E.items.filter(it=>!it.el&&!parseRanges(H['영역']).some(r=>+it.no>=r.a&&+it.no<=r.z)).map(it=>it.no);
  const oddArea=[...new Set(parseRanges(H['영역']||'').map(r=>r.name).filter(x=>!AREA_NAMES.includes(x)))].map(x=>`'${x}'`);
  const dead=['세트','유형'].filter(k=>H[k]?.trim()&&parseRanges(H[k]).length<Math.max(1,rangeParts(H[k]).length));
  for(const [k,f,lab] of [['영역','area','영역'],['세트','set','세트'],['유형','type','유형']]){if(H[k]==null)continue;let c=0;
    for(const r of parseRanges(H[k]))E.items.forEach(it=>{const no=parseInt(it.no,10);if(!it.el&&no>=r.a&&no<=r.z){it[f]=r.name;c++}});
    if(c)meta.push(lab+' '+c+'문항')}
  // 2) 전국 정답률 줄: "번호 정답률 ①비율 ②비율 ③비율 ④비율 ⑤비율" (선지 비율은 없어도 됨)
  if(!Array.isArray(E.nat))E.nat=[];
  const odd=[],seen={};const mark=(i,why)=>{if(!odd.some(o=>o.no===E.items[i].no))odd.push({no:E.items[i].no,why})};
  for(const raw of lines){const line=raw.trim();if(!line||/^[#＃]/.test(line))continue;
    const m=line.match(/^(화작|언매)?\s*(\d+)\s*[번.]?\s+(.*)$/);if(!m){bad.push(line.slice(0,12));continue}
    const el=m[1]||'';const nums=(m[3].match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    const i=E.items.findIndex(it=>String(it.no)===m[2]&&((it.el||'')===el));
    if(i<0||!nums.length){bad.push(line.slice(0,12));continue}
    // 한 줄 안에서 1보다 큰 값이 하나라도 있으면 그 줄 전체를 %로 본다(0.9% 같은 작은 비율을 90%로 잘못 읽지 않게).
    const pctRow=nums.some(x=>x>1);const sc=x=>Math.round((pctRow?x/100:x)*10000)/10000;
    E.nat[i]={r:sc(nums[0]),d:nums.length>=6?nums.slice(1,6).map(sc):null};ok++;
    // 읽기는 했지만 앞뒤가 맞지 않는 줄(번호가 밀렸거나 숫자가 빠진 경우)을 알려 준다
    const N=E.nat[i],k=+(E.key?.[i]||0);
    if(seen[i])mark(i,'같은 번호가 두 줄');seen[i]=true;
    if(N.r>1||(N.d&&N.d.some(v=>v>1)))mark(i,'100%가 넘는 값');
    else if(nums.length>1&&nums.length<6)mark(i,'선지 비율이 다섯 개가 아님');
    else if(N.d&&Math.abs(N.d.reduce((a,b)=>a+b,0)-1)>.05)mark(i,'선지 비율의 합이 100%가 아님');
    else if(N.d&&k&&Math.abs(N.d[k-1]-N.r)>.02)mark(i,'정답 선지 비율과 정답률이 다름')}
  return {noArea,oddArea,dead,keyBad,lost,ok,bad,odd,meta:meta.join(', ')};
}

const EX_MAX=8000;
/* 해설: "[1] 정답 ③ (출제 의도: …)" 줄에서 문항이 시작하고 다음 번호 줄 전까지가 그 문항의 해설.
   해설 본문에도 '1) 첫째 문단'처럼 번호로 시작하는 줄이 있을 수 있으므로, 번호 줄마다 문항의 시작인지 가린다(exHeads). */
/* cands [{i 문항 자리, sep 번호 모양, ans '정답'으로 시작함}] (글에 나온 순서) → 문항의 시작인 것만 true
   - '정답 ③'이 붙은 번호는 문항의 시작. 그 문항의 다른 번호 줄은 본문이다(같은 문항이 두 번이면 먼저 나온 것).
   - '정답'이 없는 번호는 모양('1.'과 '1)')이 문항 번호와 같고, 앞뒤 문항 사이에 올 차례일 때만 시작으로 본다.
   - 번호가 되돌아가면(… 2. 1. 2. 3. …) 본문 속 목록으로 보고, 목록이 끝날 때까지 본문에 둔다. */
function exHeads(cands){
  const out=cands.map(()=>false);const A=cands.filter(c=>c.ans);
  const styles=new Set(A.length?A.map(c=>c.sep):cands.slice(0,1).map(c=>c.sep));
  const ansOf=new Set(A.map(c=>c.i));const seen=new Set();
  const same=cands.map((c,k)=>({...c,k})).filter(c=>c.ans||(styles.has(c.sep)&&!ansOf.has(c.i)));
  if(!A.length&&new Set(same.map(c=>c.i)).size===same.length){for(const c of same)out[c.k]=true;return out}// 겹치는 번호가 없으면 순서가 섞여 있어도 그대로 받는다
  let cur=-1,nest=-1;
  same.forEach((c,x)=>{
    if(c.ans){if(!seen.has(c.i)){seen.add(c.i);out[c.k]=true;cur=c.i;nest=-1}return}
    if(A.length){// 앞 문항보다 뒤이고, 다음 '정답' 문항보다 앞이어야 한다
      const nx=same.slice(x+1).find(d=>d.ans);if(!seen.has(c.i)&&c.i>cur&&(!nx||c.i<nx.i)){seen.add(c.i);out[c.k]=true;cur=c.i}return}
    if(c.i<=cur){nest=c.i;return}
    if(nest>=0&&c.i===nest+1&&same.slice(x+1).some(d=>d.i===c.i)){nest=c.i;return}
    if(!seen.has(c.i)){seen.add(c.i);out[c.k]=true;cur=c.i;nest=-1}
  });
  return out;
}
/* 해설 끝에 내용 없이 '오답 풀이:'만 남은 문항이 있다(원본에 오답 풀이가 없는 문항). 보일 때만 뺀다. 저장된 글은 그대로 */
function exShown(t){return String(t).replace(/\n[ \t]*오답 ?풀이[ \t]*[:：]?\s*$/,'').trimEnd()}
function parseEx(E,text){
  const ex=[];let cur=-1;const src=nfc(text).replace(/^﻿/,'');
  const br=/^\s*\[\s*\d{1,2}\s*\]/m.test(src);
  const re=br?/^\s*\[\s*(\d{1,2})\s*(\])\s*(.*)$/:/^\s*(\d{1,2})\s*(번|\.|\))\s*(.*)$/;
  const lines=src.split(/\r?\n/);const cands=[],over=[];// over: '[6] 정답 ①'처럼 문항 줄인데 시험에 없는 번호
  lines.forEach((raw,ln)=>{const m=raw.match(re);if(!m)return;const i=E.items.findIndex(it=>String(it.no)===m[1]&&!it.el);const ans=/^[\s.:：\-(\[<【]*정답(?:은|\s|[:：(])*[①②③④⑤1-5]/.test(m[3]||'');
    if(i>=0)cands.push({ln,i,sep:m[2],rest:(m[3]||'').trim(),ans});else if(ans)over.push(m[1])});
  const ok=exHeads(cands);const head={};cands.forEach((c,k)=>{if(ok[k])head[c.ln]=c});const inner=cands.length-ok.filter(Boolean).length;
  lines.forEach((raw,ln)=>{const h=head[ln];
    if(h){cur=h.i;ex[cur]=h.rest;return}
    if(cur>=0)ex[cur]=(ex[cur]?ex[cur]+'\n':'')+raw.trim()});
  const stray=[...new Set([...cands.filter((c,k)=>c.ans&&!ok[k]).map(c=>E.items[c.i].no),...over])];// 두 번 나오거나 시험에 없는 번호: 앞 문항 해설 뒤에 붙는다
  if(!Array.isArray(E.ex))E.ex=[];
  let n=0;const mismatch=[],cut=[];
  ex.forEach((v,i)=>{if(v==null)return;let t=v.trim();if(!t)return;
    if(t.length>EX_MAX){t=t.slice(0,EX_MAX);cut.push(E.items[i].no)}
    E.ex[i]=t;n++;
    const a=toDigits(t.split('\n')[0]).match(/정답\s*[:：]?\s*([1-5])/);
    if(a&&E.key&&E.key[i]&&E.key[i]!=='0'&&E.key[i]!==a[1])mismatch.push(E.items[i].no)});
  const none=E.items.filter((it,i)=>!it.el&&!E.ex[i]).map(it=>it.no);// 아직 해설이 없는 문항
  return {n,mismatch,cut,none,inner,stray};
}

/* 반 명단 붙여넣기 계획: 저장하기 전에 무엇이 바뀌는지 보여 주려고 줄마다 분류한다.
   text: 붙여넣은 글, cls: 이 반 이름, students: 지금 학생 [{uid,sid,name,cls}] (cls ''=반 없음)
   돌려주는 값: add(새 학생) / move(다른 반·반 없음에서 옮겨 옴) / rename(이름만 바뀜) / same(그대로)
               / errors(고쳐야 하는 줄, 줄 번호 포함) / skipped(학번이 없어 건너뛴 줄: 머리글 등) / missing(이 반인데 붙여넣은 글에 없는 학생) */
/* 학번 뒤의 이름 읽기. 이름에 쓸 수 있는 글자: 한글, 로마자(é 같은 글자 포함), 띄어쓰기, 가운뎃점(·), 붙임표(-). 2~30자(서버는 1~30자).
   after: 학번 바로 뒤 글, fielded: 줄이 탭·쉼표·| 로 칸이 나뉘어 있는지(엑셀에서 복사한 명단).
   - 칸이 나뉜 줄: 학번 다음 칸 전체가 이름('마리아 로페즈'처럼 띄어 쓴 이름도 됨).
   - 띄어쓰기로만 적은 줄: 한글 이름은 첫 낱말만(예전과 같음: '20101 김하늘 신청완료' → 김하늘), 로마자 이름은 이어지는 로마자 낱말까지('20101 Kim Minsu').
   어느 쪽이든 숫자(신청 날짜 등)가 나오면 거기서 끝난다. 돌려주는 값 {name} 또는 {err} */
const NAME_MAX=30;
const NAME_RE=/^[가-힣\p{Script=Latin}](?:[가-힣\p{Script=Latin} ·\-]*[가-힣\p{Script=Latin}])?$/u;
function rosterName(after,fielded){
  let s=String(after||'').replace(/^[\s,\t|]+/,'');
  if(fielded)s=s.split(/[\t,|]/)[0];
  s=s.split(/[\d(\[]/)[0].replace(/[・‧ㆍ•∙]/g,'·').replace(/\s+/g,' ').trim();// 숫자(날짜)·괄호 메모('김하늘(전학)')에서 끝
  if(!fielded){
    const h=s.match(/^[가-힣]+(?:·[가-힣]+)*/);
    if(h)s=h[0];
    else{const w=s.split(' ');const k=w.findIndex(x=>!/^[\p{Script=Latin}·\-]+$/u.test(x));s=(k<0?w:w.slice(0,k)).join(' ')}
  }
  if(!s)return {err:'학번 뒤에 이름이 없습니다'};
  if(!NAME_RE.test(s))return {err:'이름에는 한글·영문·띄어쓰기·가운뎃점(·)·붙임표(-)만 쓸 수 있습니다'};
  if([...s].length<2)return {err:'이름은 2자 이상이어야 합니다'};
  if([...s].length>NAME_MAX)return {err:`이름이 너무 깁니다(${NAME_MAX}자까지)`};
  return {name:s};
}
function rosterPlan(text,cls,students){
  const P={add:[],move:[],rename:[],same:[],errors:[],skipped:[],missing:[]};
  const bySid={};for(const s of students||[])bySid[s.sid]=s;
  const seen={};
  tidy(text).replace(/^﻿/,'').split(/\r?\n/).forEach((raw,k)=>{
    const line=raw.trim();const no=k+1;if(!line)return;
    const short=line.length>40?line.slice(0,40)+'…':line;
    const m=line.match(/(?:^|\D)(\d{5})(?!\d)/);
    if(!m){
      // 신청시간 같은 날짜(2026-09-16)는 지우고 본다. 날짜가 있는 줄의 4자리 학번 오타도 놓치지 않게.
      const nd=line.replace(/\d{4}[-./]\d{1,2}[-./]\d{1,2}/g,' ');
      if(/(?:^|\D)\d{4}(?!\d)|(?:^|\D)\d{6,}/.test(nd)&&/[가-힣]{2}/.test(line))P.errors.push({line:no,text:short,msg:'학번은 숫자 5자리여야 합니다'});
      else P.skipped.push({line:no,text:short});
      return}
    const sid=m[1];const after=line.slice(m.index+m[0].length);
    const nr=rosterName(after,/[\t,|]/.test(line));
    if(nr.err){P.errors.push({line:no,text:short,msg:nr.err});return}
    // 두 단으로 된 명단을 그대로 붙여넣은 줄: 뒤 학생이 말없이 빠지지 않게(같은 학년 학번 뒤에 이름이 이어질 때만. '12345 가상시 가상구'처럼 글이 더 이어지면 우편번호와 주소로 본다)
    const m2=[...after.matchAll(/(?<!\d)(\d{5})(?!\d)[\s,|]*[가-힣]{2,5}(?![가-힣]| +[가-힣])/g)].find(x=>x[1]!==sid&&x[1][0]===sid[0]&&x[1].slice(1,3)!=='00');
    if(m2){P.errors.push({line:no,text:short,msg:`한 줄에 학생이 두 명 이상 있습니다(${sid}, ${m2[1]}). 한 줄에 한 명씩 나눠 적고, 뒤의 글이 학생이 아니면 지워 주세요`});return}
    if(seen[sid]){P.errors.push({line:no,text:short,msg:`학번 ${sid}${josa(sid,'이/가')} ${seen[sid]}번째 줄에도 있습니다`});return}
    seen[sid]=no;
    const name=nr.name;const ex=bySid[sid];const row={line:no,sid,name};
    if(!ex)P.add.push(row);
    else if((ex.cls||'')!==cls)P.move.push({...row,uid:ex.uid,from:ex.cls||'',oldName:ex.name});
    else if(ex.name!==name)P.rename.push({...row,uid:ex.uid,oldName:ex.name});
    else P.same.push({...row,uid:ex.uid});
  });
  P.missing=(students||[]).filter(s=>(s.cls||'')===cls&&cls&&!seen[s.sid]);
  P.changes=P.add.length+P.move.length+P.rename.length;
  return P;
}

/* 반 숨기기: 화면에 보일 반 이름 목록. all=전체 반(만든 순서), hidden=숨긴 반 이름, show=숨긴 반도 보기 */
function visibleClasses(all,hidden,show){const h=new Set(hidden||[]);return (all||[]).filter(c=>show||!h.has(c))}
/* 학생 로그인 실패 코드 → 학생에게 보여 줄 말 */
/* until: 서버 student_login이 'locked'와 함께 주는 잠금 해제 시각(있으면 'HH:MM 뒤에'로 알려 준다. 잠금 시간을 바꿔도 맞게) */
function loginErrorMsg(code,until){
  const u=until?new Date(until):null;
  if(code==='locked'&&u&&!isNaN(u))return `여러 번 틀려서 잠겼습니다. ${String(u.getHours()).padStart(2,'0')}:${String(u.getMinutes()).padStart(2,'0')} 뒤에 다시 시도해 주세요. 급하면 선생님께 잠금을 풀어 달라고 하세요.`;
  return {locked:'여러 번 틀려서 10분 동안 잠겼습니다. 잠시 뒤 다시 시도해 주세요. 급하면 선생님께 잠금을 풀어 달라고 하세요.',
    class_hidden:'수업이 끝난 반이라 로그인할 수 없습니다. 선생님께 문의하세요.'}[code]
    ||'학번 또는 비밀번호가 맞지 않습니다. 비밀번호를 잊었으면 선생님께 초기화를 부탁하세요.';
}

/* 시험 순서(교사 화면 전체): 시행일 → 제목(숫자는 숫자로: 2차시 < 10차시) → 만든 시각 */
function testOrder(a,b){
  return (a.date||'').localeCompare(b.date||'')
    ||(a.title||'').localeCompare(b.title||'','ko',{numeric:true})
    ||(a.created||'').localeCompare(b.created||'');
}

/* 설명할 문항 순서(정답·해설 공개 전 설명 수업용). 학생 이름 없이 숫자만 돌려준다.
   items: 시험 문항 [{no,area,type,el}], key: 정답(문자열 또는 배열),
   submissions: 처음 답안 목록(문자열 또는 {a}/{answers}), retries: 다시 풀기 답 목록(문자열 또는 {answers}; 다시 안 푼 문항은 '-').
   틀린 학생이 있는 문항만, '다시 풀어도 또 틀린 수(개념형)' 많은 순 → 처음 오답률 높은 순 → 문항 순서.
   다시 풀 때 비워 둔 답('0')은 개념형(again)도, 다시 푼 것(retried)도 아니다: notRetried(안 다시 품)에 들어가고 retryBlank로 따로 센다.
   early=true(다시 풀 학생의 절반도 아직 안 풂): 먼저 푼 한두 명이 순서를 정해 버리지 않게 처음 오답률 순으로만 세운다. */
const retryEarly=pg=>pg.done*2<pg.due;
function explainPriority(items,key,submissions,retries,early=false){
  const str=x=>typeof x==='string'?x:(x&&(x.a??x.answers))||'';
  const subs=(submissions||[]).map(str).filter(Boolean),rts=(retries||[]).map(str).filter(Boolean);
  const out=[];
  (items||[]).forEach((it,i)=>{
    const k=String(key?.[i]??'');if(!/^[1-5]$/.test(k)||(it&&it.el))return;
    let n=0,wrong=0,blank=0;const pick=[0,0,0,0,0,0];
    for(const a of subs){n++;const c=a[i]||'0';if(c!==k){wrong++;if(/[1-5]/.test(c))pick[+c]++;else blank++}}
    if(!wrong)return;
    let retried=0,fixed=0,retryBlank=0;
    for(const r of rts){const c=r[i];if(c==null||c==='-')continue;if(!/[1-5]/.test(c)){retryBlank++;continue}retried++;if(c===k)fixed++}
    let opt=0;for(let o=1;o<=5;o++)if(pick[o]>pick[opt])opt=o;
    out.push({i,no:it?.no??String(i+1),area:it?.area||'',type:it?.type||'',n,wrong,wrongRate:n?wrong/n:0,
      retried,fixed,again:retried-fixed,notRetried:Math.max(0,wrong-retried),retryBlank,blank,
      topWrong:opt?{opt,count:pick[opt],share:pick[opt]/n}:null});
  });
  return out.sort((a,b)=>(early?0:b.again-a.again)||b.wrongRate-a.wrongRate||a.i-b.i);
}

/* 그래프 가로축 이름: 제목의 'N차시'만(예: '근본국어 3차시 · 독서(사회)' → '3차시'). 차시가 없으면 짧게 줄인 제목. */
function sessionLabel(title,max=9){
  const s=String(title??'').trim();const m=s.match(/(\d+)\s*차시/);if(m)return (+m[1])+'차시';
  return s.length>max?s.slice(0,max)+'…':s;
}

/* 변별도(상위 27% 정답률 − 하위 27% 정답률): 응시 인원이 이 수보다 적으면 계산하지 않는다(몇 명의 실수로 크게 흔들려 참고하기 어렵다). */
const DISC_MIN_N=15;
/* 변별도용 순위: 점수 비율 높은 순 → 원점수 높은 순 → 이름(학번이 앞에 붙음) 순. 같은 점수끼리도 늘 같은 순서가 되게 한다. */
function discRank(graded){
  const nm=x=>String(x.name??'');
  return [...(graded||[])].sort((a,b)=>(b.pct-a.pct)||((b.score||0)-(a.score||0))||(nm(a)<nm(b)?-1:nm(a)>nm(b)?1:0));
}
/* 교사 로그인 실패 안내: 아이디·비밀번호가 틀린 것(400대), 너무 자주 시도한 것(429), 인터넷·서버 문제(그 밖)를 가려 말한다 */
function teacherLoginMsg(err){
  const s=+(err&&err.status)||0;
  if(s===429)return '짧은 시간에 너무 여러 번 시도했습니다. 몇 분 뒤에 다시 해 주세요.';
  if(s>=400&&s<500)return '로그인하지 못했습니다. 아이디(또는 이메일)와 비밀번호를 확인해 주세요.';
  return '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.';
}
/* 학생들의 비밀번호 상태를 한 줄로: 누가 잠겼는지·누가 비밀번호를 정했는지가 바뀌었을 때만 화면을 다시 그리려고 비교한다.
   잠금 시각이 지나면 서버 값이 그대로여도 결과가 달라진다. */
function lockSig(students,now){
  return (students||[]).map(s=>s.id+(s.must_change_pw!==false?'m':'o')+(s.locked_until&&Date.parse(s.locked_until)>now?'L'+Date.parse(s.locked_until):'')).sort().join('|');
}
/* 문항별 변별도 [수|null] (길이 n). graded [{pct,score,name,res:{문항자리:맞음?}}]. 응시 DISC_MIN_N명 미만이면 모두 null. */
function itemDisc(graded,n){
  const out=Array.from({length:n||0},()=>null);const L=graded||[];
  if(L.length<DISC_MIN_N)return out;
  const s=discRank(L);const k=Math.max(1,Math.round(s.length*.27));const up=s.slice(0,k),lo=s.slice(-k);
  const rate=(g,i)=>{const a=g.filter(x=>x.res&&x.res[i]!==undefined);return a.length?a.filter(x=>x.res[i]).length/a.length:null};
  for(let i=0;i<out.length;i++){const ru=rate(up,i),rl=rate(lo,i);out[i]=ru!=null&&rl!=null?ru-rl:null}
  return out;
}

/* 누적 추이 '학생 × 유형': 학생이 실제로 본 문항만 놓고, 그 문항들의 반 정답률 평균과 견준다
   (안 본 회차까지 합친 반 평균과 견주면, 쉬운 회차만 본 학생이 평균만큼 해도 잘한 것으로 나온다).
   tests [{types:[유형], rate:[문항별 반 정답률], graded:[{name,idx:[자리],res:{자리:맞음?}}]}]
   → {tot:{유형:문항 수}, stu:{이름:{sat:본 회차 수, by:{유형:{c 맞힘,n 문항,e 반 기대 맞힘 수}}}}} */
const TYPE_MIN=4;// 문항이 이보다 적은 칸은 색을 칠하지 않는다(한두 문항의 우연)
function typeGap(tests){
  const tot={},stu={};
  for(const t of tests)for(const g of t.graded){
    const S=stu[g.name]=stu[g.name]||{sat:0,by:{}};S.sat++;
    for(const i of g.idx){const ty=t.types[i]||'(미지정)';tot[ty]=(tot[ty]||0)+1;const s=S.by[ty]=S.by[ty]||{c:0,n:0,e:0};s.n++;s.e+=t.rate[i]||0;if(g.res[i])s.c++}
  }
  return {tot,stu};
}

/* 지문 세트 한 개의 판단. w 틀린 수(비운 것 포함), b 그중 비운 수, n 문항 수.
   blank 틀린 것의 절반 이상이 비운 것(2개 이상): 지문을 못 읽은 게 아니라 시간이 모자랐을 수 있다 · collapse 절반 이상(2개 이상) 틀림
   slip 3문항 이상 가운데 하나만 잘못 고름 · part 그 밖(2문항 중 하나, 하나만 비움 등: 어디서 막혔는지 단정하지 않는다) */
function setState(w,b,n){
  if(!w)return 'ok';
  if(b>=2&&b*2>=w)return 'blank';
  if(w>=2&&w/n>=.5)return 'collapse';
  return w===1&&!b&&n>=3?'slip':'part';
}

/* 설명할 문항의 '판단'. 틀린 학생이 3명 이상인데 다시 푼 학생이 3명이 안 되면 아직 판단하지 않는다(한두 명으로 '많음'이라 하지 않게). → [색, 글] */
function retryKind(x){
  if(!x.retried)return ['','다시 푼 학생 없음'];
  if(x.retried<3&&x.wrong>=3)return ['',`아직 ${x.retried}명만 다시 풂`];
  if(x.again>x.fixed)return ['bad',x.retried<3?'개념형':'개념형 많음'];
  if(!x.again&&x.blank&&x.blank>=x.wrong)return ['warn','비웠다가 맞힘'];// 틀린 학생이 모두 처음에 비운 것이면 '실수형'이 아니다(학생 화면과 같은 기준)
  return x.again?['warn','섞임']:['good','실수형'];
}

/* 새 시험 번호(UUID). 오래된 브라우저(아이폰 iOS 15.3 이하)에는 crypto.randomUUID가 없어 같은 모양을 직접 만든다. */
function newUuid(){
  if(typeof crypto!=='undefined'&&crypto.randomUUID)return crypto.randomUUID();
  const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;
  return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
}

/* 반올림은 모두 이것으로: 컴퓨터는 23/40×100을 57.499…로 셈해 그냥 반올림하면 57이 된다(맞는 값은 57.5 → 58).
   학생 화면과 교사 화면의 점수가 1점 어긋나지 않게 미세한 오차를 먼저 지운다. */
function rnd(v){return Math.round(+Number(v).toFixed(6))}

/* 서버가 바쁘거나 잠깐 멈춘 오류인지(5xx, 시간 초과, 요청이 너무 많음, 중간 서버가 준 HTML 쪽지). 이때는 저장이 됐을 수도 있다. */
function serverBusy(e){
  const m=String((e&&e.message)||(typeof e==='string'?e:'')),c=String((e&&e.code)||'');
  return /^(PGRST00\d|57\d\d\d|53\d\d\d|08\d\d\d)$/.test(c)||/^\s*<|bad gateway|service unavailable|gateway time-?out|timed? ?out|too many requests|rate limit|schema cache\. retrying/i.test(m);
}
/* 서버에 그 함수가 아직 없는지(SQL 파일을 실행해야 하는 경우). 서버가 바쁜 것과 헷갈리지 않게 좁게 본다. */
function fnMissing(e){return !!e&&(e.code==='PGRST202'||e.code==='42883'||/could not find the function/i.test(String(e.message||'')))}

/* 저장 오류의 까닭을 쉬운 말로: 인터넷이 끊기면 브라우저가 'Failed to fetch' 같은 영어를 준다(기기마다 다름). 모르는 것은 그대로 둔다. */
function errKo(e){
  const m=String((e&&e.message)||(typeof e==='string'?e:''));const c=(e&&e.code)||'';
  if(/failed to fetch|load failed|networkerror|network request failed|abort/i.test(m))return '인터넷 연결을 확인하고 다시 눌러 주세요';
  if((e&&e.code)==='23505'||/duplicate key/i.test(m))return '같은 것이 이미 있습니다. 새로고침한 뒤 확인해 주세요';
  if(serverBusy(e))return '서버가 잠시 답하지 못하고 있습니다. 조금 뒤에 다시 눌러 주세요';
  if(/^PGRST30\d$/.test(c)||/jwt/i.test(m))return '로그인을 확인하지 못했습니다. 조금 뒤에 다시 누르고, 계속 안 되면 로그아웃한 뒤 다시 로그인해 주세요';
  if(c==='42501'||/permission denied|row-level security/i.test(m))return '이 로그인으로는 할 수 없다고 합니다. 로그아웃한 뒤 선생님 아이디로 다시 로그인해 주세요';
  if(/tests_title_check/.test(m))return '시험 이름은 1자에서 100자까지 적을 수 있습니다. 이름을 줄여 주세요';
  if(c==='23514'||/violates check constraint/i.test(m))return '적은 내용이 너무 길거나 모양이 맞지 않습니다. 내용을 확인해 주세요';
  return m||'까닭을 알 수 없습니다. 조금 뒤에 다시 눌러 주세요';
}

/* 학번·이름 찾기: 빈칸으로 나눈 말이 모두 들어 있으면 맞는 학생이다(빈칸이 여러 개거나, 이름을 먼저 적거나, 붙여 적어도 찾는다). */
const findParts=q=>tidy(q).split(/\s+/).filter(Boolean);
function nameHit(name,q){const n=String(name).replace(/\s+/g,'');return findParts(q).every(x=>n.includes(x))}
/* 표 위 '찾기' 옆의 수: 찾는 말이 있으면 '33명 중 1명 찾음', 없으면 '33명 중 30명 보임' */
const findCount=(q,all,hit,shown)=>findParts(q).length?`${all}명 중 ${hit}명 찾음${shown<hit?` (${shown}명 보임)`:''}`:`${all}명 중 ${shown}명 보임`;
/* 학생 리포트 '찾기' 결과 한 줄. hits=찾은 학생 이름들, absent=찾은 말에 맞지만 이 시험에 답안이 없는 학생 이름들, cur=지금 보고 있는 학생.
   아래에 보이는 리포트가 찾은 학생의 것이 아니면 꼭 알린다(한마디를 엉뚱한 학생에게 적지 않게). 알릴 것이 없으면 빈 글 */
function findNote(q,hits,absent,cur){
  if(!String(q||'').trim())return '';
  const l=[];
  if(absent.length)l.push(`${absent.slice(0,3).join(', ')}${absent.length>3?` 외 ${absent.length-3}명`:''}: 이 시험에 낸 답안이 없습니다`);
  else if(!hits.length)l.push('찾는 학생이 없습니다');
  if(hits.length&&!hits.includes(cur))l.push("찾은 학생을 '학생 선택'에서 고르세요");
  if(cur&&!hits.includes(cur)&&!absent.includes(cur))l.push(`아래는 아직 ${cur} 학생의 리포트입니다`);
  return l.length?l.join('. ')+'.':'';
}

if(typeof module!=='undefined'&&module.exports)module.exports={josa,keyBlanks,nameHit,findCount,findNote,newUuid,parseNos,rangeWarn,exShown,rnd,nfc,tidy,toDigits,pasteSession,wrongSession,exMismatch,oddText,exHeads,typeGap,TYPE_MIN,setState,errKo,serverBusy,fnMissing,retryEarly,retryKind,teacherLoginMsg,lockSig,noRange,localDate,fillKey,rosterName,NAME_MAX,sessionLabel,testOrder,visibleClasses,loginErrorMsg,rosterPlan,parseNat,parseEx,parseRanges,pwProblem,PW_MIN,EX_MAX,explainPriority,DISC_MIN_N,discRank,itemDisc};
