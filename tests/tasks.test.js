const {I,els,calls}=require('./harness.js');
const out=I.TASKS.map(t=>{
  const ops=I.trace(t.ans,t.pose,3000,t.ty==='anim');let bad=0;
  ops.forEach(o=>{for(const [x,y] of [[o.x1,o.y1],[o.x2,o.y2],[o.x,o.y]])if(x!==undefined&&(x<8||x>392||y<8||y>392))bad++});
  const chk=t.ty==='shape'?I.checkShape(t,t.ans).ok:I.checkAnim(t,t.ans).length===0;
  const wrong=t.ty==='shape'?I.checkShape(t,I.P([['fwd',30]])).ok:null;
  return [t.id,JSON.stringify(t.pose),chk,wrong,bad]});
console.table(out);
// alternative correct: square drawn as 8 half-steps, and the other direction (left turns) should fail unless same
const t3=I.TASKS[2],t4=I.TASKS[3];
console.log('square halves', I.checkShape(t3,I.P([['rep',4,[['fwd',50],['fwd',50],['rt',90]]]])));
console.log('t4 without rep', I.checkShape(t4,t3.ans));
console.log('extra line', I.checkShape(t3,I.P([['rep',4,[['fwd',100],['rt',90]]],['rt',45],['fwd',50]])));
console.log('star via left 216', I.checkShape(I.TASKS[5],I.P([['rep',5,[['fwd',150],['lt',216]]]])));
console.log('samples', I.SAMPLES.map(s=>{const ops=I.trace(s.prog(),{x:200,y:200,h:0},3000,true);return s.n+':'+ops.filter(o=>o.k==='line'||o.k==='stamp').length+' oob:'+ops.filter(o=>(o.x2!==undefined&&(o.x2<5||o.x2>395||o.y2<5||o.y2>395))).length}));
console.log('valid', I.valid(I.P([['rep',2,[['fwd',1]]]])), I.valid([{t:'end',p:'a'},{t:'rep',v:2,p:'a'}]));
