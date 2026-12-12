// Draws the toolbar icon for a session: the ring fills as the block passes,
// ember on breaks, dashed while another app is in front. Redrawn once a minute
// (Chrome forbids animated toolbar icons). Idle shows the packaged icon.
import { browser } from 'wxt/browser';
import type { Ring } from '../core/toolbar';

const COLORS = { sea: '#1d8478', ember: '#b5603b' } as const;
const TRACK = { sea: 'rgba(29,132,120,0.25)', ember: 'rgba(181,96,59,0.25)' } as const;
const IDLE_PATHS = { 16: '/icon/16.png', 32: '/icon/32.png', 48: '/icon/48.png' };

function draw(size: number, ring: Ring): ImageData {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const line = size * 0.16;
  const r = size / 2 - line / 2 - size * 0.04;
  const c = size / 2;
  ctx.lineWidth = line;
  ctx.lineCap = 'round';

  ctx.strokeStyle = TRACK[ring.tone];
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = COLORS[ring.tone];
  if (ring.dashed) ctx.setLineDash([size * 0.12, size * 0.1]);
  ctx.beginPath();
  const start = -Math.PI / 2;
  // A sliver at least, so a just-started block still reads as running.
  ctx.arc(c, c, r, start, start + Math.max(0.04, ring.progress) * Math.PI * 2);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

export async function setToolbarIcon(ring: Ring): Promise<void> {
  if (ring.kind === 'idle') return browser.action.setIcon({ path: IDLE_PATHS });
  // Service workers have OffscreenCanvas; test environments do not.
  if (typeof OffscreenCanvas === 'undefined') return;
  await browser.action.setIcon({ imageData: { 16: draw(16, ring), 32: draw(32, ring) } });
}
