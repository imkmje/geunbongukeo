"use strict";
/* 근본국어 움직임 (교사·학생 화면 공통). 화면은 innerHTML로 자주 다시 그린다(실시간 현황 10초, 반 분석 15초, 저장 상태 등).
   그때마다 들어오는 움직임이 되풀이되지 않게, '보는 화면'의 열쇠(탭·고른 시험·반·학생·학생 화면 단계)가 바뀔 때만
   #app에 entering을 잠깐 붙인다(css/app.css '움직임'). 움직임 줄이기 설정이면 아무것도 하지 않는다. */

/* 열쇠가 바뀌었는지 기억하는 작은 상자: next(key)가 처음이거나 바뀌었으면 true */
function viewGuard(){let last;return {next(key){const ch=key!==last;last=key;return ch},get key(){return last}}}
/* 교사 화면 열쇠: render()가 끝난 뒤에 만든다(화면 함수가 기본 시험·학생을 정한 뒤) */
function teacherViewKey(S){
  if(!S.ready)return 'loading';
  if(!S.session&&!S.demo)return 'login';
  if(!S.teacher&&!S.demo)return 'not-teacher';
  const lv=S.lv||{};const t=S.tab;
  return [t,S.cf||'',S.showHidden?'h':'',S.demo?'demo':'',
    t==='class'||t==='student'?S.selTest||'':'',
    t==='student'?S.selStudent||'':'',
    t==='live'?(lv.tid||'')+(lv.proj?':proj':''):'',
    t==='manage'?(S.edit?'edit:'+(S.edit.id||'new'):S.reg?'reg':''):'',
    t==='classes'?(S.mg&&S.mg.cls)||'':''].join('|');
}
/* 학생 화면 열쇠 */
function studentViewKey(T){
  if(T.token&&T.mustChange)return 'pw-forced';
  if(!T.token||!T.me)return 'login';
  return T.view+(['take','result','retry'].includes(T.view)?':'+(T.cur||''):'');
}
const reduceMotion=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
/* 다시 그린 뒤 부른다. changed=열쇠가 바뀜. 들어오는 중(800ms)에 같은 화면을 또 그리면(불러오는 중 → 내용) 새 내용도 함께 들어온다. */
function enterView(el,changed){
  if(!el||reduceMotion())return;
  if(changed){el.classList.remove('entering');void el.offsetWidth;el.classList.add('entering');clearTimeout(el._gbT);el._gbT=setTimeout(()=>el.classList.remove('entering'),800)}
  if(el.classList.contains('entering'))countUp(el);
}
/* 점수 숫자 올라가기: [data-count] 글은 처음부터 최종 값이고, 움직이는 동안만 중간 값을 보인다(aria-busy, 알림 영역 아님). */
function countUp(root){
  for(const n of root.querySelectorAll('[data-count]:not([data-counted])')){
    n.setAttribute('data-counted','');const end=n.textContent;const v=+n.dataset.count;if(!isFinite(v)||v<=0)continue;
    const box=n.closest('.v')||n;box.setAttribute('aria-busy','true');const t0=performance.now(),D=450;
    const step=t=>{const p=Math.min(1,(t-t0)/D);if(!n.isConnected)return;
      if(p<1){n.textContent=String(Math.round(v*(1-Math.pow(1-p,3))));requestAnimationFrame(step)}else{n.textContent=end;box.removeAttribute('aria-busy')}};
    n.textContent='0';requestAnimationFrame(step);
  }
}
/* 점수 칸 숫자(최종 값 그대로, 자리 수만큼 폭을 잡아 움직이는 동안 옆 글자가 밀리지 않게) */
const countNum=n=>n==null?'–':`<span class="cnt" data-count="${n}" style="min-width:${String(n).length}ch">${n}</span>`;
/* OMR 동그라미를 눌렀을 때 한 번 톡 */
function pop(el){if(!el||reduceMotion())return;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop')}
/* 접힌 칸(details)을 사람이 눌러 펼 때만 .opening을 잠깐 붙인다(css: 펼침 움직임). 열린 채로 다시 그려진 칸은 움직이지 않는다. */
if(typeof document!=='undefined')document.addEventListener('click',e=>{const s=e.target.closest?.('summary');const d=s&&s.parentElement;
  if(!d||d.tagName!=='DETAILS'||d.open||reduceMotion())return;d.classList.add('opening');setTimeout(()=>d.classList.remove('opening'),400)},true);
if(typeof module!=='undefined'&&module.exports)module.exports={viewGuard,teacherViewKey,studentViewKey,countNum};
