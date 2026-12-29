// What maps and tokens can show: images, GIFs and videos.

const VIDEO_TYPES = ['video/mp4', 'video/x-m4v', 'video/webm']; // also listed in pb_schema.json (map_images.image and tokens.image)
export const MEDIA_ACCEPT = ['image/*', ...VIDEO_TYPES].join();

export const isMediaFile = (file) => file.type.startsWith('image/') || VIDEO_TYPES.includes(file.type);
export const isVideo = (filename) => /\.(mp4|m4v|webm)$/i.test(filename || '');
export const isGif = (filename) => /\.gif$/i.test(filename || '');
export const canLoop = (filename) => isVideo(filename) || isGif(filename);

/** Refuses a file that isn't an image, GIF or video, or a video this browser can't play. */
export async function checkMedia(file) {
  if (!isMediaFile(file)) throw new Error(`"${file.name}" wasn't added: use images, GIFs, or MP4 / WebM videos.`);
  if (file.type.startsWith('video/')) await readMediaSize(file);
}

/** An image or video file's size in px. */
export function readMediaSize(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = file.type.startsWith('video/');
    const el = video ? document.createElement('video') : new Image();
    const done = () => {
      const width = video ? el.videoWidth : el.naturalWidth;
      const height = video ? el.videoHeight : el.naturalHeight;
      URL.revokeObjectURL(url);
      if (width && height) resolve({ width, height });
      else reject(new Error(`This browser can't show "${file.name}".${video ? ' Try an MP4 (H.264) or WebM video.' : ''}`));
    };
    if (video) {
      el.preload = 'metadata';
      el.muted = true;
      el.onloadedmetadata = done;
    } else el.onload = done;
    el.onerror = done;
    el.src = url;
  });
}

// A GIF says in its own file how often it repeats, and browsers offer no way to change that. It's
// in a small block; without one, the GIF plays once.
const LOOP_FOREVER = [0x21, 0xff, 0x0b, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, 0, 0, 0];
const LOOP_START = LOOP_FOREVER.slice(0, 14); // the part that's the same in every GIF; the repeat count is after it

/** A copy of a GIF that repeats forever, or plays once and stays on its last frame. */
export function gifWithLoop(bytes, loop) {
  const parts = [];
  // the first block goes after the header and the shared colour table, if there is one
  let from = 13 + (bytes[10] & 0x80 ? 3 * 2 ** ((bytes[10] & 7) + 1) : 0);
  parts.push(bytes.subarray(0, from));
  if (loop) parts.push(new Uint8Array(LOOP_FOREVER));
  // leave out the file's own loop block
  for (let i = bytes.indexOf(0x21, from); i !== -1; i = bytes.indexOf(0x21, i + 1)) {
    if (!LOOP_START.every((b, k) => bytes[i + k] === b)) continue;
    parts.push(bytes.subarray(from, i));
    from = i + LOOP_FOREVER.length;
  }
  parts.push(bytes.subarray(from));
  return new Blob(parts, { type: 'image/gif' });
}
