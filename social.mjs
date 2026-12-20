import {randomInt} from 'node:crypto';
const shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const fail=m=>{throw Error(m)};
const need=(v,m='İşlem yapılamadı.')=>{if(!v)fail(m)};
const tile=(id,indicator)=>{if(id>=104)return {id,fake:true,c:indicator.c,n:indicator.n%13+1,wild:false};let c=Math.floor(id/26),n=Math.floor(id%26/2)+1;return {id,c,n,wild:c===indicator.c&&n===indicator.n%13+1}};
function validHand(ids,ind){
if(ids.length!==14)return false;
let ts=ids.map(id=>tile(id,ind)),wild=ts.filter(t=>t.wild).length,plain=ts.filter(t=>!t.wild);
let counts=Array(52).fill(0);for(let t of plain)counts[t.c*13+t.n-1]++;
let pairs=0;for(let n of counts){pairs+=Math.floor(n/2);if(n%2&&wild>0){pairs++;wild--}}
if(pairs+Math.floor(wild/2)>=7)return true;
counts=Array(52).fill(0);for(let t of plain)counts[t.c*13+t.n-1]++;
wild=ts.filter(t=>t.wild).length;
let memo=new Map();
function solve(w){
let first=counts.findIndex(n=>n>0);if(first<0)return w===0;
let key=counts.join('')+':'+w;if(memo.has(key))return memo.get(key);
let c=Math.floor(first/13),n=first%13;
let groups=[];
for(let len=3;len<=4;len++)for(let mask=0;mask<16;mask++){
let colors=[0,1,2,3].filter(x=>mask&(1<<x));if(colors.length===len&&colors.includes(c))groups.push(colors.map(x=>x*13+n))}
for(let len=3;len<=13;len++)for(let start=Math.max(0,n-len+1);start<=Math.min(n,13-len);start++)groups.push(Array.from({length:len},(_,i)=>c*13+start+i));
if(n===0||n>=10)groups.push([c*13+11,c*13+12,c*13]);
for(let group of groups){if(!group.includes(first))continue;let used=[],missing=0;
for(let k of group){if(counts[k]>0){counts[k]--;used.push(k)}else missing++}
let ok=used.includes(first)&&missing<=w&&solve(w-missing);
for(let k of used)counts[k]++;
if(ok){memo.set(key,true);return true}}
memo.set(key,false);return false
}
return solve(wild)
}
function tavInit(){
let board=Array(24).fill(0);for(let [i,n] of [[23,2],[12,5],[7,3],[5,5],[0,-2],[11,-5],[16,-3],[18,-5]])board[i]=n;
return {board,bar:[0,0],off:[0,0],turn:randomInt(2),dice:[],rolled:false}
}
function rawMoves(g,die){
let t=g.turn,sg=t===0?1:-1,home=t===0?i=>i<6:i=>i>=18,dir=t===0?-1:1,out=[];
let add=(from,to)=>{if(to<0||to>23||g.board[to]*sg>=-1)out.push({from,to,die})};
if(g.bar[t]){let to=t===0?24-die:die-1;if(g.board[to]*sg>=-1)add(-1,to);return out}
let all=g.board.every((n,i)=>n*sg<=0||home(i));
for(let i=0;i<24;i++)if(g.board[i]*sg>0){
let to=i+dir*die;if(to>=0&&to<24){if(g.board[to]*sg>=-1)add(i,to)}
else if(all){let exact=t===0?to===-1:to===24;
let farther=g.board.some((n,j)=>n*sg>0&&(t===0?j>i:j<i));
if(exact||!farther)out.push({from:i,to:-2,die})}
}return out
}
function applyTav(g,m){
let t=g.turn,sg=t===0?1:-1;
if(m.from===-1)g.bar[t]--;else g.board[m.from]-=sg;
if(m.to===-2)g.off[t]++;
else{if(g.board[m.to]===-sg){g.board[m.to]=0;g.bar[1-t]++}g.board[m.to]+=sg}
let k=g.dice.indexOf(m.die);if(k>=0)g.dice.splice(k,1)
}
function cloneTav(g){return {...g,board:[...g.board],bar:[...g.bar],off:[...g.off],dice:[...g.dice]}}
function legal(g){
if(!g.rolled||!g.dice.length)return [];
let best=0,first=[];
function visit(x,depth,initial){
if(depth>best){best=depth;first=initial?[initial]:[]}
else if(depth===best&&initial)first.push(initial);
for(let die of new Set(x.dice))for(let m of rawMoves(x,die)){let y=cloneTav(x);applyTav(y,m);visit(y,depth+1,initial||m)}
}
visit(cloneTav(g),0,null);
if(best===1&&new Set(g.dice).size>1){let hi=Math.max(...first.map(m=>m.die));first=first.filter(m=>m.die===hi)}
return [...new Map(first.map(m=>[[m.from,m.to,m.die].join(','),m])).values()]
}
function nextTav(g){g.turn=1-g.turn;g.rolled=false;g.dice=[]}
function okeyInit(seats){
let deck=shuffle(Array.from({length:106},(_,i)=>i));let ix=deck.findIndex(i=>i<104),indId=deck.splice(ix,1)[0];
let indicator=tile(indId,{c:0,n:1});
let hands=seats.map(()=>deck.splice(0,14));hands[0].push(deck.pop());
return {indicator,hands,stock:deck,discards:seats.map(()=>[]),turn:0,phase:'discard'}
}
function nextOkey(g){g.turn=(g.turn+1)%4;g.phase='draw'}
function chooseDiscard(hand,ind){
let best=hand[0],score=Infinity;
for(let id of hand){let a=tile(id,ind);if(a.wild)continue;
let v=hand.reduce((s,j)=>{if(j===id)return s;let b=tile(j,ind);return s+(b.wild?0:b.n===a.n?2:b.c===a.c&&Math.abs(b.n-a.n)===1?2:0)},0);
if(v<score){score=v;best=id}}
return best
}
function bots(r){
let m=r.mini;if(!m||m.type!=='okey'||m.status!=='playing')return;
let g=m.game,guard=0;
while(m.seats[g.turn]?.startsWith('bot')&&guard++<8){
if(g.phase==='draw'){if(!g.stock.length){m.status='done';m.message='Taşlar bitti.';return}g.hands[g.turn].push(g.stock.pop());g.phase='discard'}
let hand=g.hands[g.turn],id=chooseDiscard(hand,g.indicator);hand.splice(hand.indexOf(id),1);g.discards[g.turn].push(id);
if(validHand(hand,g.indicator)){m.status='done';m.winner=g.turn;return}nextOkey(g)
}
}
export function miniView(r,c){
let m=r.mini;if(!m)return null;
let out={type:m.type,status:m.status,seats:m.seats.map(id=>id.startsWith('bot')?{id,bot:true}:{id}),me:m.seats.indexOf(c.id),owner:m.owner,winner:m.winner??null,message:m.message||''};
if(m.status==='lobby')return out;
let g=m.game;
if(m.type==='tavla')return {...out,game:{...g,legal:g.turn===out.me&&m.status==='playing'?legal(g):[]}};
let me=out.me,ind=g.indicator;
return {...out,game:{indicator:ind,turn:g.turn,phase:g.phase,stock:g.stock.length,counts:g.hands.map(h=>h.length),hand:me>=0?g.hands[me].map(id=>tile(id,ind)):[],discards:g.discards.map(d=>d.length?tile(d.at(-1),ind):null)}}
}
export function miniAction(r,c,b){
let m=r.mini,a=b.kind;
if(a==='create'){need(!m,'Bu odada bir oyun masası zaten var.');need(['tavla','okey'].includes(b.type));r.mini={type:b.type,owner:c.id,seats:[c.id],status:'lobby'};return}
need(m,'Önce masa kur.');
if(a==='join'){need(m.status==='lobby'&&!m.seats.includes(c.id)&&m.seats.length<(m.type==='tavla'?2:4));m.seats.push(c.id);return}
if(a==='leave'){need(m.seats.includes(c.id)||m.owner===c.id);r.mini=null;return}
if(a==='start'){need(m.owner===c.id&&m.status==='lobby'&&m.seats.length>=2,'En az iki oyuncu gerekli.');
if(m.type==='tavla')need(m.seats.length===2);else while(m.seats.length<4)m.seats.push('bot'+m.seats.length);
m.game=m.type==='tavla'?tavInit():okeyInit(m.seats);m.status='playing';bots(r);return}
need(m.status==='playing','Oyun başlamadı.');
let g=m.game,me=m.seats.indexOf(c.id);need(me>=0&&me===g.turn,'Sıra sende değil.');
if(m.type==='tavla'){
if(a==='roll'){need(!g.rolled);let d=[randomInt(1,7),randomInt(1,7)];g.dice=d[0]===d[1]?[...d,...d]:d;g.rolled=true;if(!legal(g).length)nextTav(g);return}
if(a==='move'){let mv=legal(g).find(v=>v.from===b.from&&v.to===b.to&&v.die===b.die);need(mv,'Geçersiz hamle.');applyTav(g,mv);
if(g.off[me]===15){m.status='done';m.winner=me;return}
if(!legal(g).length)nextTav(g);return}
fail()
}
if(a==='draw'){need(g.phase==='draw');if(b.source==='discard'){let prev=(me+3)%4;need(g.discards[prev].length,'Atılan taş yok.');g.hands[me].push(g.discards[prev].pop())}
else{if(!g.stock.length){m.status='done';m.message='Taşlar bitti.';return}g.hands[me].push(g.stock.pop())}
g.phase='discard';return}
if(a==='discard'||a==='finish'){need(g.phase==='discard');let h=g.hands[me],i=h.indexOf(b.id);need(i>=0);let rest=h.filter((_,j)=>i!==j);
if(a==='finish')need(validHand(rest,g.indicator),'Bu taşlarla geçerli bitiş yok.');
h.splice(i,1);g.discards[me].push(b.id);
if(a==='finish'){m.status='done';m.winner=me;return}nextOkey(g);bots(r);return}
fail()
}
export function miniCleanup(r,id){if(r.mini?.seats.includes(id))r.mini=null}
export function socialPeers(r){
let now=Date.now();return [...r.clients.values()].map(c=>{
let downUntil=c.downUntil>now?c.downUntil:0,carrier=downUntil&&c.carriedBy?r.clients.get(c.carriedBy):null;
let pose=carrier?.pose?{x:carrier.pose.x+Math.cos(carrier.pose.yaw)*.45,z:carrier.pose.z+Math.sin(carrier.pose.yaw)*.45,yaw:carrier.pose.yaw}:c.pose;
return {id:c.id,pose,host:c.id===r.host,profile:c.profile||{name:'Garson',outfit:0,model:0},downUntil,carriedBy:carrier?carrier.id:null}
})
}
export function socialAction(r,c,b){
let now=Date.now(),t=r.clients.get(b.target);
need(c.pose&&!(c.downUntil>now),'Şu anda hareket edemezsin.');
if(b.kind==='splash'){
need(t&&t.id!==c.id&&t.pose&&!(t.downUntil>now)&&!(t.immuneUntil>now),'Hedef uygun değil.');
need(!c.splashAt||now-c.splashAt>4500,'Biraz bekle.');
need(Math.hypot(c.pose.x-t.pose.x,c.pose.z-t.pose.z)<=2.5,'Arkadaşına yaklaş.');
socialCleanup(r,t.id);c.splashAt=now;t.downUntil=now+10000;t.immuneUntil=now+18000;t.carriedBy=null;return
}
if(b.kind==='lift'){
need(t&&t.id!==c.id&&t.downUntil>now&&!t.carriedBy&&t.pose,'Taşınabilecek oyuncu yok.');
need(Math.hypot(c.pose.x-t.pose.x,c.pose.z-t.pose.z)<=2.5,'Arkadaşına yaklaş.');
need(![...r.clients.values()].some(v=>v.carriedBy===c.id),'Zaten birini taşıyorsun.');t.carriedBy=c.id;return
}
if(b.kind==='drop'){let v=[...r.clients.values()].find(v=>v.carriedBy===c.id);need(v,'Kimseyi taşımıyorsun.');let p=socialPeers(r).find(x=>x.id===v.id);v.pose=p.pose;v.carriedBy=null;return}
fail()
}
export function socialCleanup(r,id){
for(let c of r.clients.values())if(c.carriedBy===id){let p=socialPeers(r).find(x=>x.id===c.id);if(p?.pose)c.pose=p.pose;c.carriedBy=null}
}
export function socialExpire(r){
let changed=false,now=Date.now();
for(let c of r.clients.values())if(c.downUntil&&c.downUntil<=now){let carrier=r.clients.get(c.carriedBy);if(carrier?.pose)c.pose={x:carrier.pose.x+Math.cos(carrier.pose.yaw)*.45,z:carrier.pose.z+Math.sin(carrier.pose.yaw)*.45,yaw:carrier.pose.yaw};c.downUntil=0;c.carriedBy=null;changed=true}
return changed
}

