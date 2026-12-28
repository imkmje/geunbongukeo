"use strict";
/* 모의 실행용 서버(127.0.0.1에서만). 사이트 파일을 그대로 보여 주고, /rest/v1은 PostgREST로 넘기고, 교사 로그인은 흉내만 낸다.
   POST /__sim {fail:'정규식'|null, delay:ms}: 경로가 맞는 요청을 끊거나 늦춰 인터넷이 나쁜 상황을 만든다. */
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.join(__dirname,'../..'),SECRET='local-simulation-only-not-a-real-secret-000',PORT=8099;
const b=x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url');
const jwt=c=>{const h=b({alg:'HS256',typ:'JWT'})+'.'+b(c);return h+'.'+crypto.createHmac('sha256',SECRET).update(h).digest('base64url')};
const UID='00000000-0000-0000-0000-0000000000aa';
const sess=()=>{const exp=Math.floor(Date.now()/1000)+36000;const user={id:UID,aud:'authenticated',role:'authenticated',email:'t@geunbongukeo.local'};return {access_token:jwt({sub:UID,role:'authenticated',exp}),token_type:'bearer',expires_in:36000,expires_at:exp,refresh_token:'sim',user}};
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/json'};
const JIT=+process.env.SIM_JITTER||0;// 검사 자체가 튼튼한지 볼 때만: 모든 답을 0~N ms 무작위로 늦춘다
let sim={fail:null,delay:0};const hits={};
http.createServer(async(q,r)=>{
  const u=new URL(q.url,'http://x');const ch=[];for await(const c of q)ch.push(c);const body=Buffer.concat(ch);
  const json=(o,s=200)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))};
  if(u.pathname==='/__sim'){if(q.method==='POST')sim={fail:null,delay:0,...JSON.parse(body||'{}')};return json({sim,hits})}
  if(/^\/(rest|auth)\//.test(u.pathname)){
    const k=u.pathname.split('/').slice(3).join('/');hits[k]=(hits[k]||0)+1;
    if(JIT)await new Promise(z=>setTimeout(z,Math.random()*JIT));
    if(sim.delay)await new Promise(z=>setTimeout(z,sim.delay));
    if(sim.fail&&new RegExp(sim.fail).test(u.pathname)){q.socket.destroy();return}
  }
  if(u.pathname.startsWith('/auth/v1/token'))return json(sess());
  if(u.pathname.startsWith('/auth/v1/user'))return json(sess().user);
  if(u.pathname.startsWith('/auth/v1/logout'))return json({});
  if(u.pathname.startsWith('/rest/v1/')){
    const h={...q.headers,host:'127.0.0.1:54330'};if(!/^Bearer ey/.test(h.authorization||''))delete h.authorization;
    const p=http.request({host:'127.0.0.1',port:54330,method:q.method,path:u.pathname.slice(8)+u.search,headers:h},z=>{r.writeHead(z.statusCode,z.headers);z.pipe(r)});
    p.on('error',e=>json({message:String(e)},502));p.end(body);return}
  if(u.pathname==='/js/config.js'){r.writeHead(200,{'content-type':MIME['.js']});return r.end(`window.GB_CONFIG={url:'http://127.0.0.1:${PORT}',key:'sim',loginDomain:'geunbongukeo.local'};`)}
  const f=path.normalize(path.join(ROOT,u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname));
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}
  r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});r.end(fs.readFileSync(f));
}).listen(PORT,'127.0.0.1');
