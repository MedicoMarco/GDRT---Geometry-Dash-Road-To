// Estimated structure is independent of run eligibility and XP.
export const modeNames=['Cube','Ship','Ball','UFO','Wave','Robot','Spider','Swing'];
export function decodeSections(value){
 if(!value||!Number.isSafeInteger(value.objects)||value.objects<12||value.objects>450000||value.complex!==false||!Array.isArray(value.parts)||!value.parts.length||value.parts.length>400)return null;
 const parts=[];let end=0;
 for(const p of value.parts){
  if(!p||!Number.isFinite(p.from)||!Number.isFinite(p.to)||Math.abs(p.from-end)>1e-5||p.to<=p.from||p.to>100.00001||!Number.isInteger(p.mode)||p.mode<0||p.mode>7||!Number.isInteger(p.speed)||p.speed<0||p.speed>4||!['mini','dual','gravity'].every(k=>p[k]===0||p[k]===1)||!Number.isInteger(p.cue)||p.cue<0||p.cue>31)return null;
  parts.push({from:p.from,to:p.to,mode:p.mode,speed:p.speed,mini:p.mini,dual:p.dual,gravity:p.gravity,cue:p.cue});end=p.to;
 }
 if(Math.abs(end-100)>1e-5)return null;
 const load=Array.isArray(value.load)&&value.load.length===100&&value.load.every(x=>Number.isFinite(x)&&x>=0.5&&x<=5)?value.load.slice():null;
 const startPositions=Array.isArray(value.startPositions)&&value.startPositions.length<=200&&value.startPositions.every((x,i,a)=>Number.isFinite(x)&&x>0&&x<100&&(!i||x>a[i-1]))?value.startPositions.slice():[];return {objects:value.objects,complex:false,parts,...(load?{load}:{}),...(startPositions.length?{startPositions}:{})};
}
export function partLabel(p){
 return (p.mini?'Mini ':'')+modeNames[p.mode]+(p.dual?' · Dual':'')+(p.gravity?' · Upside-down':'')+' · '+['1×','0,5×','2×','3×','4×'][p.speed];
}
// Portal boundaries are candidates, not mandatory training lengths. DP chooses
// a full partition with 10–25% ranges, favors mode/speed transitions over
// isolated gravity swaps, and avoids a cut in a very short portal burst.
export function structuralPlan(data,base,seconds){
 if(!data?.parts?.length)return base;
 const hints=new Array(101).fill(0);
 for(const p of data.parts.slice(1)){
  const at=Math.round(p.from);if(at<1||at>99)continue;
  const score=(p.cue&1?3:0)+(p.cue&2?2:0)+(p.cue&8?1.4:0)+(p.cue&4?.7:0)+(p.cue&16?.2:0);
  const duration=p.to-p.from;
  hints[at]=Math.max(hints[at],score*(duration<1?.65:1));
 }
 const target=Number.isFinite(seconds)&&seconds>0?Math.max(12,Math.min(23,2000/seconds)):19;
 const costs=new Array(101).fill(Infinity),prev=new Array(101).fill(-1);costs[0]=0;
 for(let b=10;b<=100;b++)for(let a=Math.max(0,b-25);a<=b-10;a++){
  if(!Number.isFinite(costs[a]))continue;
  const len=b-a;
  const score=b===100?0:hints[b];
  const c=costs[a]+1+Math.pow((len-target)/target,2)*2.5-Math.min(4,score)*.42;
  if(c<costs[b]){costs[b]=c;prev[b]=a}
 }
 if(prev[100]<0)return base;
 const points=[100];while(points.at(-1)>0)points.push(prev[points.at(-1)]);points.reverse();
 const goals=points.slice(1).map((b,i)=>{
  const a=points[i],modes=[...new Set(data.parts.filter(p=>p.from<b&&p.to>a).map(p=>modeNames[p.mode]))];
  return {a,b,st:1,desc:'Gameplay-Abschnitt · '+modes.join(' → ')};
 });
 for(const g of base.goals.filter(x=>x.st!==1))if(!goals.some(x=>Math.abs(x.a-g.a)<=2&&Math.abs(x.b-g.b)<=2))goals.push(g);
 return {...base,points,goals,sources:['Level-Geometrie (geschätzt)',...base.sources],structure:data};
}
