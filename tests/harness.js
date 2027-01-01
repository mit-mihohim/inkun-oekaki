const fs=require('fs');
const html=fs.readFileSync(process.env.PAGE||require('path').join(__dirname,'..','index.html'),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const ctxStub=new Proxy({},{get:(t,k)=>k==='canvas'?{}:(typeof k==='string'&&/Style|Width|Cap|Join|Alpha|font/.test(k)?t[k]:(...a)=>{calls.n++;return undefined}),set:(t,k,v)=>{t[k]=v;return true}});
const calls={n:0};
function el(id){return{id,dataset:{},hidden:false,disabled:false,innerHTML:'',textContent:'',style:{},
 classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelectorAll(){return[]},querySelector(){return null},
 getContext(){return ctxStub},scrollIntoView(){},lastElementChild:null,width:800,height:800,toDataURL(){return 'data:x'}}}
const els={};
global.window=global;global.document={querySelector:s=>els[s]||(els[s]=el(s)),querySelectorAll:()=>[],createElement:()=>el('c'),addEventListener(){}};global.addEventListener=()=>{};
global.localStorage={_:{},getItem(k){return this._[k]??null},setItem(k,v){this._[k]=String(v)}};
global.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),1);
global.AudioContext=undefined;
for(const s of scripts)eval(s);
module.exports={I:window.__ink,els,calls};
