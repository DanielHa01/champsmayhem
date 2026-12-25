import { useImperativeHandle, useRef, type Ref } from 'react';
import { PLAYER_PLACEHOLDER } from '../components/Players.tsx';
import { framePortrait, portraitFraming, portraitPresentation, watermarkTreatment } from '../components/portrait-presentation.ts';
import teamLogos from '../../public/team-logos/team-logos.json';
import { SLOTS, type GameData, type RunState } from '../engine/types.ts';
import { websiteUrl } from '../engine/share.ts';

export const EXPORT_WIDTH = 1200, EXPORT_HEIGHT = 675;
const localPaths = new Set(Object.keys(import.meta.glob('/public/portraits/**/*.{svg,webp,png,jpg,jpeg,avif}', { eager: true, query: '?url', import: 'default' })).map(p => p.replace('/public', '')));
async function loadImage(path: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(() => { image.src = ''; resolve(null); }, 8000);
    image.onload = () => { clearTimeout(timer); void image.decode().catch(() => {}).then(() => resolve(image)); };
    image.onerror = () => { clearTimeout(timer); resolve(null); };
    image.src = path;
  });
}
// Static export counterparts of the Barlow theme; canvas cannot resolve CSS variables.
const canvasFonts: Record<string, string> = {
  '400': '"Barlow",Arial,sans-serif',
  '700': '"Barlow Condensed","Arial Narrow",Arial,sans-serif',
};
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color = '#f2efe8', weight = '400', maxWidth = 1000) {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${canvasFonts[weight]}`;
  // Fit long historical names without an unreadable ellipsis.
  let actual = size;
  while (ctx.measureText(value).width > maxWidth && actual > 11) { actual--; ctx.font = `${weight} ${actual}px ${canvasFonts[weight]}`; }
  ctx.fillText(value, x, y, maxWidth);
}
export async function renderResultImage(canvas: HTMLCanvasElement, run: RunState, data: GameData): Promise<Blob> {
  if (run.status === 'active') throw new Error('Only completed tournaments can be shared.');
  await document.fonts.ready;
  // A failed web font load falls through to the declared system-font fallbacks.
  await Promise.allSettled([
    document.fonts.load('400 15px "Barlow"'),
    document.fonts.load('700 40px "Barlow Condensed"'),
  ]);
  canvas.width = EXPORT_WIDTH; canvas.height = EXPORT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image export is unavailable in this browser.');
  const assets = await Promise.all(SLOTS.map(async slot => {
    const card = data.cardById.get(run.roster[slot]!)!;
    const standard = `/portraits/${card.year}/${card.team_id}/${card.player_id}.webp`;
    const candidate = card.portrait_path ?? (localPaths.has(standard) ? standard : PLAYER_PLACEHOLDER);
    const path = /^\/portraits\/[a-zA-Z0-9/_-]+\.(svg|webp|png|jpe?g|avif)$/.test(candidate) ? candidate : PLAYER_PLACEHOLDER;
    const portrait = await loadImage(path);
    const logoPath = (teamLogos as Record<string, string>)[card.team_version_id];
    return { slot, card, portrait: portrait ?? await loadImage(PLAYER_PLACEHOLDER), missing: !portrait || path === PLAYER_PLACEHOLDER, logo: logoPath ? await loadImage(logoPath) : null };
  }));
  ctx.fillStyle = '#0c1421'; ctx.fillRect(0, 0, 1200, 675);
  ctx.fillStyle = '#ff6464'; ctx.fillRect(40, 36, 5, 26);
  text(ctx, 'CHAMPS MAYHEM', 58, 57, 21, '#f2efe8', '700');
  text(ctx, 'HISTORICAL ROSTER. YOUR LEGACY.', 800, 55, 14, '#9eabbf');
  const stages = { group: 'GROUP STAGE', qf: 'QUARTERFINAL', sf: 'SEMIFINAL', final: 'FINAL' };
  const champion = run.status === 'champion';
  text(ctx, champion ? 'WORLD CHAMPION' : run.history.at(-1)?.stage === 'final' ? 'RUNNER-UP' : `ELIMINATED · ${stages[run.history.at(-1)?.stage ?? 'group']}`, 40, 124, 40, champion ? '#ecc36c' : '#b7a1ff', '700');
  assets.forEach(({ slot, card, portrait, missing, logo }, index) => {
    const x = 40 + index * 226, y = 153, width = 216, stageY = y + 34, height = 225;
    const mvp = champion && run.mvpCardId === card.id;
    ctx.fillStyle = '#131e2f'; ctx.fillRect(x, y, width, 340);
    ctx.strokeStyle = mvp ? '#ecc36c' : '#2d3d55'; ctx.strokeRect(x + .5, y + .5, width - 1, 339);
    text(ctx, slot.toUpperCase(), x + 12, y + 22, 12, '#9eabbf', '700');
    if (mvp) text(ctx, '★ MVP', x + 148, y + 22, 12, '#ecc36c', '700');
    ctx.save(); ctx.beginPath(); ctx.rect(x + 1, stageY, width - 2, height); ctx.clip();
    ctx.fillStyle = '#1b293d'; ctx.fillRect(x, stageY, width, height);
    if (logo) {
      ctx.save(); ctx.globalAlpha = .23;
      const treatment = watermarkTreatment[card.team_version_id]; ctx.filter = treatment === 'monochrome' ? 'invert(80%)' : treatment === 'dark-color' ? 'brightness(2.8) saturate(.7)' : 'none';
      const boxW = width * .64, boxH = height * .82, scale = Math.min(boxW / logo.width, boxH / logo.height);
      ctx.drawImage(logo, x + width * .35 + (boxW - logo.width * scale) / 2, stageY + height * .03 + (boxH - logo.height * scale) / 2, logo.width * scale, logo.height * scale); ctx.restore();
    }
    if (portrait) {
      const frame = framePortrait(missing ? undefined : portraitFraming[card.id], portraitPresentation[card.id]);
      const layer = document.createElement('canvas'); layer.width = width; layer.height = height;
      const paint = layer.getContext('2d')!;
      if (missing) paint.drawImage(portrait, width / 2 - height * .4, 0, height * .8, height);
      else {
        paint.drawImage(portrait, width * (.5 + frame.offsetX) - frame.eyeOffsetX * height, frame.offsetY * height, frame.width * height, frame.height * height);
        if (frame.fade) {
          const fade = paint.createLinearGradient(0, (frame.bottom - frame.fadeHeight) * height, 0, frame.bottom * height);
          fade.addColorStop(0, '#000'); fade.addColorStop(1, `rgba(0,0,0,${1 - frame.fadeStrength})`);
          paint.globalCompositeOperation = 'destination-in'; paint.fillStyle = fade; paint.fillRect(0, 0, width, height);
        }
      }
      ctx.drawImage(layer, x, stageY);
    }
    ctx.restore();
    text(ctx, card.handle, x + 12, 443, 25, '#f2efe8', '700', width - 24);
    text(ctx, card.team_name, x + 12, 467, 15, '#9eabbf', '400', width - 24);
    text(ctx, `CHAMPIONS ${card.year}`, x + 12, 486, 12, '#9eabbf');
  });
  text(ctx, 'TOURNAMENT JOURNEY', 40, 530, 12, '#9eabbf', '700');
  const items = [`GROUPS  ${run.groupWins}W–${run.groupLosses}L`, ...(['qf', 'sf', 'final'] as const).flatMap(stage => {
    const series = run.history.find(s => s.stage === stage); return series ? [`${stages[stage]}  ${series.score.join('–')}`] : [];
  })];
  items.forEach((item, index) => { ctx.fillStyle = '#131e2f'; ctx.fillRect(40 + index * 283, 546, 271, 46); text(ctx, item, 52 + index * 283, 575, 16, '#f2efe8', '700', 247); });
  text(ctx, websiteUrl().replace(/\/$/, ''), 40, 642, 19, '#ff6464', '700', 900);
  text(ctx, 'AN INDEPENDENT FAN GAME', 928, 642, 12, '#9eabbf');
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The image could not be generated.')), 'image/png'));
}
export interface ExportHandle { image: () => Promise<Blob> }
export function ResultExport({ run, data, ref }: { run: RunState; data: GameData; ref: Ref<ExportHandle> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useImperativeHandle(ref, () => ({ image: () => renderResultImage(canvas.current!, run, data) }), [run, data]);
  return <canvas ref={canvas} width={EXPORT_WIDTH} height={EXPORT_HEIGHT} hidden aria-hidden="true" />;
}
