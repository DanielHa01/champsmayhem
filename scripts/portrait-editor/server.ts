import type { Plugin } from 'vite';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { atomicJson, createPortraitStore, readJson, safeFile, validateProcessing } from './store.ts';
import type { PortraitCollection } from '../../src/dev/portrait-types.ts';

export function qualityReport(state:PortraitCollection,year=2022) {
  const cards=state.cards.filter(c=>c.year===year);
  const lines=[`# Champions ${year} portrait quality review`,'',`Reviewed: ${cards.filter(c=>state.reviews[c.id] && state.reviews[c.id].status!=='unreviewed').length}/${cards.length}. Statuses describe visual review, not model confidence.`, '', '| Player / card ID | Status | Issues and root cause |','| --- | --- | --- |'];
  for(const c of cards){const r=state.reviews[c.id];lines.push(`| ${c.team_name} · ${c.handle} (${c.id}) | ${r?.status??'unreviewed'} | ${[...(r?.issues??[]),r?.notes??'Not yet visually reviewed'].join('; ').replaceAll('|','/').replaceAll('\n',' ')} |`);}
  lines.push('','## Unresolved photographs','');
  for(const c of cards){const r=state.reviews[c.id];if(!r||!['accepted','fixed'].includes(r.status))lines.push(`- **${c.handle} — ${c.team_name}** (${c.id}): ${r?.status??'unreviewed'} — ${r?.notes??'Review pending'}`);}
  return lines.join('\n')+'\n';
}
export function portraitEditorPlugin():Plugin {
  return {name:'local-portrait-editor',apply:'serve',configureServer(server){
    const root=server.config.root, store=createPortraitStore(root),token=randomBytes(32).toString('hex');
    const busy=new Set<string>();
    let replacingAsset=false;
    const python=(action:string,id:string,body?:unknown)=>new Promise<unknown>((resolve,reject)=>{
      const executable=process.env.PORTRAIT_PYTHON??join(root,'.venv/bin/python');
      const child=spawn(executable,[join(root,'scripts/portraits/editor_asset.py'),action,id],{cwd:root,stdio:['pipe','pipe','pipe']});
      let out='',err='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);child.on('error',reject);
      child.on('close',code=>{if(code!==0)reject(Error(err.slice(-6000)||out.slice(-6000)||'Portrait processing failed'));else{try{resolve(JSON.parse(out.trim().split('\n').at(-1)!));}catch{reject(Error('Invalid processor response'));}}});
      child.stdin.end(body===undefined?'':JSON.stringify(body));
    });
    server.middlewares.use('/api/portrait-editor',async(req,res)=>{
      res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
      const url=new URL(req.url??'/','http://127.0.0.1');
      const send=(value:unknown,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
      try {
        // Explicit mode, loopback host and same-origin token prevent cross-site writes.
        const host=req.headers.host??'';
        if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))throw Error('Editor requires loopback host');
        if(req.headers.origin&&req.headers.origin!==`http://${host}`)throw Error('Cross-origin request rejected');
        if(req.method==='GET'&&url.pathname==='/collection'){send({...store.collection(),token});return;}
        if(req.method==='GET'&&url.pathname==='/image'){
          const card=store.card(url.searchParams.get('card')),kind=url.searchParams.get('kind');
          const stage=`.cache/portrait-editor/${card.id.replaceAll(':','-')}`;
          let path:string;
          let detectedFormat:string|undefined;
          if(kind==='raw') {
            const requested=url.searchParams.get('source');
            const settings=validateProcessing(requested?{source:requested}:{},root,card.year);
            const resolved=await python('resolve',card.id,settings) as {path:string;format:string};
            path=safeFile(root,resolved.path,`portrait-originals/${card.year}`);
            detectedFormat=resolved.format.toLowerCase();
          }
          else if(kind==='automatic-mask'||kind==='editing-mask'||kind==='editing-base')path=safeFile(root,`${stage}/${kind}.png`,stage);
          else if(kind==='mask')path=safeFile(root,`${stage}/mask.png`,stage);
          else if(kind==='candidate')path=safeFile(root,`${stage}/output/${card.year}/${card.team_id}/${card.player_id}.webp`,stage);
          else if(kind==='previous'){
            const last=readJson<{path:string}|null>(join(root,stage,'last-backup.json'),null);if(!last)throw Error('No previous asset');
            path=safeFile(root,join(last.path,'previous.webp'),`portrait-reports/correction-backups/${card.id.replaceAll(':','-')}`);
          }else throw Error('Unknown image kind');
          const extension=detectedFormat??path.split('.').at(-1)?.toLowerCase();res.setHeader('Content-Type',`image/${extension==='jpg'?'jpeg':extension}`);res.end(readFileSync(path));return;
        }
        if(req.method!=='POST'||req.headers['x-portrait-token']!==token||!req.headers['content-type']?.startsWith('application/json')){send({error:'Invalid local editor request'},403);return;}
        let raw='';for await(const part of req){raw+=part;if(raw.length>8000000)throw Error('Request too large');}
        const body=JSON.parse(raw) as Record<string,unknown>;
        if(replacingAsset)throw Error('Asset replacement is in progress; retry when it finishes');
        if (url.pathname === '/save' || url.pathname === '/undo') {
          const card = store.card(body.cardId);
          if (body.revision !== store.collection().revision) throw Error('Collection changed; reload first');
          // Camera-only edits reuse existing pixels. Repair missing or stale
          // derivatives before publishing the corresponding metadata change.
          replacingAsset = true;
          try {
            await python('variants', card.id);
            send(url.pathname === '/save' ? store.save(body) : store.undo(card.id, String(body.revision)));
          } finally {
            replacingAsset = false;
          }
          return;
        }
        if(url.pathname==='/report'){
          const state=store.collection(),year=Number(body.year??2022);if(!state.cards.some(c=>c.year===year))throw Error('Unknown edition');const path=`portrait-reports/quality-report-${year}.md`;writeFileSync(join(root,path),qualityReport(state,year));send({path});return;
        }
        const c=store.card(body.cardId);
        if(!['/inspect','/preview','/accept','/undo-asset','/mask-state','/stage-mask'].includes(url.pathname))throw Error('Unknown editor action');
        // Inspection writes only its own diagnostic files; it can overlap a
        // candidate render after reload without locking the processing action.
        const processingAction=url.pathname!=='/inspect';
        if(processingAction&&busy.has(c.id))throw Error('Portrait processing is already running');
        if(url.pathname!=='/inspect'&&body.revision!==store.collection().revision)throw Error('Collection changed; reload first');
        const processing=['/preview','/inspect','/mask-state','/stage-mask'].includes(url.pathname)?validateProcessing(body.processing??{},root,c.year):undefined;
        if(processingAction)busy.add(c.id);
        const replacement=url.pathname==='/accept'||url.pathname==='/undo-asset';
        if(replacement)replacingAsset=true;
        try{
          const action=url.pathname==='/undo-asset'?'undo':url.pathname.slice(1);
          if(action==='accept'&&body.candidateSha256){const candidate=readJson<{report:{output_sha256:string}}|null>(join(root,`.cache/portrait-editor/${c.id.replaceAll(':','-')}/candidate.json`),null);if(candidate?.report.output_sha256!==body.candidateSha256)throw Error('Candidate changed; regenerate comparison before replacement');}
          const result=await python(action,c.id,action==='stage-mask'?{processing,document:body.document}:processing);
          // Reprocessing never promotes a review to fixed automatically.
          if(action==='accept'||action==='undo') {
            const state=store.collection();const review=state.reviews[c.id];
            if(review)atomicJson(join(root,'portrait-reports/quality-review.json'),{...state.reviews,[c.id]:{...review,status:'unreviewed',notes:`Asset changed. Recheck all variants. ${review.notes}`}});
          }
          send({result,collection:store.collection()});
        }finally{if(processingAction)busy.delete(c.id);if(replacement)replacingAsset=false;}
      }catch(error){send({error:error instanceof Error?error.message:'Editor request failed'},400);}
    });
    // Do not let the dev server serve internal originals/reports outside this allowlist.
    if(!existsSync(join(root,'src/components/portrait-presentation.json')))atomicJson(join(root,'src/components/portrait-presentation.json'),{});
  }};
}
