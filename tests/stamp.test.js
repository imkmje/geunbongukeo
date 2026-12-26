"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {PAGES,stamped,ROOT}=require('../tools/stamp.js');
for(const p of PAGES)test(p+': js·css 표시(?v=)가 지금 파일과 같다(다르면 node tools/stamp.js)',()=>{
  const now=fs.readFileSync(path.join(ROOT,p),'utf8');assert.equal(now,stamped(p));assert.match(now,/js\/core\.js\?v=/);
});

test('글꼴은 화면을 막지 않게 불러온다(글꼴 서버가 막혀도 바로 뜸)',()=>{
  for(const f of ['index.html','teacher.html']){const h=require('node:fs').readFileSync(require('node:path').join(__dirname,'..',f),'utf8');
    const l=h.match(/<link[^>]*fonts\.googleapis\.com\/css2[^>]*>/)[0];require('node:assert/strict').match(l,/media="print" onload=/,f)}
});
