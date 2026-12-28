import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {blendMask,brushCoverage,type MaskDocument,type MaskOperation,type MaskPoint} from './mask-editing.ts';
import type {ProcessingOverride} from './portrait-types.ts';

type MaskState=MaskDocument&{incompatible:boolean;objects:Record<string,string>};
type Snapshot={operations:MaskOperation[];automatic:boolean};
type Request=(action:string,body:unknown)=>Promise<unknown>;
const decode=(url:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Cannot load original photograph or source mask.'));image.src=url;});
function pixels(image:HTMLImageElement,width:number,height:number){const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0,width,height);return ctx.getImageData(0,0,width,height);}
export function MaskEditor({cardId,processing,revision,rawUrl,request,onApplied,onDirty,onWorking}:{cardId:string;processing:ProcessingOverride;revision:string;rawUrl:string;request:Request;onApplied:(path:string,resetAutomatic:boolean)=>Promise<void>;onDirty:(value:boolean)=>void;onWorking:(value:boolean)=>void}) {
  const [state,setState]=useState<MaskState>(),[base,setBase]=useState<Uint8ClampedArray>(),[source,setSource]=useState<ImageData>();
  const [operations,setOperations]=useState<MaskOperation[]>([]),[future,setFuture]=useState<Snapshot[]>([]),[past,setPast]=useState<Snapshot[]>([]);
  const [tool,setTool]=useState('restore'),[size,setSize]=useState(30),[hardness,setHardness]=useState(.8),[opacity,setOpacity]=useState(1),[zoom,setZoom]=useState(1),[view,setView]=useState('overlay');
  const [message,setMessage]=useState(''),[waiting,setWaiting]=useState(false),[blocked,setBlocked]=useState(false),[polygon,setPolygon]=useState<MaskPoint[]>([]),[draft,setDraft]=useState<MaskOperation>(),[cursor,setCursor]=useState<MaskPoint>([.5,.5]);
  const [automatic,setAutomatic]=useState<Uint8ClampedArray>(),[resetAutomatic,setResetAutomatic]=useState(false);
  const [objects,setObjects]=useState<Record<string,Float32Array>>({});
  const canvas=useRef<HTMLCanvasElement>(null),viewport=useRef<HTMLDivElement>(null),gesture=useRef<{point:MaskPoint;points:MaskPoint[];pan?:{x:number;y:number;left:number;top:number}}>(null);
  async function readObjects(urls:Record<string,string>,ops:MaskOperation[],width:number,height:number){
    const entries=await Promise.all(Object.entries(urls).map(async([index,url])=>{const data=pixels(await decode(url),width,height).data;return [JSON.stringify(ops[Number(index)]),Float32Array.from({length:width*height},(_,i)=>data[i*4]/255)] as const;}));return Object.fromEntries(entries);
  }
  async function load(){
    setWaiting(true);onWorking(true);setMessage('Preparing original-coordinate automatic mask…');
    try {
      const r=await request('mask-state',{cardId,revision,processing}) as {result:MaskState};
      const next=r.result,[width,height]=next.size;
      const [raw,mask,auto]=await Promise.all([decode(rawUrl),decode(`/api/portrait-editor/image?card=${encodeURIComponent(cardId)}&kind=editing-base&v=${Date.now()}`),decode(`/api/portrait-editor/image?card=${encodeURIComponent(cardId)}&kind=automatic-mask&v=${Date.now()}`)]);
      const data=pixels(mask,width,height).data,autoData=pixels(auto,width,height).data;
      setAutomatic(Uint8ClampedArray.from({length:width*height},(_,i)=>autoData[i*4]));setResetAutomatic(next.base!=='legacy-mask');
      setSource(pixels(raw,width,height));setBase(Uint8ClampedArray.from({length:width*height},(_,i)=>data[i*4]));
      setCursor([(Math.floor(width/2)+.5)/width,(Math.floor(height/2)+.5)/height]);setSize(value=>Math.min(value,width,height));setState(next);setOperations(next.operations);setObjects(await readObjects(next.objects,next.operations,width,height));setBlocked(next.incompatible);setPast([]);setFuture([]);setPolygon([]);setDraft(undefined);onDirty(false);
      setMessage(next.incompatible?'Source changed. Previous mask corrections require review. Reset for this photograph before editing.':'Original mask ready. Restore recovers original photograph pixels.');
    }catch(e){setMessage(String(e));}finally{setWaiting(false);onWorking(false);}
  }
  function commit(next:MaskOperation[]){setPast(h=>[...h.slice(-99),{operations,automatic:resetAutomatic}]);setOperations(next);setFuture([]);onDirty(true);}
  function append(op:MaskOperation){commit([...operations,op]);setDraft(undefined);}
  const [width,height]=state?.size??[1,1];
  useEffect(()=>{
    const target=canvas.current;if(!target||!base||!source)return;
    const ctx=target.getContext('2d')!;const alpha=new Uint8ClampedArray(resetAutomatic&&automatic?automatic:base);
    for(const op of [...operations,...(draft?[draft]:[])]) {
      let coverage:Float32Array;
      if(op.tool==='brush')coverage=brushCoverage(width,height,op);
      else if(op.tool==='object-box') {coverage=objects[JSON.stringify(op)];if(!coverage)continue;}
      else {
        const c=document.createElement('canvas');c.width=width;c.height=height;const p=c.getContext('2d')!;p.beginPath();op.points.forEach(([x,y],i)=>i?p.lineTo(x*width,y*height):p.moveTo(x*width,y*height));p.closePath();p.fillStyle='#fff';p.fill();const data=p.getImageData(0,0,width,height).data;coverage=Float32Array.from({length:width*height},(_,i)=>data[i*4+3]/255);
      }
      blendMask(alpha,coverage,op.action,op.opacity);
    }
    const output=new ImageData(new Uint8ClampedArray(source.data),width,height);
    for(let i=0;i<alpha.length;i++) {
      if(view==='cutout')output.data[i*4+3]=alpha[i];
      else if(view==='overlay') {
        const retained=alpha[i]/255;
        output.data[i*4]=Math.round(output.data[i*4]*.6+255*(1-retained)*.4);
        output.data[i*4+1]=Math.round(output.data[i*4+1]*.6+255*retained*.4);
        output.data[i*4+2]=Math.round(output.data[i*4+2]*.6);output.data[i*4+3]=255;
      }
    }
    ctx.putImageData(output,0,0);
  },[base,source,operations,draft,view,width,height,objects,blocked,resetAutomatic,automatic]);
  function point(e:PointerEvent):MaskPoint {const r=e.currentTarget.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];}
  function brush(points:MaskPoint[]):MaskOperation {return {tool:'brush',action:tool==='erase'?'erase':'restore',points,radius:size/2/Math.min(width,height),hardness,opacity};}
  function finishPolygon(){if(polygon.length<3)return;append({tool:'polygon',action:tool==='polygon-erase'?'erase':'restore',points:polygon,opacity});setPolygon([]);}
  async function apply(){
    if(!state||!base)return;setWaiting(true);onWorking(true);setMessage('Applying selections and generating a comparison candidate…');
    try {
      const document:MaskDocument={base:resetAutomatic?'automatic':'legacy-mask',version:1,card_id:cardId,source_sha256:state.source_sha256,size:state.size,operations};
      const response=await request('stage-mask',{cardId,revision,processing,document}) as {result:{path:string;objects:Record<string,string>}};
      setObjects(await readObjects(response.result.objects,operations,width,height));
      await onApplied(response.result.path,resetAutomatic);onDirty(false);setMessage('Mask staged. Compare the candidate and existing portrait before replacing.');
    }catch(e){setMessage(String(e));}finally{setWaiting(false);onWorking(false);}
  }
  return <section className="mask-editor" aria-label="Original photograph mask editor"><h3>Mask editing · original photograph</h3>
    {!state&&<button disabled={waiting} onClick={()=>void load()}>Load original mask</button>}
    {state&&<div inert={waiting}><p>{width} × {height} original pixels · {operations.length} corrections. Green retains pixels; red removes pixels. No hidden body parts are reconstructed.</p>
      {blocked?<button onClick={()=>{setBlocked(false);setResetAutomatic(true);commit([]);setMessage('Previous corrections discarded for this new photograph. Generate and review a new mask.');}}>Reset incompatible mask for new photograph</button>:<>
      <div className="mask-toolbar"><label>Mask tool<select value={tool} onChange={e=>{setTool(e.target.value);setPolygon([]);}}><option value="restore">Restore brush</option><option value="erase">Erase brush</option><option value="polygon-restore">Restore polygon / lasso</option><option value="polygon-erase">Erase polygon / lasso</option><option value="object-box">Segment object in box</option><option value="pan">Pan</option></select></label>
      <label>Brush size (original pixels)<input type="range" min="1" max={Math.max(1,Math.min(width,height))} value={size} onChange={e=>setSize(Number(e.target.value))}/><output>{size}</output></label>
      <label>Brush hardness<input type="range" min="0" max="1" step=".01" value={hardness} onChange={e=>setHardness(Number(e.target.value))}/><output>{hardness.toFixed(2)}</output></label>
      <label>Mask opacity<input type="range" min=".01" max="1" step=".01" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/><output>{opacity.toFixed(2)}</output></label>
      <label>Mask zoom<input type="range" min=".5" max="12" step=".1" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/><output>{zoom.toFixed(1)}×</output></label>
      <label>Mask view<select value={view} onChange={e=>setView(e.target.value)}><option value="original">Original photograph</option><option value="overlay">Mask overlay · green / red</option><option value="cutout">Transparent cutout</option></select></label></div>
      <div className="mask-actions"><button disabled={!past.length} onClick={()=>{setFuture(f=>[{operations,automatic:resetAutomatic},...f]);setOperations(past.at(-1)!.operations);setResetAutomatic(past.at(-1)!.automatic);setPast(p=>p.slice(0,-1));onDirty(true);}}>Undo mask</button><button disabled={!future.length} onClick={()=>{setPast(p=>[...p,{operations,automatic:resetAutomatic}]);setOperations(future[0].operations);setResetAutomatic(future[0].automatic);setFuture(f=>f.slice(1));onDirty(true);}}>Redo mask</button><button onClick={()=>{setResetAutomatic(true);commit([]);setPolygon([]);}}>Reset to original automatic mask</button><button disabled={polygon.length<3} onClick={finishPolygon}>Finish polygon</button><button onClick={()=>{setPolygon([]);setDraft(undefined);}}>Cancel selection</button></div>
      <p>Draw a tight box around any object, then apply to segment it. Refine edges with brushes or polygons. Click polygon vertices or drag a lasso and finish. Pan with the Pan tool or scrollbars. Keyboard: arrows move the brush, Space paints, Enter finishes a polygon, Escape cancels.</p>
      <div className="mask-viewport" ref={viewport}><div className="mask-surface" style={{width:`${zoom*100}%`,aspectRatio:`${width}/${height}`}}>
        <canvas ref={canvas} width={width} height={height} tabIndex={0} aria-label="Source mask canvas" role="img"
          onKeyDown={e=>{const delta=(e.shiftKey?10:1);if(e.key.startsWith('Arrow')){e.preventDefault();setCursor(([x,y])=>[Math.max(.5/width,Math.min(1-.5/width,x+(e.key==='ArrowLeft'?-delta:e.key==='ArrowRight'?delta:0)/width)),Math.max(.5/height,Math.min(1-.5/height,y+(e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0)/height))]);}else if(e.key===' '){e.preventDefault();if(tool.includes('polygon'))setPolygon(p=>[...p,cursor]);else if(tool==='restore'||tool==='erase')append(brush([cursor]));}else if(e.key==='Enter')finishPolygon();else if(e.key==='Escape'){setPolygon([]);setDraft(undefined);}}}
          onPointerDown={e=>{e.preventDefault();e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);setCursor(p);gesture.current={point:p,points:[p]};if(tool==='pan'){const v=viewport.current!;gesture.current.pan={x:e.clientX,y:e.clientY,left:v.scrollLeft,top:v.scrollTop};}else if(tool.includes('polygon'))setPolygon(current=>[...current,p]);else if(tool==='restore'||tool==='erase')setDraft(brush([p]));}}
          onPointerMove={e=>{const p=point(e);setCursor(p);const g=gesture.current;if(!g)return;if(g.pan){viewport.current!.scrollLeft=g.pan.left+g.pan.x-e.clientX;viewport.current!.scrollTop=g.pan.top+g.pan.y-e.clientY;return;}g.points.push(p);if(tool==='restore'||tool==='erase')setDraft(brush(g.points));else if(tool.includes('polygon')&&Math.hypot((p[0]-g.point[0])*width,(p[1]-g.point[1])*height)>3)setPolygon(current=>[...current,p]);else if(tool==='object-box')setDraft({tool:'object-box',action:'restore',points:[g.point,p],opacity});}}
          onPointerUp={e=>{const g=gesture.current;gesture.current=null;if(!g||g.pan)return;const p=point(e);if(tool==='restore'||tool==='erase')append(brush([...g.points,p]));else if(tool==='object-box'&&Math.abs(p[0]-g.point[0])*width>=3&&Math.abs(p[1]-g.point[1])*height>=3){append({tool:'object-box',action:'restore',points:[g.point,p],opacity});setMessage('Object selection pending. Apply mask to segment the selected box; brushes and polygons can refine it afterward.');}else setDraft(undefined);}}
          onPointerCancel={()=>{gesture.current=null;setDraft(undefined);}}/>
        <svg className="mask-guides" viewBox={`0 0 ${width} ${height}`}><polyline points={polygon.map(([x,y])=>`${x*width},${y*height}`).join(' ')}/>{[...operations,...(draft?[draft]:[])].filter(op=>op.tool==='object-box').map((op,i)=>{const [a,b]=op.points;return <rect key={i} x={Math.min(a[0],b[0])*width} y={Math.min(a[1],b[1])*height} width={Math.abs(a[0]-b[0])*width} height={Math.abs(a[1]-b[1])*height}/>;})}{(tool==='restore'||tool==='erase')&&<circle cx={cursor[0]*width} cy={cursor[1]*height} r={size/2}/>}</svg>
      </div></div>
      <button disabled={waiting} onClick={()=>void apply()}>Apply mask and preview candidate</button><button disabled={waiting} onClick={()=>void load()}>Discard mask edits</button>
      </>}
    </div>}
    <p role="status">{waiting?'Working locally… ':''}{message}</p>
  </section>;
}
