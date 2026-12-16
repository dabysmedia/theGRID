const terrain = document.querySelector('#terrain');
const context = terrain.getContext('2d');
const motion = document.querySelector('#motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const capture = document.querySelector('#capture');
const video = capture.querySelector('video');
video.muted = true;
const phone = document.querySelector('.phone');
const compact = matchMedia('(max-width: 760px)');
let videoVisible = false;
let paused = false;
let phase = 0;
let lastFrame = 0;
let frame;

function drawMesh() {
  const mobile = compact.matches;
  const width = mobile ? terrain.clientWidth : 1440;
  const height = mobile ? terrain.clientHeight : 760;
  context.setTransform(terrain.width / width, 0, 0, terrain.height / height, 0, 0);
  context.clearRect(0, 0, width, height);
  context.strokeStyle = '#d3e634';
  context.lineWidth = mobile ? .7 : .85;
  if (mobile) {
    drawRibbon(width, height * .12, 95, .33);
    drawRibbon(width, phone.offsetTop - 45, 310, .75);
    return;
  }
  const columns = new Path2D();
  const previous = [];
  for (let row = 0; row <= 48; row++) {
    const depth = row / 48;
    context.beginPath();
    for (let col = 0; col <= 84; col++) {
      const left = col * 20 - 120 + depth * (col - 45) * 4;
      const height = 340 + 390 * depth
        + 100 * Math.sin(left / 165 + depth * 2.8 + phase)
        - 135 * Math.cos(left / 260 - depth * 3 - phase * .6)
        + 50 * Math.sin(left / 90 + depth * 3 + phase * 1.3);
      context.lineTo(left, height);
      if (row) {
        columns.moveTo(left - (col - 45) / 12, previous[col]);
        columns.lineTo(left, height);
      }
      previous[col] = height;
    }
    context.globalAlpha = .55 * (1 - depth) + .08;
    context.stroke();
  }
  context.globalAlpha = .2;
  context.stroke(columns);
}

function drawRibbon(width, origin, spread, opacity) {
  const rows = Math.round(spread / 9);
  const columns = new Path2D();
  const previous = [];
  for (let row = 0; row <= rows; row++) {
    const depth = row / rows;
    context.beginPath();
    for (let col = 0; col <= width / 8 + 6; col++) {
      const left = col * 8 - 32 + depth * 32;
      const angle = left / width * Math.PI * 2;
      const top = origin + spread * (depth
        + .22 * Math.sin(angle + phase * 1.45 + depth * 3)
        + .15 * Math.cos(angle * .65 - phase + depth * 2));
      context.lineTo(left, top);
      if (row && col % 2 === 0) {
        columns.moveTo(left - 32 / rows, previous[col]);
        columns.lineTo(left, top);
      }
      previous[col] = top;
    }
    context.globalAlpha = opacity * (1 - depth);
    context.stroke();
  }
  context.globalAlpha = opacity * .27;
  context.stroke(columns);
}

function animate(now) {
  if (now - lastFrame >= 1000 / 30) {
    phase += Math.min(now - lastFrame, 80) * .00032;
    lastFrame = now;
    if (!reduced.matches) drawMesh();
  }
  frame = requestAnimationFrame(animate);
}

function updateVideo() {
  const active = videoVisible && !paused && !document.hidden;
  capture.classList.toggle('running', active);
  if (!active) {
    video.pause();
  } else if (!capture.classList.contains('fallback')) {
    video.play().catch(error => {
      if (error.name !== 'AbortError') capture.classList.add('fallback');
    });
  }
}
video.addEventListener('error', () => capture.classList.add('fallback'));
if (video.error) capture.classList.add('fallback');
window.addEventListener('pageshow', updateVideo);

new IntersectionObserver(([entry]) => {
  videoVisible = entry.isIntersecting;
  updateMotion();
}).observe(capture);

function updateMotion() {
  cancelAnimationFrame(frame);
  updateVideo();
  motion.textContent = paused ? 'Play motion' : 'Pause motion';
  // Leave the mobile canvas static while the dashboard is in view.
  if (!paused && !document.hidden && !reduced.matches && !(compact.matches && videoVisible)) {
    frame = requestAnimationFrame(animate);
  }
}

function updatePlaybackRate() {
  // Keep the original 30 fps cadence on phones.
  video.defaultPlaybackRate = compact.matches ? 1 : 1.35;
  video.playbackRate = video.defaultPlaybackRate;
  updateMotion();
}

compact.addEventListener('change', updatePlaybackRate);
reduced.addEventListener('change', updateMotion);
new ResizeObserver(() => {
  const scale = compact.matches ? 1 : Math.min(devicePixelRatio, 2);
  terrain.width = terrain.clientWidth * scale;
  terrain.height = terrain.clientHeight * scale;
  drawMesh();
}).observe(terrain);
motion.hidden = false;
motion.addEventListener('click', () => {
  paused = !paused;
  updateMotion();
});
document.addEventListener('visibilitychange', updateMotion);
updatePlaybackRate();
