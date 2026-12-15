const urlFor=name=>new URL(name,import.meta.url).href;

async function meshBytes(url) {
  const response=await fetch(url);
  if(!response.ok||!response.body)throw Error('Could not load '+url);
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function mountChristmas(stage,{music=true}={}) {
  if(stage.classList.contains('zaso-christmas'))return;
  stage.classList.add('zaso-christmas');
  const stylesheet=document.createElement('link');
  stylesheet.rel='stylesheet';
  stylesheet.href=urlFor('christmas.css?v=christmas-picker-1');
  document.head.append(stylesheet);
  stage.insertAdjacentHTML('afterbegin',`
    <div class="winter-village" aria-hidden="true"></div>
    <canvas class="winter-canvas" id="winterSnow" aria-hidden="true"></canvas>
    <canvas class="winter-canvas" id="winterModels" aria-hidden="true"></canvas>
    <canvas class="winter-canvas" id="santaWake" aria-hidden="true"></canvas>
    <canvas class="winter-canvas" id="santaFlight" aria-hidden="true"></canvas>
    <div class="winter-wire" aria-hidden="true"><canvas id="winterGarland"></canvas></div>
  `);
  if(music){
    const player=document.createElement('audio');
    player.id='song';
    player.autoplay=true;
    player.loop=true;
    player.preload='auto';
    player.src=urlFor('last-christmas.mp3');
    document.body.append(player);

    {
      const song=player;
      song.volume=.55;
      const interaction=['pointerup','touchend','keydown'];
      function startSong(){
        if(!song.paused)return;
        song.play().catch(error=>{
          if(error.name==='NotAllowedError'&&song.paused)song.dataset.playback='blocked';
        });
      }
      song.addEventListener('playing',()=>{
        song.dataset.playback='playing';
        for(const event of interaction)window.removeEventListener(event,startSong,true);
      },{once:true});
      for(const event of interaction)window.addEventListener(event,startSong,true);
      window.addEventListener('pageshow',startSong);
      window.addEventListener('focus',startSong);
      document.addEventListener('visibilitychange',()=>{
        if(!document.hidden)startSong();
      });
      startSong();
    }
  }
  {
  const wire=document.querySelector('.winter-wire');
  const colors=['#ff3454','#20ff9b','#54a7ff','#ffd33a','#ff55cd','#53eaff'];
  for(let i=0;i<34;i++){
    const light=document.createElement('i');
    light.className='winter-bulb';
    const position=2*(i+.5)/34-1;
    light.style.setProperty('--hang',(14+24*(1-position*position))+'px');
    light.style.setProperty('--twinkle',(-i*.31)+'s');
    const color=colors[(i*7+Math.floor(i/6))%colors.length];
    light.style.setProperty('--light',color);
    light.style.setProperty('--glow',color+'76');
    light.style.setProperty('--pulse',(2.9+(i%7)*.29)+'s');
    wire.append(light);
  }
  function paintGarland(){
    const canvas=document.querySelector('#winterGarland');
    const width=innerWidth;
    const scale=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(width*scale);
    canvas.height=Math.round(79*scale);
    const g=canvas.getContext('2d');
    g.scale(scale,scale);
    const arc=x=>8+24*(1-Math.pow(2*x/width-1,2));
    const colors=['#102724','#19392f','#294a38','#375a3d','#435843','#787354'];
    function stroke(x,y,xx,yy,color,line){
      g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.lineWidth=line;g.strokeStyle=color;g.stroke();
    }
    for(let i=0;i<width+10;i+=4){
      const y=arc(i);
      const h=13+Math.cos(i*36)*4;
      for(let k=0;k<8;k++){
        const a=k*.77+i*.13;
        stroke(i,y,i+Math.cos(a)*h,y+Math.sin(a)*h,colors[(k+Math.floor(i/4))%colors.length],1.4);
      }
      if(i%44===0){
        for(let k=0;k<3;k++){
          g.fillStyle=k?'#a53243':'#e05b61';
          g.beginPath();g.arc(i+4*k,y-3*Math.sin(k*2),2.5,0,Math.PI*2);g.fill();
        }
      }
    }
    for(const x of [.095*width,.5*width,.905*width]){
      const y=arc(x)+1;
      g.fillStyle='#721c36';
      g.beginPath();g.moveTo(x,y-1);g.bezierCurveTo(x-30,y-26,x-38,y-2,x-24,y+5);
      g.quadraticCurveTo(x-11,y+7,x,y);g.bezierCurveTo(x+34,y-20,x+39,y+7,x+17,y+10);
      g.quadraticCurveTo(x+8,y+10,x,y);g.fill();
      g.fillStyle='#a22f47';
      g.beginPath();g.moveTo(x-4,y);g.lineTo(x-18,y+24);g.lineTo(x-7,y+20);g.lineTo(x-3,y+28);g.lineTo(x+6,y+2);g.lineTo(x+22,y+25);g.lineTo(x+21,y+16);g.lineTo(x+28,y+19);g.closePath();g.fill();
      g.fillStyle='#d48a75';g.beginPath();g.ellipse(x,y,5,4,-.2,0,Math.PI*2);g.fill();
    }
  }
  addEventListener('resize',paintGarland);
  paintGarland();
  }
  {
  const crystalCanvas=document.querySelector('#winterSnow');
  const craftCanvas=document.querySelector('#winterModels');
  const crystal=crystalCanvas.getContext('2d');
  const gl=craftCanvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const encoded={
    plow:urlFor('snowplow.mesh')
  };
  let w,h,dpr;
  let models=null;
  let sprites=null;
  const start=performance.now();
  const firstPass=15, interval=30, passLength=4.5;
  function resizeWinter(){
    w=innerWidth;h=innerHeight;dpr=Math.min(devicePixelRatio||1,1.6);
    for(const canvas of [crystalCanvas,craftCanvas]){
      canvas.width=Math.round(w*dpr);
      canvas.height=Math.round(h*dpr);
    }
    crystal.setTransform(dpr,0,0,dpr,0,0);
    gl?.viewport(0,0,craftCanvas.width,craftCanvas.height);
  }
  addEventListener('resize',resizeWinter);
  resizeWinter();

  function shader(type,code){
    const compiled=gl.createShader(type);
    gl.shaderSource(compiled,code);
    gl.compileShader(compiled);
    if(!gl.getShaderParameter(compiled,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(compiled));
    return compiled;
  }
  async function loadModels(){
    if(!gl)throw Error('WebGL unavailable');
    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,`
      attribute vec3 position;
      attribute vec3 normal;
      attribute vec4 material;
      uniform vec2 viewport;
      uniform vec2 center;
      uniform vec3 angles;
      uniform float scale;
      varying vec3 surfaceNormal;
      varying vec4 color;
      varying vec3 view;
      vec3 rotate(vec3 p){
        float cz=cos(angles.x),sz=sin(angles.x);
        float cy=cos(angles.y),sy=sin(angles.y);
        float cx=cos(angles.z),sx=sin(angles.z);
        vec3 q=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy);
        vec3 r=vec3(q.x*cz-q.y*sz,q.x*sz+q.y*cz,q.z);
        return vec3(r.x,r.z*cx+r.y*sx,r.y*cx-r.z*sx);
      }
      void main(){
        vec3 p=rotate(position);
        surfaceNormal=rotate(normal);
        color=material;
        view=p;
        float perspective=1.0+.11*p.z;
        vec2 units=vec2(2.0*scale/viewport.x,2.0*scale/viewport.y);
        vec2 anchor=vec2(2.0*center.x/viewport.x-1.0,1.0-2.0*center.y/viewport.y);
        gl_Position=vec4(anchor*perspective+p.xy*units,p.z*0.21,perspective);
      }
    `));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying vec3 surfaceNormal;
      varying vec4 color;
      varying vec3 view;
      void main(){
        vec3 n=normalize(surfaceNormal);
        vec3 key=normalize(vec3(-.52,.76,-.68));
        vec3 blue=normalize(vec3(.55,.34,.56));
        vec3 v=normalize(vec3(0.0,0.04,-6.0)-view);
        float front=max(dot(n,key),0.0);
        float rim=pow(1.0-max(dot(n,v),0.0),2.4);
        float spec=pow(max(dot(n,normalize(key+v)),0.0),mix(11.0,43.0,color.a))*color.a;
        vec3 tone=color.rgb;
        vec3 lit=tone*(.33+.73*front)+tone*vec3(.22,.34,.76)*max(dot(n,blue),0.0)*.45;
        lit+=vec3(1.0,.88,.7)*spec*.66+vec3(.34,.43,.94)*rim*.30;
        gl_FragColor=vec4(pow(clamp(lit,0.0,1.0),vec3(.79)),1.0);
      }
    `));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    const position=gl.getAttribLocation(program,'position');
    const normal=gl.getAttribLocation(program,'normal');
    const material=gl.getAttribLocation(program,'material');
    const loc=Object.fromEntries(['viewport','center','angles','scale'].map(n=>[n,gl.getUniformLocation(program,n)]));
    for(const attribute of [position,normal,material])gl.enableVertexAttribArray(attribute);
    const assets=Object.fromEntries(await Promise.all(Object.entries(encoded).map(async ([name,data])=>{
      const vertices=await meshBytes(data);
      const buffer=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
      return [name,{buffer,count:vertices.byteLength/56}];
    })));
    return {
      draw(name,x,y,scale,yaw,bank,pitch){
        const mesh=assets[name];
        gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
        gl.vertexAttribPointer(position,3,gl.FLOAT,false,56,0);
        gl.vertexAttribPointer(normal,3,gl.FLOAT,false,56,12);
        gl.vertexAttribPointer(material,4,gl.FLOAT,false,56,24);
        gl.uniform2f(loc.viewport,w,h);
        gl.uniform2f(loc.center,x,y);
        gl.uniform3f(loc.angles,yaw,bank,pitch);
        gl.uniform1f(loc.scale,scale);
        gl.drawArrays(gl.TRIANGLES,0,mesh.count);
      }
    };
  }
  loadModels().then(value=>{models=value}).catch(error=>{
    console.warn('Christmas 3D preview:',error.message);
    const plow=new Image();
    plow.src=urlFor('snowplow.webp');
    plow.decode().then(()=>{sprites={plow}}).catch(console.warn);
  });

  const rand=i=>{const n=Math.sin(i*78.233)*43758.5453;return n-Math.floor(n)};
  const flakes=Array.from({length:155},(_,i)=>[rand(i+952),rand(i+442),rand(i+219),rand(i+880)]);
  function dot(x,y,r,color){
    crystal.beginPath();crystal.arc(x,y,r,0,Math.PI*2);crystal.fillStyle=color;crystal.fill();
  }
  function line(points,color,size){
    crystal.beginPath();
    points.forEach(([x,y],i)=>i?crystal.lineTo(x,y):crystal.moveTo(x,y));
    crystal.strokeStyle=color;crystal.lineWidth=size;crystal.stroke();
  }
  function snow(t,passed){
    const duration=reduceMotion.matches?0:t;
    for(const [a,b,c,d] of flakes){
      const x=(a*w+Math.sin(duration*.45+c*6.2)*(7+d*24)+duration*(10+d*14))%w;
      const y=(b*h+duration*(17+c*54))%h;
      const radius=.55+c*c*2.85;
      dot(x,y,radius,'rgba(239,244,255,'+(.18+d*.55)+')');
      if(radius>2.9&&d>.72)dot(x,y,radius*2.1,'rgba(233,240,255,.07)');
    }
    const plowing=passed>=0&&passed<passLength;
    const fill=Number.isFinite(passed)?(passed-passLength)/(interval-passLength):t/firstPass;
    const accumulation=plowing?1:Math.max(0,Math.min(1,fill));
    const level=Math.min(92,h*.122)*accumulation;
    const plowX=-112+(w+200)*passed/passLength;
    const edge=plowing?Math.min(w,Math.max(0,plowX+55)):0;
    if(level>1&&edge<w){
      const heightAt=x=>level*(.73+.18*Math.sin(x/w*10)+.09*Math.sin(x/w*24+2));
      const shade=crystal.createLinearGradient(0,h-level,0,h);
      shade.addColorStop(0,'#f9f9ff');shade.addColorStop(.47,'#e4edff');shade.addColorStop(1,'#9badcf');
      crystal.beginPath();crystal.moveTo(edge,h);crystal.lineTo(edge,h-heightAt(edge)*.45);
      for(let x=edge+8;x<w;x+=8)crystal.lineTo(x,h-heightAt(x));
      crystal.lineTo(w,h-heightAt(w));crystal.lineTo(w,h);crystal.closePath();
      crystal.fillStyle=shade;crystal.fill();
    }
    if(plowing&&(models||sprites)){
      const scale=Math.min(w*.117,55);
      if(models)models.draw('plow',plowX,h-scale*.74,scale,-.17,.022*Math.sin(passed*11),.30);
      else{
        const span=scale*3.1;
        const tall=span*sprites.plow.height/sprites.plow.width;
        crystal.drawImage(sprites.plow,plowX-scale*1.2,h-tall,span,tall);
      }
      for(let i=0;i<30;i++){
        const s=(passed*1.15+i/17)%1;
        dot(plowX+scale*(1.45+s*(1+rand(i)*.6)),h-9-Math.sin(s*Math.PI)*(10+rand(i+16)*26),.7+2*(1-s),'rgba(230,237,255,'+(1-s)+')');
      }
    }
  }
  function winterFrame(now){
    const t=(now-start)/1000;
    const automatic=t>=firstPass?firstPass+Math.floor((t-firstPass)/interval)*interval:-Infinity;
    const passed=t-automatic;
    crystal.clearRect(0,0,w,h);
    if(gl)gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    snow(t,passed);
    requestAnimationFrame(winterFrame);
  }
  requestAnimationFrame(winterFrame);
  }
  // Santa Claus Character, Christmas Reindeer, Wooden Santa Sleigh, and Santa Toy Sack by Mint, CC0 1.0.
  {
    const canvas = document.querySelector('#santaFlight');
    const wakeCanvas = document.querySelector('#santaWake');
    const wake = wakeCanvas.getContext('2d');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const sources = {
      santa: urlFor('santa.mesh'),
      deer: urlFor('deer.mesh'),
      sleigh: urlFor('sleigh.mesh'),
      sack: urlFor('sack.mesh')
    };
    const textures = {
      albedoMap: urlFor('santa-color.webp'),
      surfaceMap: urlFor('santa-surface.webp'),
      normalMap: urlFor('santa-normal.webp')
    };
    const fallback = new Image();
    fallback.src = urlFor('santa-fallback.webp');
    const fallbackFrames=[584, 355, -133, -233.39999999999998];
    const gl = canvas.getContext('webgl', {
      alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: 'low-power'
    });
    let width, height, pixelRatio;
    let renderer;
    let flightStart;
    let inForeground=false;
    const passSeconds = 10.8;
    const intervalSeconds = 18;
    const zero = [0,0,0,0];
    const origin = [0,0,0];
    const waist = [-.39,-.24];
    const reinGrip = [.423,.238,.224];
    const foreCycle = [
      [.70,-.12], [.38,-.09], [-.27,-.18], [-.62,-.79], [-.17,-1.25], [.61,-.72],
    ];
    const hindCycle = [
      [-.61,.20], [-.38,.61], [.35,1.03], [.79,.36], [.38,.11], [-.26,.13],
    ];
    const rate = 120;
    const samples = buildFlight();
    const lanes = [
      {position: [2.86,.06,.49], delay: .16},
      {position: [2.49,.025,-.49], delay: 0},
    ];

    function resizeFlight() {
      width = innerWidth;
      height = innerHeight;
      pixelRatio = Math.min(devicePixelRatio || 1, 1.65);
      for (const layer of [canvas, wakeCanvas]) {
        layer.width = Math.round(width * pixelRatio);
        layer.height = Math.round(height * pixelRatio);
      }
      wake.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      gl?.viewport(0, 0, canvas.width, canvas.height);
    }
    addEventListener('resize', resizeFlight);
    resizeFlight();

    const vertexSource = String.raw`
      attribute vec3 position;
      attribute vec3 normal;
      attribute vec2 uv;
      uniform vec2 viewport;
      uniform vec2 center;
      uniform vec3 rotation;
      uniform vec3 offset;
      uniform float scale;
      uniform float objectKind;
      uniform vec4 body;
      uniform vec4 frontLegs;
      uniform vec4 hindLegs;
      uniform vec4 rider;
      uniform float headYaw;
      uniform float teamRoll;
      varying vec3 surfacePosition;
      varying vec3 worldPosition;
      varying vec3 surfaceNormal;
      varying vec2 texcoord;

      vec2 turn(vec2 p, float angle) {
        float c=cos(angle), s=sin(angle);
        return mat2(c,s,-s,c)*p;
      }

      void main() {
        vec3 point=position;
        vec3 n=normal;
        if(objectKind==1.0) {
          float front=step(-.15,point.x);
          vec2 hip=mix(vec2(-.47,-.235),vec2(.16,-.22),front);
          vec2 knee=mix(vec2(-.55,-.56),vec2(.13,-.565),front);
          vec4 legs=mix(hindLegs,frontLegs,front);
          vec2 angles=mix(legs.xy,legs.zw,step(point.z,0.0));
          float lower=1.0-smoothstep(knee.y-.092,knee.y+.065,point.y);
          float leg=1.0-smoothstep(-.42,-.205,point.y);
          vec2 bent=knee+turn(point.xy-knee,angles.y*lower);
          bent=hip+turn(bent-hip,angles.x);
          point.xy=mix(point.xy,bent,leg);
          n.xy=turn(n.xy,leg*(angles.x+angles.y*lower));
          float head=smoothstep(-.02,.24,point.y)*smoothstep(.085,.27,point.x);
          point.xy=vec2(.24,.05)+turn(point.xy-vec2(.24,.05),body.w*head);
          n.xy=turn(n.xy,body.w*head);
          point.xy=turn(point.xy,body.z);
          n.xy=turn(n.xy,body.z);
        }
        if(objectKind==2.0) {
          float head=smoothstep(.49,.65,position.y);
          point.xz=vec2(-.36,0.0)+turn(point.xz-vec2(-.36,0.0),headYaw*head);
          n.xz=turn(n.xz,headYaw*head);
          point.xy=vec2(-.36,.51)+turn(point.xy-vec2(-.36,.51),rider.w*head);
          n.xy=turn(n.xy,rider.w*head);
        }
        if(objectKind==2.0||objectKind==3.0) {
          vec2 waist=vec2(-.39,-.24);
          point.xy=waist+turn(point.xy-waist,rider.z);
          n.xy=turn(n.xy,rider.z);
        }
        if(body.x!=0.0||teamRoll!=0.0) {
          point.xy=turn(point.xy,body.x);
          n.xy=turn(n.xy,body.x);
          point.yz=turn(point.yz,teamRoll);
          n.yz=turn(n.yz,teamRoll);
        }
        point+=offset;
        worldPosition=point;
        point.xz=turn(point.xz,-rotation.x);
        n.xz=turn(n.xz,-rotation.x);
        point.yz=turn(point.yz,rotation.z);
        n.yz=turn(n.yz,rotation.z);
        point.xy=turn(point.xy,rotation.y);
        n.xy=turn(n.xy,rotation.y);
        surfacePosition=point;
        surfaceNormal=n;
        texcoord=uv;
        float depth=1.0+point.z*.115;
        vec2 anchor=vec2(2.0*center.x/viewport.x-1.0,1.0-2.0*center.y/viewport.y);
        gl_Position=vec4(anchor*depth+point.xy*(2.0*scale/viewport),point.z*.24,depth);
      }
    `;
    const fragmentSource = String.raw`
      #extension GL_OES_standard_derivatives : enable
      precision highp float;
      uniform sampler2D albedoMap;
      uniform sampler2D surfaceMap;
      uniform sampler2D normalMap;
      uniform float lightMix;
      uniform float rope;
      uniform float objectKind;
      varying vec3 surfacePosition;
      varying vec3 worldPosition;
      varying vec3 surfaceNormal;
      varying vec2 texcoord;

      vec3 shadingNormal(vec3 n) {
        vec3 px=dFdx(surfacePosition);
        vec3 py=dFdy(surfacePosition);
        vec2 tx=dFdx(texcoord);
        vec2 ty=dFdy(texcoord);
        vec3 tangent=cross(py,n)*tx.x+cross(n,px)*ty.x;
        vec3 bitangent=cross(py,n)*tx.y+cross(n,px)*ty.y;
        float span=max(dot(tangent,tangent),dot(bitangent,bitangent));
        vec3 map=texture2D(normalMap,texcoord).xyz*2.0-1.0;
        map.xy*=.66;
        mat3 frame=mat3(tangent*inversesqrt(max(span,1e-12)),bitangent*inversesqrt(max(span,1e-12)),n);
        return normalize(frame*map);
      }

      vec3 directLight(vec3 n, vec3 v, vec3 l, vec3 radiance, vec3 base, float metal, float rough) {
        vec3 halfVector=normalize(v+l);
        float nl=max(dot(n,l),0.0), nv=max(dot(n,v),.08);
        float nh=max(dot(n,halfVector),0.0), vh=max(dot(v,halfVector),0.0);
        vec3 f0=mix(vec3(.045),base,metal);
        vec3 fresnel=f0+(1.0-f0)*pow(1.0-vh,5.0);
        float a=rough*rough, a2=a*a;
        float ndf=a2/max(.008,3.141593*pow(nh*nh*(a2-1.0)+1.0,2.0));
        float k=pow(rough+1.0,2.0)*.125;
        float visibility=(nv/(nv*(1.0-k)+k))*(nl/(nl*(1.0-k)+k));
        vec3 diffuse=(1.0-fresnel)*(1.0-metal)*base*.3183;
        return (diffuse+fresnel*ndf*visibility/max(.16,4.0*nv*nl))*radiance*nl;
      }

      void main() {
        vec3 n=normalize(surfaceNormal);
        if(rope<.5)n=shadingNormal(n);
        vec3 selected=texture2D(albedoMap,texcoord).rgb;
        if(rope>.5)selected=vec3(.49,.286,.146);
        if(rope>1.5)selected=vec3(.58,.060,.083);
        if(rope>2.5)selected=vec3(.92,.87,.79);
        if(rope>3.5)selected=vec3(.84,.56,.43);
        vec3 base=pow(selected,vec3(2.2));
        vec3 maps=rope>.5?vec3(1.0,.75,.0):texture2D(surfaceMap,texcoord).rgb;
        float rough=clamp(maps.g,.25,.88);
        if(objectKind==2.0) {
          float velvet=smoothstep(.10,.32,selected.r-selected.g);
          float strand=sin(texcoord.x*4070.0+texcoord.y*1672.0)*sin(texcoord.y*3482.0-texcoord.x*811.0);
          float detail=1.0-smoothstep(.00025,.00075,max(length(dFdx(texcoord)),length(dFdy(texcoord))));
          base*=1.0+strand*detail*(.032+.043*velvet);
          rough=mix(rough,.82,velvet*.74);
        }
        float metal=maps.b*.76;
        vec3 v=normalize(vec3(0,0,-8)-surfacePosition);
        vec3 ambient=mix(vec3(.32,.22,.20),vec3(.40,.52,.77),n.y*.5+.5);
        float occlusion=mix(.65,1.0,maps.r);
        vec3 color=base*ambient*occlusion*(1.0-metal*.30);
        color+=directLight(n,v,normalize(vec3(.54,.73,.42)),vec3(2.12,2.46,3.20),base,metal,rough);
        color+=directLight(n,v,normalize(vec3(-.48,-.34,-.81)),vec3(2.38,1.41,.76)*lightMix,base,metal,rough);
        color+=directLight(n,v,normalize(vec3(.28,.34,-.89)),vec3(1.80,1.84,2.15),base,metal,rough);
        float coatShadow=mix(.76,1.0,smoothstep(-.36,.43,worldPosition.y));
        float edge=pow(1.0-max(dot(n,v),0.0),4.0);
        color=color*coatShadow+base*vec3(.24,.40,.85)*edge*.29;
        color=1.0-exp(-1.12*color);
        gl_FragColor=vec4(pow(color,vec3(.4545)),1.0);
      }
    `;

    async function loadGeometry(url) {
      const bytes=await meshBytes(url);
      const sizes=new Uint32Array(bytes,0,2);
      return {
        vertices: new Float32Array(bytes,8,sizes[0]*8),
        indices: new Uint16Array(bytes,8+sizes[0]*32,sizes[1])
      };
    }

    async function loadRenderer() {
      if(!gl?.getExtension('OES_standard_derivatives'))throw Error('WebGL texture derivatives unavailable');
      const program=gl.createProgram();
      for(const [kind,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
        const shader=gl.createShader(kind);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      const attributes=['position','normal','uv'].map(name=>gl.getAttribLocation(program,name));
      const uniforms=Object.fromEntries([
        'viewport','center','rotation','offset','scale','objectKind','body','frontLegs','hindLegs','rider','headYaw','teamRoll','lightMix','rope',
        ...Object.keys(textures)
      ].map(name=>[name,gl.getUniformLocation(program,name)]));
      const [geometry,images]=await Promise.all([
        Promise.all(Object.entries(sources).map(async ([name,data])=>[name,await loadGeometry(data)])),
        Promise.all(Object.entries(textures).map(async ([name,url])=>{
          const picture=new Image();
          picture.src=url;
          await picture.decode();
          return [name,picture];
        }))
      ]);
      gl.useProgram(program);
      gl.enable(gl.DEPTH_TEST);
      for(const [unit,[name,picture]] of images.entries()) {
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,picture);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
        if(anisotropy)gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform1i(uniforms[name],unit);
      }
      const meshes=Object.fromEntries(geometry.map(([name,{vertices,indices}])=>{
        const vertex=gl.createBuffer();
        const index=gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
        gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
        return [name,{vertex,index,count:indices.length}];
      }));
      const armVertex=gl.createBuffer();
      const ropeVertex=gl.createBuffer();
      const ropeIndex=gl.createBuffer();
      const sections=16, sides=5;
      const lineVertices=new Float32Array((sections+1)*sides*8);
      const lineFaces=[];
      for(let row=0;row<sections;row++)for(let side=0;side<sides;side++) {
        const a=row*sides+side,b=row*sides+(side+1)%sides;
        lineFaces.push(a,a+sides,b,a+sides,b+sides,b);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ropeIndex);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(lineFaces),gl.STATIC_DRAW);

      function draw(mesh,kind,offset,body,rope,front=zero,hind=zero,rider=zero,headYaw=0,roll=0) {
        gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertex);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);
        attributes.forEach((location,i)=>{
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location,i===2?2:3,gl.FLOAT,false,32,i*12);
        });
        gl.uniform3fv(uniforms.offset,offset);
        gl.uniform4fv(uniforms.body,body);
        gl.uniform4fv(uniforms.frontLegs,front);
        gl.uniform4fv(uniforms.hindLegs,hind);
        gl.uniform4fv(uniforms.rider,rider);
        gl.uniform1f(uniforms.headYaw,headYaw);
        gl.uniform1f(uniforms.teamRoll,roll);
        gl.uniform1f(uniforms.objectKind,kind);
        gl.uniform1f(uniforms.rope,rope);
        gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
      }

      function tether(start,end,sag,lateral,radius) {
        for(let row=0;row<=sections;row++) {
          const t=row/sections;
          const curve=4*t*(1-t);
          const x=start[0]+(end[0]-start[0])*t;
          const y=start[1]+(end[1]-start[1])*t-curve*sag;
          const z=start[2]+(end[2]-start[2])*t+curve*lateral;
          for(let side=0;side<sides;side++) {
            const angle=side/sides*Math.PI*2;
            const ny=Math.cos(angle),nz=Math.sin(angle);
            const i=(row*sides+side)*8;
            lineVertices.set([x,y+ny*radius,z+nz*radius,0,ny,nz,0,0],i);
          }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER,ropeVertex);
        gl.bufferData(gl.ARRAY_BUFFER,lineVertices,gl.DYNAMIC_DRAW);
        draw({vertex:ropeVertex,index:ropeIndex,count:lineFaces.length},0,origin,zero,1);
      }

      function drawArm(time,raise,lean,sled,tilt,roll) {
        const arm=santaArms(time,raise);
        const vertices=[];
        for(const segment of arm)for(const {point,normal} of segment){
          vertices.push(...point,...normal,0,0);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER,armVertex);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.DYNAMIC_DRAW);
        attributes.forEach((location,i)=>{
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location,i===2?2:3,gl.FLOAT,false,32,i*12);
        });
        gl.uniform3fv(uniforms.offset,sled);
        gl.uniform4f(uniforms.body,tilt,0,0,0);
        gl.uniform4f(uniforms.rider,0,0,lean,0);
        gl.uniform1f(uniforms.teamRoll,roll);
        gl.uniform1f(uniforms.objectKind,3);
        let first=0;
        for(const [index,segment] of arm.entries()){
          gl.uniform1f(uniforms.rope,2+index);
          gl.drawArrays(gl.TRIANGLES,first,segment.length);
          first+=segment.length;
        }
      }

      return ({x,y,scale,yaw,bank,pitch,time,light,still=false,greetingTime=time})=>{
        gl.useProgram(program);
        gl.uniform2f(uniforms.viewport,width,height);
        gl.uniform2f(uniforms.center,x,y);
        gl.uniform3f(uniforms.rotation,yaw,bank,pitch);
        gl.uniform1f(uniforms.scale,scale);
        gl.uniform1f(uniforms.lightMix,light);

        const pose=teamPose(time,still);
        const {sled,roll,tilt,lean,nod,look,tension,fleet}=pose;
        const greeting=greetingPose(greetingTime);
        const seatedLean=lean-greeting.raise*.19+greeting.nod*.11;
        const sledBody=[tilt,0,0,0];
        draw(meshes.sleigh,0,sled,sledBody,0,zero,zero,zero,0,roll);
        draw(meshes.sack,0,sled,sledBody,0,zero,zero,zero,0,roll);
        draw(meshes.santa,2,sled,sledBody,0,zero,zero,[0,0,seatedLean,nod-greeting.nod*.32],look-greeting.raise*.72,roll);

        drawArm(greetingTime,greeting.raise,seatedLean,sled,tilt,roll);
        for(const [index,lane] of lanes.entries()) {
          const deer=fleet[index];
          draw(meshes.deer,1,deer.position,[0,0,deer.pitch,deer.nod],0,deer.front,deer.hind);
          const side=Math.sign(lane.position[2]);
          const wrist=turnPoint(reinGrip,waist,seatedLean);
          const hand=onSleigh(wrist,sled,tilt,roll);
          const bit=onDeer([.61,.175,side*.10],deer,true);
          tether(hand,bit,.14-.103*tension+index*.025,side*.24,.012);

          const runner=onSleigh([.93,-.41,side*.32],sled,tilt,roll);
          const strap=onDeer([-.21,-.18,side*.21],deer);
          tether(runner,strap,.11-.089*tension,side*.075,.016);
        }
      };
    }

    function santaArms(time,raise) {
      const [sleeve,cuff,hand]=wavingArm(time,raise);
      const elbow=[-.135,.101,.251];
      const wrist=[.320,.226,.224];
      const shoulder=[-.395,.317,.214];
      const axis=unit(wrist.map((v,i)=>v-elbow[i]));
      const upper=unit(elbow.map((v,i)=>v-shoulder[i]));
      const segments=[
        {center:shoulder,axis:upper,radius:.094,depth:.086},
        {center:pointBetween(shoulder,elbow,.50),axis:upper,radius:.087,depth:.076},
        {center:elbow,axis:directionBetween(upper,axis,.52),radius:.076,depth:.068},
        {center:pointBetween(elbow,wrist,.5),axis,radius:.068,depth:.061},
        {center:wrist,axis,radius:.059,depth:.054},
      ];
      const trim=[
        {center:along(wrist,axis,-.049),axis,radius:.064,depth:.062},
        {center:along(wrist,axis,-.031),axis,radius:.073,depth:.064},
        {center:along(wrist,axis,.019),axis,radius:.064,depth:.058},
      ];
      const across=unit(cross(axis,[0,1,0]));
      const up=unit(cross(across,axis));
      const palm=along(wrist,axis,.068);
      const fist=oval(palm,[axis,up,across],[.066,.041,.046]);
      for(let i=0;i<3;i++) {
        const knuckle=along(along(palm,axis,.034),across,(i-1)*.025);
        fist.push(...oval(knuckle,[axis,up,across],[.031,.034,.018]));
      }
      fist.push(...oval(along(along(palm,up,.021),across,.025),
        [axis,up,across],[.041,.022,.020]));
      return [sleeve.concat(tube(segments)),cuff.concat(tube(trim)),hand.concat(fist)];
    }

    function wavingArm(time,raise) {
      const shoulder=[-.413,.345,-.255];
      const upper=directionBetween([.37,-.81,-.45],[.05,-.27,-.96],raise);
      const elbow=along(shoulder,upper,.285);
      const lower=directionBetween([.57,-.80,-.18],[.20,.93,-.28],raise);
      const wrist=along(elbow,lower,.275);
      const pulse=Math.sin((time-3.49)*13.8)*.34*raise;
      const hand=directionBetween(lower,[.25,.96,pulse],raise);
      const normal=unit(cross(hand,[1,0,0]));
      const spread=unit(cross(hand,normal));
      const sleeve=[];
      for(let step=0;step<=10;step++) {
        const t=step/10;
        const center=t<.5
          ? pointBetween(shoulder,elbow,t*2)
          : pointBetween(elbow,wrist,(t-.5)*2);
        const axis=directionBetween(upper,lower,smooth(.33,.67,t));
        const radius=.103-.039*t+Math.sin(t*19)*.004*(1-t);
        sleeve.push({center,axis,radius,depth:radius*.94,fold:t});
      }
      const cuff=[
        {center:along(wrist,lower,-.064),axis:lower,radius:.070,depth:.069},
        {center:along(wrist,lower,-.047),axis:lower,radius:.079,depth:.074},
        {center:along(wrist,lower,-.010),axis:lower,radius:.077,depth:.073},
        {center:along(wrist,lower,.010),axis:lower,radius:.065,depth:.061},
      ];
      const palm=oval(along(wrist,hand,.053),[spread,hand,normal],[.047,.063,.027]);
      for(let finger=0;finger<4;finger++) {
        const offset=(finger-1.5)*.024;
        const length=[.029,.039,.035,.026][finger];
        const base=along(along(wrist,hand,.097),spread,offset);
        const axis=directionBetween(hand,spread,offset*2.2);
        palm.push(...oval(along(base,axis,length*.75),[spread,axis,normal],
          [.013,length,.015]));
      }
      const thumbAxis=unit(pointBetween(hand,spread,.65));
      const base=along(along(wrist,hand,.046),spread,.035);
      palm.push(...oval(along(base,thumbAxis,.030),[spread,thumbAxis,normal],[.018,.048,.018]));
      return [tube(sleeve),tube(cuff),palm];
    }

    function along(point,direction,length) {
      return point.map((value,index)=>value+direction[index]*length);
    }

    function pointBetween(a,b,t) {
      return a.map((value,index)=>value+(b[index]-value)*t);
    }

    function directionBetween(a,b,t) {
      return unit(pointBetween(a,b,t));
    }

    function unit(v) {
      const length=Math.hypot(...v)||1;
      return v.map(value=>value/length);
    }

    function cross(a,b) {
      return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    }

    function triangles(rings) {
      const output=[];
      for(let row=0;row<rings.length-1;row++)for(let i=0;i<rings[row].length;i++){
        const next=(i+1)%rings[row].length;
        output.push(rings[row][i],rings[row+1][i],rings[row][next],
          rings[row+1][i],rings[row+1][next],rings[row][next]);
      }
      return output;
    }

    function tube(sections) {
      const rings=sections.map(({center,axis,radius,depth,fold=0})=>{
        const side=unit(cross(axis,[1,0,0]));
        const forward=unit(cross(side,axis));
        return Array.from({length:12},(_,i)=>{
          const angle=i*Math.PI/6;
          const a=Math.sin(angle),b=Math.cos(angle);
          const ripple=fold?1+.055*Math.cos(5*angle+fold*11):1;
          const normal=unit(along(side.map(v=>v*a),forward,b));
          const point=along(along(center,side,a*depth*ripple),forward,b*radius*ripple);
          return {point,normal};
        });
      });
      return triangles(rings);
    }

    function oval(center,basis,halfSize) {
      const rings=Array.from({length:6},(_,row)=>{
        const theta=row*Math.PI/5;
        return Array.from({length:8},(_,i)=>{
          const phi=i*Math.PI/4;
          const xyz=[Math.sin(phi)*Math.sin(theta),Math.cos(theta),Math.cos(phi)*Math.sin(theta)];
          const normal=unit(basis.reduce((v,b,j)=>along(v,b,xyz[j]/halfSize[j]),[0,0,0]));
          const point=basis.reduce((v,b,j)=>along(v,b,xyz[j]*halfSize[j]),center);
          return {point,normal};
        });
      });
      return triangles(rings);
    }

    function rotate2(x,y,angle) {
      return [x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)];
    }

    function turnPoint(point,pivot,angle) {
      const [x,y]=rotate2(point[0]-pivot[0],point[1]-pivot[1],angle);
      return [pivot[0]+x,pivot[1]+y,point[2]];
    }

    function smooth(a,b,value) {
      const t=Math.max(0,Math.min(1,(value-a)/(b-a)));
      return t*t*(3-2*t);
    }

    function onSleigh(point,translation,tilt,roll) {
      const [x,y]=rotate2(point[0],point[1],tilt);
      const [up,depth]=rotate2(y,point[2],roll);
      return [x+translation[0],up+translation[1],depth+translation[2]];
    }

    function onDeer(point,deer,head=false) {
      const influence=head?smooth(-.02,.24,point[1])*smooth(.085,.27,point[0]):0;
      return turnPoint(turnPoint(point,[.24,.05],deer.nod*influence),[0,0],deer.pitch)
        .map((value,index)=>value+deer.position[index]);
    }

    function greetingPose(time) {
      const raise=smooth(2.78,3.49,time)*(1-smooth(4.66,5.22,time));
      const nod=smooth(3.46,3.84,time)*(1-smooth(3.86,4.17,time))
        +.73*smooth(4.18,4.45,time)*(1-smooth(4.46,4.78,time));
      return {raise,nod};
    }

    function pulse(phase,center,width) {
      const difference=phase-center-Math.round(phase-center);
      return Math.exp(-.5*(difference/width)**2);
    }

    function buildFlight() {
      const path=[];
      let cycle=0, lead=0, leadSpeed=0, tail=0, tailSpeed=0, tailHeight=0, verticalSpeed=0;
      for(let index=0;index<=Math.ceil(passSeconds*rate);index++) {
        const time=index/rate;
        const brake=smooth(4.36,5.09,time)*(1-smooth(5.30,6.14,time));
        const release=smooth(6.15,6.68,time)*(1-smooth(6.89,7.74,time));
        cycle+=(1.31-.43*brake+.19*release)/rate;
        const force=pulse(cycle,.48,.091)*.78+pulse(cycle,.66,.086)*.42-.24;
        leadSpeed+=(force*8-9*lead-4.8*leadSpeed)/rate;
        lead+=leadSpeed/rate;
        const stretch=lead-tail;
        tailSpeed+=(16*stretch+5*(leadSpeed-tailSpeed))/rate;
        tail+=tailSpeed/rate;
        const lift=.13*pulse(cycle,.72,.17)-.078*pulse(cycle,.30,.15);
        verticalSpeed+=(29*(lift-tailHeight)-7.7*verticalSpeed)/rate;
        tailHeight+=verticalSpeed/rate;
        path.push({cycle,lead,leadSpeed,tail,tailSpeed,tailHeight,verticalSpeed,stretch,brake,release});
      }
      return path;
    }

    function sampleFlight(time) {
      const index=Math.max(0,Math.min(samples.length-1,time*rate));
      return samples[Math.round(index)];
    }

    function legPose(cycle,keys) {
      const index=(cycle-Math.floor(cycle))*keys.length;
      const base=Math.floor(index);
      const k=[-1,0,1,2].map(offset=>keys[(base+offset+keys.length)%keys.length]);
      const t=index-base, tt=t*t, ttt=tt*t;
      return [0,1].map(axis=>{
        const [a,b,c,d]=k.map(point=>point[axis]);
        return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*tt+(-a+3*b-3*c+d)*ttt);
      });
    }

    function sleighPose(s,time,still) {
      const cue=still?0:s.brake;
      const turn=smooth(4.70,5.52,still?0:time)*(1-smooth(5.95,7.02,time));
      return {
        cue,turn,
        tilt:-.032+.13*cue-.09*s.release+.075*s.verticalSpeed,
        roll:turn*.20,
        sled:[s.tail*.94,s.tailHeight-.085*cue,turn*.12]
      };
    }

    function teamPose(time,still) {
      const s=sampleFlight(still?3.68:time);
      const {cue,turn,tilt,roll,sled}=sleighPose(s,time,still);
      const tension=Math.max(.12,Math.min(1,.38+s.stretch*3.1+cue*.42));
      const lean=.035+.26*cue+.07*turn-.17*s.release+s.tailSpeed*.12;
      const delayed=sampleFlight(Math.max(0,time-.19));
      const nod=-.08+.24*(still?0:delayed.brake)-.21*s.release;
      const look=.12+turn*.39;
      const fleet=lanes.map((lane,index)=>{
        const phase=s.cycle+lane.delay;
        const suspension=.182*pulse(phase,.71,.16)-.10*pulse(phase,.30,.16);
        const pitch=.17*pulse(phase,.73,.19)-.12*pulse(phase,.24,.16)+.10*cue;
        return {
          position:[lane.position[0]+s.lead+.10*Math.sin(phase*Math.PI*2)-cue*.17,
            lane.position[1]+suspension+turn*(index===0?.14:.04),
            lane.position[2]+turn*.29],
          pitch,nod:-pitch*.77-.16*cue,
          front:[...legPose(phase,foreCycle),...legPose(phase-.085,foreCycle)],
          hind:[...legPose(phase,hindCycle),...legPose(phase-.105,hindCycle)],
        };
      });
      return {sled,tilt,roll,lean,nod,look,tension,fleet};
    }

    function camera(progress,time) {
      const mobile=width<720;
      const rise=Math.sin(Math.PI*progress);
      const closest=rise**1.6;
      const maxScale=Math.min(width*(mobile?.189:.135),height*.179,mobile?114:176);
      const scale=maxScale*(.42+.58*closest);
      const dynamics=sampleFlight(time);
      const check=smooth(4.58,6.31,time)*(1-smooth(6.66,9.46,time));
      const x=width*(-.35+1.54*progress-.069*check)+scale*.45*dynamics.tail;
      const descent=smooth(6.15,6.89,time)*(1-smooth(7.12,8.25,time));
      const ceiling=mobile?105:139;
      const y=Math.min(height*.41,ceiling+scale*.98)+20*Math.sin((progress-.15)*Math.PI*2)
        +scale*(.26*descent-.19*dynamics.brake);
      const pose={x,y,scale,time,
        yaw:.40+.50*Math.sin(Math.PI*progress)**1.25+.10*Math.cos(Math.PI*progress),
        bank:.13*Math.sin(progress*Math.PI*2-.42)+.11*dynamics.brake-.13*descent,
        pitch:.07+.065*Math.sin(progress*Math.PI)+.065*dynamics.brake,
        light:.66+.26*Math.sin(progress*Math.PI)+.13*Math.sin(3*progress*Math.PI)};
      const antlerTips=[[2.81,1.06,-.79],[3.10,1.06,.14],[2.84,1.06,.79],[2.55,1.06,-.14]];
      const upper=Math.min(...antlerTips.map(tip=>project(tip,pose)[1]));
      const topMargin=mobile?36:43;
      if(upper<topMargin)pose.scale*=Math.max(.67,(y-topMargin)/(y-upper));
      return pose;
    }

    function project(point,pose) {
      const yaw=pose.yaw,pitch=pose.pitch;
      const x=point[0]*Math.cos(yaw)+point[2]*Math.sin(yaw);
      const z=point[2]*Math.cos(yaw)-point[0]*Math.sin(yaw);
      const y=point[1]*Math.cos(pitch)-z*Math.sin(pitch);
      const depth=1+(point[1]*Math.sin(pitch)+z*Math.cos(pitch))*.115;
      const bank=pose.bank;
      return [pose.x+(x*Math.cos(bank)-y*Math.sin(bank))*pose.scale/depth,
        pose.y-(x*Math.sin(bank)+y*Math.cos(bank))*pose.scale/depth];
    }

    const noise=value=>{
      const sample=Math.sin(value*83.613+14.78)*47219.131;
      return sample-Math.floor(sample);
    };

    function drawWake(progress,time) {
      const generation=Math.floor(time*43);
      wake.globalCompositeOperation='lighter';
      for(let particle=0;particle<54;particle++) {
        const index=generation-particle;
        const age=time-index/43;
        const phase=progress-age/passSeconds;
        if(phase<0||phase>1||age>1.19)continue;
        const side=index%2?1:-1;
        const pose=camera(phase,time-age);
        const team=sleighPose(sampleFlight(time-age),time-age,false);
        const tail=onSleigh([-1.09,-.87,side*.44],team.sled,team.tilt,team.roll);
        const [x,y]=project(tail,pose);
        const drift=(noise(index+32)-.46)*(11+age*60);
        const py=y+age*(12+28*noise(index))+Math.sin(age*4+index)*age*11;
        const px=x-age*(17+24*noise(index+70))+drift;
        const radius=(.45+noise(index+5)*1.35)*(1-age*.37);
        const opacity=Math.max(0,1-age/.99)*(.26+noise(index+11)*.44);
        const streak=5+pose.scale*.034;
        wake.strokeStyle='rgba(187,206,238,'+opacity*.55+')';
        wake.lineWidth=Math.max(.55,radius*.67);
        wake.beginPath();
        wake.moveTo(px-streak,py+age*4);
        wake.lineTo(px,py);
        wake.stroke();
        wake.fillStyle='rgba(255,228,181,'+opacity*.63+')';
        wake.beginPath();
        wake.arc(px,py,radius*.65,0,Math.PI*2);
        wake.fill();
      }
      wake.globalCompositeOperation='source-over';
    }

    function frame(now) {
      requestAnimationFrame(frame);
      if(!renderer&&(!fallback.complete||!canvas.dataset.renderer))return;
      if(flightStart===undefined)flightStart=now;
      const reduced=reducedMotion.matches;
      const elapsed=(now-flightStart)/1000+(width<720?3.26:2.48);
      const lap=elapsed%intervalSeconds;
      const progress=reduced?.48:lap/passSeconds;
      wake.clearRect(0,0,width,height);
      if(gl)gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const foreground=!reduced&&progress>.20&&progress<.83;
      if(foreground!==inForeground){
        canvas.classList.toggle('santa-foreground',foreground);
        wakeCanvas.classList.toggle('santa-foreground',foreground&&!renderer);
        inForeground=foreground;
      }
      if(progress>1.13)return;
      if(!reduced)drawWake(progress,lap);
      if(progress>1)return;
      const pose=camera(progress,reduced?0:lap);
      if(renderer)renderer({...pose,still:reduced,greetingTime:reduced?elapsed:lap});
      else if(fallback.naturalWidth) {
        const [frameWidth,frameHeight,offsetX,offsetY]=fallbackFrames;
        const time=reduced?elapsed:lap;
        const frame=Math.max(0,Math.min(12,Math.round((time-2.7)/.21)));
        const scale=pose.scale/117;
        wake.save();
        wake.translate(pose.x,pose.y);
        wake.rotate(-(pose.bank-.02)*.56);
        wake.drawImage(fallback,(frame%4)*frameWidth,Math.floor(frame/4)*frameHeight,
          frameWidth,frameHeight,offsetX*scale,offsetY*scale,frameWidth*scale,frameHeight*scale);
        wake.restore();
      }

    }

    loadRenderer().then(draw=>{
      renderer=draw;
      canvas.dataset.renderer='webgl';
    }).catch(error=>{
      canvas.dataset.renderer='fallback';
      console.warn('Santa flyby:',error.message);
    });
    requestAnimationFrame(frame);
  }
}
