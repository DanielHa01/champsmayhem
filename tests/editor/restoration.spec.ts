import { test, expect } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const samples=[['champions-2021:2:45','champions-2021:427:263','champions-2021:188:7873'],['champions-2022:5448:1395','champions-2022:2359:1311','champions-2022:6961:683'],['champions-2023:2304:10','champions-2023:624:7378','champions-2023:2593:438']];
for(const ids of samples)test(`restored ${ids[0].slice(10,14)} portraits retain the real card variants`,async({page},info)=>{
  test.setTimeout(120000);
  const output=`portrait-reports/restoration/actual-cards/${info.project.name}`;mkdirSync(output,{recursive:true});
  for(const id of ids){
    const [,team,player]=id.split(':');const path=`public/portraits/${id.slice(10,14)}/${team}/${player}.webp`;
    const sha=()=>createHash('sha256').update(readFileSync(path)).digest('hex');const before=sha();
    await page.goto(`/__portrait-editor?card=${encodeURIComponent(id)}`);
    await expect(page.getByRole('button',{name:'Generate candidate',exact:true})).toBeEnabled();
    await page.getByLabel('Show framing guides').uncheck();
    await page.locator('.actual-card-preview .player-portrait-image').evaluate(async image=>{await (image as HTMLImageElement).decode();});
    await page.locator('.actual-card-preview').screenshot({path:`${output}/${id.replaceAll(':','-')}-before.png`});
    const response=page.waitForResponse(r=>r.url().endsWith('/api/portrait-editor/preview'));
    await page.getByRole('button',{name:'Generate candidate',exact:true}).click();
    const result=await (await response).json();expect(result.error).toBeUndefined();
    expect([result.result.framing.referenceFrame.width,result.result.framing.referenceFrame.height]).toEqual([512,640]);
    expect(result.result.framing.referenceTransform.scale).toBeGreaterThan(0);
    await expect(page.getByRole('button',{name:'Replace asset with candidate',exact:true})).toBeVisible();
    for(const variant of ['draft','standard','compact']){
      await page.getByLabel('Card variant').selectOption(variant);
      const card=page.locator('.actual-card-preview .player-card');
      await expect(card).toHaveAttribute('data-card-id',id);
      await expect(card.locator('.player-card-header')).toBeVisible();
      await expect(card.locator('.player-card-footer')).toBeVisible();
      await expect(card.locator('.player-team-watermark')).toBeVisible();
      await card.locator('.player-portrait-image').evaluate(async image=>{await (image as HTMLImageElement).decode();});
      await card.screenshot({path:`${output}/${id.replaceAll(':','-')}-${variant}.png`});
    }
    expect(sha()).toBe(before);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
});
