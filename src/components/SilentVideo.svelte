<script>
  // A video on the map (map assets or a token): plays by itself, looping or once. Always silent, or
  // browsers won't start it.
  let { src, loop, style, class: cls } = $props();
  let video = $state();

  // Starts it if it should be playing: browsers pause videos in the background and can refuse to
  // start one until the page is touched. One that has played its one time stays on its last frame.
  function play() {
    if (video?.paused && !video.ended) video.play().catch(() => {});
  }
  $effect(() => {
    loop; // switched back on after it ended: go again
    play();
  });
</script>

<svelte:document onvisibilitychange={play} onpointerdown={play} />

<video class={cls} {src} {style} {loop} autoplay muted playsinline disablepictureinpicture bind:this={video}></video>