export function throwTea(r,c){
let now=Date.now();need(c.pose&&!(c.downUntil>now),'Şu anda çay fırlatamazsın.');
need(!c.throwAt||now-c.throwAt>=1600,'Biraz bekle.');
r.shards??=[];need(r.shards.length<60,'Önce yerdeki camları süpür.');
let p=c.pose,yaw=p.yaw,pitch=p.pitch||0,dx=Math.sin(yaw)*Math.cos(pitch),dy=Math.sin(pitch),dz=-Math.cos(yaw)*Math.cos(pitch);
let limit=14;
if(dx>1e-5)limit=Math.min(limit,(7.35-p.x)/dx);if(dx< -1e-5)limit=Math.min(limit,(-7.35-p.x)/dx);
if(dz>1e-5)limit=Math.min(limit,(7.35-p.z)/dz);if(dz< -1e-5)limit=Math.min(limit,(-10.45-p.z)/dz);
if(dy< -1e-5)limit=Math.min(limit,1.58/-dy);limit=Math.max(.2,limit);
let hit=null,best=limit;
for(let t of r.clients.values()){
if(t.id===c.id||!t.pose||t.downUntil>now||t.immuneUntil>now)continue;
for(let y of [1.65,1.25,1.0]){
let vx=t.pose.x-p.x,vy=y-1.58,vz=t.pose.z-p.z,along=vx*dx+vy*dy+vz*dz;
let d2=vx*vx+vy*vy+vz*vz-along*along;
if(along>.5&&along<best&&d2<.20){hit=t;best=along}
}}
c.throwAt=now;let x=p.x+dx*best,z=p.z+dz*best,y=Math.max(.05,1.58+dy*best);
if(hit){socialCleanup(r,hit.id);hit.downUntil=now+10000;hit.immuneUntil=now+18000;hit.carriedBy=null;x=hit.pose.x;z=hit.pose.z}
x=Math.max(-7.25,Math.min(7.25,x));z=Math.max(-10.35,Math.min(7.25,z));
let shard={id:r.shardSeq=(r.shardSeq||0)+1,x,z,clean:0};r.shards.push(shard);
return {from:{x:p.x,z:p.z,y:1.58},to:{x,z,y:hit?1.6:y},target:hit?.id||null}
}
export function sweepTea(r,c){
let now=Date.now();need(c.pose&&!(c.downUntil>now),'Şu anda süpüremezsin.');
if(c.sweepAt&&now-c.sweepAt<200)return false;c.sweepAt=now;
let close=(r.shards||[]).map(v=>[v,Math.hypot(v.x-c.pose.x,v.z-c.pose.z)]).filter(v=>v[1]<1.8).sort((a,b)=>a[1]-b[1]);
if(!close.length)return false;let v=close[0][0];v.clean=Math.min(1,v.clean+.25);
if(v.clean>=1)r.shards=r.shards.filter(a=>a!==v);return true
}
