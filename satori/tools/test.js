// 使い方: node tools/test.js  （相手役が正直に答えた場合の的中率と平均回数）
globalThis.window=globalThis;const fs=require('fs'),d=__dirname+'/../src/';
for(const f of['data.js','engine.js'])eval.call(null,fs.readFileSync(d+f,'utf8'));
const S={っ:'つ',ゃ:'や',ゅ:'ゆ',ょ:'よ'};
function play(mode,t,len,slip=0){const g=new Satori.Game(mode);if(len)g.hint('len',Math.min(6,[...t.y].length));if(len>1){const y=t.y.replace(/(.)ー$/,'$1'),m=c=>c==='ん'?5:Satori.dan[c];g.hint('head',m(y[0]));g.hint('tail',m(y.at(-1)))}
 let i=0;for(;i<60&&!g.s.done;i++){let a;const s=g.s;
  if(g.free){const w=[...t.y],pos=s.prefix.length,c=w[pos]||'$';const j=s.b.items.findIndex(x=>x.y===c);a=s.q.c[j]===2}
  else if(s.guess)a=s.guess.y===t.y;else{const v=s.q.c[s.b.items.indexOf(t)];a=v===2||(v===1&&Math.random()<.5);if(Math.random()<slip)a=!a}
  g.answer(a)}
 return[g.s.done&&g.s.done.y===t.y,i]}
let ok=true;
for(const [m,k] of [['sei',150],['mei',150],['yumei',150],['animal',123],['food',156],['pref',47],['country',96],['word',120]])for(const [len,slip] of [[0,0],[1,0],[2,0],[2,.05]]){
 const l=Satori.list(m),W=l.reduce((a,x)=>a+Math.pow(x.w,.75),0);let h=0,n=0,mx=0;
 for(let j=0;j<k;j++){let r=Math.random()*W,t;for(t of l)if((r-=Math.pow(t.w,.75))<0)break;const[o,c]=play(m,t,len,slip);h+=o;n+=c;mx=Math.max(mx,c)}
 console.log(m,['手がかりなし','文字数','文字数と口の形'][len],slip?'言い間違い5%':'','的中',(100*h/k).toFixed(0)+'%','平均',(n/k).toFixed(1),'最大',mx);if(!slip&&h/k<.95)ok=false}
for(const y of['ゆいと','むぎちゃん','ぴーなっつ','すたじおあるた','きょうへい']){const r=play('free',{y});console.log('自由',y,r);if(!r[0])ok=false}
process.exit(ok?0:1)
