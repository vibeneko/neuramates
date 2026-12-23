export type Point = {x:number; y:number};
export type Anchor = Point & { name:string; rx:number; ry:number };
export type Route = ReturnType<typeof route>;

export function hiveSlots(groups:number) {
  // Flat-topped cells. Keep the coordinator between the first four threads.
  const slots = [{x:0,y:0}];
  for (let i=0; i<groups; i++) {
    if (groups===1) slots.push({x:168.5, y:-97.5});
    else if (i<4) slots.push({x:i%2 ? 168.5 : -168.5, y:i<2 ? -97.5 : 97.5});
    else if(i===4) slots.push({x:0,y:-195});
    else {
      const k=i-5;
      slots.push({x:[0,-168.5,168.5][k%3], y:195*(1+Math.floor(k/3))+(k%3 ? 97.5 : 0)});
    }
  }
  const left=Math.min(...slots.map(p=>p.x))-112, top=Math.min(...slots.map(p=>p.y))-98;
  const width=Math.max(...slots.map(p=>p.x))+112-left;
  const height=Math.max(...slots.map(p=>p.y))+98-top;
  return {width,height,slots:slots.map(p=>({x:p.x-left,y:p.y-top}))};
}

export function mentionSlots(names:string[], small:boolean) {
  const count=names.length;
  const width=small ? 460 : 768;
  const ring=count<=(small ? 8 : 12);
  const cols=small?3:5;
  const height=ring ? (small ? 382 : 370) : Math.ceil(count/cols)*86+14;
  const nodes:Anchor[]=names.map((name,i)=>{
    let x=width/2, y=height/2;
    if (!ring) {
      const row=Math.floor(i/cols);
      const used=Math.min(cols,count-row*cols);
      x+=((i%cols)-(used-1)/2)*(width/cols);
      y=50+row*86;
    } else if(count>1) {
      const a=2*Math.PI*i/count;
      x+=Math.sin(a)*(width/2-(small?65:86));
      y-=Math.cos(a)*(height/2-23);
    }
    return {name,x,y,rx:Math.min(small?54:71,Math.max(40,(small?18:22)+name.length*(small?3.3:4))),ry:14.5};
  });
  return {width,height,nodes};
}

export function at(a:Point,c:Point,b:Point,t:number) {
  const u=1-t;
  return {x:u*u*a.x+2*t*u*c.x+t*t*b.x, y:u*u*a.y+2*t*u*c.y+t*t*b.y};
}

function trim(node:Anchor,c:Point,hive:boolean) {
  const dx=c.x-node.x,dy=c.y-node.y;
  const len=Math.hypot(dx,dy)||1;
  // Intersect a round bee or a pill with the tangent at its end of the curve.
  let reach=node.rx;
  if(!hive) {
    const straight=node.rx-node.ry;
    const sx=Math.abs(dx/len), sy=Math.abs(dy/len);
    reach=sy*straight>=node.ry*sx ? node.ry/sy :
      straight*sx+Math.sqrt(Math.max(0,node.ry**2-(straight*sy)**2));
  }
  const s=Math.min(.88,(reach+2)/len);
  return {x:node.x+s*dx,y:node.y+s*dy};
}

export function route(a:Anchor,b:Anchor,hive:boolean,others:Anchor[]=[]) {
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
  const turn=hive ? (dx<0&&dy>0?-1:1)*Math.min(36,.195*d) : Math.min(22,.105*d);
  const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const bend=(offset:number)=>({x:mid.x-dy/d*offset,y:mid.y+dx/d*offset});
  let c=bend(turn);
  // Short alternate arcs keep arrows legible near intervening pills.
  if(!hive && others.length<=20) {
    let best=Infinity;
    for(const amount of [turn,turn+46,-turn-52,turn+98]) {
      const trial=bend(amount);
      let score=Math.abs(amount);
      for(const n of others) {
        if(n===a || n===b) continue;
        for(let i=1;i<16;i++){
          const p=at(a,trial,b,i/16);
          if(Math.abs(n.x-p.x)<n.rx+3 && Math.abs(n.y-p.y)<n.ry+4){score+=160;break}
        }
      }
      if(score<best){best=score;c=trial}
      if(score<100) break;
    }
  }
  const start=trim(a,c,hive),end=trim(b,c,hive);
  return {start,end,c, path:'M'+start.x+' '+start.y+' Q'+c.x+' '+c.y+' '+end.x+' '+end.y};
}

export function clipLabel(value:string,length:number) {
  const chars=Array.from(value);
  return chars.length>length ? chars.slice(0,Math.max(1,length-1)).join("")+"…" : value;
}

