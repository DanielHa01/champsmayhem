/** Actual React cards captured with the opt-in local editor server running. */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const output=process.argv[2]??'portrait-reports/correction-audit/after';
const year=Number(process.argv[3]??2022);
const camera=process.argv[4]==='legacy'?'&camera=legacy':'';
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
try {
  const page=await browser.newPage({viewport:{width:1800,height:1100},deviceScaleFactor:1});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const evidence:{team:string;variant:string;screenshot:string;cards:number}[]=[];
  for(const variant of ['draft','standard','compact','list']) {
    const directory=join(output,variant);mkdirSync(directory,{recursive:true});
    await page.goto(`http://127.0.0.1:4174/__portrait-editor?sheet=1&year=${year}&variant=${variant}${camera}`);
    await page.locator('[data-ready=true]').waitFor();
    await page.locator('img').evaluateAll(async nodes=>{for(const node of nodes){const image=node as HTMLImageElement;image.loading='eager';await image.decode();}});
    for(const section of await page.locator('[data-team]').all()) {
      const team=(await section.getAttribute('data-team'))!;
      const path=join(directory,`${year}-${team}.png`);
      await section.screenshot({path});evidence.push({team,variant,screenshot:path,cards:await section.locator('[data-sheet-card]').count()});
    }
  }
  writeFileSync(join(output,'evidence.json'),JSON.stringify({year,camera:camera?'legacy':'current',errors,evidence},null,2)+'\n');
  writeFileSync(join(output,'index.html'),`<!doctype html><meta charset="utf-8"><title>Champions ${year} actual card audit</title><style>body{background:#11191b;color:#eee;font:16px system-ui;margin:24px}img{max-width:100%}a{color:#ffb2a5}section{margin:30px 0}</style><h1>Champions ${year}: actual React player cards</h1>${evidence.map(e=>`<section><h2>${e.team} · ${e.variant}</h2><a href="${encodeURI(`${e.variant}/${year}-${e.team}.png`)}"><img loading="lazy" src="${encodeURI(`${e.variant}/${year}-${e.team}.png`)}" alt="${e.team} ${e.variant} cards"></a></section>`).join('')}`);
  if(errors.length)throw Error(errors.join('\n'));
  process.stdout.write(`${evidence.length} team/variant screenshots; ${evidence.reduce((n,e)=>n+e.cards,0)} actual card instances; no browser errors.\n`);
}finally{await browser.close();}
