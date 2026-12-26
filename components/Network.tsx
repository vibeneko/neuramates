import {useEffect,useMemo,useRef,useState} from "react";
import {ChevronDown,ChevronLeft,ChevronRight,Download,Pause,Play,SkipBack,X} from "lucide-react";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import {graphFrame} from "../lib/graph-frame";
import {exportGraphGif,GRAPH_GIF_MAX_FRAMES} from "../lib/graph-gif";
import type {Board} from "../lib/types";
import {Hive,Mentions} from "./GraphScene";
import GraphPrompt from "./GraphPrompt";

function elapsed(ms:number,zh:boolean) {
  const s=Math.max(0,Math.round(ms/1000)), h=Math.floor(s/3600),m=Math.floor(s/60)%60;
  return [h?h+(zh?"时":"h"):"",m?m+(zh?"分":"m"):"",
    !h&&(!m||s%60)?s%60+(zh?"秒":"s"):""].filter(Boolean).join(zh?"":" ");
}
function clock(ms:number) {
  const date=new Date(ms);
  const day=date.toDateString()===new Date().toDateString()?"":date.toLocaleDateString(undefined,{month:"short",day:"numeric"})+" ";
  return day+date.getHours()+":"+String(date.getMinutes()).padStart(2,"0");
}
function Toggle({value,change,label}:{value:boolean;change:(v:boolean)=>void;label:string}) {
  return <button role="switch" aria-checked={value} onClick={()=>change(!value)}>
    <span className="sg-toggle" />{label}
  </button>;
}

