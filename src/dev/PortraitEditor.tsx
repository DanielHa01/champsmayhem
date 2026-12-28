import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { PlayerCard, PlayerDraftCard, PlayerListItem, PortraitPreviewContext } from '../components/Players.tsx';
import { framePortrait, type PortraitFraming, type PortraitPresentationOverride } from '../components/portrait-presentation.ts';
import type { GameData, PlayerCard as HistoricalCard } from '../engine/types.ts';
import { ISSUE_TYPES, REVIEW_STATUSES, type PortraitCollection, type PortraitReview, type ProcessingOverride } from './portrait-types.ts';
import './portrait-editor.css';
import { MaskEditor } from './MaskEditor.tsx';

type Collection = PortraitCollection & { token?: string };
type Variant = 'draft'|'standard'|'compact'|'list';
type Inspection = { sourceSha256?:string; faces: { box:number[]; eyes:number[][] }[]; crop:number[]; size:number[]; sourceSize:number[]; sourceChanged?:boolean; sourceFile?:string; sourceFormat?:string; mask?:boolean };
const emptyReview:PortraitReview={status:'unreviewed',issues:[],notes:''};
const resolved=(review?:PortraitReview)=>review&&['accepted','fixed'].includes(review.status);
const imageUrl=(card:string,kind:string,version='',source?:string)=>`/api/portrait-editor/image?card=${encodeURIComponent(card)}&kind=${kind}&v=${version}${source?`&source=${encodeURIComponent(source)}`:''}`;
function ActualCard({card,variant}:{card:HistoricalCard;variant:Variant}) {
  if(variant==='draft')return <PlayerDraftCard card={card} selected={false} onSelect={()=>{}} />;
  if(variant==='list')return <PlayerListItem card={card} />;
  return <PlayerCard card={card} slot={card.primary_role==='unknown'?'flex':card.primary_role} variant={variant==='compact'?'simulation':'review'} />;
}
export function PortraitEditor({data}:{data:GameData}) {
  const [collection,setCollection]=useState<Collection>();const [error,setError]=useState('');
  const [year,setYear]=useState(()=>{const query=new URLSearchParams(location.search);const year=Number(query.get('year')??query.get('card')?.match(/^champions-(\d{4}):/)?.[1]??2022);return data.years.includes(year)?year:2022;}),[team,setTeam]=useState(''),[handle,setHandle]=useState(''),[status,setStatus]=useState('all');
  const [onlyOverrides,setOnlyOverrides]=useState(false),[unresolved,setUnresolved]=useState(false),[selected,setSelected]=useState(new URLSearchParams(location.search).get('card')??'champions-2022:5448:1395');
  const search=new URLSearchParams(location.search),sheet=search.has('sheet');
  useEffect(()=>{fetch('/api/portrait-editor/collection').then(async response=>{if(!response.ok)throw Error('Start npm run portraits:edit to use this local tool.');setCollection(await response.json());}).catch(e=>setError(String(e)));},[]);
  if(!collection)return <main className="portrait-editor"><h1>Portrait correction</h1><p role="status">{error||'Loading local portrait collection…'}</p></main>;
  const cards=data.cards.filter(c=>c.year===year&&(!team||c.team_name===team)&&c.handle.toLowerCase().includes(handle.toLowerCase())&&(status==='all'||(collection.reviews[c.id]?.status??'unreviewed')===status)&&(!onlyOverrides||collection.presentation[c.id]||collection.processing[c.id])&&(!unresolved||!resolved(collection.reviews[c.id])));
  if(sheet) {
    const sheetYear=Number(search.get('year')??2022),variant=(search.get('variant')??'draft') as Variant;
    const entries=data.cards.filter(c=>c.year===sheetYear);
    const context=Object.fromEntries(entries.map(c=>[c.id,{framing:search.get('camera')==='legacy'&&collection.framing[c.id]?{...collection.framing[c.id],cameraVersion:undefined}:collection.framing[c.id],presentation:collection.presentation[c.id]??{}}]));
    return <main className="portrait-editor portrait-contact-sheets" data-ready="true"><h1>Champions {sheetYear} · actual {variant} cards</h1><PortraitPreviewContext value={context}>{[...new Set(entries.map(c=>c.team_name))].sort().map(t=><section key={t} data-team={t}><h2>{t} · {sheetYear} · {variant}</h2><div className={`portrait-sheet-cards variant-${variant}`}>{entries.filter(c=>c.team_name===t).map(c=><div key={c.id} data-sheet-card={c.id}><ActualCard card={c} variant={variant}/></div>)}</div></section>)}</PortraitPreviewContext></main>;
  }
  const card=cards.find(c=>c.id===selected)??cards[0];const index=cards.findIndex(c=>c.id===card?.id);
  const yearCards=data.cards.filter(c=>c.year===year);const reviewed=yearCards.filter(c=>collection.reviews[c.id]&&collection.reviews[c.id].status!=='unreviewed').length;
  return <main className="portrait-editor"><header><p className="eyebrow">LOCAL DEVELOPMENT · PORTRAIT REVIEW</p><h1>Portrait correction</h1><p>{year}: {reviewed}/{yearCards.length} reviewed · {yearCards.filter(c=>!resolved(collection.reviews[c.id])).length} unresolved. Edits apply only to the selected historical card.</p><a href="/">Back to game</a><a href={`?sheet=1&year=${year}`}>Actual card contact sheets</a></header>
    <nav className="editor-filters" aria-label="Portrait filters">
      <label>Champions year<select value={year} onChange={e=>{setYear(Number(e.target.value));setTeam('');}}>{data.years.map(y=><option key={y}>{y}</option>)}</select></label>
      <label>Historical team<select value={team} onChange={e=>setTeam(e.target.value)}><option value="">All teams</option>{[...new Set(yearCards.map(c=>c.team_name))].sort().map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Player handle<input value={handle} onChange={e=>setHandle(e.target.value)}/></label>
      <label>Quality status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{REVIEW_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>
      <label><input type="checkbox" checked={onlyOverrides} onChange={e=>setOnlyOverrides(e.target.checked)}/>Existing overrides</label><label><input type="checkbox" checked={unresolved} onChange={e=>setUnresolved(e.target.checked)}/>Requires attention</label>
    </nav>
    <div className="editor-navigation"><button disabled={index<=0} onClick={()=>setSelected(cards[index-1].id)}>Previous</button><label>Historical player<select value={card?.id??''} onChange={e=>setSelected(e.target.value)}>{cards.map(c=><option value={c.id} key={c.id}>{c.team_name} / {c.handle} — {collection.reviews[c.id]?.status??'unreviewed'}</option>)}</select></label><button disabled={index<0||index===cards.length-1} onClick={()=>setSelected(cards[index+1].id)}>Next</button><span>{index+1}/{cards.length}</span></div>
    {card?<Correction key={card.id} card={card} collection={collection} onCollection={setCollection}/>:<p>No portraits match these filters.</p>}
  </main>;
}
function Correction({card,collection,onCollection}:{card:HistoricalCard;collection:Collection;onCollection:(value:Collection)=>void}) {
  const [presentation,setPresentation]=useState<PortraitPresentationOverride>(collection.presentation[card.id]??{});
  const [review,setReview]=useState<PortraitReview>(collection.reviews[card.id]??emptyReview);
  const [processing,setProcessing]=useState(JSON.stringify(collection.processing[card.id]??{},null,2));
  const [variant,setVariant]=useState<Variant>('draft'),[guides,setGuides]=useState(true),[bounds,setBounds]=useState(true),[zoom,setZoom]=useState(1);
  const [inspection,setInspection]=useState<Inspection>(),[mask,setMask]=useState(false);
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[candidate,setCandidate]=useState<{framing:PortraitFraming;sha256:string;warnings:string[]}>();
  const [showCandidate,setShowCandidate]=useState(false),[cache,setCache]=useState('');
  const [sourceRevision,setSourceRevision]=useState(0);
  const [maskDirty,setMaskDirty]=useState(false),[maskRevision,setMaskRevision]=useState(0);
  const [history,setHistory]=useState<PortraitPresentationOverride[]>([]);
  const drag=useRef<{x:number;y:number;value:PortraitPresentationOverride}|null>(null);
  const rawDrag=useRef<{x:number;y:number}|null>(null);const [rawAction,setRawAction]=useState('inspect');
  const token=collection.token;
  const metadata=showCandidate&&candidate?candidate.framing:collection.framing[card.id];
  const processed=showCandidate&&candidate?imageUrl(card.id,'candidate',candidate.sha256):`/portraits/${card.year}/${card.team_id}/${card.player_id}.webp?v=${cache}`;
  const frame=framePortrait(metadata,presentation);
  const sourceAvailable=Boolean(collection.reports[card.id]?.original_file);
  let processingSettings:ProcessingOverride={};
  try {const parsed:unknown=JSON.parse(processing);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))processingSettings=parsed as ProcessingOverride;} catch { /* The editable JSON keeps invalid input visible. */ }
  const selectedSource=typeof processingSettings.source==='string'?processingSettings.source:undefined;
  async function request(action:string,body:unknown) {
    const response=await fetch(`/api/portrait-editor/${action}`,{method:'POST',headers:{'Content-Type':'application/json','X-Portrait-Token':token??''},body:JSON.stringify(body)});
    const result=await response.json();if(!response.ok)throw Error(result.error);return result;
  }
  useEffect(()=>{
    if(!sourceAvailable)return;
    let active=true;
    fetch('/api/portrait-editor/inspect',{method:'POST',headers:{'Content-Type':'application/json','X-Portrait-Token':token??''},body:JSON.stringify({cardId:card.id,processing:selectedSource?{source:selectedSource}:{}})}).then(async r=>{const response=await r.json();if(!r.ok)throw Error(response.error);if(active)setInspection(response.result);}).catch(e=>{if(active)setMessage(String(e));});
    return()=>{active=false;};
  },[card.id,token,sourceAvailable,sourceRevision,selectedSource]);
  function processingField(field:string,value:unknown) {
    try {const settings=JSON.parse(processing);if(value===undefined)delete settings[field];else settings[field]=value;if(field==='mask'){if(value&&inspection?.sourceSha256)settings.mask_source_sha256=inspection.sourceSha256;else delete settings.mask_source_sha256;}setProcessing(JSON.stringify(settings,null,2));setCandidate(undefined);setShowCandidate(false);}
    catch {setMessage('Correct the processing JSON before using these controls.');}
  }

  function edit(value:PortraitPresentationOverride){setHistory(h=>[...h.slice(-99),presentation]);setPresentation(value);}
  async function action(name:string) {
    setBusy(true);setMessage('');
    try{
      const body={cardId:card.id,revision:collection.revision,candidateSha256:candidate?.sha256,presentation,review,processing:JSON.parse(processing) as ProcessingOverride};
      if(name==='report'){const r=await request(name,{year:card.year});setMessage(`Written ${r.path}`);}
      else if(name==='save-alignment'||name==='save-processing'){const c=await request('save',{cardId:card.id,revision:collection.revision,...(name==='save-alignment'?{presentation}:{processing:JSON.parse(processing)})}) as Collection;onCollection({...c,token});setMessage(name==='save-alignment'?'Saved alignment only.':'Saved processing settings only.');}
      else if(name==='save') {const c=await request(name,body) as Collection;onCollection({...c,token});setMessage('Saved presentation, processing settings and review.');}
      else if(name==='undo') {const c=await request(name,body) as Collection;onCollection({...c,token});setPresentation(c.presentation[card.id]??{});setProcessing(JSON.stringify(c.processing[card.id]??{},null,2));setReview(c.reviews[card.id]??emptyReview);setMaskRevision(v=>v+1);setMaskDirty(false);setCandidate(undefined);setShowCandidate(false);setMessage('Undid last saved correction.');}
      else if(name==='preview'){const r=await request(name,body);setCandidate(r.result);setShowCandidate(true);setMessage('Candidate staged. Existing asset is unchanged. Compare before replacing.');}
      else {const r=await request(name,body);onCollection({...r.collection,token});setCache(String(Date.now()));setShowCandidate(false);setCandidate(undefined);setProcessing(JSON.stringify(r.collection.processing[card.id]??{},null,2));setReview(r.collection.reviews[card.id]??emptyReview);setMessage(name==='accept'?`Asset replaced. Backup: ${r.result.backup}. Recheck all card variants.`:'Previous processed asset restored.');}
    }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  const controls:[keyof PortraitPresentationOverride,string,number,number,number,number][]=[['scale','Uniform scale',.05,4,.005,1],['offsetX','Horizontal offset',-.5,.5,.005,0],['offsetY','Vertical offset',-.5,.5,.005,0],['fadeHeight','Fade height',0,.25,.005,.06],['fadeStrength','Fade strength',0,1,.05,1],['anchorX','Face anchor X',0,1,.005,frame.anchorX],['anchorY','Face anchor Y',0,1,.005,frame.anchorY]];
  return <section className="correction"><h2>{card.handle} · {card.team_name} · {card.year}</h2><p className="editor-card-id">{card.id}</p>
    <div className="editor-previews">
      <section><h3>Original photograph</h3><button disabled={busy||!sourceAvailable} onClick={()=>{setSourceRevision(v=>v+1);setInspection(undefined);setCandidate(undefined);setShowCandidate(false);setMask(false);setMessage('Source refreshed. Check photo-specific processing settings before generating a candidate.');}}>Refresh source</button>{inspection?.sourceChanged&&<p role="status">The source photo changed since the last export. Old mask preview is hidden. Check crop, face selection and manual-mask settings, then generate a new candidate.</p>}<p>{inspection?.sourceFile}{inspection?.sourceFormat?` · ${inspection.sourceFormat}`:''}</p><label>Zoom <input type="range" min="1" max="4" step=".1" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/>{zoom.toFixed(1)}×</label>
        <label>Source selection<select disabled={!sourceAvailable} value={rawAction} onChange={e=>setRawAction(e.target.value)}><option value="inspect">Inspect</option><option value="subject_point">Select detected subject</option><option value="crop">Draw source crop</option><option value="face_box">Draw face box (within saved crop)</option></select></label>
        <div className="raw-scroll"><div className="raw-canvas" style={{width:`${zoom*100}%`,aspectRatio:`${inspection?.sourceSize[0]??collection.reports[card.id]?.original_width??512}/${inspection?.sourceSize[1]??collection.reports[card.id]?.original_height??640}`}}
          onPointerDown={e=>{if(rawAction==='inspect')return;e.preventDefault();const r=e.currentTarget.getBoundingClientRect();rawDrag.current={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerUp={e=>{const start=rawDrag.current;rawDrag.current=null;if(!start)return;const r=e.currentTarget.getBoundingClientRect();const x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));try{const p=JSON.parse(processing);if(rawAction==='subject_point'){const crop=p.crop??[0,0,1,1];p.subject_point=[(x-crop[0])/(crop[2]-crop[0]),(y-crop[1])/(crop[3]-crop[1])];setProcessing(JSON.stringify(p,null,2));return;}let box=[Math.min(start.x,x),Math.min(start.y,y),Math.max(start.x,x),Math.max(start.y,y)];if(rawAction==='face_box'){const crop=p.crop??[0,0,1,1];box=box.map((v,i)=>(v-crop[i%2])/(crop[i%2+2]-crop[i%2]));}p[rawAction]=box;setProcessing(JSON.stringify(p,null,2));}catch{setMessage('Correct the processing JSON before drawing.');}}}>
          {sourceAvailable?<img draggable={false} src={imageUrl(card.id,'raw',String(sourceRevision),selectedSource)} alt={`${card.handle} complete original photograph`}/>:<p>No source photograph recorded. Supply this edition’s originals and run the pipeline audit before editing.</p>}
          {bounds&&inspection&&<svg viewBox="0 0 1 1" preserveAspectRatio="none" className="image-guides"><rect x={inspection.crop[0]} y={inspection.crop[1]} width={inspection.crop[2]-inspection.crop[0]} height={inspection.crop[3]-inspection.crop[1]} className="crop-box"/>{inspection.faces.map((f,i)=>{const [l,t,r,b]=inspection.crop;return <g key={i}><rect x={l+f.box[0]/inspection.size[0]*(r-l)} y={t+f.box[1]/inspection.size[1]*(b-t)} width={(f.box[2]-f.box[0])/inspection.size[0]*(r-l)} height={(f.box[3]-f.box[1])/inspection.size[1]*(b-t)} className="face-box"/>{f.eyes.map((p,j)=><circle key={j} cx={l+p[0]/inspection.size[0]*(r-l)} cy={t+p[1]/inspection.size[1]*(b-t)} r=".005"/>)}</g>;})}</svg>}

        </div></div><p>Complete source; zoom scrolls without changing the saved processing crop. Face boxes and eye points come from the local detector.</p>
      </section>
      <section><h3>Processed portrait</h3><label><input type="checkbox" checked={bounds} onChange={e=>setBounds(e.target.checked)}/>Show alpha bounds, face and eyes</label>{inspection?.mask&&<label><input type="checkbox" checked={mask} onChange={e=>setMask(e.target.checked)}/>Inspect intermediate mask</label>}
        <div className="processed-compare"><Processed source={mask?imageUrl(card.id,'mask'):processed} metadata={metadata} bounds={bounds&&!mask}/>{candidate&&<div><small>Existing version</small><Processed source={`/portraits/${card.year}/${card.team_id}/${card.player_id}.webp?v=${cache}`} metadata={collection.framing[card.id]} bounds={false}/></div>}</div>
        <p>{metadata?.width??'—'} × {metadata?.height??'—'} · {metadata?.method??'No asset metadata'} · alpha bottom {metadata?((metadata.subjectBounds.y+metadata.subjectBounds.height)*100).toFixed(1):'—'}%</p>
        <details><summary>Detection and transform diagnostics</summary><pre>{JSON.stringify({metadata,inspection,frame,report:collection.reports[card.id]},null,2)}</pre></details>
      </section>
      <section><h3>Actual application card</h3><label>Card variant<select value={variant} onChange={e=>setVariant(e.target.value as Variant)}>{['draft','standard','compact','list'].map(v=><option key={v}>{v}</option>)}</select></label>
        <label><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)}/>Show framing guides</label>
        <PortraitPreviewContext value={{[card.id]:{presentation,framing:metadata,source:processed}}}><div className={`actual-card-preview variant-${variant} ${guides?'show-guides':''}`} style={{'--guide-eyes':'.36','--guide-head':'.04'} as CSSProperties}
          onPointerDown={e=>{if(!(e.target as HTMLElement).closest('.player-portrait-stage'))return;const stage=e.currentTarget.querySelector('.player-portrait-stage')!;const rect=stage.getBoundingClientRect();drag.current={x:e.clientX/rect.width,y:e.clientY/rect.height,value:presentation};setHistory(h=>[...h,presentation]);e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();}}
          onPointerMove={e=>{if(!drag.current)return;const rect=e.currentTarget.querySelector('.player-portrait-stage')!.getBoundingClientRect();setPresentation({...drag.current.value,offsetX:Math.max(-.5,Math.min(.5,(drag.current.value.offsetX??0)+e.clientX/rect.width-drag.current.x)),offsetY:Math.max(-.5,Math.min(.5,(drag.current.value.offsetY??0)+e.clientY/rect.height-drag.current.y))});}}
          onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}>
          <ActualCard card={card} variant={variant}/>
        </div></PortraitPreviewContext><p>Drag inside the portrait stage. Guides: center, 36% eye line, 42% face height, 4% headroom and footer boundary.</p>
      </section>
    </div>
    <div className="editor-controls"><fieldset disabled={busy}><legend>Presentation · immediate preview</legend>{controls.map(([key,label,min,max,step,fallback])=><label key={key}>{label}<input type="range" min={min} max={max} step={step} value={key==='anchorX'?frame.anchorX:key==='anchorY'?frame.anchorY:Number(presentation[key]??fallback)} onChange={e=>edit(key==='anchorX'||key==='anchorY'?{...presentation,anchorSpace:'cutout',anchorX:frame.anchorX,anchorY:frame.anchorY,[key]:Number(e.target.value)}:{...presentation,[key]:Number(e.target.value)})}/><output>{Number(key==='anchorX'?frame.anchorX:key==='anchorY'?frame.anchorY:presentation[key]??fallback).toFixed(3)}</output></label>)}
      <label>Bottom fade<select value={presentation.fade??'auto'} onChange={e=>edit({...presentation,fade:e.target.value as 'auto'|'on'|'off'})}><option value="auto">Automatic · only short cutouts</option><option value="off">Off · clip at stage boundary</option><option value="on">On · individual exception</option></select></label>
      <button onClick={()=>void action('save-alignment')}>Save alignment</button><button onClick={()=>edit({})}>Reset to automatic framing</button><button onClick={()=>{edit(collection.presentation[card.id]??{});setReview(collection.reviews[card.id]??emptyReview);setProcessing(JSON.stringify(collection.processing[card.id]??{},null,2));setMaskRevision(v=>v+1);setMaskDirty(false);setCandidate(undefined);setShowCandidate(false);}}>Reset to saved</button><button disabled={!history.length} onClick={()=>{setPresentation(history.at(-1)!);setHistory(h=>h.slice(0,-1));}}>Undo adjustment</button>
    </fieldset>
    <fieldset disabled={busy||!sourceAvailable}><legend>Processing · staged asset repair</legend><label>Processing mode<select value={String(processingSettings.mode??(processingSettings.mask_corrections?'manual-mask':'automatic'))} onChange={e=>{const next:ProcessingOverride={...processingSettings,mode:e.target.value};if(e.target.value==='automatic'){delete next.mask_corrections;delete next.mask;delete next.mask_source_sha256;}setProcessing(JSON.stringify(next,null,2));setCandidate(undefined);setShowCandidate(false);setMaskDirty(false);}}><option value="automatic">Automatic (default)</option><option value="include-objects">Include Objects</option><option value="manual-mask">Manual Mask</option></select></label><p>Exports retain the complete cutout. Crop selects the face/framing reference; it never crops retained export pixels. Mask corrections use the original photograph. Face box and legacy exclusions remain crop-relative.</p><label>Segmentation model<select value={String(processingSettings.model??'automatic')} onChange={e=>processingField('model',e.target.value==='automatic'?undefined:e.target.value)}><option value="automatic">Automatic / preserve existing alpha</option><option value="birefnet-portrait">BiRefNet Portrait</option><option value="u2net_human_seg">U²-Net human</option><option value="birefnet-general-lite">BiRefNet general lite (if installed)</option></select></label>

      <label>Manual mask PNG<input value={String(processingSettings.mask??'')} placeholder="scripts/portraits/masks/card-id.png" onChange={e=>processingField('mask',e.target.value||undefined)}/></label>
      <label>Processing overrides (JSON)<textarea rows={13} value={processing} onChange={e=>{setProcessing(e.target.value);setCandidate(undefined);setShowCandidate(false);}} spellCheck={false}/></label>
      <button disabled={maskDirty} onClick={()=>void action('save-processing')}>Save processing settings</button><button disabled={maskDirty} onClick={()=>void action('preview')}>Generate candidate</button>{candidate&&<><label><input type="checkbox" checked={showCandidate} onChange={e=>setShowCandidate(e.target.checked)}/>Preview candidate in actual card</label><p>{candidate.warnings.join(' · ')}</p><button onClick={()=>void action('accept')}>Replace asset with candidate</button></>}<button onClick={()=>void action('undo-asset')}>Restore previous asset</button>
      <details><summary>Supported processing fields</summary><p>crop, subject_point, face_box, model (birefnet-portrait / u2net_human_seg / installed birefnet-general-lite), mask (scripts/portraits/masks/*.png), mask_source_sha256, mode, mask_corrections, exclude_polygons, scale, offset_x, offset_y, resegment, alpha_floor. disable_auto_crop is obsolete. No models download automatically.</p></details>
    </fieldset>
    <fieldset disabled={busy}><legend>Quality review</legend><label>Review status<select value={review.status} onChange={e=>setReview({...review,status:e.target.value as PortraitReview['status']})}>{REVIEW_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>{ISSUE_TYPES.map(issue=><label key={issue}><input type="checkbox" checked={review.issues.includes(issue)} onChange={e=>setReview({...review,issues:e.target.checked?[...review.issues,issue]:review.issues.filter(i=>i!==issue)})}/>{issue}</label>)}<label>Root cause / review notes<textarea rows={5} value={review.notes} onChange={e=>setReview({...review,notes:e.target.value})}/></label>
    </fieldset></div>
    {(processingSettings.mode==='include-objects'||processingSettings.mode==='manual-mask'||(!processingSettings.mode&&Boolean(processingSettings.mask_corrections)))&&<MaskEditor key={`${sourceRevision}:${maskRevision}:${selectedSource??''}`} cardId={card.id} processing={processingSettings} revision={collection.revision} rawUrl={imageUrl(card.id,'raw',String(sourceRevision),selectedSource)} request={request} onWorking={setBusy} onDirty={value=>{setMaskDirty(value);if(value){setCandidate(undefined);setShowCandidate(false);}}} onApplied={async(path,resetAutomatic)=>{
      const next:ProcessingOverride={...processingSettings,mask_corrections:path};if(resetAutomatic){delete next.mask;delete next.mask_source_sha256;}
      setProcessing(JSON.stringify(next,null,2));
      const response=await request('preview',{cardId:card.id,revision:collection.revision,processing:next});setCandidate(response.result);setShowCandidate(true);
    }}/>}
    {maskDirty&&<p role="status">Mask has unapplied changes. Apply the mask to preview and save it, or discard mask edits.</p>}
    <p>{JSON.stringify(presentation)!==JSON.stringify(collection.presentation[card.id]??{})||processing!==JSON.stringify(collection.processing[card.id]??{},null,2)||JSON.stringify(review)!==JSON.stringify(collection.reviews[card.id]??emptyReview)?'Unsaved changes — save before navigating to another player.':'Settings match the saved collection.'}</p>
    <footer className="editor-actions"><button disabled={busy||maskDirty} onClick={()=>void action('save')}>Save corrections</button><button disabled={busy} onClick={()=>void action('undo')}>Undo last save</button><button disabled={busy} onClick={()=>void action('report')}>Generate quality report</button><span role="status">{busy?'Working locally…':message}</span></footer>
  </section>;
}
function Processed({source,metadata,bounds}:{source:string;metadata?:PortraitFraming;bounds:boolean}) {
  const s=metadata?.subjectBounds,face=metadata?.faceBounds,eye=metadata?.eyeCenter;
  return <div className="processed-canvas" style={{aspectRatio:metadata?`${metadata.width}/${metadata.height}`:undefined,maxWidth:metadata?Math.min(320,400*metadata.width/metadata.height):undefined}}><img src={source} alt="Transparent processed portrait"/>{bounds&&s&&<svg viewBox="0 0 1 1" preserveAspectRatio="none" className="image-guides"><rect x={s.x} y={s.y} width={s.width} height={s.height}/>{face&&<rect className="face-box" x={face.x} y={face.y} width={face.width} height={face.height}/>}<rect className="crop-box" x="0.002" y="0.002" width=".996" height=".996"/>{eye&&<circle cx={eye.x} cy={eye.y} r=".009"/>}</svg>}</div>;
}
