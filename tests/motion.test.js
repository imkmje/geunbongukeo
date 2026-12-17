"use strict";
/* js/motion.js: 보는 화면이 바뀔 때만 들어오는 움직임(같은 화면을 다시 그릴 때는 움직이지 않음) */
const test=require('node:test');
const assert=require('node:assert/strict');
const {viewGuard,teacherViewKey,studentViewKey,countNum}=require('../js/motion.js');

test('viewGuard: 처음과 바뀔 때만 true',()=>{
  const g=viewGuard();
  assert.equal(g.next('a'),true);assert.equal(g.next('a'),false);assert.equal(g.next('a'),false);
  assert.equal(g.next('b'),true);assert.equal(g.next('a'),true);assert.equal(g.key,'a');
});
test('교사 열쇠: 같은 화면을 다시 읽어 그려도(답안·다시 풀기 수 변화) 그대로',()=>{
  const S={ready:true,session:{},teacher:true,tab:'class',cf:'',selTest:'t1',selStudent:'29901 김가람',live:{subs:{}},lv:{tid:'t1',at:1}};
  const k=teacherViewKey(S);
  S.live={subs:{x:1}};S.lv.at=2;S.lv.busy=true;S.sortBy='rate';
  assert.equal(teacherViewKey(S),k);
  assert.notEqual(teacherViewKey({...S,selTest:'t2'}),k,'시험을 바꾸면 바뀜');
  assert.notEqual(teacherViewKey({...S,cf:'test반'}),k,'반을 바꾸면 바뀜');
  assert.notEqual(teacherViewKey({...S,tab:'live'}),k,'탭을 바꾸면 바뀜');
  // 반 분석에서는 학생 선택이 열쇠에 들어가지 않고, 학생 리포트에서는 들어간다
  assert.equal(teacherViewKey({...S,selStudent:'다른 학생'}),k);
  const sr={...S,tab:'student'};assert.notEqual(teacherViewKey({...sr,selStudent:'다른 학생'}),teacherViewKey(sr));
  assert.notEqual(teacherViewKey({...S,tab:'live',lv:{tid:'t1',proj:true}}),teacherViewKey({...S,tab:'live',lv:{tid:'t1'}}),'해설 화면 열기');
  assert.equal(teacherViewKey({ready:false}),'loading');
  assert.equal(teacherViewKey({ready:true,session:null}),'login');
});
test('학생 열쇠: 단계와 고른 시험',()=>{
  const T={token:'x',me:{},view:'take',cur:'t3',confirm:false};
  const k=studentViewKey(T);
  assert.equal(studentViewKey({...T,confirm:true,busy:true}),k,'제출 확인·저장 중은 같은 화면');
  assert.notEqual(studentViewKey({...T,cur:'t4'}),k);
  assert.notEqual(studentViewKey({...T,view:'result'}),k);
  assert.equal(studentViewKey({...T,view:'home',cur:'t9'}),studentViewKey({...T,view:'home',cur:'t1'}),'목록은 고른 시험과 상관없음');
  assert.equal(studentViewKey({token:null}),'login');
  assert.equal(studentViewKey({token:'x',mustChange:true}),'pw-forced');
});
test('countNum: 최종 값이 글에 그대로',()=>{
  assert.match(countNum(76),/data-count="76"[^>]*>76<\/span>$/);
  assert.equal(countNum(null),'–');
});
