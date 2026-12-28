import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const [id,settings,output]=process.argv.slice(2);
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.goto(`http://127.0.0.1:4174/__portrait-editor?card=${encodeURIComponent(id)}`);
  await page.getByLabel('Processing overrides (JSON)').fill(readFileSync(settings,'utf8'));
  await page.getByText('Inspect intermediate mask',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Generate candidate',exact:true}).click();
  await page.getByRole('button',{name:'Replace asset with candidate',exact:true}).waitFor({timeout:60000});
  await page.locator('.actual-card-preview img').evaluateAll(async images=>{for(const im of images)await(im as HTMLImageElement).decode();});
  await page.getByLabel('Show framing guides').uncheck();
  await page.locator('.actual-card-preview').screenshot({path:output});
}finally{await browser.close();}
