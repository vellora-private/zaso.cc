const midnight = Date.parse('2027-01-01T00:00:00-05:00');
const colors = {
  gold: ['#ffc16e', '#ffe1a1', '#fff4d6'],
  silver: ['#a4c6f6', '#d6e5ff', '#fff4dc'],
  rose: ['#ee8e87', '#ffb398', '#ffe0b9'],
};
const opening = [
  [.15, .15, .24, 'gold', 1.1, false],
  [.60, .81, .20, 'silver', 1, false],
  [1.25, .57, .15, 'rose', .72, true],
  [2.40, .28, .34, 'gold', .88, false],
  [3.15, .90, .30, 'silver', .88, true],
  [4.15, .66, .24, 'gold', 1.12, false],
];
const finale = [
  [0, .13, .24, 'gold', 1.26, false],
  [.12, .84, .21, 'gold', 1.3, false],
  [.38, .51, .18, 'silver', 1.06, true],
  [.68, .32, .35, 'rose', 1, false],
  [.95, .69, .31, 'silver', 1.14, false],
  [1.48, .20, .18, 'gold', 1.2, true],
  [1.83, .79, .28, 'gold', 1.28, false],
];

export function mountNewYear(stage) {
  if (stage.classList.contains('zaso-new-year')) return;
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('new-year.css?v=2', import.meta.url).href;
  document.head.append(stylesheet);
  stage.classList.add('zaso-new-year');

  stage.insertAdjacentHTML('afterbegin', `
    <div class="ny-waterfront" aria-hidden="true"></div>
    <canvas class="ny-fireworks" aria-hidden="true"></canvas>
    <section class="ny-countdown" aria-label="New Year’s countdown">
      <p class="ny-date">New Year’s Eve</p>
      <h2 class="ny-year">2027</h2>
      <ul class="ny-time" aria-label="Time remaining until 2027">
        <li><strong>–</strong><small>Days</small></li>
        <li><strong>–</strong><small>Hours</small></li>
        <li><strong>–</strong><small>Minutes</small></li>
        <li><strong>–</strong><small>Seconds</small></li>
      </ul>
      <p class="ny-caption">January 1 at midnight · Eastern time</p>
    </section>`);

  const panel = stage.querySelector('.ny-countdown');
  const fields = [...panel.querySelectorAll('strong')];
  const canvas = stage.querySelector('.ny-fireworks');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let ended = false;
  let remainingBefore = -1;
  let showStart;
  let finaleIndex = 0;
  let openingIndex = 0;
  let nextLaunch = 6.5;
  let time = 0;
  let previous = 0;
  let raf = 0;
  let width, height, ratio, horizon, scale;
  const rockets = [];
  const sparks = [];
  const echoes = [];

  function clock() {
    const remaining = Math.max(0, Math.ceil((midnight - Date.now()) / 1000));
    if (remaining === remainingBefore) return;
    remainingBefore = remaining;
    if (remaining === 0) {
      ended = true;
      panel.querySelector('.ny-date').textContent = 'Happy New Year';
      panel.querySelector('.ny-time').hidden = true;
      panel.querySelector('.ny-caption').textContent = 'Welcome to 2027';
      return;
    }
    const units = [Math.floor(remaining / 86400), Math.floor(remaining / 3600) % 24,
      Math.floor(remaining / 60) % 60, remaining % 60];
    fields.forEach((field, index) => { field.textContent = String(units[index]).padStart(2, '0'); });
  }

  clock();
  if (!ended) {
    const timer = setInterval(() => {
      clock();
      if (ended) clearInterval(timer);
    }, 200);
    document.addEventListener('visibilitychange', clock);
  }
  if (!ctx) return;

  function glow(x, y, radius, tint, strength) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, 'rgba(' + tint + ',' + strength + ')');
    gradient.addColorStop(1, 'rgba(' + tint + ',0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function launch([, x, y, color, size, ring]) {
    const to = x * width;
    const from = Math.max(width * .04, Math.min(width * .96, to + (Math.random() - .5) * width * .18));
    rockets.push({from, to, top:y * height, color, size, ring, age:0,
      life:1 + Math.random() * .38, trail:[]});
  }

  function burst(rocket, x, y) {
    const size = rocket.size * scale;
    const count = Math.round((rocket.ring ? 76 : 132) * (width < 600 ? .78 : 1));
    const palette = colors[rocket.color];
    const phase = Math.random() * Math.PI * 2;
    for (let i = 0; i < count && sparks.length < 1000; i++) {
      const angle = phase + (rocket.ring ? i/count : Math.random()) * Math.PI * 2;
      const speed = 163 * size * (rocket.ring ? .76 + Math.random() * .13 : .26 + Math.random() ** .60 * .80);
      sparks.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,color:palette[i%3],
        age:0,life:1.2+Math.random()*1.7,shine:Math.random()*6.28,length:3+Math.random()*1.8,
        radius:Math.max(.56,size*(.55+Math.random()*.95))});
    }
    const tint = rocket.color === 'gold' ? '255,183,92' : rocket.color === 'rose' ? '243,130,113' : '153,192,255';
    echoes.push({x,y,tint,age:0,radius:85*size});
  }

  function schedule() {
    if (ended) {
      if (showStart === undefined) showStart = time;
      while (finaleIndex < finale.length && time-showStart >= finale[finaleIndex][0]) launch(finale[finaleIndex++]);
    } else {
      while (openingIndex < opening.length && time >= opening[openingIndex][0]) {
        if (openingIndex === 0) burst({color:'silver',size:.92,ring:false},width*.72,height*.14);
        launch(opening[openingIndex++]);
      }
    }
    if (time >= nextLaunch && (showStart === undefined || time-showStart > 4.3)) {
      const x = Math.random() < .5 ? .11+Math.random()*.21 : .67+Math.random()*.22;
      const palette = Object.keys(colors);
      launch([0,x,.17+Math.random()*.25,palette[Math.floor(Math.random()*palette.length)],.78+Math.random()*.31,Math.random()<.26]);
      nextLaunch = time + 2.5 + Math.random() * 2.3;
    }
  }

  function staticSky() {
    ctx.clearRect(0,0,width,height);
    for (const [x,y,tint] of [[.19,.24,'229,171,102'],[.82,.19,'153,192,255']]) {
      const cx=width*x,cy=height*y;
      glow(cx,cy,85*scale,tint,.12);
      ctx.strokeStyle='rgba('+tint+',.48)';
      ctx.lineWidth=1;
      for (let i=0;i<46;i++) {
        const angle=i/46*Math.PI*2;
        const radius=(58+Math.sin(i*19)*17)*scale;
        ctx.beginPath();
        ctx.moveTo(cx+Math.cos(angle)*radius*.75,cy+Math.sin(angle)*radius*.75);
        ctx.lineTo(cx+Math.cos(angle)*radius,cy+Math.sin(angle)*radius);
        ctx.stroke();
      }
    }
  }

  function frame(now) {
    const dt = previous ? Math.min(.09,(now-previous)/1000) : .016;
    previous=now;
    time+=dt;
    schedule();
    ctx.clearRect(0,0,width,height);
    ctx.globalCompositeOperation='lighter';
    ctx.lineCap='round';
    for (let i=rockets.length-1;i>=0;i--) {
      const rocket=rockets[i];
      rocket.age+=dt;
      const progress=Math.min(1,rocket.age/rocket.life);
      const x=rocket.from+(rocket.to-rocket.from)*progress;
      const y=horizon+(rocket.top-horizon)*(1-(1-progress)**1.53);
      rocket.trail.unshift([x,y]);
      if(rocket.trail.length>11)rocket.trail.pop();
      for(let j=1;j<rocket.trail.length;j++){
        ctx.globalAlpha=.82*(1-j/rocket.trail.length)**1.7;
        ctx.strokeStyle=j<4?'#fff1c4':'#d59056';
        ctx.lineWidth=j<3?1.7:.75;
        ctx.beginPath();ctx.moveTo(...rocket.trail[j-1]);ctx.lineTo(...rocket.trail[j]);ctx.stroke();
      }
      ctx.globalAlpha=1;
      glow(x,y,10,'255,181,101',.49);
      if (progress===1) { burst(rocket,x,y); rockets.splice(i,1); }
    }
    for (let i=echoes.length-1;i>=0;i--) {
      const echo=echoes[i];
      echo.age+=dt;
      if(echo.age>1.6){echoes.splice(i,1);continue;}
      const luminance=.20*Math.exp(-echo.age*4);
      glow(echo.x,echo.y,Math.max(28,echo.radius)*(1+echo.age*.17),echo.tint,luminance);
      glow(echo.x,horizon+(height-horizon)*.32,Math.max(34,echo.radius*.76),echo.tint,luminance*.47);
    }
    const drag=Math.exp(-dt*.86);
    for (let i=sparks.length-1;i>=0;i--) {
      const point=sparks[i];
      point.age+=dt;
      if(point.age>=point.life){sparks.splice(i,1);continue;}
      const x=point.x,y=point.y;
      point.vx*=drag;point.vy=point.vy*drag+dt*48*scale;
      point.x+=point.vx*dt;point.y+=point.vy*dt;
      const opacity=(1-point.age/point.life)**1.18*(.73+.27*Math.sin(point.shine+point.age*24));
      const tailX=point.x-(point.x-x)*point.length,tailY=point.y-(point.y-y)*point.length;
      ctx.strokeStyle=point.color;
      ctx.globalAlpha=opacity*.19;ctx.lineWidth=point.radius*3.7;
      ctx.beginPath();ctx.moveTo(tailX,tailY);ctx.lineTo(point.x,point.y);ctx.stroke();
      ctx.globalAlpha=opacity;ctx.lineWidth=point.radius;
      ctx.beginPath();ctx.moveTo(tailX,tailY);ctx.lineTo(point.x,point.y);ctx.stroke();
    }
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation='source-over';
    raf=requestAnimationFrame(frame);
  }

  function syncMotion() {
    cancelAnimationFrame(raf);
    previous=0;
    if(reduced.matches) staticSky();
    else if(!document.hidden) raf=requestAnimationFrame(frame);
  }

  function resize() {
    width=innerWidth;height=innerHeight;
    ratio=Math.min(devicePixelRatio||1,1.6);
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    horizon=height*.885;
    scale=Math.max(.50,Math.min(width*.95,height)/650);
    syncMotion();
  }

  document.addEventListener('visibilitychange',syncMotion);
  reduced.addEventListener('change',syncMotion);
  addEventListener('resize',resize,{passive:true});
  resize();
}
