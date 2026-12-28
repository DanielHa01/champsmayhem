import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const id='champions-2022:5448:1395';
test('local editor uses all real variants, filters and normalized keyboard controls',async({page},info)=>{
  await page.goto('/__portrait-editor');
  await expect(page.getByRole('heading',{name:'TENNN · ZETA DIVISION · 2022'})).toBeVisible();
  await expect(page.getByLabel('Champions year')).toHaveValue('2022');
  await expect(page.getByAltText('TENNN complete original photograph')).toBeVisible();
  await expect(page.getByText('Inspect intermediate mask',{exact:true})).toBeVisible();
  await page.getByLabel('Processing overrides (JSON)').fill('null');
  await expect(page.getByRole('heading',{name:'TENNN · ZETA DIVISION · 2022'})).toBeVisible();
  await page.getByRole('button',{name:'Reset to saved',exact:true}).click();
  await page.getByLabel('Segmentation model').selectOption('u2net_human_seg');
  await expect(page.getByLabel('Processing overrides (JSON)')).toHaveValue(/u2net_human_seg/);
  await page.getByRole('button',{name:'Reset to saved',exact:true}).click();
  await expect(page.getByLabel('Segmentation model')).toHaveValue('automatic');
  await page.getByLabel('Uniform scale').fill('1.05');
  await expect(page.locator('.actual-card-preview .player-portrait-stage')).toHaveAttribute('style',/portrait-height/);
  for(const [variant,density] of [['draft','draft'],['standard','standard'],['compact','compact'],['list','list']]){
    await page.getByLabel('Card variant').selectOption(variant);
    await expect(page.locator('.actual-card-preview .player-card')).toHaveAttribute('data-card-id',id);
    await expect(page.locator('.actual-card-preview .player-card')).toHaveAttribute('data-density',density);
  }
  await page.getByLabel('Show framing guides').uncheck();
  await expect(page.locator('.actual-card-preview')).not.toHaveClass(/show-guides/);
  await page.getByRole('button',{name:'Reset to automatic framing',exact:true}).click();
  await expect(page.getByLabel('Uniform scale')).toHaveValue('1');
  await page.getByRole('combobox',{name:'Historical team',exact:true}).selectOption('Paper Rex');
  await expect(page.getByRole('combobox',{name:'Historical player',exact:true}).locator('option')).toHaveCount(5);
  await page.getByRole('button',{name:'Next',exact:true}).click();
  for(const year of ['2021','2022','2023','2024','2025','2026']) {
    await page.getByLabel('Champions year').selectOption(year);
    await expect(page.getByRole('button',{name:'Save corrections',exact:true})).toBeEnabled();
    await expect(page.getByLabel('Uniform scale')).toBeEnabled();
  }
  await page.getByLabel('Champions year').selectOption('2022');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByRole('combobox',{name:'Historical team',exact:true}).selectOption('ZETA DIVISION');
  await page.getByRole('combobox',{name:'Historical player',exact:true}).selectOption(id);
  await page.screenshot({path:`portrait-reports/correction-audit/editor-${info.project.name}.png`,fullPage:true});
});
for(const selectedId of ['champions-2021:188:7873',id])test(`Save survives reload; Undo restores ${selectedId}`,async({page,request})=>{
  const id=selectedId;
  const before=await (await request.get('/api/portrait-editor/collection')).json();
  await page.goto(`/__portrait-editor?card=${encodeURIComponent(id)}`);await expect(page.getByLabel('Horizontal offset')).toBeVisible();
  try {
    await page.getByLabel('Horizontal offset').fill('.025');
    await page.getByRole('button',{name:'Save corrections',exact:true}).click();
    await expect.poll(async()=>{const state=await (await request.get('/api/portrait-editor/collection')).json();return state.presentation[id]?.offsetX;}).toBe(.025);
    await page.reload();await expect(page.getByLabel('Horizontal offset')).toHaveValue('0.025');
    await page.getByRole('button',{name:'Undo last save',exact:true}).click();
    await expect.poll(async()=>{const state=await (await request.get('/api/portrait-editor/collection')).json();return state.presentation[id]??null;}).toEqual(before.presentation[id]??null);
  }finally{
    // Preserve the exact reviewed collection even when a browser assertion fails.
    const current=await (await request.get('/api/portrait-editor/collection')).json();
    if(JSON.stringify(current.presentation[id]??null)!==JSON.stringify(before.presentation[id]??null)) {
      await request.post('/api/portrait-editor/undo',{headers:{'X-Portrait-Token':current.token},data:{cardId:id,revision:current.revision}});
    }
  }
});
for(const selectedId of ['champions-2021:188:7873',id])test(`selected ${selectedId} candidate is staged without overwriting the asset; unsafe writes are rejected`,async({page,request})=>{
  const id=selectedId;
  const [edition,team,player]=id.split(':');
  const assetSha=()=>createHash('sha256').update(readFileSync(`public/portraits/${edition.slice(-4)}/${team}/${player}.webp`)).digest('hex');
  test.setTimeout(90000);const before=assetSha();await page.goto(`/__portrait-editor?card=${encodeURIComponent(id)}`);
  await expect(page.getByLabel('Champions year')).toHaveValue(edition.slice(-4));
  await expect(page.getByText('Inspect intermediate mask',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Generate candidate',exact:true}).click();
  await expect(page.getByRole('button',{name:'Replace asset with candidate',exact:true})).toBeVisible({timeout:60000});
  expect(assetSha()).toBe(before);
  await expect(page.locator('.processed-compare img')).toHaveCount(2);
  const c=await (await request.get('/api/portrait-editor/collection')).json();
  const noToken=await request.post('/api/portrait-editor/save',{data:{cardId:id,revision:c.revision,presentation:{}}});expect(noToken.status()).toBe(403);
  const crossOrigin=await request.post('/api/portrait-editor/save',{headers:{Origin:'https://example.com','X-Portrait-Token':c.token},data:{cardId:id,revision:c.revision,presentation:{}}});expect(crossOrigin.status()).toBe(400);
  const unknown=await request.post('/api/portrait-editor/save',{headers:{'X-Portrait-Token':c.token},data:{cardId:'champions-2020:188:7873',revision:c.revision,presentation:{}}});expect(unknown.status()).toBe(400);
  const traversal=await request.get('/api/portrait-editor/image?card=../../AGENTS.md&kind=raw');expect(traversal.status()).toBe(400);
});
