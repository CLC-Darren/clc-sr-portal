'use strict';
// 2026-12-09 Pengyuan reference: 30 circles including the head table; coordinates transcribed from the venue screenshot.
(function(){
const VERSION="20261209-pengyuan-30", POINTS=[[488,202],[281,230],[454,230],[359,237],[328,266],[282,272],[381,277],[435,275],[481,293],[517,293],[328,302],[282,313],[383,317],[434,315],[510,335],[329,339],[283,354],[386,357],[433,357],[482,357],[351,392],[392,392],[434,392],[475,392],[329,427],[379,427],[420,427],[461,427],[503,427]], MAIN_POINT=[409,228];
function apply(floor){
  if(!floor||floor.layoutVersion===VERSION)return false;
  const ts=floor.tables;
  if(!Array.isArray(ts)||ts.length!==30||ts.filter(t=>t.main).length!==1)return false;
  const regular=ts.filter(t=>!t.main).slice().sort((a,b)=>Number(a.label)-Number(b.label));
  if(regular.some((t,i)=>String(t.label)!==String(i+1)||!Number.isFinite(Number(t.x))||!Number.isFinite(Number(t.y))))return false;
  const n=regular.length;
  const xs=regular.map(t=>Number(t.x)),ys=regular.map(t=>Number(t.y));
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const x0=Math.min(...POINTS.map(p=>p[0])),x1=Math.max(...POINTS.map(p=>p[0])),y0=Math.min(...POINTS.map(p=>p[1])),y1=Math.max(...POINTS.map(p=>p[1]));
  const targets=regular.map((t,i)=>[x0+(xs[i]-minX)/Math.max(1,maxX-minX)*(x1-x0),y0+(ys[i]-minY)/Math.max(1,maxY-minY)*(y1-y0)]);
  const dist2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  const costs=targets.map(p=>POINTS.map(q=>dist2(p,q)));
  // Minimum-cost one-to-one assignment; preserves existing spatial neighborhoods.
  const u=Array(n+1).fill(0),v=Array(n+1).fill(0),p=Array(n+1).fill(0),way=Array(n+1).fill(0);
  for(let i=1;i<=n;i++){
    p[0]=i;let j0=0;const min=Array(n+1).fill(Infinity),used=Array(n+1).fill(false);
    do{used[j0]=true;const i0=p[j0];let delta=Infinity,j1=0;
      for(let j=1;j<=n;j++)if(!used[j]){const cur=costs[i0-1][j-1]-u[i0]-v[j];if(cur<min[j]){min[j]=cur;way[j]=j0;}if(min[j]<delta){delta=min[j];j1=j;}}
      for(let j=0;j<=n;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else min[j]-=delta;
      j0=j1;
    }while(p[j0]!==0);
    do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0);
  }
  const assigned=Array(n);for(let j=1;j<=n;j++)assigned[p[j]-1]=j-1;
  const groups=regular.map(t=>{const m=new Map();for(const person of t.people||[]){const g=String(person).split(/[｜|]/).slice(1).join('｜').trim();if(g.endsWith('小組'))m.set(g,(m.get(g)||0)+1);}return m;});
  const affinity=groups.map((a,i)=>groups.map((b,j)=>i===j?0:[...a].reduce((sum,[g,c])=>sum+Math.min(c,b.get(g)||0),0)));
  const groupCost=()=>{let s=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(affinity[i][j])s+=affinity[i][j]*Math.sqrt(dist2(POINTS[assigned[i]],POINTS[assigned[j]]));return s;};
  // Only consider local swaps of nearby tables, never relocate a group across the hall.
  for(let pass=0;pass<4;pass++){let changed=false;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const ai=assigned[i],aj=assigned[j];if(dist2(POINTS[ai],POINTS[aj])>58**2||dist2(targets[i],targets[j])>65**2)continue;
    const extra=costs[i][aj]+costs[j][ai]-costs[i][ai]-costs[j][aj];if(extra>220)continue;
    const before=groupCost();assigned[i]=aj;assigned[j]=ai;const after=groupCost();
    if(after+1<before&&extra+8*(after-before)<0){changed=true;}else{assigned[i]=ai;assigned[j]=aj;}
  }if(!changed)break;}
  regular.forEach((t,i)=>{[t.x,t.y]=POINTS[assigned[i]];});
  const main=ts.find(t=>t.main);[main.x,main.y]=MAIN_POINT;
  floor.layoutVersion=VERSION;return true;
}
window.ChristmasVenueLayout={version:VERSION,apply};
})();
