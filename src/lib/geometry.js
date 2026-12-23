// All coordinates are "world" coordinates = pixels of the map image.
export const FT_PER_CELL = 5;
const SQRT3 = Math.sqrt(3);

function grid(map) {
  return {
    type: map?.grid_type || 'square',
    size: Math.max(4, Number(map?.grid_size) || 70), // px per cell (hex: center-to-center)
    ox: Number(map?.grid_offset_x) || 0,
    oy: Number(map?.grid_offset_y) || 0,
  };
}

// ---------- hex helpers (pointy-top) ----------
function hexRadius(size) {
  return size / SQRT3; // center-to-corner
}
function hexOrigin(g) {
  // matches the SVG pattern in Grid.svelte: first hex centered at (size/2, r)
  return { x: g.ox + g.size / 2, y: g.oy + hexRadius(g.size) };
}
// Fractional axial coordinates (not rounded to a hex).
function pixelToAxialFrac(g, x, y) {
  const r = hexRadius(g.size);
  const o = hexOrigin(g);
  const px = x - o.x, py = y - o.y;
  return { q: ((SQRT3 / 3) * px - (1 / 3) * py) / r, r: ((2 / 3) * py) / r };
}
function pixelToAxial(g, x, y) {
  const a = pixelToAxialFrac(g, x, y);
  return axialRound(a.q, a.r);
}
function axialRound(q, r) {
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}
function axialToPixel(g, q, r) {
  const rad = hexRadius(g.size);
  const o = hexOrigin(g);
  return { x: o.x + rad * SQRT3 * (q + r / 2), y: o.y + rad * 1.5 * r };
}

// ---------- snapping ----------

/** Snap a token center. Odd-sized tokens snap to cell centers, even-sized to intersections. */
export function snapToken(map, x, y, sizeCells = 1) {
  const g = grid(map);
  if (g.type === 'hex') {
    const a = pixelToAxial(g, x, y);
    return axialToPixel(g, a.q, a.r);
  }
  const even = Math.round(sizeCells) % 2 === 0 && sizeCells >= 1;
  const fx = (x - g.ox) / g.size, fy = (y - g.oy) / g.size;
  if (even) return { x: g.ox + Math.round(fx) * g.size, y: g.oy + Math.round(fy) * g.size };
  return { x: g.ox + (Math.floor(fx) + 0.5) * g.size, y: g.oy + (Math.floor(fy) + 0.5) * g.size };
}

/** Snap to the nearest cell center. */
export function snapCenter(map, x, y) {
  return snapToken(map, x, y, 1);
}

/** Snap to the nearest grid intersection (square) or hex center (hex). */
export function snapCorner(map, x, y) {
  const g = grid(map);
  if (g.type === 'hex') return snapCenter(map, x, y);
  return {
    x: g.ox + Math.round((x - g.ox) / g.size) * g.size,
    y: g.oy + Math.round((y - g.oy) / g.size) * g.size,
  };
}

// ---------- distances ----------

/**
 * Distance in feet between two points.
 * rule: 'euclid' | '5e' (every diagonal = 1 square) | 'alt' (5-10-5 diagonals)
 * Partial cells count too, so between cell centres it changes smoothly instead of
 * in 5 ft steps; at cell centres it gives the usual grid distance.
 */
