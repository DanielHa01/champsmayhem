import { test, expect } from '@playwright/test';

test('crop-relative processing survives reload independently of alignment and yields complete candidates with a reference camera',async({page,request})=>{
  test.setTimeout(90000);
  const id='champions-2021:188:7873';
  const before=await (await request.get('/api/portrait-editor/collection')).json();
  await page.goto(`/__portrait-editor?card=${encodeURIComponent(id)}`);
  await expect(page.getByText('Inspect intermediate mask',{exact:true})).toBeVisible();
  const processing={...(before.processing[id]??{}),crop:[.05,0,.95,1],scale:.98,offset_x:.01};
  await page.getByLabel('Processing overrides (JSON)').fill(JSON.stringify(processing,null,2));
  try {
    await page.getByRole('button',{name:'Save corrections',exact:true}).click();
    await expect(page.locator('.editor-actions [role=status]')).toHaveText('Saved presentation, processing settings and review.');
    await page.reload();
    await expect(page.getByLabel('Processing overrides (JSON)')).toHaveValue(/crop/);
    const state=await (await request.get('/api/portrait-editor/collection')).json();
    expect(state.presentation[id]??{}).toEqual(before.presentation[id]??{});
    const response=page.waitForResponse(r=>r.url().endsWith('/api/portrait-editor/preview'));
    await page.getByRole('button',{name:'Generate candidate',exact:true}).click();
    const candidate=await (await response).json();expect(candidate.error).toBeUndefined();
    expect(candidate.result.framing.width).toBeGreaterThan(0);expect(candidate.result.framing.height).toBeGreaterThan(0);expect(candidate.result.framing.referenceFrame.width).toBe(512);expect(candidate.result.framing.referenceFrame.height).toBe(640);
    expect(candidate.collection.presentation[id]??{}).toEqual(before.presentation[id]??{});
  }finally{
    const state=await (await request.get('/api/portrait-editor/collection')).json();
    const result=await request.post('/api/portrait-editor/undo',{headers:{'X-Portrait-Token':state.token},data:{cardId:id,revision:state.revision}});
    expect(result.ok()).toBe(true);
  }
});
