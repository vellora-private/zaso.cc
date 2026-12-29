const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const active = new WeakMap();

function badgeIntro(theme, asset) {
  const screen = document.createElement('div');
  screen.className = 'z-lux-intro';
  screen.setAttribute('aria-hidden','true');
  screen.style.setProperty('--intro-accent',theme.accent);
  const body = document.createElement('div');
  body.className = 'z-lux-intro__body';
  const badge = document.createElement('img');
  badge.className = 'z-lux-intro__badge';
  badge.alt = '';
  badge.src = asset(theme.badge + '.webp');
  badge.addEventListener('error',() => badge.remove(),{once:true});
  const name = document.createElement('span');
  name.className = 'z-lux-intro__name';
  name.textContent = theme.brand;
  body.append(badge,name);
  screen.append(body);
  document.body.append(screen);
  const timer = setTimeout(() => screen.remove(),2000);
  const dispose = () => { clearTimeout(timer); screen.remove(); };
  screen.addEventListener('animationend',event => {
    if (event.target === screen) dispose();
  });
  return dispose;
}

function fallingLeaves(stage, asset) {
  const canvas = document.createElement('canvas');
  canvas.className = 'z-lux-leaves';
  canvas.setAttribute('aria-hidden','true');
  stage.prepend(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => canvas.remove();
  const image = new Image();
  let frame, last, width, height;
  const particles = [];

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    const scale = Math.min(window.devicePixelRatio || 1,1.65);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale,0,0,scale,0,0);
    const count = width < 550 ? 34 : 62;
    while (particles.length > count) particles.pop();
    while (particles.length < count) {
      const depth = Math.random();
      particles.push({
        x: Math.random() * width, y: Math.random() * height, depth,
        angle: Math.random() * 2 * Math.PI, phase: Math.random() * Math.PI * 2,
        spin: (Math.random()-.5) * 1.5,
      });
    }
  }

  function draw(now) {
    frame = 0;
    if (document.hidden || motion.matches || !stage.isConnected) return;
    const dt = last ? Math.min(.05,(now-last)/1000) : 0;
    last = now;
    ctx.clearRect(0,0,width,height);
    for (const leaf of particles) {
      const size = 13 + leaf.depth * 27;
      leaf.y += (26 + leaf.depth * 54) * dt;
      leaf.x += Math.sin(now*.0014+leaf.phase) * (10 + leaf.depth * 16) * dt;
      leaf.angle += leaf.spin * dt;
      if (leaf.y > height + size) { leaf.y = -size; leaf.x = Math.random() * width; }
      const flip = .4 + .6 * Math.abs(Math.cos(now*.001+leaf.phase));
      ctx.save();
      ctx.globalAlpha = .36 + .52 * leaf.depth;
      ctx.translate(leaf.x,leaf.y);
      ctx.rotate(leaf.angle);
      ctx.scale(flip,1);
      ctx.drawImage(image,-size/2,-size/2,size,size);
      ctx.restore();
    }
    frame = requestAnimationFrame(draw);
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    if (image.naturalWidth && !motion.matches && !document.hidden) {
      frame = requestAnimationFrame(draw);
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  image.addEventListener('load',sync,{once:true});
  image.src = asset('leaf.webp');
  document.addEventListener('visibilitychange',sync);
  motion.addEventListener('change',sync);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    image.removeEventListener('load',sync);
    document.removeEventListener('visibilitychange',sync);
    motion.removeEventListener('change',sync);
    canvas.remove();
  };
}

export function mountLuxury(stage,theme,options={}) {
  active.get(stage)?.();
  const asset = options.asset || (name => new URL(name,import.meta.url).href);
  const dispose = theme.leaves
    ? fallingLeaves(stage,asset)
    : motion.matches || options.intro === false ? () => {} : badgeIntro(theme,asset);
  active.set(stage,dispose);
  return dispose;
}
