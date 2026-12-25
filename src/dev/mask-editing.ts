export type MaskPoint=[number,number];
export interface MaskOperation {tool:'brush'|'polygon'|'object-box';action:'restore'|'erase';points:MaskPoint[];radius?:number;hardness?:number;opacity:number}
export interface MaskDocument {base?:'automatic'|'legacy-mask';version:1;card_id:string;source_sha256:string;size:[number,number];operations:MaskOperation[]}
/** One stroke blends once, independent of pointer event frequency. */
export function brushCoverage(width:number,height:number,op:MaskOperation):Float32Array {
  const result=new Float32Array(width*height),radius=(op.radius??.03)*Math.min(width,height),hardness=op.hardness??1;
  const samples:MaskPoint[]=[op.points[0]];
  for(let i=1;i<op.points.length;i++) {
    const a=op.points[i-1],b=op.points[i],steps=Math.max(1,Math.ceil(Math.hypot((b[0]-a[0])*width,(b[1]-a[1])*height)/Math.max(.5,radius*.25)));
    for(let j=1;j<=steps;j++)samples.push([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
  }
  for(const [x,y] of samples) {
    const cx=x*width,cy=y*height;
    for(let py=Math.max(0,Math.floor(cy-radius));py<Math.min(height,Math.ceil(cy+radius+1));py++)for(let px=Math.max(0,Math.floor(cx-radius));px<Math.min(width,Math.ceil(cx+radius+1));px++) {
      const d=Math.hypot(px+.5-cx,py+.5-cy)/radius;
      const v=hardness===1?Number(d<=1):Math.max(0,Math.min(1,(1-d)/Math.max(1e-8,1-hardness)));
      const index=py*width+px;result[index]=Math.max(result[index],v);
    }
  }
  return result;
}
export function blendMask(alpha:Uint8ClampedArray,coverage:Float32Array,action:'restore'|'erase',opacity:number) {
  const target=action==='restore'?255:0;
  for(let i=0;i<alpha.length;i++)alpha[i]=Math.floor(alpha[i]+(target-alpha[i])*coverage[i]*opacity+.5);
}
