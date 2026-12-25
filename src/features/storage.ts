// Native gzip keeps full frozen ledgers affordable within LocalStorage quotas.
// The portable history export remains plain, versioned JSON.
const PREFIX = 'cm2:gzip:';
export async function encodeProgress(raw: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') return raw;
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return PREFIX + btoa(binary);
}
export async function decodeProgress(raw: string): Promise<string> {
  if (!raw.startsWith(PREFIX)) return raw;
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed history. Use a browser supporting native compression.');
  const bytes = Uint8Array.from(atob(raw.slice(PREFIX.length)), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}
