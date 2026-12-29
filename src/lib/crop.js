// Which part of its picture a token shows. Saved as tokens.crop, { x, y, zoom }; the file itself
// is left alone. zoom 1 is the biggest square that fits in the picture, zoom 2 half as wide. x and y
// say where that square is, from 0 (left / top) to 1 (right / bottom), so it can't leave the picture.
export const MAX_CROP_ZOOM = 8;
const MIDDLE = { x: 0.5, y: 0.5, zoom: 1 }; // not cropped

const clamp = (v, min, max, other) => (Number.isFinite(v) ? Math.min(Math.max(v, min), max) : other);

/** A token's crop, with anything missing or out of range put right. */
export function cropOf(token) {
  const c = token.crop || MIDDLE;
  return { x: clamp(c.x, 0, 1, 0.5), y: clamp(c.y, 0, 1, 0.5), zoom: clamp(c.zoom, 1, MAX_CROP_ZOOM, 1) };
}

/** The square a crop shows, in px of a picture of w × h. */
export function cropSquare({ x, y, zoom }, w, h) {
  const size = Math.min(w, h) / zoom;
  return { x: x * (w - size), y: y * (h - size), size };
}

/** The crop showing a square of the picture at this zoom, with its middle as near (cx, cy) as fits. */
export function cropAround(cx, cy, zoom, w, h) {
  const size = Math.min(w, h) / zoom;
  const place = (c, side) => (side - size > 0.001 ? clamp((c - size / 2) / (side - size), 0, 1, 0.5) : 0.5);
  return { x: place(cx, w), y: place(cy, h), zoom };
}

// The same in CSS, for a square <img> or <video> with object-fit: cover and transform-origin: 0 0.
// Zooming makes it stick out of its square, so clip it: with cropCircle, or a box around it.
export const cropPosition = ({ x, y }) => `${x * 100}% ${y * 100}%`;
export const cropTransform = ({ x, y, zoom }) => `translate(${x * (1 - zoom) * 100}%, ${y * (1 - zoom) * 100}%) scale(${zoom})`;
export const cropCircle = ({ x, y, zoom }) => {
  const middle = (v) => (v * (1 - 1 / zoom) + 0.5 / zoom) * 100;
  return `circle(${50 / zoom}% at ${middle(x)}% ${middle(y)}%)`;
};
