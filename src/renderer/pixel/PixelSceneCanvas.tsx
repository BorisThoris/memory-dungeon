import { useEffect, useRef } from 'react';
import { composePixelView } from './pixelSceneView';
import { PixelRealmScene, type PixelBurstKind, type PixelRealmId } from './pixelRealmScene';
import styles from './PixelSceneCanvas.module.css';

/**
 * The pixel art style's backdrop: one `PixelRealmScene` drawn into a 320x180 canvas the plate scales up
 * nearest-neighbour. It stands in for `SceneCanvas` when Pixel art is on (`GameplayScene`, `CathedralScene`,
 * `PortalScene`). The room's beats arrive as keys: each new key throws its effect once.
 */
export interface PixelSceneBeats {
  hitKey?: string | null;
  missKey?: string | null;
  freezeKey?: string | null;
  realmEventKey?: string | null;
  feverKey?: string | null;
  pulseKey?: string | null;
  cleared?: boolean;
}

export interface PixelSceneCanvasProps {
  realm: PixelRealmId;
  /** 0..1: the palette pulled toward blood (the void, a run in peril). */
  dread?: number;
  still: boolean;
  beats?: PixelSceneBeats;
  /** What a hit bursts as. */
  burst?: PixelBurstKind;
  testId?: string;
}

const FRAME_MS = 1000 / 30;

export function PixelSceneCanvas({ realm, dread = 0, still, beats, burst = 'gold', testId }: PixelSceneCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PixelRealmScene | null>(null);
  const seen = useRef<Record<string, string | boolean | null | undefined>>({});

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new PixelRealmScene(host.ownerDocument);
    const view = composePixelView(scene, host);
    view.canvas.className = styles.canvas;
    if (testId) view.canvas.dataset.testid = testId;
    host.appendChild(view.canvas);
    sceneRef.current = scene;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      acc += now - last;
      last = now;
      if (acc < FRAME_MS) return;
      scene.frame(acc / 1000);
      view.draw();
      acc = 0;
    };
    scene.frame(0);
    view.draw();
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      view.dispose();
      sceneRef.current = null;
    };
  }, [testId]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (scene && scene.realmId !== realm) {
      scene.setRealm(realm);
      scene.frame(0);
    }
  }, [realm]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.options = { ...scene.options, motion: !still, weather: !still };
    scene.setDread(dread);
  }, [still, dread]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !beats) return;
    const fresh = (name: keyof PixelSceneBeats): boolean => {
      const value = beats[name];
      const was = seen.current[name];
      seen.current[name] = value;
      return value !== undefined && value !== null && value !== false && value !== was;
    };
    const somewhere = (): [number, number] => [0.3 + Math.random() * 0.4, 0.25 + Math.random() * 0.5];
    if (fresh('hitKey')) scene.burst(...somewhere(), burst);
    if (fresh('freezeKey')) scene.burst(...somewhere(), 'frost', 40);
    if (fresh('missKey')) scene.flash(0.4);
    if (fresh('pulseKey')) scene.flash(0.8);
    if (fresh('feverKey')) {
      scene.flash(2);
      scene.burst(0.5, 0.5, 'fire', 60);
    }
    if (fresh('realmEventKey')) {
      if (realm === 'storm') scene.strike();
      else scene.flash(1.4);
    }
    if (fresh('cleared')) {
      scene.flash(2.2);
      for (let i = 0; i < 4; i++) scene.burst(0.2 + i * 0.2, 0.45, 'gold', 30);
    }
  }, [beats, burst, realm]);

  return <div aria-hidden="true" className={styles.host} data-pixel-realm={realm} ref={hostRef} />;
}
