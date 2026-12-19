import { useEffect, useRef } from 'react';
import { computeIllustrationPixelRect } from '../cardFace/cardIllustrationRect';
import { pixelGrain } from './pixelArtMode';
import { paintPixelCardFront, paintPixelFaceIllustration } from './pixelCards';
import { nearestPixelColour } from './pixelPalette';
import { powderFateOf, subscribePowder, type PowderEvent } from './powderBus';
import { PowderSim } from './powderSim';
import styles from './PixelPowderLayer.module.css';

/**
 * The board's matter layer in Pixel art: a canvas over the board at the board's own pixel size, running a
 * `PowderSim`. Cards leaving the board and presses arrive on the powder bus (`TileBoardParticles`) in screen
 * pixels; the layer stamps the card's pixel art into the grid and lets the grid's rules take it apart.
 */
const STEP_MS = 1000 / 40;

export function PixelPowderLayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    let sim = new PowderSim(1, 1);
    let image: ImageData | null = null;
    let words: Uint32Array | null = null;
    const colourIndex = new Map<number, number>();

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect();
      const ratio = 1 / pixelGrain(window.innerWidth);
      const w = Math.max(1, Math.round(rect.width * ratio));
      const h = Math.max(1, Math.round(rect.height * ratio));
      if (w === sim.width && h === sim.height) return;
      canvas.width = w;
      canvas.height = h;
      sim = new PowderSim(w, h, (Math.random() * 2 ** 31) | 0);
      image = g.createImageData(w, h);
      words = new Uint32Array(image.data.buffer);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const toGrid = (x: number, y: number): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      return [((x - rect.left) / rect.width) * sim.width, ((y - rect.top) / rect.height) * sim.height];
    };

    const cardPixels = (face: number, suit: string | null, w: number, h: number): number[][] => {
      const art = canvas.ownerDocument.createElement('canvas');
      art.width = w;
      art.height = h;
      const ag = art.getContext('2d', { willReadFrequently: true });
      if (!ag) return [];
      paintPixelCardFront(ag, art, suit);
      const frame = computeIllustrationPixelRect(w, h);
      paintPixelFaceIllustration(ag, face, frame.x, frame.y, frame.width, frame.height);
      const data = ag.getImageData(0, 0, w, h).data;
      const rows: number[][] = [];
      for (let y = 0; y < h; y++) {
        const row: number[] = [];
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          if (data[o + 3] < 128) {
            row.push(-1);
            continue;
          }
          const key = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2];
          let index = colourIndex.get(key);
          if (index === undefined) {
            index = nearestPixelColour([data[o], data[o + 1], data[o + 2]]);
            colourIndex.set(key, index);
          }
          row.push(index);
        }
        rows.push(row);
      }
      return rows;
    };

    const timers = new Set<number>();
    const land = (event: PowderEvent): void => {
      if (event.kind === 'spray') {
        const [x, y] = toGrid(event.x, event.y);
        sim.spray(x, y, powderFateOf(event.suit), 12);
        return;
      }
      const [x0, y0] = toGrid(event.left, event.top);
      const [x1, y1] = toGrid(event.left + event.width, event.top + event.height);
      const w = Math.max(3, Math.round(x1 - x0));
      const h = Math.max(4, Math.round(y1 - y0));
      sim.stampCard(Math.round(x0), Math.round(y0), cardPixels(event.face, event.suit, w, h), powderFateOf(event.suit));
    };
    const stop = subscribePowder((event) => {
      if (event.delayMs <= 0) return land(event);
      const id = window.setTimeout(() => {
        timers.delete(id);
        land(event);
      }, event.delayMs);
      timers.add(id);
    });

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let drawnEmpty = false;
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      acc = Math.min(acc + now - last, STEP_MS * 4);
      last = now;
      if (acc < STEP_MS) return;
      while (acc >= STEP_MS) {
        sim.step();
        acc -= STEP_MS;
      }
      if (!image || !words) return;
      canvas.dataset.liveCells = String(sim.liveCells);
      if (sim.liveCells === 0) {
        if (!drawnEmpty) g.clearRect(0, 0, canvas.width, canvas.height);
        drawnEmpty = true;
        return;
      }
      drawnEmpty = false;
      sim.render(words);
      g.putImageData(image, 0, 0);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      stop();
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  return <canvas aria-hidden="true" className={styles.layer} data-testid="pixel-powder-layer" ref={canvasRef} />;
}
