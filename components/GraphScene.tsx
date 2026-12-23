import { useId, useRef, useEffect } from "react";
import { SvgBee } from "./Bee";
import type { Board } from "../lib/types";
import type { Frame } from "../lib/graph-frame";
import { threadsFor } from "../lib/groups";
import { at,clipLabel,hiveSlots,mentionSlots,route,type Point,type Anchor,type Route } from "../lib/graph-layout";

type SceneProps = {
  frame:Frame; small:boolean; zh:boolean; onMember?:(name:string)=>void;
  lit:boolean; duration:number; paused:boolean; still?:number;
};
function interactive(name:string,click?:SceneProps["onMember"]) {
  if(!click||name==="user") return {};
  return {
    role:"button",tabIndex:0,"aria-label":"@"+name,
    onClick:()=>click(name),
    onKeyDown:(e:React.KeyboardEvent<SVGGElement>)=>{
      if(e.key==="Enter"||e.key===" "){e.preventDefault();click(name)}
    }
  };
}
function Flight({line,color,r,scene}:{line:Route;color:string;r:number;scene:SceneProps}) {
  const dot=useRef<SVGCircleElement>(null);
  const progress=useRef(scene.paused ? .55 : 0);
  const {duration,paused,still}=scene;
  const {x:ax,y:ay}=line.start, {x:cx,y:cy}=line.c, {x:bx,y:by}=line.end;
  useEffect(()=>{
    const el=dot.current;
    if(!el || still!=null || window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    let handle=0,previous=performance.now();
    const tick=(now:number)=>{
      if(!paused)progress.current=Math.min(1,progress.current+Math.max(0,now-previous)/duration);
      previous=now;
      const point=at({x:ax,y:ay},{x:cx,y:cy},{x:bx,y:by},progress.current);
      el.setAttribute("cx",String(point.x));el.setAttribute("cy",String(point.y));
      if(!paused && progress.current<1)handle=requestAnimationFrame(tick);
    };
    tick(previous);
    return ()=>cancelAnimationFrame(handle);
  },[duration,paused,still,ax,ay,cx,cy,bx,by]);
  const p=at(line.start,line.c,line.end,scene.still??.62);
  if(scene.still!=null) return <circle cx={p.x} cy={p.y} r={r} fill={color} />;
  return <g>
    <circle ref={dot} className="sg-flight" cx={ax} cy={ay} r={r} fill={color} stroke="#08080a" strokeWidth={.8}/>
    <circle className="sg-still" cx={p.x} cy={p.y} r={r} fill={color}/>
  </g>;
}
function marker(id:string,fill:string) {
  return <marker id={id} viewBox="0 0 8 8" markerWidth="7" markerHeight="7"
    markerUnits="userSpaceOnUse" refX="7" refY="4" orient="auto">
    <path d="M0 0L8 4L0 8L1.5 4Z" fill={fill}/>
  </marker>;
}

type BeeNode=Anchor & {size:number;label:string;done:boolean};
const hex="-54.5,-94.4 54.5,-94.4 109,0 54.5,94.4 -54.5,94.4 -109,0";
function breakTitle(text:string,limit:number){
  const rows:string[]=[];
  let row="",units=0;
  for(const ch of text) {
    const n=ch.charCodeAt(0)>255 ? 1 : .55;
    if(units+n>limit){
      if(rows.length){row=row.slice(0,-1)+"…";break}
      rows.push(row);row="";units=0;
    }
    row+=ch;units+=n;
  }
  return [...rows,row];
}
export function Hive(scene:SceneProps & {board:Board}) {
  const {frame:f,zh,board,lit,small,onMember}=scene;
  const id="wait"+useId().replace(/[^a-z0-9_-]/gi,"");
  const groups=threadsFor({...board,members:f.members},zh,{includeEmpty:true});
  const layout=hiveSlots(groups.length);
  const workers=groups.flatMap(g=>g.members);
  const nodes:BeeNode[]=[];
  const center=layout.slots[0];
  // Only the coordinator and participating workers have seats in the hive.
  nodes.push({...center,y:center.y-8,size:small?64:56,name:"coordinator",label:"",rx:30,ry:27,done:false});
  groups.forEach((g,j)=>{
    const slot=layout.slots[j+1];
    const bees=g.members.filter(m=>f.introduced.has(m.name));
    if(!bees.length)return;
    const cols=Math.min(6,bees.length>3?Math.ceil(Math.sqrt(bees.length*1.4)):bees.length);
    const rows=Math.ceil(bees.length/cols);
    const step=Math.min(54,(rows>1?142:166)/cols);
    const size=Math.min(small?38:34,step-8,86/rows);
    bees.forEach(({name},i)=>{
      const row=Math.floor(i/cols);
      const count=Math.min(cols,bees.length-row*cols);
      nodes.push({name,size,x:slot.x+((i%cols)-(count-1)/2)*step,
        y:slot.y+5+(row-(rows-1)/2)*(size+5),rx:size*.56,ry:size*.5,
        label:small||rows>1?"":clipLabel(name,10),done:f.passed.has(name)});
    });
  });
  const byName=new Map(nodes.map(n=>[n.name,n]));
  function line(from:string,to:string,wait:boolean) {
    const a=byName.get(from),b=byName.get(to);
    if(!a||!b||a===b)return null;
    const edge=route(a,b,true);
    return <g key={from+"-"+to+(wait?"-wait":"-"+f.last?.seq)}>
      <title>{"@"+from+" → @"+to}</title>
      <path d={edge.path} fill="none" stroke={wait?"#e9c548":"#6c99de"}
        opacity={wait ? .8 : .76} strokeWidth={wait?1.5:1.35} strokeDasharray={wait?"5 4":undefined}
        className={wait?"sg-wait":"sg-send"} markerEnd={wait?"url(#"+id+")":undefined} />
      {!wait&&<Flight scene={scene} line={edge} color="#80aafa" r={3.1}/>}
    </g>
  }
  // Keep the hive at a legible working size on narrow ChatGPT cards. The
  // canvas scrolls horizontally instead of scaling the whole scene down.
  const canvasWidth=small?Math.max(layout.width,460):layout.width;
  return <svg className="sg-map sg-hive" viewBox={"0 0 "+layout.width+" "+layout.height}
    style={{width:canvasWidth,maxWidth:"none"}} aria-label={zh?"任务蜂巢":"Task hive"} role="group">
    <defs>{marker(id,"#e9c548")}</defs>
    {layout.slots.map(({x,y},i)=>{
      const group=groups[i-1];
      const members=i?group.members:workers;
      const num=members.filter(m=>f.passed.has(m.name)).length;
      const n=members.length;
      const percent=n?num/n:0;
      const title=i?group.title:zh?"协调者":"Coordinator";
      const lines=breakTitle(title,small?10:14);
      const count=!n?(zh?"暂无执行者":"No workers")
        :i?num+"/"+n:zh?"已完成 "+num+" / "+n:num+" of "+n+" done";
      const font=small?11.5:12.6;
      const countFont=Math.max(9.5,font-1);
      const top=i?-68-(lines.length-1)*6:49;
      return <g key={i?"thread-"+group.id:"hub"} transform={"translate("+x+" "+y+")"}>
        <title>{title+" · "+count}</title>
        <polygon points={hex} fill={percent===1?"#1d221e":"#131317"} stroke="#242428" strokeWidth="1.2"/>
        <polygon points={hex} transform="scale(.985)" fill="none" stroke="#81bc69" strokeWidth="2.55"
          className="sg-perimeter" strokeDasharray={654*percent+" 655"} opacity={percent?1:0}/>
        <text textAnchor="middle" fill="#f5f5f8" fontSize={font} fontWeight="600" stroke="#131317" strokeWidth="2" paintOrder="stroke">
          {lines.map((l,k)=><tspan x="0" y={top+k*(font+1)} key={k}>{l}</tspan>)}
          <tspan x="0" y={top+lines.length*(font+1)+1} fontSize={countFont} fill="#9b9ba6" fontWeight="400">{count}</tspan>
        </text>
      </g>
    })}
    {Array.from(f.waiting,([from,to])=>to.map(n=>line(from,n,true)))}
    {lit&&f.last&&f.recipients.map(n=>line(f.last!.from,n,false))}
    {nodes.map(d=>{
      const waiting=f.waiting.has(d.name);
      const awake=!d.done&&(lit&&f.active.has(d.name)||(!waiting&&d.name!=="coordinator"));
      const handoff=!!lit&&!!f.last&&(f.last.from===d.name||f.recipients.includes(d.name));
      const motion:"idle"|"work"|"message"|"phone"=handoff?"message":waiting?"phone":awake?"work":"idle";
      return <g key={d.name} className="sg-person" data-name={d.name} style={{transform:"translate("+d.x+"px,"+d.y+"px)"}}
        {...interactive(d.name,onMember)}>
        <title>{"@"+d.name}</title>
        <circle className="sg-hit" r={d.size*.6} fill="transparent"/>
        <g className={"sg-sprite"+(awake?" sg-awake":"")}>
          {handoff&&<circle className="sg-event-ring" r={d.size*.78}/>} 
          <g transform={"translate("+(-d.size/2)+" "+(-d.size/2)+")"}>
            <SvgBee name={d.name} size={d.size} resting={!awake} crop="portrait" motion={motion} embedded />
          </g>
          {(d.done||waiting)&&<circle cx={d.size*.49} cy={-d.size*.42} r="3.3"
            fill={d.done?"#81bc69":"#e9c548"} stroke="#0a0a0a" strokeWidth="1.6"/>}
        </g>
        {d.label&&<text textAnchor="middle" y={d.size*.5+9} fontSize={9.5} fill="#9e9ea7">{d.label}</text>}
      </g>
    })}
  </svg>
}

export function Mentions(scene:SceneProps & {hide:boolean}) {
  const {frame:f,small,zh,hide,lit,still,onMember}=scene;
  const id="tip"+useId().replace(/[^a-z0-9_-]/gi,"");
  const names=f.members.map(m=>m.name).filter(n=>n!=="coordinator").sort();
  names.unshift("coordinator");
  if(f.hasUser)names.push("user");
  const {width,height,nodes}=mentionSlots(hide?names.filter(n=>f.seen.has(n)):names,small);
  const byName=new Map(nodes.map(n=>[n.name,n]));
  const labels:Point[]=[];
  const lines=f.edges.map(e=>{
    const a=byName.get(e.from),b=byName.get(e.to);
    if(!a||!b)return null;
    const line=route(a,b,false,nodes);
    const fresh=lit&&e.seq===f.last?.seq;
    const label=e.count>1&&[.5,.37,.63,.24,.76].map(t=>at(line.start,line.c,line.end,t)).find(p=>
      !labels.some(l=>Math.abs(l.x-p.x)<20&&Math.abs(l.y-p.y)<16)&&
      !nodes.some(n=>Math.abs(n.x-p.x)<n.rx+4&&Math.abs(n.y-p.y)<n.ry+7));
    if(label)labels.push(label);
    return {e,line,fresh,label};
  }).filter(x=>x!==null).sort((a,b)=>Number(a.fresh)-Number(b.fresh));
  return <svg xmlns="http://www.w3.org/2000/svg" className="sg-map sg-mentions"
    fontFamily="Segoe UI,Arial,sans-serif" role="group" aria-label={zh?"提及关系":"Mentions"}
    viewBox={"0 0 "+width+" "+height} width={width} height={height}>
    <rect width={width} height={height} fill="#08080a"/>
    <defs>{marker(id,"#78787e")}{marker(id+"on","#eeeeef")}</defs>
    {lines.map(({e,line,fresh})=><g key={e.from+"-"+e.to}>
      <title>{"@"+e.from+" → @"+e.to+" × "+e.count}</title>
      <path d={line.path} fill="none" stroke={fresh?"#f4f4f5":"#28282b"}
        strokeWidth={fresh?1.75:Math.min(5,1.1+Math.log2(e.count)*.92)} strokeDasharray={e.viaAll?"4 4":undefined}
        markerEnd={"url(#"+id+(fresh?"on":"")+")"} />
      {fresh&&<Flight key={e.seq} scene={scene} line={line} color="#fff" r={4}/>}
    </g>)}
    {lines.map(({label,e})=>label&&<text key={e.from+"-"+e.to} x={label.x} y={label.y+3}
       fontSize={11} textAnchor="middle" fill="#a3a3ac" stroke="#08080a" strokeWidth={3.5} paintOrder="stroke">{e.count}</text>)}
    {nodes.map(n=>{
      const visible=f.seen.has(n.name);
      const hot=lit&&f.active.has(n.name);
      const w=n.rx*2;
      const label=clipLabel(n.name,small?10:13);
      return <g key={n.name} className="sg-pill" transform={"translate("+n.x+" "+n.y+")"}
        opacity={visible?1:.22} {...interactive(n.name,still==null?onMember:undefined)}>
        <title>{"@"+n.name}</title>
        {f.solo.has(n.name)&&<rect x={-n.rx-4} y={-18} width={w+8} height={36} rx="18"
          fill="none" stroke="#77777e" strokeDasharray="2 3"/>}
        <rect className="sg-hit" x={-n.rx} y={-14.5} width={w} height={29} rx={14.5}
          fill={hot?"#1b1b1d":"#08080a"} stroke={hot?"#fff":"#424247"} strokeWidth={hot?1.6:1.1}/>
        <g transform={"translate("+(-n.rx+10)+" -6.5)"}>
          {n.name!=="user"&&<SvgBee name={n.name} size={16} crop="portrait" motion={hot?"message":"idle"} embedded/>} 
          <circle cx="19" cy="0" r="3" fill={f.passed.has(n.name)?"#80b567":"#08080a"} stroke="#737380" strokeWidth="1.15"/>
        </g>
        <text x={10} y={4.5} textAnchor="middle" fontSize={small?11.8:13} fontWeight={600} fill="#f8f8fb">{label}</text>
      </g>
    })}
  </svg>
}


