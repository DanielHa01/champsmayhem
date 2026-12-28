import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createPortraitStore } from '../scripts/portrait-editor/store.ts';
const roots: string[] = [];
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'portrait-store-')); roots.push(root);
  const put = (path: string, data: unknown) => { mkdirSync(dirname(join(root,path)), { recursive:true }); writeFileSync(join(root,path), JSON.stringify(data)); };
  put('data/champions.json', { cards: [2021,2022,2023,2024,2025,2026].map(year=>({id:`champions-${year}:1:2`,year,team_id:'1',player_id:'2'})) });
  put('src/components/portrait-presentation.json', { 'champions-2021:1:2': { scale:.9 } });
  for(const year of [2021,2022,2023,2024,2025,2026]) put(year===2021?'portrait-reports/portraits.json':`portrait-reports/${year}/portraits.json`, [{card_id:`champions-${year}:1:2`,output_sha256:'before'}]);
  put('src/components/portrait-framing.json', {}); put('scripts/portraits/overrides.json', {});
  return { root, store:createPortraitStore(root) };
}
describe('local portrait store', () => {
  it('persists normalized settings and review by card ID, resets and undoes without touching 2021', () => {
    const {root,store} = setup(); const id='champions-2022:1:2';
    const original=readFileSync(join(root,'src/components/portrait-presentation.json'),'utf8');
    const before=store.collection();
    store.save({cardId:id,revision:before.revision,presentation:{scale:1.05,offsetX:.03,fadeHeight:.06},review:{status:'fixed',issues:[],notes:'Checked actual cards.'},processing:{}});
    expect(createPortraitStore(root).collection().presentation[id].scale).toBe(1.05);
    expect(store.collection().reviews[id].status).toBe('fixed');
    expect(() => store.save({cardId:id,revision:before.revision,presentation:{}})).toThrow(/changed/);
    store.undo(id,store.collection().revision);
    expect(JSON.parse(readFileSync(join(root,'src/components/portrait-presentation.json'),'utf8'))).toEqual(JSON.parse(original));
    expect(store.collection().reviews[id]).toBeUndefined();
  });
  it('preserves the exact JSON values of unrelated historical entries', () => {
    const {root,store}=setup();
    writeFileSync(join(root,'scripts/portraits/overrides.json'),'{"champions-2021:1:2":{"offset_y":0.0}}');
    store.save({cardId:'champions-2022:1:2',revision:store.collection().revision,presentation:{},processing:{offset_x:.02}});
    expect(readFileSync(join(root,'scripts/portraits/overrides.json'),'utf8')).toContain('"offset_y":0.0');
  });
  it('requires a new review if the processed asset changes after acceptance', () => {
    const {root,store}=setup();const id='champions-2022:1:2';
    store.save({cardId:id,revision:store.collection().revision,presentation:{},review:{status:'fixed',issues:[],notes:'Reviewed original asset.'}});
    writeFileSync(join(root,'portrait-reports/2022/portraits.json'),JSON.stringify([{card_id:id,output_sha256:'changed'}]));
    expect(store.collection().reviews[id].status).toBe('unreviewed');
  });
  it.each([2021,2022,2023,2024,2025,2026])('saves and undoes selected %i settings without changing other editions', year => {
    const {store}=setup(),id=`champions-${year}:1:2`,before=store.collection();
    store.save({cardId:id,revision:before.revision,presentation:{scale:1.05},processing:{offset_x:.03},review:{status:'fixed',issues:[],notes:'Synthetic review.'}});
    expect(store.collection().presentation[id].scale).toBe(1.05);
    expect(store.collection().reviews[id].status).toBe('fixed');
    for(const card of before.cards.filter(c=>c.id!==id))expect(store.collection().presentation[card.id]).toEqual(before.presentation[card.id]);
    store.undo(id,store.collection().revision);
    expect(store.collection()).toEqual(before);
  });
  it('allows rediscovering a replaced extension while keeping source references inside the edition', () => {
    const {root,store}=setup();
    const directory=join(root,'portrait-originals/2022/Team');mkdirSync(directory,{recursive:true});
    writeFileSync(join(directory,'Synthetic.png'),'synthetic path-validation fixture');
    store.save({cardId:'champions-2022:1:2',revision:store.collection().revision,presentation:{},processing:{source:'2022/Team/Synthetic.jpg'}});
    expect(store.collection().processing['champions-2022:1:2'].source).toBe('2022/Team/Synthetic.jpg');
    expect(()=>store.save({cardId:'champions-2022:1:2',revision:store.collection().revision,processing:{source:'../data/champions.json'}})).toThrow();
  });
  it('keeps original crop-relative processing adjustments separate from alignment', () => {
    const {store}=setup(),id='champions-2022:1:2';
    store.save({cardId:id,revision:store.collection().revision,presentation:{scale:.2,offsetY:.04}});
    const presentation=store.collection().presentation[id];
    const processing={crop:[.1,.05,.95,1],face_box:[.3,.1,.7,.4],scale:.98,offset_x:.02};
    store.save({cardId:id,revision:store.collection().revision,processing});
    expect(store.collection().presentation[id]).toEqual(presentation);
    expect(store.collection().processing[id]).toEqual(processing);
    expect(()=>store.save({cardId:id,revision:store.collection().revision,processing:{mode:'invalid'}})).toThrow();
    expect(()=>store.save({cardId:id,revision:store.collection().revision,processing:{crop:[0,0,2,1]}})).toThrow();
  });
  it('rejects unknown IDs, invalid controls and filesystem paths', () => {
    const {store}=setup();
    const save=(cardId:string,presentation:unknown={},processing:unknown={})=>store.save({cardId,revision:store.collection().revision,presentation,processing});
    expect(()=>save('champions-2022:1:../../secret')).toThrow();
    expect(()=>save('champions-2022:1:2',{scale:99})).toThrow();
    expect(()=>save('champions-2022:1:2',{}, {mask:'../../secret'})).toThrow();
    expect(()=>save('champions-2022:1:2',{}, {crop:[.9,0,.1,1]})).toThrow();
    expect(()=>save('champions-2022:1:2',{}, {model:'arbitrary-command'})).toThrow();
  });
});
