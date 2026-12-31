const motion = matchMedia('(prefers-reduced-motion: reduce)');

export function mountLastLight(stage) {
  if (stage.classList.contains('z-last-light-mounted')) return;
  const name = stage.querySelector('.z-handle');
  const handle = name?.firstChild?.textContent?.trim();
  if (!handle) return;

  const photo = document.createElement('img');
  photo.className = 'z-last-light-image';
  photo.alt = '';
  photo.decoding = 'async';
  photo.setAttribute('aria-hidden','true');

  const shade = document.createElement('div');
  shade.className = 'z-last-light-shade';
  shade.setAttribute('aria-hidden','true');

  const scene = document.createElement('div');
  scene.className = 'z-last-light-scene';
  scene.setAttribute('aria-hidden','true');

  const title = document.createElement('p');
  title.className = 'z-last-light-handle';
  title.textContent = handle;

  const canvas = document.createElement('canvas');
  canvas.className = 'z-last-light-reflection';
  scene.append(title,canvas);
  stage.classList.add('z-last-light-mounted');
  stage.prepend(photo,shade,scene);

  function light() {
    if (!stage.isConnected || stage.dataset.template !== 'last-light') return;
    stage.dataset.lastLight = motion.matches ? 'on' : 'starting';
  }
  photo.addEventListener('load',light,{once:true});
  photo.addEventListener('error',() => { stage.dataset.lastLight = 'on'; },{once:true});
  photo.addEventListener('animationend',() => { stage.dataset.lastLight = 'on'; },{once:true});
  photo.src = new URL('garage.webp',import.meta.url).href;

  const ctx = canvas.getContext('2d');
  const mirrored = document.createElement('canvas');
  const ink = mirrored.getContext('2d');
  if (!ctx || !ink) return;

  let width = 0;
  let height = 0;
  let titleWidth = 0;
  let frame = 0;
  let previous = 0;

  function paint(now) {
    ctx.clearRect(0,0,width,height);
    if (!titleWidth || !width || !height) return;
    const sourceHeight = mirrored.height;
    const reflectionHeight = height * .86;
    for (let row = 0; row < sourceHeight; row += 2) {
      const depth = row / sourceHeight;
      const ripple = Math.sin(row * .48 + now * .0028) * (1 + 2.7 * depth);
      const surface = Math.sin(row * .17 - now * .0014) * (1 + 2 * depth);
      const spread = titleWidth * (1 + .21 * depth);
      const alpha = Math.pow(1 - depth,1.55) * .64;
      const shimmer = .78 + .16 * Math.sin(row * .24 + now * .0017) + .05 * Math.sin(row * .83);
      const strip = Math.min(2,sourceHeight - row);
      ctx.globalAlpha = alpha * shimmer;
      ctx.drawImage(mirrored,0,row,mirrored.width,strip,
        (width - spread) / 2 + ripple + surface,depth * reflectionHeight,
        spread,strip / sourceHeight * reflectionHeight + .28);
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    const scale = Math.min(window.devicePixelRatio || 1,2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale,0,0,scale,0,0);

    title.style.removeProperty('--last-light-fit');
    let style = getComputedStyle(title);
    let size = Number.parseFloat(style.fontSize);
    const available = scene.clientWidth * .92;
    const naturalWidth = title.getBoundingClientRect().width;
    if (available && naturalWidth > available) {
      size = Math.round(size * available / naturalWidth);
      title.style.setProperty('--last-light-fit',size + 'px');
      style = getComputedStyle(title);
    }

    titleWidth = Math.ceil(title.getBoundingClientRect().width + size * .28);
    mirrored.width = titleWidth;
    mirrored.height = Math.ceil(size * 1.05);
    ink.translate(mirrored.width / 2,mirrored.height / 2);
    ink.scale(1,-1);
    ink.font = '700 ' + size + 'px ' + style.fontFamily;
    if ('letterSpacing' in ink) ink.letterSpacing = style.letterSpacing;
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.fillStyle = '#bbdcec';
    ink.shadowColor = '#72afc4b0';
    ink.shadowBlur = 5;
    ink.fillText(handle,0,0);
    paint(performance.now());
  }

  function animate(now) {
    if (!stage.isConnected) {
      observer.disconnect();
      motion.removeEventListener('change',syncMotion);
      document.removeEventListener('visibilitychange',syncMotion);
      return;
    }
    if (now - previous >= 33) {
      paint(now);
      previous = now;
    }
    frame = requestAnimationFrame(animate);
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    if (motion.matches) {
      stage.dataset.lastLight = 'on';
      paint(0);
    } else {
      frame = requestAnimationFrame(animate);
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.fonts.ready.then(resize);
  motion.addEventListener('change',syncMotion);
  document.addEventListener('visibilitychange',syncMotion);
  resize();
  syncMotion();
}
