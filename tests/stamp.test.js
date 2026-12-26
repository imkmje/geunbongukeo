"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {PAGES,stamped,ROOT}=require('../tools/stamp.js');
for(const p of PAGES)test(p+': js·css 표시(?v=)가 지금 파일과 같다(다르면 node tools/stamp.js)',()=>{
  const now=fs.readFileSync(path.join(ROOT,p),'utf8');assert.equal(now,stamped(p));assert.match(now,/js\/core\.js\?v=/);
});
