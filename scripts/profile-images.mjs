/* global URL, process, location, localStorage, Image, window, performance, document, setTimeout, console */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { createRun, reduceRun } from '../src/engine/state.ts';
import { getLegalSlots } from '../src/engine/draft.ts';
import { SAVE_KEY } from '../src/engine/save.ts';

const data = loadDataset(JSON.parse(readFileSync('data/champions.json')));
const draft = createRun(10, data);
let review = draft;
for (let pick = 0; pick < 5; pick++) {
  const card = review.offers.flatMap(id => data.teamById.get(id).player_card_ids)
    .map(id => data.cardById.get(id)).find(c => getLegalSlots(c, review.roster, data).length);
  review = reduceRun(review, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, review.roster, data)[0], pick }, data);
}
const browser = await chromium.launch();
const url = new URL(process.argv[2]).href;
const completeRun = process.argv.includes('--full');
const failures = [];
// Network 0 is unshaped. 1 and 2 use fixed CDP throughput and latency.
// Seeded saves exist only in the temporary context and are discarded on exit.
async function measure(mobile, network) {
  const page = await browser.newPage({viewport: mobile ? {width:390,height:844} : {width:1440,height:1000}, deviceScaleFactor:mobile ? 3 : 1, isMobile:mobile});
  page.setDefaultTimeout(25000);
  try {
    page.on('pageerror', error => console.error(error.message));
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    if (network) await session.send('Network.emulateNetworkConditions', {
      offline:false, latency:network===1 ? 60 : 150, downloadThroughput:network===1 ? 1125000 : 200000, uploadThroughput:125000,
    });
    await page.addInitScript(({key,draft,review})=>{
      if (location.protocol === 'about:') return;
      localStorage.setItem(key, JSON.stringify(location.search ? review : draft));
      localStorage.setItem('cm:settings',JSON.stringify({version:2,tutorialDone:true,speed:'normal'}));
      const decode = Image.prototype.decode;
      window.samples=[];
      const originalTimeout = window.setTimeout;
      window.setTimeout = function(callback, delay, ...args) {
        if (delay === 1500 && document.querySelector('.rolling-teams, .match-body')) {
          const start = performance.now();
          const id = originalTimeout.call(this, callback, delay, ...args);
          window.gate = {start,id};
          return id;
        }
        return originalTimeout.call(this, callback, delay, ...args);
      };
      const nativeClear=window.clearTimeout;
      window.clearTimeout=function(id) {
        if (window.gate && window.gate.id===id) window.gate=Math.round(performance.now()-window.gate.start);
        return nativeClear.call(this,id);
      };
      Image.prototype.decode = function(){
        const t=performance.now();
        return decode.call(this).then(()=>window.samples.push(performance.now()-t));
      };
    },{key:SAVE_KEY,draft,review});
    for (const warm of [false,true]) {
      await page.goto(url, { waitUntil:'domcontentloaded' });
      const report=async (screen,selector)=>{
        await page.locator(selector).first().waitFor({state:screen==='auto'||screen==='manual'?'visible':'attached'});
        const result=await page.evaluate(async selector=>{
          const shown=performance.now();
          const images=[...document.querySelectorAll(selector)];
          const ready=()=>images.every(i=>i.complete && i.naturalWidth && i.src && !i.src.includes('placeholder'));
          const initial=ready();
          const gate=typeof window.gate==='number'?window.gate:null;
          window.gate=0;
          while(!ready() && images.every(i=>i.isConnected) && performance.now()-shown<18000) await new Promise(r=>setTimeout(r,20));
          const t=performance.now();
          const entries=performance.getEntriesByType('resource').filter(e=>e.startTime>=window.start && /\.webp/.test(e.name));
          const samples=window.samples.splice(0);
          const unique=new Set(entries.map(item=>item.name)).size;
          const bytes=entries.reduce((sum, item)=>sum+item.transferSize,0);
          const body=entries.reduce((sum, item)=>sum+item.encodedBodySize,0);
          return {gate,visible:Math.round(shown-window.start),ready:ready()?Math.round(t-window.start):null,initial,requests:entries.length,unique,bytes,body,cached:entries.filter(e=>!e.transferSize).length,max:Math.max(0,...entries.filter(e=>e.name.includes('portraits')).map(e=>e.encodedBodySize)),decode:samples.length?Math.round(samples.reduce((a,b)=>a+b)/samples.length):null};
        },selector);
        console.log(JSON.stringify({mobile,network,warm,screen,...result}));
      };
      const click=async name=>{
        const button=page.getByRole('button',{name,exact:true});
        await button.waitFor();
        await button.evaluate(el=>{window.start=performance.now();el.click()});
      };
      if(await page.getByRole('button',{name:'Resume',exact:true}).count()) await click('Resume');
      else await page.evaluate(()=>window.start=0);
      await report('draft','.revealed-teams img');
      if (process.argv.includes('--reroll')) {
        await page.getByRole('button', {name:/Reroll/}).evaluate(el=>{window.start=performance.now();el.click()});
        await report('reroll','.revealed-teams img');
      }
      await page.locator('.revealed-teams [role="button"]').first().evaluate(el=>{window.start=performance.now();el.click()});
      await report('picker','.picker-player img');
      await page.locator('.picker-player').first().evaluate(el=>{window.start=performance.now();el.click()});
      await page.locator('.pick-confirmation button').evaluate(el=>{window.start=performance.now();el.click()});
      await report('locked','.roster-strip .locked img');
      await page.goto('about:blank');
      await page.goto(url+'?review', { waitUntil:'domcontentloaded' });
      await page.waitForSelector('.review-screen',{timeout:5000});
      await page.evaluate(()=>window.start=0);
      await report('review','.review-screen .roster-table img');
      const auto=process.argv.includes('--auto') || mobile!==warm;
      await click(auto?'Auto play':'Start Champions');
      await report(auto?'auto':'manual','.opponent-roster img');
      if(!auto) await click('Play');
      await report('map','.match-body .map-artwork img');
      if (auto && process.argv.includes('--repeat')) {
        await page.getByRole('button', {name:'Instant speed'}).click();
        await page.waitForSelector('.results-screen',{timeout:60000});
        await report('results','.result-roster img');
      }
      if (auto && completeRun && !process.argv.includes('--repeat')) {
        await page.waitForSelector('.results-screen, .result-screen', {timeout:180000});
        await report('results','.result-roster img');
      }

    }
  } catch (error) {
    console.error(page.url(), (await page.locator('body').innerText()).slice(0,120));
    throw error;
  } finally {await page.close()}
}
try {
  const conditions = process.argv.includes('--throttled') ? [1, 2] : process.argv.includes('--normal') ? [0] : [0, 1, 2];
  for (const network of conditions) {
    for (const mobile of [false,true]) {
      try {
        await measure(mobile, network);
      } catch (error) {
        failures.push({mobile, network, message: error.message.slice(0,200)});
      }
    }
  }
  if (failures.length) {
    console.error(failures);
    process.exitCode = 1;
  }
} finally {await browser.close()}
