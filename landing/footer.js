// The footer street: rain, lamps, the crew walking home and the Steam Clock blowing steam, drawn with the game's sprites.
const canvas = document.getElementById('street');
const ctx = canvas.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const load = (name) => new Promise((done) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = `app/sprites/${name}.png`;
});

const [clock, lamp, ...crew] = await Promise.all([
  load('beacon'), load('lamp'),
  ...[0, 1, 2, 3].flatMap((k) => ['walk1', 'walk2'].map((f) => load(`colonist_${k}_${f}`))),
]);

const H = 200;
const GROUND = 168;
let width = 0;
let drops = [];

function size() {
  const ratio = window.devicePixelRatio || 1;
  width = canvas.clientWidth;
  canvas.width = width * ratio;
  canvas.height = H * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.imageSmoothingEnabled = false;
  drops = Array.from({ length: Math.round(width / 9) }, (_, i) => ({ x: (i * 97) % width, y: (i * 53) % H, v: 150 + (i % 5) * 30 }));
}

// A sprite standing on the ground, `tall` pixels high, centred on x
function stand(img, x, tall, flip) {
  if (!img) return;
  const w = img.width * (tall / img.height);
  ctx.save();
  ctx.translate(x, GROUND - tall);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, 0, w, tall);
  ctx.restore();
}

function draw(t) {
  ctx.clearRect(0, 0, width, H);
  ctx.fillStyle = '#5c6a98';
  ctx.fillRect(0, GROUND, width, 6);
  ctx.fillStyle = '#1b2350';
  ctx.fillRect(0, GROUND + 6, width, H - GROUND - 6);
  ctx.fillStyle = '#ffd95a';
  for (let x = -((t * 20) % 56); x < width; x += 56) ctx.fillRect(x, GROUND + 18, 24, 3);

  const gap = Math.max(240, width / 4);
  for (let x = gap / 3; x < width; x += gap) {
    ctx.fillStyle = 'rgba(255,190,80,.13)';
    ctx.beginPath();
    ctx.ellipse(x, GROUND + 3, 62, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    stand(lamp, x, 84);
  }

  const mid = width / 2;
  stand(clock, mid, 140);
  for (let i = 0; i < 6; i++) {
    const age = (t * 0.45 + i / 6) % 1;
    ctx.fillStyle = `rgba(226,232,255,${0.5 * (1 - age)})`;
    ctx.beginPath();
    ctx.arc(mid + Math.sin(age * 5 + i) * 9 + age * 14, GROUND - 138 - age * 30, 4 + age * 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // two walk each way, and come back in from the other side
  for (let k = 0; k < 4; k++) {
    const back = k % 2 === 1;
    const span = width + 80;
    const run = (t * (30 + k * 6) + k * span * 0.27) % span;
    const step = Math.floor(t * 6 + k) % 2;
    stand(crew[k * 2 + step], back ? width + 40 - run : run - 40, 52, back);
  }

  ctx.fillStyle = 'rgba(160,180,255,.35)';
  for (const d of drops) ctx.fillRect((d.x - t * 20) % width + ((d.x - t * 20) % width < 0 ? width : 0), (d.y + t * d.v) % H, 1.5, 9);
}

size();
addEventListener('resize', () => { size(); if (still) draw(2); });
if (still) {
  draw(2);
} else {
  let seen = false;
  let frame = 0;
  const loop = (ms) => {
    draw(ms / 1000);
    frame = seen ? requestAnimationFrame(loop) : 0;
  };
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (seen && !frame) frame = requestAnimationFrame(loop);
  }).observe(canvas);
}
