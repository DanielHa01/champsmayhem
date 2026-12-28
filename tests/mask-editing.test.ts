import {it,expect} from 'vitest';
import {blendMask,brushCoverage,type MaskOperation} from '../src/dev/mask-editing.ts';
it('restores and erases with soft edges/opacity in original coordinates, independent of zoom',()=>{
  const op:MaskOperation={tool:'brush',action:'restore',points:[[.5,.5]],radius:.2,hardness:.5,opacity:.5};
  const mask=new Uint8ClampedArray(100*200);const coverage=brushCoverage(100,200,op);
  blendMask(mask,coverage,op.action,op.opacity);
  expect(mask[100*100+50]).toBe(128);expect(mask[100*100+65]).toBeGreaterThan(0);expect(mask[100*100+65]).toBeLessThan(128);expect(mask[0]).toBe(0);
  blendMask(mask,coverage,'erase',1);expect(mask[100*100+50]).toBe(0);
});
it('interpolates strokes without accumulating opacity at repeated pointer samples',()=>{
  const coverage=brushCoverage(100,100,{tool:'brush',action:'restore',points:[[.2,.5],[.8,.5],[.8,.5]],radius:.02,hardness:1,opacity:.5});
  const mask=new Uint8ClampedArray(10000);blendMask(mask,coverage,'restore',.5);
  for(let x=20;x<=80;x++)expect(mask[50*100+x]).toBe(128);
});
