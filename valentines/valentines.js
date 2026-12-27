const shades = [
  ['#ed8fa5','#8b2945','#3d0e24'],
  ['#c86683','#752039','#310918'],
  ['#f2acb3','#a93c59','#5a1631'],
];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function mountValentines(stage) {
  if (stage.classList.contains('zaso-valentines')) return;
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('valentines.css?v=1',import.meta.url).href;
  document.head.append(stylesheet);
  stage.classList.add('zaso-valentines');
  const backdrop = document.createElement('div');
  backdrop.className = 'valentine-backdrop';
  backdrop.setAttribute('aria-hidden','true');
  const canvas = document.createElement('canvas');
  canvas.className = 'valentine-petals';
  canvas.setAttribute('aria-hidden','true');
  stage.prepend(backdrop,canvas);
  const ctx=canvas.getContext('2d');
  if (!ctx) return;

  let width=0,height=0,last=0,time=0,frame=0;
  let pointer=null;
  let petals=[];
  const shape=new Path2D('M0 1.35C-.45 1.22-1.15 .63-1.07-.19C-1.01-.84-.7-1.32-.21-.94C.08-1.24.66-1 .92-.6C1.17-.14.74.88 0 1.35Z');
  const veins=new Path2D('M0 1.25C.18.59-.08-.18-.21-.86M0 .83C-.24.43-.58.07-.78-.34');

  function createPetal() {
    const depth=.25+Math.random()*.75;
    return {
      x:Math.random()*width,y:Math.random()*height,size:5+depth*10,
      speed:12+depth*22,depth,phase:Math.random()*Math.PI*2,
      driftX:0,driftY:0,
      spin:.42+Math.random()*.75,direction:Math.random()<.5?-1:1,
      tone:Math.floor(Math.random()*shades.length),
    };
  }

  function paint(petal,elapsed) {
    const tumble=petal.phase+elapsed*petal.spin;
    const fold=Math.max(.12,Math.abs(Math.cos(tumble)));
    const windTilt=Math.max(-.56,Math.min(.56,petal.driftX*.0025));
    const yaw=Math.sin(tumble*.64)*.94+petal.direction*.31+windTilt;
    const color=shades[petal.tone];
    ctx.save();
    ctx.translate(petal.x,petal.y);
    ctx.rotate(yaw);
    ctx.scale(fold*petal.size,petal.size);
    ctx.globalAlpha=(.25+petal.depth*.57)*(.69+.31*fold);
    const gradient=ctx.createLinearGradient(-.75,-.86,.82,.87);
    gradient.addColorStop(0,color[0]);
    gradient.addColorStop(.33,color[1]);
    gradient.addColorStop(1,color[2]);
    ctx.fillStyle=gradient;
    ctx.fill(shape);
    ctx.strokeStyle='#f3a7b463';
    ctx.lineWidth=.035;
    ctx.stroke(veins);
    ctx.restore();
  }

  function render(now) {
    const delta=last?Math.min(.065,(now-last)/1000):.016;
    last=now;
    time+=delta;
    const damping=Math.exp(-delta*3.1);
    ctx.clearRect(0,0,width,height);
    for (const petal of petals) {
      petal.driftX*=damping;
      petal.driftY*=damping;
      if(pointer){
        const dx=petal.x-pointer.x,dy=petal.y-pointer.y;
        const distance=Math.hypot(dx,dy);
        if(distance>0&&distance<74){
          const push=(1-distance/74)**2*920*delta*petal.depth;
          petal.driftX+=dx/distance*push;
          petal.driftY+=dy/distance*push;
        }
      }
      petal.y+=(petal.speed*(.88+.12*Math.cos(time+petal.phase))+petal.driftY)*delta;
      petal.x+=(Math.cos(time*.73+petal.phase)*14+petal.direction*4+petal.driftX)*delta;
      if(petal.y>height+24){
        petal.y=-25;
        petal.x=Math.random()*width;
        petal.driftX=petal.driftY=0;
      }
      if(petal.x>width+24)petal.x=-24;
      else if(petal.x<-24)petal.x=width+24;
      paint(petal,time);
    }
    frame=requestAnimationFrame(render);
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    last=0;
    pointer=null;
    if(reducedMotion.matches){
      ctx.clearRect(0,0,width,height);
      petals.slice(0,5).forEach(petal=>paint(petal,0));
    }else if(!document.hidden){
      frame=requestAnimationFrame(render);
    }
  }

  function resize() {
    const oldWidth=width,oldHeight=height;
    width=innerWidth;height=innerHeight;
    const ratio=Math.min(1.75,devicePixelRatio||1);
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const count=width<=620?32:60;
    if(oldWidth&&oldHeight){
      for(const petal of petals){petal.x*=width/oldWidth;petal.y*=height/oldHeight;}
      petals.length=Math.min(petals.length,count);
    }
    while(petals.length<count)petals.push(createPetal());
    syncMotion();
  }

  function sweepPetals(event){
    if(event.pointerType!=='mouse'||reducedMotion.matches)return;
    const next={x:event.clientX,y:event.clientY,time:event.timeStamp};
    const previous=pointer;
    pointer=next;
    if(!previous||next.time-previous.time>180)return;
    const dx=next.x-previous.x,dy=next.y-previous.y;
    const travel=Math.hypot(dx,dy);
    if(travel<1)return;
    const directionX=dx/travel,directionY=dy/travel;
    const force=Math.min(168,travel*3.8);
    for(const petal of petals){
      const along=Math.max(0,Math.min(travel,
        (petal.x-previous.x)*directionX+(petal.y-previous.y)*directionY));
      const awayX=petal.x-(previous.x+directionX*along);
      const awayY=petal.y-(previous.y+directionY*along);
      const distance=Math.hypot(awayX,awayY);
      const radius=95+petal.size;
      if(distance>=radius)continue;
      const spillX=distance>1?awayX/distance:-directionY;
      const spillY=distance>1?awayY/distance:directionX;
      const impulse=(1-distance/radius)**1.65*force*(.47+.53*petal.depth);
      petal.driftX+=(directionX*.95+spillX*.6)*impulse;
      petal.driftY+=(directionY*.95+spillY*.6)*impulse;
      const speed=Math.hypot(petal.driftX,petal.driftY);
      if(speed>290){
        petal.driftX*=290/speed;
        petal.driftY*=290/speed;
      }
    }
  }

  window.addEventListener('pointermove',sweepPetals,{passive:true});
  window.addEventListener('pointerout',event=>{
    if(!event.relatedTarget)pointer=null;
  });
  window.addEventListener('blur',()=>{pointer=null;});
  addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',syncMotion);
  reducedMotion.addEventListener('change',syncMotion);
  resize();
}
