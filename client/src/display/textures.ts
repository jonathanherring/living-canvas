import { Texture } from "pixi.js";

/**
 * Textures are drawn once on a 2D canvas and uploaded to the GPU. A pre-blurred
 * radial gradient is far cheaper than a BlurFilter: filters render to an
 * offscreen buffer every frame, a texture costs nothing extra.
 */
function radial(size: number, stops: [number, number][]): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, alpha] of stops) grad.addColorStop(at, `rgba(255,255,255,${alpha})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return Texture.from(c);
}

/** Bright core with a soft halo: one bioluminescent mote. Tinted per particle. */
export const makeSpark = () =>
  radial(64, [[0, 1], [0.12, 0.85], [0.3, 0.3], [0.6, 0.06], [1, 0]]);

/** Very soft, wide glow for bloom cores and background light. */
export const makeGlow = () =>
  radial(256, [[0, 0.9], [0.2, 0.55], [0.45, 0.2], [0.7, 0.05], [1, 0]]);

/** Deep tide-pool water: indigo ink to dark teal, lit from within, with a vignette. */
export function makeBackground(): Texture {
  const w = 512, h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const lin = g.createLinearGradient(0, 0, w, h);
  lin.addColorStop(0, "#070a1e");
  lin.addColorStop(0.55, "#071830");
  lin.addColorStop(1, "#04232a");
  g.fillStyle = lin;
  g.fillRect(0, 0, w, h);
  const lift = g.createRadialGradient(w * 0.45, h * 0.5, 0, w * 0.45, h * 0.5, w * 0.6);
  lift.addColorStop(0, "rgba(22,60,82,0.45)");
  lift.addColorStop(1, "rgba(22,60,82,0)");
  g.fillStyle = lift;
  g.fillRect(0, 0, w, h);
  const vig = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.75);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(1,2,8,0.65)");
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);
  return Texture.from(c);
}
