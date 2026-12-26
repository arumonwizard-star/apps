// 使い方: node tools/test-lead.js  （どの数字から始めても狙いの数になるか総当たり＋音声の有無）
const fs=require('fs');require('../src/routines.js');const v=JSON.parse(fs.readFileSync(__dirname+'/../src/voice.json'));let n=0;
for(const g of Lead.GOAL)for(const m of Lead.MATH)for(let i=m.from;i<=m.to;i++){n++;if(m.run(i,g.t)!==g.t)throw Error(`${g.k} ${i}`)}
for(const x of Lead.all())if(!(v[x]?.length>1000))throw Error('音声なし '+x);
const K=[...'あいうえおかきくけこ'];for(const g of Lead.GOAL.filter(g=>g.cat==='pref'))if(g.y[0]!==K[g.t-1])throw Error(g.k);
console.log('計算',n,'通り すべて一致 ／ 音声',Lead.all().length,'本 ／ 手順',Lead.GOAL.length*Lead.MATH.length,'種類');
