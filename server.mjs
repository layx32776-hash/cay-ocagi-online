import {miniView,miniAction,miniCleanup,socialPeers,socialAction,socialCleanup,socialExpire,throwTea,sweepTea} from './social.mjs';
import http from 'node:http';
import {randomBytes, randomInt} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=path.dirname(fileURLToPath(import.meta.url));
const rooms=new Map(), alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const port=Number(process.env.PORT||3000);
const page=await readFile(path.join(dir,'index.html'));
const token=()=>randomBytes(24).toString('hex');
function code(){return Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join('')}
function emit(c,event,data){for(const s of c.streams){try{s.write('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n')}catch{c.streams.delete(s)}}}
function broadcast(r,e,d){for(const c of r.clients.values())emit(c,e,d)}
function peers(r){return socialPeers(r)}
function sendMini(r){for(const c of r.clients.values())emit(c,'mini',miniView(r,c))}
function add(r){const c={id:token().slice(0,12),token:token(),streams:new Set(),seen:Date.now(),pose:null,profile:{name:'Garson '+(r.clients.size+1),outfit:r.clients.size%4,model:r.clients.size%4}};r.clients.set(c.id,c);return c}
function reply(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
async function body(req){let n=0,parts=[];for await(const p of req){n+=p.length;if(n>400000)throw Error('Çok büyük');parts.push(p)}return JSON.parse(Buffer.concat(parts).toString()||'{}')}
function auth(b){const r=rooms.get(String(b.room||'').toUpperCase());const c=r&&[...r.clients.values()].find(c=>c.token===b.token);if(c)c.seen=Date.now();return [r,c]}
function endRoom(r){broadcast(r,'closed',{message:'Oda sahibi bağlantıyı kapattı.'});for(const c of r.clients.values())for(const s of c.streams)s.end();for(const p of r.pending.values()){clearTimeout(p.timer);reply(p.res,410,{error:'Oda kapandı.'})}rooms.delete(r.code)}
function remove(r,c){if(c.id===r.host){endRoom(r);return}socialCleanup(r,c.id);miniCleanup(r,c.id);for(const s of c.streams)s.end();r.clients.delete(c.id);broadcast(r,'peers',peers(r));sendMini(r)}
const limits=new Map();
const server=http.createServer(async(req,res)=>{
res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
res.setHeader('X-Content-Type-Options','nosniff');
if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
const url=new URL(req.url,'http://localhost');
try{
if(req.method==='GET'&&url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});res.end(page);return}
if(req.method==='GET'&&url.pathname==='/health'){reply(res,200,{ok:true});return}
if(req.method==='GET'&&url.pathname==='/events'){
const [r,c]=auth(Object.fromEntries(url.searchParams));if(!c){reply(res,403,{error:'Oturum geçersiz.'});return}
res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
res.write(': connected\n\n');c.streams.add(res);emit(c,'peers',peers(r));emit(c,'mini',miniView(r,c));emit(c,'shards',r.shards||[]);if(r.state)emit(c,'state',r.state);
req.on('close',()=>{c.streams.delete(res);c.seen=Date.now()});return
}
if(req.method!=='POST'||!url.pathname.startsWith('/api/')){reply(res,404,{error:'Bulunamadı.'});return}
const b=await body(req), route=url.pathname.slice(5);
if(route==='create'||route==='join'){
const ip=req.socket.remoteAddress, now=Date.now(), a=limits.get(ip)||{t:now,n:0};if(now-a.t>60000){a.t=now;a.n=0}a.n++;limits.set(ip,a);
if(a.n>30){reply(res,429,{error:'Biraz sonra tekrar dene.'});return}
let r;if(route==='create'){if(rooms.size>=100){reply(res,503,{error:'Sunucu dolu.'});return}let k;do{k=code()}while(rooms.has(k));r={code:k,clients:new Map(),pending:new Map(),state:null,created:now};rooms.set(k,r);const c=add(r);r.host=c.id;reply(res,200,{room:k,id:c.id,token:c.token,host:true});return}
r=rooms.get(String(b.room||'').trim().toUpperCase());if(!r||!r.state){reply(res,404,{error:'Oda bulunamadı veya henüz hazır değil.'});return}
if(r.clients.size>=4){reply(res,409,{error:'Oda dolu (en fazla 4 kişi).'});return}
const c=add(r);reply(res,200,{room:r.code,id:c.id,token:c.token,host:false});broadcast(r,'peers',peers(r));return
}
const [r,c]=auth(b);if(!c){reply(res,403,{error:'Oturum geçersiz.'});return}
if(route==='leave'){remove(r,c);reply(res,200,{ok:true});return}
if(route==='profile'){
let name=String(b.name||'').normalize('NFC').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,20);
if(name)c.profile.name=name;
if(Number.isInteger(b.outfit)&&b.outfit>=0&&b.outfit<4)c.profile.outfit=b.outfit;
if(Number.isInteger(b.model)&&b.model>=0&&b.model<4)c.profile.model=b.model;
broadcast(r,'peers',peers(r));reply(res,200,{ok:true});return
}
if(route==='chat'){
let now=Date.now(),text=String(b.text||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,160);
if(!text||c.chatAt&&now-c.chatAt<700){reply(res,400,{error:'Biraz bekleyip tekrar yaz.'});return}
c.chatAt=now;broadcast(r,'chat',{name:c.profile.name,text});reply(res,200,{ok:true});return
}
if(route==='social'&&(b.kind==='throw'||b.kind==='sweep')){
try{if(b.kind==='throw'){let fx=throwTea(r,c);broadcast(r,'splash',fx);broadcast(r,'peers',peers(r));broadcast(r,'shards',r.shards||[])}
else if(sweepTea(r,c))broadcast(r,'shards',r.shards||[]);
reply(res,200,{ok:true})}catch(e){reply(res,400,{error:e.message})}return
}
if(route==='mini'||route==='social'){ 
try{if(route==='mini'){if(c.downUntil>Date.now())throw Error('Şu anda oynayamazsın.');miniAction(r,c,b);sendMini(r)}else{socialAction(r,c,b);if(b.kind==='splash')broadcast(r,'splash',{from:c.pose,to:r.clients.get(b.target).pose});broadcast(r,'peers',peers(r))}reply(res,200,{ok:true,mini:route==='mini'?miniView(r,c):undefined})}catch(e){reply(res,400,{error:e.message})}return
}
if(route==='pose'){
const p=b.pose;if(!(c.downUntil>Date.now())&&p&&[p.x,p.z,p.yaw].every(Number.isFinite)){c.pose={x:Math.max(-8,Math.min(8,p.x)),z:Math.max(-14,Math.min(8,p.z)),yaw:p.yaw,pitch:Number.isFinite(p.pitch)?Math.max(-1.25,Math.min(1.25,p.pitch)):0};broadcast(r,'peers',peers(r))}
reply(res,200,{ok:true});return
}
if(route==='state'&&c.id===r.host){r.state=b.state;broadcast(r,'state',r.state);reply(res,200,{ok:true});return}
if(route==='command'&&c.downUntil>Date.now()){reply(res,403,{error:'Şu anda hareket edemezsin.'});return}
if(route==='command'&&c.id!==r.host){
const h=r.clients.get(r.host);if(!h?.streams.size){reply(res,503,{error:'Oda sahibi çevrimdışı.'});return}
if(r.pending.size>=32){reply(res,429,{error:'Çok fazla işlem.'});return}
const id=token(),timer=setTimeout(()=>{r.pending.delete(id);if(!res.writableEnded)reply(res,504,{error:'İşlem zaman aşımına uğradı.'})},8000);
r.pending.set(id,{res,timer,client:c.id});emit(h,'command',{id,client:c.id,pose:c.pose,action:b.action});return
}
if(route==='ack'&&c.id===r.host){const p=r.pending.get(b.id);if(p){clearTimeout(p.timer);r.pending.delete(b.id);reply(p.res,200,b.result||{})}reply(res,200,{ok:true});return}
reply(res,403,{error:'İşleme izin verilmedi.'});
}catch(e){if(!res.headersSent)reply(res,400,{error:'Geçersiz istek.'});else res.end()}
});
setInterval(()=>{for(const r of rooms.values())if(socialExpire(r))broadcast(r,'peers',peers(r))},250).unref();
setInterval(()=>{const now=Date.now();for(const r of [...rooms.values()]){
for(const c of [...r.clients.values()]){if(!c.streams.size&&now-c.seen>120000){remove(r,c);if(!rooms.has(r.code))break}}
if(rooms.has(r.code))for(const c of r.clients.values())for(const s of c.streams)try{s.write(': heartbeat\n\n')}catch{}
}for(const [ip,a] of limits)if(now-a.t>120000)limits.delete(ip)},20000).unref();
server.listen(port,'0.0.0.0',()=>console.log('Çay Ocağı: http://localhost:'+port));
