const {I,els}=require('./harness.js');
const say=()=>els['#say'].innerHTML, box=()=>els['#box'].innerHTML;
(async()=>{
 for(const sp of [2,1]){
  I.st.speed=sp; I.setTask('t4'); I.st.progs.t4=I.P([['rep',4,[['fwd',100],['rt',90]]]]);
  const t0=Date.now(); await I.go(); console.log('speed',sp,'ms',Date.now()-t0,'say:',say());
  await new Promise(r=>setTimeout(r,1000)); console.log('modal:',box().slice(0,80));
 }
 I.st.speed=1; I.setTask('t6'); I.st.progs.t6=I.P([['rep',5,[['fwd',150],['rt',140]]]]); await I.go(); console.log('wrong star:',say());
 // anim
 I.st.speed=1; I.setTask('t11'); I.st.progs.t11=I.TASKS[10].ans.map(b=>({...b}));
 const p=I.go(); await new Promise(r=>setTimeout(r,2500)); console.log('anim running say:',say());
 els['#bStop']; // stop via flag: click handler not wired in stub; emulate
 process.exit(0);
})();