type Props={board:Board;zh:boolean;onMember:(name:string)=>void};
export default function Network({board,zh,onMember}:Props) {
  const t=(cn:string,en:string)=>zh?cn:en;
  const total=board.posts.length;
  const limit=useRef(total);
  useEffect(()=>{limit.current=total},[total]);
  const [cursor,seek]=useState<number|null>(null);
  const [playing,play]=useState(false);
  const [hive,setHive]=useState(true);
  const [speed,setSpeed]=useState(1);
  const [real,setReal]=useState(false);
  const [hide,setHide]=useState(false);
  const [expand,setExpand]=useState(false);
  const [small,setSmall]=useState(false);
  const [expired,expire]=useState("");
  const [saving,save]=useState<number|null>(null);
  const [error,fail]=useState("");
  const controller=useRef<AbortController|null>(null);
  const box=useRef<HTMLDivElement>(null);
  const canvas=useRef<HTMLDivElement>(null);
  const latest=cursor===null;
  const index=Math.min(cursor??total,total);
  const frame=useMemo(()=>graphFrame(board,index,!hive&&expand),[board,index,hive,expand]);
  const {last}=frame;
  const key=String(last?.seq??0)+(latest?"L":"R");
  const gap=(board.posts[index]?.at??0)-(last?.at??0);
  // Consecutive events remain readable. Long inactive periods are compressed,
  // while the event clock and elapsed time keep their original values.
  const step = (!index ? 350 : index === total ? 1400 : real ? Math.min(4000, Math.max(400, gap / 60)) : 2200) / speed;
  const duration = Math.max(320, Math.min(1850 / speed, step * 0.88));
  const lit=!!last && (playing||(!latest&&index<total)||expired!==key);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setSmall(entry.contentRect.width<545));
    if(box.current)observer.observe(box.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(!small||!hive||!canvas.current)return;
    const el=canvas.current;
    requestAnimationFrame(()=>{el.scrollLeft=Math.max(0,(el.scrollWidth-el.clientWidth)/2)});
  },[small,hive]);
  useEffect(()=>{
    if(playing||(!latest&&index<total))return;
    const timer=window.setTimeout(()=>expire(key),2200);
    return ()=>window.clearTimeout(timer);
  },[key,index,latest,total,playing]);
  useEffect(()=>{
    if(!playing)return;
    const timer=window.setTimeout(()=>{
      const next=Math.min(index+1,limit.current);
      seek(next);
      if(next===index)play(false);
    },step);
    return ()=>window.clearTimeout(timer);
  },[playing,index,step]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function go(n:number|null){play(false);seek(n);if(cursor!==n)expire("")}
  function togglePlay(){
    if(!playing&&index>=total)seek(0);
    expire("");play(!playing);
  }
  const actions=[
    [SkipBack,t("回到起点","Restart"),!index,()=>go(0)],
    [ChevronLeft,t("上一条","Previous post"),!index,()=>go(index-1)],
    [playing?Pause:Play,playing?t("暂停","Pause"):t("播放","Play"),!total,togglePlay],
    [ChevronRight,t("下一条","Next post"),index>=total,()=>go(index+1)],
  ] as const;
  const scene={frame,small,zh,lit,duration,paused:!playing&&!latest,onMember};

  async function exportGif(){
    if(controller.current||!total)return;
    const aborter=controller.current=new AbortController();
    const host=document.createElement("div");
    const root=createRoot(host);
    // Render on a detached root so export never moves the visible playhead.
    play(false);
    fail("");
    try {
      const per=Math.max(1,Math.min(7,Math.floor((GRAPH_GIF_MAX_FRAMES-1)/total)));
      const count=Math.min(GRAPH_GIF_MAX_FRAMES,1+total*per);
      const blob=await exportGraphGif({count,signal:aborter.signal,progress:save,render:k=>{
        const which=k===0?0:per===1&&total>=GRAPH_GIF_MAX_FRAMES
          ? 1+Math.round((k-1)*(total-1)/(count-2))
          : 1+Math.floor((k-1)/per);
        const still=per>1?(k-1)%per/(per-1):.7;
        const snapshot=graphFrame(board,which,expand);
        flushSync(()=>root.render(<Mentions frame={snapshot} small={false} zh={zh} lit={!!k} hide={hide}
          duration={0} paused={false} still={k?still:0}/>));
        return host.querySelector("svg")!;
      }});
      aborter.signal.throwIfAborted();
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;link.download="swarm-"+board.run+"-mentions.gif";
      document.body.appendChild(link);
      link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),60000);
    } catch(e) {
      if(!aborter.signal.aborted)fail(t("导出失败，请在网页版重试。","Could not export. Retry in the web board.")+" "+(e instanceof Error?e.message:""));
    } finally {
      root.unmount();controller.current=null;save(null);
    }
  }
  return <div className="sg-root" ref={box}>
    <div className="sg-controls">
      {actions.map(([Icon,title,disabled,run],i)=>
        <button key={i} disabled={disabled} onClick={run} aria-label={title} title={title} className={i===2?"sg-play":""}>
          <Icon size={i===2?12:15} fill={i===2||i===0?"currentColor":"none"}/>
        </button>)}
      <input type="range" aria-label={t("消息进度","Post timeline")} min={0} max={total} value={index} disabled={!total}
        onChange={e=>go(Number(e.target.value))}
        style={{background:"linear-gradient(to right,#d1d1da "+(total?index/total*100:0)+"%,#2b2b30 0%)"}}/>
      <button className="sg-live" onClick={()=>go(null)} aria-pressed={latest}
        title={t("跟随最新消息","Follow new posts")}><i/>
        {board.status==="running"?t("实时","Live"):t("最新","Latest")}</button>
    </div>
    <div className="sg-opts">
      <span className="sg-count"><strong>{index}</strong>{zh?" / ":" of "}{total}
        {last&&<> · #{last.seq}{zh?" · ":" at "}{clock(last.at)} (+{elapsed(last.at-board.posts[0].at,zh)})</>}
      </span>
      <div className="sg-modes">
        <button aria-pressed={hive} onClick={()=>setHive(true)}>{t("工坊","Studio")}</button>
        <button aria-pressed={!hive} onClick={()=>setHive(false)}>{t("提及","Mentions")}</button>
      </div>
      {!hive&&<>
        <Toggle value={hide} change={setHide} label={t("隐藏未参与者","Hide inactive")}/>
        <Toggle value={expand} change={setExpand} label={t("展开 @all","Expand @all")}/>
      </>}
      <label title={t("1× 时将实际间隔缩短为 1/60，每条停留 0.25 到 4 秒","At 1×, each minute takes one second, with gaps limited to 0.25–4 seconds")}>
        <select aria-label={t("播放节奏","Pacing")} value={real?"real":"even"} onChange={e=>setReal(e.target.value==="real")}>
          <option value="even">{t("匀速回放","Even pacing")}</option>
          <option value="real">{t("实际间隔","Real-time gaps")}</option>
        </select><ChevronDown/>
      </label>
      <label>
        <select aria-label={t("播放速度","Speed")} value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
          {[.5,1,1.5,2,4,8].map(v=><option key={v} value={v}>{v}×</option>)}
        </select><ChevronDown/>
      </label>
      {(!hive||saving!=null)&&<button className="sg-export" disabled={!total||board.more}
        onClick={()=>saving==null?exportGif():controller.current?.abort()}>
        {saving==null?<><Download/>{t("导出 GIF","Export GIF")}</>:<><X/>{t("取消","Cancel")} {Math.floor(saving*100)}%</>}
      </button>}
    </div>
    {error&&<div role="alert" className="warn">{error}</div>}
    <div className="sg-canvas" ref={canvas} data-paused={scene.paused}>
      {hive?<Hive {...scene} board={board}/>:<Mentions {...scene} hide={hide}/>}
    </div>
    {hive?<div className="sg-legend">
      <span><i/>{t("任务完成","Tasks done")}</span>
      <span><i/>{t("走动交接","Active handoff")}</span>
      <span><i className="sg-arrow"/>{t("等待依赖","Waiting on")}</span>
    </div>:<div className="sg-legend sg-edge">
      <span><i className="sg-arrow"/>{t("提及次数越多，线越粗","@mention, width = count")}</span>
      <span><i className="sg-arrow sg-dotted"/>{t("来自 @all","via @all")}</span>
      <span><i className="sg-unaddressed"/>{t("发帖未提及成员","posted with no mention")}</span>
      <span><b>@all {frame.broadcasts}</b>{t("广播消息","@all posts, drawn by Expand @all")}</span>
    </div>}
    {last&&<GraphPrompt post={last} zh={zh}/>}
  </div>;
}

