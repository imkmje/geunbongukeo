"use strict";
/* index.html·teacher.html이 부르는 js·css 주소 끝에 파일 내용으로 만든 표시(?v=…)를 붙인다.
   배포 직후 휴대폰에 남아 있던 옛 파일과 새 파일이 섞여 화면이 깨지는 일을 막는다. 파일을 고친 뒤 배포 전에: node tools/stamp.js
   (잊으면 tests/stamp.test.js가 실패한다) */
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.join(__dirname,'..');const PAGES=['index.html','teacher.html'];
function stamped(page){
  return fs.readFileSync(path.join(ROOT,page),'utf8').replace(/((?:src|href)=")((?:js|css)\/[^"?]+)(?:\?v=[0-9a-f]+)?"/g,(m,a,f)=>
    `${a}${f}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,f))).digest('hex').slice(0,8)}"`);
}
if(require.main===module)for(const p of PAGES)fs.writeFileSync(path.join(ROOT,p),stamped(p));
module.exports={PAGES,stamped,ROOT};
