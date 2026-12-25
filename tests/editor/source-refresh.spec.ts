import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

test('refresh source rechecks the photograph and bypasses its image cache without replacing the asset',async({page})=>{
  const path='public/portraits/2021/188/7873.webp';
  const before=createHash('sha256').update(readFileSync(path)).digest('hex');
  await page.goto('/__portrait-editor?card=champions-2021:188:7873');
  await expect(page.getByText('Inspect intermediate mask',{exact:true})).toBeVisible();
  const original=page.getByAltText('leaf complete original photograph');
  const initial=await original.getAttribute('src');
  const [inspection,raw]=await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/api/portrait-editor/inspect')&&r.request().method()==='POST'),
    page.waitForResponse(r=>r.url().includes('/api/portrait-editor/image?')&&r.url().includes('kind=raw')&&r.url().includes('v=1')),
    page.getByRole('button',{name:'Refresh source',exact:true}).click(),
  ]);
  expect(inspection.ok()).toBe(true);
  const resolved=(await inspection.json()).result;
  expect(resolved.sourceSize.every((v:number)=>v>0)).toBe(true);
  expect(raw.ok()).toBe(true);
  expect(raw.headers()['content-type']).toBe(`image/${resolved.sourceFormat.toLowerCase()}`);
  await original.evaluate(image=>(image as HTMLImageElement).decode());
  await expect(original).not.toHaveAttribute('src',initial!);
  await expect(original).toHaveAttribute('src',/v=1/);
  await expect(page.getByRole('button',{name:'Generate candidate',exact:true})).toBeEnabled();
  expect(createHash('sha256').update(readFileSync(path)).digest('hex')).toBe(before);
});
