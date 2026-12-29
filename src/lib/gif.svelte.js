// GIFs that repeat, or play once, as we say rather than as their file does.
import { gifWithLoop, isGif } from './media.js';

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * What to show an image from: for a GIF, a local copy that loops or plays once (blank until it's
 * ready); for any other image, its own URL. Call during component setup.
 * @param {() => string} filename
 * @param {() => string} url
 * @param {() => boolean} loop
 * @returns {{ readonly current: string }}
 */
export function imageSource(filename, url, loop) {
  const gif = $derived(isGif(filename()));
  const original = $derived(url());
  const repeat = $derived(loop());
  const bytes = $derived(gif ? download(original) : null);
  let copy = $state('');

  $effect(() => {
    if (!bytes) return;
    const again = repeat, asItIs = original;
    let made = '', gone = false;
    bytes.then(
      (b) => { if (!gone) copy = made = URL.createObjectURL(gifWithLoop(b, again)); },
      () => { if (!gone) copy = asItIs; }, // let the browser try it as it is
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  });
  return { get current() { return gif ? copy : original; } };
}
