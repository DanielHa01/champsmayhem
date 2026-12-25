import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { ISSUE_TYPES, REVIEW_STATUSES, type PortraitCollection, type PortraitReview, type ProcessingOverride } from '../../src/dev/portrait-types.ts';
import type { PortraitPresentationOverride } from '../../src/components/portrait-presentation.ts';
import type { PlayerCard } from '../../src/engine/types.ts';

export const paths = { presentation:'src/components/portrait-presentation.json', processing:'scripts/portraits/overrides.json', reviews:'portrait-reports/quality-review.json', framing:'src/components/portrait-framing.json' };
export function readJson<T>(path: string, fallback: T): T { return existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) as T : fallback; }
export function atomicJson(path: string, data: unknown) { mkdirSync(dirname(path),{recursive:true}); writeFileSync(`${path}.tmp`,`${JSON.stringify(data,null,2)}\n`); renameSync(`${path}.tmp`,path); }
/** Replace one root-map entry, preserving the raw JSON of every other card.
 * JSON.parse/stringify alone would rewrite legacy decimals such as 0.0. */
function writeCardEntry(path:string,id:string,value:unknown) {
  const source=existsSync(path)?readFileSync(path,'utf8'):'{}';
  object(JSON.parse(source));
  const entries=new Map<string,string>();
  let index=source.indexOf('{')+1;
  const whitespace=()=>{while(/\s/.test(source[index]??'')&&index<source.length)index++;};
  const stringEnd=(start:number)=>{let i=start+1;while(i<source.length){if(source[i]==='\\'){i+=2;continue;}if(source[i]==='"')return i+1;i++;}throw Error('Unterminated JSON string');};
  while(index<source.length) {
    whitespace();if(source[index]==='}')break;
    const endKey=stringEnd(index),key=JSON.parse(source.slice(index,endKey)) as string;
    index=endKey;whitespace();if(source[index++]!==':')throw Error('Invalid JSON member');whitespace();
    const start=index;let depth=0;
    while(index<source.length) {
      const char=source[index];
      if(char==='"'){index=stringEnd(index);continue;}
      if((char===','||char==='}')&&depth===0)break;
      if(char==='{'||char==='[')depth++;
      if(char==='}'||char===']')depth--;
      index++;
    }
    entries.set(key,source.slice(start,index).trimEnd());
    if(source[index]===',')index++;else break;
  }
  if(value===null||typeof value==='object'&&Object.keys(value as object).length===0)entries.delete(id);
  else entries.set(id,JSON.stringify(value,null,2).replaceAll('\n','\n  '));
  const result=entries.size?`{\n${[...entries].map(([key,raw])=>`  ${JSON.stringify(key)}: ${raw}`).join(',\n')}\n}\n`:'{}\n';
  mkdirSync(dirname(path),{recursive:true});writeFileSync(`${path}.tmp`,result);renameSync(`${path}.tmp`,path);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected an object');
  return value as Record<string, unknown>;
}
function number(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw Error(`Expected number between ${min} and ${max}`);
  return value;
}
export function validatePresentation(value: unknown): PortraitPresentationOverride {
  const data=object(value);
  const ranges: Record<string, [number,number]>={scale:[.05,4],offsetX:[-.5,.5],offsetY:[-.5,.5],fadeHeight:[0,.25],fadeStrength:[0,1],anchorX:[0,1],anchorY:[0,1]};
  for (const [key,v] of Object.entries(data)) {
    if(key==='anchorSpace'){if(v!=='cutout')throw Error('Invalid anchor space');}
    else if (key==='fade') { if (!['auto','off','on'].includes(String(v))) throw Error('Invalid fade mode'); }
    else if (ranges[key]) number(v,...ranges[key]);
    else throw Error(`Unknown presentation field ${key}`);
  }
  return data as PortraitPresentationOverride;
}
export function validateProcessing(value: unknown, root: string, year: number): ProcessingOverride {
  const data=object(value);
  for (const [key,v] of Object.entries(data)) {
    if (['crop','face_box'].includes(key)) {
      if (!Array.isArray(v)||v.length!==4) throw Error('Expected normalized rectangle');
      v.forEach(n=>number(n,0,1)); if (v[0]>=v[2] || v[1]>=v[3]) throw Error('Rectangle must have positive area');
    } else if(key==='subject_point') {
      if(!Array.isArray(v)||v.length!==2) throw Error('Expected subject point'); v.forEach(n=>number(n,0,1));
    } else if(key==='exclude_polygons') {
      if(!Array.isArray(v)||v.length>50) throw Error('Expected exclusion polygons');
      for(const p of v) { if(!Array.isArray(p)||p.length<3||p.length>200)throw Error('Invalid polygon'); for(const xy of p){if(!Array.isArray(xy)||xy.length!==2)throw Error('Invalid point');xy.forEach(n=>number(n,0,1));} }
    } else if(key==='mode') {if(!['automatic','include-objects','manual-mask'].includes(String(v)))throw Error('Invalid processing mode');}
    else if(key==='mask_source_sha256'){if(typeof v!=='string'||! /^[a-f0-9]{64}$/.test(v))throw Error('Invalid mask source hash');}
    else if(key==='mask_corrections') {if(typeof v!=='string'||!v.endsWith('.json'))throw Error('Invalid correction path');safeFile(root,v,'scripts/portraits/masks/corrections');}
    else if(key==='model') { if(!['birefnet-portrait','u2net_human_seg','birefnet-general-lite'].includes(String(v))) throw Error('Unsupported segmentation model'); }
    else if(['resegment','skip_background_removal','needs_attention','disable_auto_crop'].includes(key)) {if(typeof v!=='boolean')throw Error('Expected boolean');}
    else if(['scale','offset_x','offset_y','alpha_floor'].includes(key)) number(v,key==='scale'?.1:key==='alpha_floor'?0:-1,key==='scale'?3:key==='alpha_floor'?.97:1);
    else if(key==='mask'||key==='source') {
      if(typeof v!=='string')throw Error('Invalid path');
      const base=key==='mask'?'scripts/portraits/masks':`portrait-originals/${year}`;
      if(key==='mask'||existsSync(resolve(root,'portrait-originals',v)))safeFile(root,key==='mask'?v:join('portrait-originals',v),base);
      else {
        // A replaced extension can leave an old source reference. Permit the
        // in-year reference; the Python resolver requires a unique real image.
        const target=resolve(root,'portrait-originals',v),allowed=resolve(root,base);
        const rel=relative(allowed,target);
        const parent=realpathSync(dirname(target)),actualBase=realpathSync(allowed),parentRel=relative(actualBase,parent);
        if(!rel||rel.startsWith('..')||isAbsolute(rel)||parentRel.startsWith('..')||isAbsolute(parentRel))throw Error('Source outside selected edition');
      }
      if(key==='mask'&&!v.endsWith('.png'))throw Error('Manual mask must be PNG');
    } else if(key==='warnings') {if(!Array.isArray(v)||!v.every(s=>typeof s==='string'&&s.length<500))throw Error('Invalid warnings');}
    else if(key==='notes'||key==='framing') {if(typeof v!=='string'||v.length>4000)throw Error('Invalid text');}
    else throw Error(`Unknown processing field ${key}`);
  }
  return data;
}
export function safeFile(root:string,path:string,base:string) {
  const target=resolve(root,path),allowed=resolve(root,base);
  const within=(p:string,b:string)=>{const r=relative(b,p);return r!==''&&!r.startsWith('..')&&!isAbsolute(r);};
  if(!within(target,allowed)||!existsSync(target)||!within(realpathSync(target),realpathSync(allowed)))throw Error('File outside permitted collection or missing');
  return target;
}
export function createPortraitStore(root:string) {
  function collection():PortraitCollection {
    const cards=readJson<{cards:PlayerCard[]}>(join(root,'data/champions.json'),{cards:[]}).cards;
    const reports:PortraitCollection['reports']={};
    for(const year of new Set(cards.map(c=>c.year))) {
      const rows=readJson<PortraitCollection['reports'][string][]>(join(root,year===2021?'portrait-reports/portraits.json':`portrait-reports/${year}/portraits.json`),[]);
      for(const row of rows)if(row.card_id.startsWith(`champions-${year}:`))reports[row.card_id]=row;
    }
    const shared=readJson<PortraitCollection['reports'][string][]>(join(root,'portrait-reports/portraits.json'),[]);
    for(const row of shared)if(row.output_sha256&&row.output_sha256!==reports[row.card_id]?.output_sha256&&row.original_file)reports[row.card_id]=row;
    const reviews=readJson<PortraitCollection['reviews']>(join(root,paths.reviews),{});
    for(const [id,review] of Object.entries(reviews)) {
      if(review.assetSha256&&review.assetSha256!==reports[id]?.output_sha256)reviews[id]={...review,status:'unreviewed',notes:`${review.notes} Asset changed since this review; inspect all variants again.`};
    }
    const body={cards,reports,presentation:readJson<PortraitCollection['presentation']>(join(root,paths.presentation),{}),processing:readJson<PortraitCollection['processing']>(join(root,paths.processing),{}),reviews,framing:readJson<PortraitCollection['framing']>(join(root,paths.framing),{})};
    return {...body,revision:createHash('sha256').update(JSON.stringify(body)).digest('hex')};
  }
  function card(id:unknown) {
    const selected=collection().cards.find(c=>c.id===id);
    if(!selected)throw Error('Unknown historical card ID');
    return selected;
  }
  function save(payload:unknown,recordUndo=true) {
    const p=object(payload),c=card(p.cardId),state=collection();
    if(p.revision!==state.revision)throw Error('Collection changed; reload before saving');
    const presentation=validatePresentation(p.presentation??state.presentation[c.id]??{});
    const processing=validateProcessing(p.processing??state.processing[c.id]??{},root,c.year);
    let review=state.reviews[c.id];
    if(p.review!==undefined) {
      const r=object(p.review);
      if(!REVIEW_STATUSES.includes(r.status as PortraitReview['status'])||!Array.isArray(r.issues)||!r.issues.every(i=>ISSUE_TYPES.includes(i))||typeof r.notes!=='string'||r.notes.length>8000)throw Error('Invalid quality review');
      if(['needs presentation correction','needs reprocessing','needs replacement source'].includes(String(r.status))&&(!r.issues.length||!r.notes.trim()))throw Error('Unresolved review requires a specific issue and explanation');
      if(['accepted','fixed'].includes(String(r.status))&&!state.reports[c.id]?.output_sha256)throw Error('No processed portrait is available to accept');
      review={status:r.status as PortraitReview['status'],issues:r.issues,notes:r.notes,reviewedAt:new Date().toISOString(),assetSha256:state.reports[c.id]?.output_sha256};
    }
    if(recordUndo) atomicJson(join(root,`portrait-reports/correction-history/${c.id.replaceAll(':','-')}.json`),{presentation:state.presentation[c.id]??null,processing:state.processing[c.id]??null,review:state.reviews[c.id]??null});
    writeCardEntry(join(root,paths.presentation),c.id,presentation);
    writeCardEntry(join(root,paths.processing),c.id,processing);
    if(review)writeCardEntry(join(root,paths.reviews),c.id,review);
    return collection();
  }
  function undo(id:string,revision:string) {
    card(id);const state=collection();if(revision!==state.revision)throw Error('Collection changed; reload before undo');
    const history=readJson<Record<string,unknown>|null>(join(root,`portrait-reports/correction-history/${id.replaceAll(':','-')}.json`),null);
    if(!history)throw Error('No saved correction to undo');
    const previous={presentation:state.presentation[id]??null,processing:state.processing[id]??null,review:state.reviews[id]??null};
    for(const key of ['presentation','processing','reviews'] as const)writeCardEntry(join(root,paths[key]),id,history[key==='reviews'?'review':key]);
    atomicJson(join(root,`portrait-reports/correction-history/${id.replaceAll(':','-')}.json`),previous);
    return collection();
  }
  return {collection,card,save,undo};
}