export function distanceFt(map, a, b, rule = '5e') {
  const g = grid(map);
  if (rule === 'euclid') return (Math.hypot(b.x - a.x, b.y - a.y) / g.size) * FT_PER_CELL;
  if (g.type === 'hex') {
    const ha = pixelToAxialFrac(g, a.x, a.y), hb = pixelToAxialFrac(g, b.x, b.y);
    const dq = ha.q - hb.q, dr = ha.r - hb.r;
    return ((Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2) * FT_PER_CELL;
  }
  const dx = Math.abs(b.x - a.x) / g.size, dy = Math.abs(b.y - a.y) / g.size;
  const diag = Math.min(dx, dy), straight = Math.max(dx, dy) - diag;
  if (rule === 'alt') {
    // every second diagonal costs double; a partly crossed diagonal costs its share
    const n = Math.floor(diag);
    const diagCells = n + Math.floor(n / 2) + (diag - n) * (n % 2 === 1 ? 2 : 1);
    return (straight + diagCells) * FT_PER_CELL;
  }
  return Math.max(dx, dy) * FT_PER_CELL; // 5e
}

/** Raw euclidean length in feet (used for AoE radius / rectangle sides). */
export function pxToFt(map, px) {
  return (px / grid(map).size) * FT_PER_CELL;
}
export function ftToPx(map, ft) {
  return (ft / FT_PER_CELL) * grid(map).size;
}

export function cellSize(map) {
  return grid(map).size;
}

// ---------- shapes ----------

/**
 * SVG path for an AoE. shape: 'circle' | 'half' | 'quarter' | 'cone'. (x1,y1)=origin,
 * (x2,y2)=direction/radius (for a cone: the middle of its far end, so the radius is its length).
 */
export function aoePath(shape, x1, y1, x2, y2, radiusOverride) {
  const r = radiusOverride ?? Math.hypot(x2 - x1, y2 - y1);
  if (r <= 0) return '';
  if (shape === 'circle') {
    return `M ${x1 - r} ${y1} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
  }
  const ang = Math.atan2(y2 - y1, x2 - x1);
  if (shape === 'cone') {
    // D&D cone: as wide as it is far from the origin at every point, so the far end is a
    // straight edge as wide as the cone is long (half of it to each side).
    const ex = x1 + r * Math.cos(ang), ey = y1 + r * Math.sin(ang);
    const px = (-Math.sin(ang) * r) / 2, py = (Math.cos(ang) * r) / 2;
    return `M ${x1} ${y1} L ${ex - px} ${ey - py} L ${ex + px} ${ey + py} Z`;
  }
  const half = shape === 'half' ? Math.PI / 2 : Math.PI / 4;
  const a0 = ang - half, a1 = ang + half;
  const sx = x1 + r * Math.cos(a0), sy = y1 + r * Math.sin(a0);
  const ex = x1 + r * Math.cos(a1), ey = y1 + r * Math.sin(a1);
  return `M ${x1} ${y1} L ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey} Z`;
}

/** Rectangles have shape 'rect'; every other shape is a circle, half or quarter circle, or cone AoE. */
export const isRect = (d) => d.shape === 'rect';

/** A drawing's rotation in degrees, clockwise around its centre (only rectangles use it). */
export const rotationOf = (d) => Number(d?.rotation) || 0;

/** A map image's opacity in percent. Blank or 0 (images from before the field existed) means fully opaque. */
export const opacityOf = (img) => Number(img?.opacity) || 100;

/** Rotate point (x, y) clockwise by deg around (cx, cy). Right angles are exact, so snapped shapes stay on the grid. */
export function rotatePoint(x, y, cx, cy, deg) {
  const rad = (deg * Math.PI) / 180;
  let c = Math.cos(rad), s = Math.sin(rad);
  if (deg % 90 === 0) { c = Math.round(c); s = Math.round(s); }
  const dx = x - cx, dy = y - cy;
  return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
}

/** Corners of box (x, y, w, h) turned deg clockwise around its centre: top-left, top-right, bottom-right, bottom-left before turning. */
export function boxCorners(x, y, w, h, deg) {
  const cx = x + w / 2, cy = y + h / 2;
  return [
    [x, y], [x + w, y], [x + w, y + h], [x, y + h],
  ].map(([px, py]) => rotatePoint(px, py, cx, cy, deg));
}

/** World corners of a (possibly rotated) rectangle drawing: top-left, top-right, bottom-right, bottom-left before rotating. */
export function rectCorners(d) {
  const r = rectFromPoints(d.x1, d.y1, d.x2, d.y2);
  return boxCorners(r.x, r.y, r.w, r.h, rotationOf(d));
}

/** World corners of a (possibly rotated) map image; x/y/width/height are its unturned box. */
export const imageCorners = (img) =>
  boxCorners(Number(img.x) || 0, Number(img.y) || 0, Number(img.width) || 0, Number(img.height) || 0, rotationOf(img));

/** The axis-aligned box around a (possibly rotated) map image, as drawn. */
export function imageBounds(img) {
  const c = imageCorners(img);
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** A rectangle's side lengths in px as seen on the map: swapped when it's turned nearer sideways than upright. */
export function rectSides(d) {
  const r = rectFromPoints(d.x1, d.y1, d.x2, d.y2);
  return Math.round(rotationOf(d) / 90) % 2 ? { w: r.h, h: r.w } : { w: r.w, h: r.h };
}

export function rectFromPoints(x1, y1, x2, y2) {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

/** Is this point under fog? Mirrors Fog.svelte: the map starts fogged and later ops paint over earlier ones. */
export function isFogged(map, fog, x, y) {
  if (!fog.enabled) return false;
  if (x < 0 || y < 0 || x > (map.width || 1000) || y > (map.height || 1000)) return false; // fog only covers the map
  for (let i = fog.ops.length - 1; i >= 0; i--) {
    const op = fog.ops[i];
    if (x >= op.x && x <= op.x + op.w && y >= op.y && y <= op.y + op.h) return op.type !== 'reveal';
  }
  return true;
}

const FOG_SOFTNESS = 0.2; // blur strength in grid cells, so edges look the same on any map

/**
 * How to draw the smoothed fog mask: blur strength, the margin the blur needs around
 * the map, and the fog rects. Rects touching a map edge are stretched past it, otherwise
 * the blur would fade them against the empty space outside the map. Everything is clipped to
 * the map plus that margin, and rects left with no area are dropped: a map can shrink (when its
 * images do) and leave old fog rects wholly outside it, which would otherwise get a negative size.
 */
export function fogSmoothing(map, fog) {
  const W = map.width || 1000, H = map.height || 1000;
  const blur = grid(map).size * FOG_SOFTNESS;
  const pad = Math.ceil(blur * 3); // a Gaussian blur is negligible past 3 standard deviations
  const clip = (v, max) => Math.min(Math.max(v, -pad), max + pad);
  const rects = [];
  for (const op of fog.ops) {
    const x1 = op.x <= 0 ? -pad : clip(op.x, W), y1 = op.y <= 0 ? -pad : clip(op.y, H);
    const x2 = op.x + op.w >= W ? W + pad : clip(op.x + op.w, W);
    const y2 = op.y + op.h >= H ? H + pad : clip(op.y + op.h, H);
    if (x2 > x1 && y2 > y1) rects.push({ type: op.type, x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  }
  return { blur, pad, rects };
}

export function hexPatternPath(size) {
  const w = size, r = hexRadius(size);
  return {
    w,
    h: 3 * r,
    d: `M ${w / 2} 0 L ${w} ${r / 2} L ${w} ${1.5 * r} L ${w / 2} ${2 * r} L 0 ${1.5 * r} L 0 ${r / 2} Z M ${w / 2} ${2 * r} L ${w / 2} ${3 * r}`,
  };
}

// ---------- off-screen pings ----------

/**
 * Where to draw the arrow for a point outside a w × h screen: on the line from the middle of the
 * screen to the point, `margin` px in from the edge, with the angle it points at (degrees,
 * clockwise, 0 = right). Null when the point is on screen.
 */
export function edgePoint(sx, sy, w, h, margin) {
  if (sx >= 0 && sx <= w && sy >= 0 && sy <= h) return null;
  const dx = sx - w / 2, dy = sy - h / 2;
  const k = Math.min((w / 2 - margin) / Math.abs(dx), (h / 2 - margin) / Math.abs(dy)); // x / 0 = Infinity: the other side decides
  return { x: w / 2 + dx * k, y: h / 2 + dy * k, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}
