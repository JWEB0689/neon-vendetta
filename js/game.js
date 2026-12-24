// NEON VENDETTA — original 3D browser game (Three.js)
// Free-roam night-city driving + checkpoint street races + rooftop arena fights.
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const rand = (a,b)=>a+Math.random()*(b-a);
const randi = (a,b)=>Math.floor(rand(a,b+1));
const fmtTime = s => { const m=Math.floor(s/60), ss=(s%60); return `${m}:${ss.toFixed(1).padStart(4,'0')}`; };

// ---------------- Renderer / scenes ----------------
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
addEventListener('resize', ()=>{ renderer.setSize(innerWidth, innerHeight);
  for (const c of [cam, fightCam]) { c.aspect = innerWidth/innerHeight; c.updateProjectionMatrix(); } });

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x12042e, 90, 460);
const cam = new THREE.PerspectiveCamera(68, innerWidth/innerHeight, 0.1, 1200);
const fightScene = new THREE.Scene();
fightScene.fog = new THREE.Fog(0x0d0221, 30, 160);
const fightCam = new THREE.PerspectiveCamera(50, innerWidth/innerHeight, 0.1, 400);
fightCam.position.set(0, 3.4, 15.5);

// ---------------- Audio (all synthesized, no files) ----------------
let AC=null, engineOsc=null, engineGain=null, engineFilter=null;
function initAudio(){
  if (AC) { AC.resume(); return; }
  try {
    AC = new (window.AudioContext||window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type='sawtooth'; engineOsc.frequency.value=55;
    const sub = AC.createOscillator(); sub.type='square'; sub.frequency.value=28;
    engineFilter = AC.createBiquadFilter(); engineFilter.type='lowpass'; engineFilter.frequency.value=420;
    engineGain = AC.createGain(); engineGain.gain.value=0;
    engineOsc.connect(engineFilter); sub.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(AC.destination);
    engineOsc.start(); sub.start(); engineOsc._sub=sub;
  } catch(e){ AC=null; }
}
function beep(freq, dur=0.12, type='sine', vol=0.16, slideTo=null){
  if(!AC) return;
  const o=AC.createOscillator(), g=AC.createGain(), t=AC.currentTime;
  o.type=type; o.frequency.setValueAtTime(freq,t);
  if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
  g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t+dur+0.02);
}
function thud(vol=0.3, freq=90){
  if(!AC) return;
  const t=AC.currentTime, len=AC.sampleRate*0.16, buf=AC.createBuffer(1,len,AC.sampleRate), d=buf.getChannelData(0);
  for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
  const src=AC.createBufferSource(); src.buffer=buf;
  const f=AC.createBiquadFilter(); f.type='lowpass'; f.frequency.value=freq*4;
  const g=AC.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.16);
  src.connect(f); f.connect(g); g.connect(AC.destination); src.start();
  beep(freq,0.14,'sine',vol*0.8,freq*0.5);
}
const sfx = {
  click:()=>beep(880,0.06,'square',0.08),
  cash:()=>{ beep(1320,0.09,'sine',0.14); setTimeout(()=>beep(1760,0.14,'sine',0.14),70); },
  checkpoint:()=>{ beep(1046,0.1,'triangle',0.18); setTimeout(()=>beep(1568,0.18,'triangle',0.18),90); },
  count:()=>beep(660,0.14,'square',0.14),
  go:()=>beep(1320,0.35,'square',0.18),
  crash:()=>thud(0.4,70),
  punch:()=>thud(0.28,120),
  kick:()=>thud(0.36,85),
  block:()=>beep(240,0.08,'square',0.1,160),
  special:()=>beep(300,0.4,'sawtooth',0.16,1400),
  ko:()=>{ thud(0.5,55); beep(196,0.7,'triangle',0.2,65); },
};

// ---------------- City ----------------
const PITCH=90, ROAD=26, HALF=315;               // road centres at -270..270 step 90
const ROADS=[-270,-180,-90,0,90,180,270];
const colliders=[];                              // {minX,maxX,minZ,maxZ}

function skyAndLights(sc, withMoon=true){
  const geo=new THREE.SphereGeometry(800,24,14);
  const cols=[], pos=geo.attributes.position, top=new THREE.Color(0x050118),
        mid=new THREE.Color(0x2a0a52), bot=new THREE.Color(0xff2e6e);
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i)/800, c = y>0.25 ? mid.clone().lerp(top,(y-0.25)/0.75)
                                        : bot.clone().lerp(mid, clamp((y+0.12)/0.37,0,1));
    cols.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols,3));
  sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.BackSide, fog:false})));
  const starGeo=new THREE.BufferGeometry(), sp=[];
  for(let i=0;i<900;i++){ const a=rand(0,Math.PI*2), e=rand(0.12,1.4), r=760;
    sp.push(Math.cos(a)*Math.cos(e)*r, Math.sin(e)*r, Math.sin(a)*Math.cos(e)*r); }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp,3));
  sc.add(new THREE.Points(starGeo, new THREE.PointsMaterial({color:0xcfe4ff,size:1.6,sizeAttenuation:false,fog:false})));
  if(withMoon){
    const moon=new THREE.Mesh(new THREE.CircleGeometry(34,32),
      new THREE.MeshBasicMaterial({color:0xf4f0ff,fog:false}));
    moon.position.set(-420,330,-620); moon.lookAt(0,0,0); sc.add(moon);
    const glow=new THREE.Mesh(new THREE.CircleGeometry(58,32),
      new THREE.MeshBasicMaterial({color:0x8f7bff,transparent:true,opacity:0.22,fog:false}));
    glow.position.copy(moon.position).multiplyScalar(0.99); glow.lookAt(0,0,0); sc.add(glow);
  }
  sc.add(new THREE.HemisphereLight(0x7a5cff, 0x14082e, 0.85));
  const dir=new THREE.DirectionalLight(0xbfa8ff, 0.9);
  dir.position.set(-140,220,-90); dir.castShadow=true;
  dir.shadow.mapSize.set(1024,1024);
  dir.shadow.camera.left=-160; dir.shadow.camera.right=160;
  dir.shadow.camera.top=160; dir.shadow.camera.bottom=-160; dir.shadow.camera.far=600;
  sc.add(dir); sc.add(dir.target);
  return dir;
}
const sunLight = skyAndLights(scene);

function groundTexture(){
  const S=1024, cv=document.createElement('canvas'); cv.width=cv.height=S;
  const g=cv.getContext('2d'), w2c=v=>(v+HALF)/(HALF*2)*S, sc=S/(HALF*2);
  g.fillStyle='#17102e'; g.fillRect(0,0,S,S);                       // blocks / sidewalk base
  g.fillStyle='#232038';
  for(const bx of [-225,-135,-45,45,135,225]) for(const bz of [-225,-135,-45,45,135,225])
    g.fillRect(w2c(bx-32), w2c(bz-32), 64*sc, 64*sc);
  g.fillStyle='#0d0d18';                                            // asphalt
  for(const r of ROADS){ g.fillRect(w2c(r-ROAD/2),0,ROAD*sc,S); g.fillRect(0,w2c(r-ROAD/2),S,ROAD*sc); }
  g.strokeStyle='#ff2e88'; g.lineWidth=2;                           // neon kerb lines
  for(const r of ROADS) for(const s of [-1,1]){
    g.beginPath(); g.moveTo(w2c(r+s*ROAD/2),0); g.lineTo(w2c(r+s*ROAD/2),S); g.stroke();
    g.beginPath(); g.moveTo(0,w2c(r+s*ROAD/2)); g.lineTo(S,w2c(r+s*ROAD/2)); g.stroke();
  }
  g.fillStyle='#ffe95d';                                            // centre dashes
  for(const r of ROADS) for(let d=-HALF; d<HALF; d+=14){
    if(ROADS.some(o=>Math.abs(o-d)<ROAD/2+3)) continue;
    g.fillRect(w2c(r)-1, w2c(d), 2, 7*sc); g.fillRect(w2c(d), w2c(r)-1, 7*sc, 2);
  }
  const tex=new THREE.CanvasTexture(cv); tex.anisotropy=8; tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}
const ground=new THREE.Mesh(new THREE.PlaneGeometry(HALF*2,HALF*2),
  new THREE.MeshStandardMaterial({map:groundTexture(), roughness:0.92, metalness:0.05}));
ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; scene.add(ground);
const apron=new THREE.Mesh(new THREE.PlaneGeometry(2400,2400),
  new THREE.MeshStandardMaterial({color:0x0a0522, roughness:1}));
apron.rotation.x=-Math.PI/2; apron.position.y=-0.08; scene.add(apron);

function buildingTexture(base, lit){
  const cv=document.createElement('canvas'); cv.width=128; cv.height=256;
  const g=cv.getContext('2d'); g.fillStyle=base; g.fillRect(0,0,128,256);
  for(let y=8;y<248;y+=12) for(let x=7;x<120;x+=10){
    const on=Math.random()<0.52;
    g.fillStyle = on ? lit[randi(0,lit.length-1)] : 'rgba(10,10,26,0.9)';
    g.fillRect(x,y,6,7);
  }
  const t=new THREE.CanvasTexture(cv); t.colorSpace=THREE.SRGBColorSpace; return t;
}
const bTex=[ buildingTexture('#141433',['#ffe9a3','#aef3ff','#ffffff']),
             buildingTexture('#1d1038',['#ffd1ec','#ffe9a3','#9fd8ff']),
             buildingTexture('#0e1a33',['#aef3ff','#ffffff','#ffe9a3']),
             buildingTexture('#241031',['#ffb3d9','#ffe9a3','#c9b3ff']) ];
const roofMat=new THREE.MeshStandardMaterial({color:0x0b0b1c,roughness:1});
const neonCols=[0xff2e88,0x00e5ff,0xffe95d,0x7c4dff,0x00ff9d];

function addBuilding(x,z,w,d,h){
  const tex=bTex[randi(0,bTex.length-1)];
  const side=new THREE.MeshStandardMaterial({map:tex, emissive:0xffffff, emissiveMap:tex,
    emissiveIntensity:0.55, roughness:0.85});
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), [side,side,roofMat,roofMat,side,side]);
  m.position.set(x,h/2,z); m.castShadow=true; m.receiveShadow=true; scene.add(m);
  colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
  if(Math.random()<0.55){ // neon roof edge
    const edge=new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w+0.4,0.5,d+0.4)),
      new THREE.LineBasicMaterial({color:neonCols[randi(0,neonCols.length-1)]}));
    edge.position.set(x,h+0.2,z); scene.add(edge);
  }
  if(h>70 && Math.random()<0.7){ // antenna beacon
    const b=new THREE.Mesh(new THREE.SphereGeometry(0.7,8,8),
      new THREE.MeshBasicMaterial({color:0xff2244}));
    b.position.set(x,h+4.5,z); scene.add(b);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.12,4.5),
      new THREE.MeshStandardMaterial({color:0x333355}));
    pole.position.set(x,h+2.2,z); scene.add(pole);
  }
}
for(const bx of [-225,-135,-45,45,135,225]) for(const bz of [-225,-135,-45,45,135,225]){
  const distC=Math.hypot(bx,bz), tall=clamp(95-distC*0.16,26,95);
  if(Math.random()<0.45){
    addBuilding(bx+rand(-3,3), bz+rand(-3,3), rand(38,52), rand(38,52), rand(tall*0.6,tall*1.25));
  } else {
    for(const ox of [-16,16]) for(const oz of [-16,16])
      if(Math.random()<0.88)
        addBuilding(bx+ox+rand(-2,2), bz+oz+rand(-2,2), rand(20,27), rand(20,27), rand(16,tall));
  }
}
// streetlights (instanced poles + glowing heads + light pools)
{
  const spots=[];
  for(const r of ROADS) for(let d=-270; d<=270; d+=45){
    if(ROADS.some(o=>Math.abs(o-d)<18)) continue;
    spots.push([r-ROAD/2-1.6,d],[r+ROAD/2+1.6,d+22],[d,r-ROAD/2-1.6],[d+22,r+ROAD/2+1.6]);
  }
  const pole=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14,0.18,7.5),
    new THREE.MeshStandardMaterial({color:0x2a2a44}), spots.length);
  const head=new THREE.InstancedMesh(new THREE.SphereGeometry(0.42,10,10),
    new THREE.MeshBasicMaterial({color:0xffd9a0}), spots.length);
  const pool=new THREE.InstancedMesh(new THREE.CircleGeometry(7,20),
    new THREE.MeshBasicMaterial({color:0xffb45e,transparent:true,opacity:0.10,
      blending:THREE.AdditiveBlending,depthWrite:false}), spots.length);
  const M=new THREE.Matrix4(), Q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,0));
  spots.forEach(([x,z],i)=>{
    M.makeTranslation(x,3.75,z); pole.setMatrixAt(i,M);
    M.makeTranslation(x,7.6,z); head.setMatrixAt(i,M);
    M.compose(new THREE.Vector3(x,0.06,z), Q, new THREE.Vector3(1,1,1)); pool.setMatrixAt(i,M);
  });
  scene.add(pole,head,pool);
}

// ---------------- Cars ----------------
function makeCar(color, neon){
  const car=new THREE.Group();
  const paint=new THREE.MeshStandardMaterial({color, metalness:0.75, roughness:0.28});
  const dark=new THREE.MeshStandardMaterial({color:0x0a0a14, metalness:0.4, roughness:0.5});
  const body=new THREE.Mesh(new THREE.BoxGeometry(2.1,0.62,4.6), paint);
  body.position.y=0.62; body.castShadow=true; car.add(body);
  const nose=new THREE.Mesh(new THREE.BoxGeometry(2.0,0.4,1.1), paint);
  nose.position.set(0,0.48,-2.55); nose.rotation.x=0.14; car.add(nose);
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.8,0.58,2.1),
    new THREE.MeshStandardMaterial({color:0x101828, metalness:0.9, roughness:0.12}));
  cabin.position.set(0,1.16,0.25); cabin.castShadow=true; car.add(cabin);
  const spoiler=new THREE.Mesh(new THREE.BoxGeometry(2.2,0.1,0.55), dark);
  spoiler.position.set(0,1.28,2.25); car.add(spoiler);
  for(const sx of [-0.85,0.85]){
    const strut=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.42,0.3), dark);
    strut.position.set(sx,1.02,2.25); car.add(strut);
  }
  const stripe=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.06,4.65),
    new THREE.MeshBasicMaterial({color:neon}));
  stripe.position.set(0,0.95,-0.1); car.add(stripe);
  const wheels=[];
  const wGeo=new THREE.CylinderGeometry(0.42,0.42,0.34,18);
  const hubGeo=new THREE.CylinderGeometry(0.2,0.2,0.36,10);
  for(const [wx,wz] of [[-1.02,-1.55],[1.02,-1.55],[-1.02,1.55],[1.02,1.55]]){
    const w=new THREE.Group();
    const tyre=new THREE.Mesh(wGeo,dark); tyre.rotation.z=Math.PI/2; tyre.castShadow=true;
    const hub=new THREE.Mesh(hubGeo,new THREE.MeshBasicMaterial({color:neon}));
    hub.rotation.z=Math.PI/2;
    w.add(tyre,hub); w.position.set(wx,0.42,wz); car.add(w); wheels.push(w);
  }
  for(const sx of [-0.68,0.68]){
    const hl=new THREE.Mesh(new THREE.BoxGeometry(0.44,0.18,0.08),
      new THREE.MeshBasicMaterial({color:0xfff6d8}));
    hl.position.set(sx,0.66,-3.06); car.add(hl);
    const tl=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.16,0.08),
      new THREE.MeshBasicMaterial({color:0xff2244}));
    tl.position.set(sx,0.72,2.32); car.add(tl);
  }
  const glow=new THREE.Mesh(new THREE.PlaneGeometry(3.6,6.2),
    new THREE.MeshBasicMaterial({color:neon,transparent:true,opacity:0.34,
      blending:THREE.AdditiveBlending,depthWrite:false}));
  glow.rotation.x=-Math.PI/2; glow.position.y=0.07; car.add(glow);
  car.userData.wheels=wheels;
  return car;
}

const player={ mesh:makeCar(0x1a1aff,0x00e5ff), pos:new THREE.Vector3(6,0,60),
  vel:new THREE.Vector3(), heading:Math.PI, steer:0, nitro:1, camMode:0 };
player.mesh.position.copy(player.pos); scene.add(player.mesh);
const headlight=new THREE.SpotLight(0xfff2cc, 260, 95, 0.52, 0.45, 1.6);
scene.add(headlight, headlight.target);
const nitroFlames=[];
for(const sx of [-0.55,0.55]){
  const f=new THREE.Mesh(new THREE.ConeGeometry(0.24,2.4,10),
    new THREE.MeshBasicMaterial({color:0x33ccff,transparent:true,opacity:0.85,
      blending:THREE.AdditiveBlending,depthWrite:false}));
  f.rotation.x=-Math.PI/2; f.position.set(sx,0.55,3.4); f.visible=false;
  player.mesh.add(f); nitroFlames.push(f);
}

// traffic
const traffic=[];
const trafficCols=[0xff5533,0xffcc22,0x22cc88,0xcc44ff,0xeeeeee,0x3388ff,0xff2e88];
for(let i=0;i<11;i++){
  const mesh=makeCar(trafficCols[i%trafficCols.length], neonCols[i%neonCols.length]);
  const vertical=Math.random()<0.5, road=ROADS[randi(0,6)], dir=Math.random()<0.5?1:-1;
  const t={mesh, vertical, road, dir, at:rand(-280,280), speed:rand(11,19), turnCool:0};
  scene.add(mesh); traffic.push(t);
}
function trafficPos(t){
  const lane=6.2*t.dir;
  return t.vertical ? new THREE.Vector3(t.road-lane,0,t.at)
                    : new THREE.Vector3(t.at,0,t.road+lane);
}
function updateTraffic(dt){
  for(const t of traffic){
    t.at += t.dir*t.speed*dt; t.turnCool-=dt;
    if(t.at>HALF-14){ t.at=HALF-14; t.dir=-1; }
    if(t.at<-HALF+14){ t.at=-HALF+14; t.dir=1; }
    const near=ROADS.find(r=>Math.abs(r-t.at)<2.2);
    if(near!==undefined && t.turnCool<=0 && Math.random()<0.4){
      t.vertical=!t.vertical; t.road=near; t.at=t.road; t.turnCool=3;
      if(Math.random()<0.5) t.dir*=-1;
    }
    const p=trafficPos(t);
    t.mesh.position.copy(p);
    t.mesh.rotation.y = t.vertical ? (t.dir>0?Math.PI:0) : (t.dir>0?-Math.PI/2:Math.PI/2);
    for(const w of t.mesh.userData.wheels) w.rotation.x -= t.speed*dt/0.42;
  }
}

// ---------------- Pickups & gates ----------------
const pickups=[];
{
  const geo=new THREE.OctahedronGeometry(0.95);
  const mat=new THREE.MeshBasicMaterial({color:0x2bff6e});
  for(let i=0;i<26;i++){
    const m=new THREE.Mesh(geo,mat);
    const vert=Math.random()<0.5, road=ROADS[randi(0,6)], at=rand(-290,290);
    m.position.set(vert?road+rand(-7,7):at, 1.5, vert?at:road+rand(-7,7));
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.5,0.09,8,28),
      new THREE.MeshBasicMaterial({color:0x2bff6e,transparent:true,opacity:0.6}));
    ring.rotation.x=Math.PI/2; m.add(ring);
    scene.add(m); pickups.push({mesh:m, taken:false, phase:rand(0,6)});
  }
}
function textSprite(text,color){
  const cv=document.createElement('canvas'); cv.width=512; cv.height=128;
  const g=cv.getContext('2d'); g.font='900 62px Arial'; g.textAlign='center';
  g.shadowColor=color; g.shadowBlur=24; g.fillStyle='#fff';
  g.fillText(text,256,82);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({
    map:new THREE.CanvasTexture(cv), transparent:true, depthWrite:false}));
  sp.scale.set(26,6.5,1); return sp;
}
function makeGate(x,z,color,label){
  const grp=new THREE.Group(); grp.position.set(x,0,z);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(7,0.4,12,44),
    new THREE.MeshBasicMaterial({color}));
  ring.position.y=7; grp.add(ring);
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(5.6,5.6,70,24,1,true),
    new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.13,side:THREE.DoubleSide,
      blending:THREE.AdditiveBlending,depthWrite:false}));
  beam.position.y=35; grp.add(beam);
  const pad=new THREE.Mesh(new THREE.CircleGeometry(7,32),
    new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.3,
      blending:THREE.AdditiveBlending,depthWrite:false}));
  pad.rotation.x=-Math.PI/2; pad.position.y=0.1; grp.add(pad);
  const sp=textSprite(label,'#'+new THREE.Color(color).getHexString());
  sp.position.y=17.5; grp.add(sp);
  scene.add(grp);
  return {grp,ring,x,z};
}
const raceGate=makeGate(0,-270,0xffe95d,'🏁 RACE');
const arenaGate=makeGate(270,0,0xff2e2e,'🥊 ARENA');

// ---------------- Arena / fighters ----------------
skyAndLights(fightScene);
{
  const plat=new THREE.Mesh(new THREE.CylinderGeometry(11,12.5,1.6,36),
    new THREE.MeshStandardMaterial({color:0x1c1440,roughness:0.6,metalness:0.3}));
  plat.position.y=-0.8; plat.receiveShadow=true; fightScene.add(plat);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(11,0.22,10,60),
    new THREE.MeshBasicMaterial({color:0xff2e88}));
  rim.rotation.x=Math.PI/2; rim.position.y=0.05; fightScene.add(rim);
  const inner=new THREE.Mesh(new THREE.TorusGeometry(6.5,0.1,8,48),
    new THREE.MeshBasicMaterial({color:0x00e5ff}));
  inner.rotation.x=Math.PI/2; inner.position.y=0.06; fightScene.add(inner);
  for(let i=0;i<46;i++){ // skyline backdrop
    const a=i/46*Math.PI*2, r=rand(52,86), h=rand(14,52);
    const tex=bTex[randi(0,3)];
    const b=new THREE.Mesh(new THREE.BoxGeometry(rand(9,16),h,rand(9,16)),
      new THREE.MeshStandardMaterial({map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:0.5}));
    b.position.set(Math.cos(a)*r,h/2-4,Math.sin(a)*r); b.lookAt(0,h/2-4,0); fightScene.add(b);
  }
  const spot=new THREE.SpotLight(0xffffff,900,80,0.7,0.4,1.4);
  spot.position.set(0,26,10); spot.castShadow=true; fightScene.add(spot,spot.target);
  const pink=new THREE.PointLight(0xff2e88,160,60,1.6); pink.position.set(-14,7,-6); fightScene.add(pink);
  const cyan=new THREE.PointLight(0x00e5ff,160,60,1.6); cyan.position.set(14,7,-6); fightScene.add(cyan);
}
function makeFighter(skin, outfit, accent){
  const g=new THREE.Group();
  const M=c=>new THREE.MeshStandardMaterial({color:c,roughness:0.55,metalness:0.15});
  const hips=new THREE.Group(); hips.position.y=1.55; g.add(hips);
  const pelvis=new THREE.Mesh(new THREE.BoxGeometry(0.62,0.42,0.4),M(outfit));
  pelvis.castShadow=true; hips.add(pelvis);
  const torso=new THREE.Group(); torso.position.y=0.22; hips.add(torso);
  const chest=new THREE.Mesh(new THREE.BoxGeometry(0.78,0.85,0.46),M(outfit));
  chest.position.y=0.45; chest.castShadow=true; torso.add(chest);
  const sash=new THREE.Mesh(new THREE.BoxGeometry(0.82,0.16,0.5),
    new THREE.MeshBasicMaterial({color:accent}));
  sash.position.y=0.12; torso.add(sash);
  const headG=new THREE.Group(); headG.position.y=1.06; torso.add(headG);
  const head=new THREE.Mesh(new THREE.SphereGeometry(0.31,18,14),M(skin));
  head.position.y=0.24; head.castShadow=true; headG.add(head);
  const band=new THREE.Mesh(new THREE.TorusGeometry(0.32,0.07,8,20),
    new THREE.MeshBasicMaterial({color:accent}));
  band.rotation.x=Math.PI/2.25; band.position.y=0.36; headG.add(band);
  const tail=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.55,0.04),
    new THREE.MeshBasicMaterial({color:accent}));
  tail.position.set(0,0.12,-0.36); tail.rotation.x=0.35; headG.add(tail);
  function arm(side){
    const sh=new THREE.Group(); sh.position.set(0.48*side,0.78,0); torso.add(sh);
    const up=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.12,0.62,10),M(skin));
    up.position.y=-0.3; up.castShadow=true; sh.add(up);
    const el=new THREE.Group(); el.position.y=-0.6; sh.add(el);
    const fo=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.1,0.56,10),M(skin));
    fo.position.y=-0.26; el.add(fo);
    const glove=new THREE.Mesh(new THREE.SphereGeometry(0.21,12,10),
      new THREE.MeshStandardMaterial({color:accent,roughness:0.4}));
    glove.position.y=-0.58; glove.castShadow=true; el.add(glove);
    return {sh,el};
  }
  function leg(side){
    const hip=new THREE.Group(); hip.position.set(0.22*side,-0.18,0); hips.add(hip);
    const th=new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.13,0.78,10),M(outfit));
    th.position.y=-0.38; th.castShadow=true; hip.add(th);
    const knee=new THREE.Group(); knee.position.y=-0.76; hip.add(knee);
    const shin=new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.1,0.72,10),M(skin));
    shin.position.y=-0.34; knee.add(shin);
    const foot=new THREE.Mesh(new THREE.BoxGeometry(0.2,0.12,0.42),M(0x111122));
    foot.position.set(0,-0.72,0.1); knee.add(foot);
    return {hip,knee};
  }
  const parts={hips,torso,headG,armL:arm(-1),armR:arm(1),legL:leg(-1),legR:leg(1)};
  fightScene.add(g);
  return { mesh:g, parts, x:0, y:0, vy:0, hp:100, meter:0, facing:1,
           state:'idle', t:0, hitDone:false, block:false, crouch:false, rounds:0, aiT:0, aiDir:0 };
}
const hero=makeFighter(0xe8b08a,0x123a8f,0x00e5ff);
const viper=makeFighter(0x9a6a4a,0x5c0a1e,0xff2e2e);
const sparks=[];
function spawnSparks(x,y,color=0xffe95d,n=16){
  for(let i=0;i<n;i++){
    const m=new THREE.Mesh(new THREE.SphereGeometry(0.07,6,6),
      new THREE.MeshBasicMaterial({color}));
    m.position.set(x,y,0.4); fightScene.add(m);
    sparks.push({m,vx:rand(-4.5,4.5),vy:rand(0.5,5.5),life:rand(0.3,0.6)});
  }
}
function poseFighter(f, time){
  const p=f.parts, dir=f.facing;
  f.mesh.position.set(f.x, f.y, 0);
  f.mesh.rotation.y = dir>0 ? Math.PI/2.6 : -Math.PI/2.6;
  const bounce = f.state==='idle'||f.state==='walk' ? Math.abs(Math.sin(time*5+f.x))*0.07 : 0;
  p.hips.position.y = 1.55 + bounce - (f.crouch?0.55:0);
  p.hips.rotation.z = 0; p.torso.rotation.set(0,0,0); p.headG.rotation.set(0,0,0);
  // guard pose baseline
  let aL={x:-0.85,z:0.35}, aR={x:-0.7,z:-0.35}, eL=-1.9, eR=-2.1;
  let lL={x:-0.32}, lR={x:0.38}, kL=0.5, kR=0.65;
  if(f.state==='walk'){ const s=Math.sin(time*11)*0.55; lL.x=s; lR.x=-s; kL=0.4+Math.max(0,-s); kR=0.4+Math.max(0,s); }
  if(f.block){ aL={x:-1.25,z:0.1}; aR={x:-1.25,z:-0.1}; eL=eR=-2.5; p.torso.rotation.x=0.22; }
  if(f.crouch){ lL.x=-1.15; lR.x=0.55; kL=1.9; kR=1.5; p.torso.rotation.x=0.3; }
  const k=clamp(f.t/0.14,0,1), back=clamp((f.t-0.16)/0.2,0,1), ext=k*(1-back);
  if(f.state==='punch'){ aR={x:-1.55,z:-0.05}; eR=-2.1+2.05*ext; p.torso.rotation.y=-0.55*ext*dir; }
  if(f.state==='kick'){ lR.x=0.38-1.95*ext; kR=0.65-0.6*ext; p.torso.rotation.x=-0.25*ext; aL.x+=0.7*ext; }
  if(f.state==='special'){ aL={x:-1.6,z:0.15}; aR={x:-1.6,z:-0.15}; eL=eR=-0.15;
    p.torso.rotation.x=0.35*ext; p.hips.position.y-=0.25*ext; }
  if(f.state==='hurt'){ p.torso.rotation.x=-0.45*Math.sin(clamp(f.t/0.3,0,1)*Math.PI);
    aL.x=0.6; aR.x=0.6; eL=eR=-0.4; p.headG.rotation.x=-0.4; }
  if(f.state==='ko'){
    const fall=clamp(f.t/0.55,0,1), e=1-Math.pow(1-fall,3);
    f.mesh.rotation.x=-Math.PI/2*e; f.mesh.position.y=0.35*e;
    aL.x=aR.x=0.9; lL.x=-0.15; lR.x=0.2; kL=kR=0.15;
  } else f.mesh.rotation.x=0;
  p.armL.sh.rotation.set(aL.x,0,aL.z); p.armL.el.rotation.x=eL;
  p.armR.sh.rotation.set(aR.x,0,aR.z); p.armR.el.rotation.x=eR;
  p.legL.hip.rotation.x=lL.x; p.legL.knee.rotation.x=kL;
  p.legR.hip.rotation.x=lR.x; p.legR.knee.rotation.x=kR;
}
const ATTACKS={ punch:{dmg:6,range:2.15,active:[0.08,0.24],dur:0.38,meter:9},
                kick:{dmg:10,range:2.5,active:[0.12,0.3],dur:0.55,meter:12},
                special:{dmg:20,range:3.1,active:[0.16,0.4],dur:0.75,meter:0} };
function startAttack(f,kind){
  if(['punch','kick','special','hurt','ko'].includes(f.state)) return false;
  if(kind==='special'){ if(f.meter<100) return false; f.meter=0; sfx.special(); }
  f.state=kind; f.t=0; f.hitDone=false; f.block=false;
  return true;
}
function applyHit(att,def,kind){
  const a=ATTACKS[kind];
  const blocked=def.block && def.y===0;
  const dmg=blocked?Math.ceil(a.dmg*0.12):a.dmg;
  def.hp=Math.max(0,def.hp-dmg);
  att.meter=clamp(att.meter+a.meter,0,100);
  def.meter=clamp(def.meter+7,0,100);
  spawnSparks((att.x+def.x)/2+att.facing*0.6, 2.5, blocked?0x9fd8ff:(kind==='special'?0x00e5ff:0xffe95d),
              kind==='special'?34:16);
  if(blocked) sfx.block(); else if(kind==='kick') sfx.kick(); else sfx.punch();
  def.x=clamp(def.x+att.facing*(blocked?0.35:kind==='special'?1.7:0.55),-8.6,8.6);
  if(!blocked && def.hp>0){ def.state='hurt'; def.t=0; }
  updateFightHUD();
}

// ---------------- Game state ----------------
const G={ mode:'menu', paused:false, cash:0, raceIdx:0, raceTime:0, raceState:'',
          fightRound:1, fightTimer:60, fightState:'', bannerT:0, gateCool:0, shake:0,
          best:parseFloat(localStorage.getItem('nv-best')||'0')||0 };
const CHECKPOINTS=[[0,-180],[180,-180],[180,90],[90,270],[-90,270],[-180,90],[-180,-180],[0,0]];
let checkpointMesh=null;
{
  const grp=new THREE.Group();
  const ring=new THREE.Mesh(new THREE.TorusGeometry(8,0.5,12,44),
    new THREE.MeshBasicMaterial({color:0xffe95d}));
  ring.position.y=8; grp.add(ring);
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(6.4,6.4,90,24,1,true),
    new THREE.MeshBasicMaterial({color:0xffe95d,transparent:true,opacity:0.15,side:THREE.DoubleSide,
      blending:THREE.AdditiveBlending,depthWrite:false}));
  beam.position.y=45; grp.add(beam);
  grp.visible=false; scene.add(grp); checkpointMesh=grp;
}
function toast(msg,color='#5dff8f'){
  const t=$('toast'); t.textContent=msg; t.style.color=color; t.style.opacity=1;
  clearTimeout(t._h); t._h=setTimeout(()=>t.style.opacity=0,1900);
}
function setCash(v){ G.cash=v; $('cash').textContent='💵 $'+v.toLocaleString(); }
function showBest(){ $('best-time').textContent = G.best?`🏁 Best race time: ${fmtTime(G.best)}`:''; }
showBest();

function resetCar(x=6,z=60,heading=Math.PI){
  player.pos.set(x,0,z); player.vel.set(0,0,0); player.heading=heading;
  player.mesh.position.copy(player.pos); player.mesh.rotation.set(0,heading,0);
}
function enterDrive(mode){
  G.mode=mode; G.paused=false;
  $('menu').classList.add('hidden'); $('overlay').classList.add('hidden');
  $('fight-hud').classList.add('hidden'); $('touch-fight').classList.add('hidden');
  $('hud').classList.remove('hidden'); $('touch').classList.remove('hidden');
  checkpointMesh.visible = mode==='race';
  $('mode-label').textContent = mode==='race'?'🏁 STREET RACE':'FREE ROAM';
  $('nav-arrow').classList.toggle('hidden', mode!=='race');
  if(mode==='roam'){
    $('objective').textContent='Grab 💵 cash · 🏁 race gate north · 🥊 arena gate east';
    $('timer').textContent='';
  }
}
function startRace(){
  resetCar(6,-238,Math.PI); player.nitro=1;
  G.raceIdx=0; G.raceTime=0; G.raceState='count'; G.bannerT=3.2; G.gateCool=4;
  enterDrive('race'); placeCheckpoint(); updateRaceHUD();
  $('objective').textContent='Get ready…';
}
function placeCheckpoint(){
  const [x,z]=CHECKPOINTS[G.raceIdx];
  checkpointMesh.position.set(x,0,z);
}
function updateRaceHUD(){
  $('timer').textContent=fmtTime(G.raceTime);
  if(G.raceState==='run')
    $('objective').textContent=`Checkpoint ${G.raceIdx+1} / ${CHECKPOINTS.length}`+
      (G.raceIdx===CHECKPOINTS.length-1?' — FINISH!':'');
}
function finishRace(){
  G.raceState='done'; checkpointMesh.visible=false;
  const t=G.raceTime, isBest=!G.best||t<G.best;
  if(isBest){ G.best=t; localStorage.setItem('nv-best',String(t)); showBest(); }
  const reward=Math.max(150, Math.round(1400-t*7));
  setCash(G.cash+reward); sfx.go(); setTimeout(()=>sfx.cash(),250);
  showOverlay('🏁 FINISH!',`Time: ${fmtTime(t)}${isBest?'  ★ NEW BEST!':`\nBest: ${fmtTime(G.best)}`}\nPrize: +$${reward}`,
              'FREE ROAM', ()=>enterDrive('roam'));
}
function startFight(){
  G.mode='fight'; G.paused=false; G.gateCool=4;
  $('menu').classList.add('hidden'); $('overlay').classList.add('hidden');
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  $('fight-hud').classList.remove('hidden'); $('touch-fight').classList.remove('hidden');
  hero.rounds=0; viper.rounds=0; G.fightRound=1;
  resetRound();
}
function resetRound(){
  for(const [f,x,dir] of [[hero,-3.4,1],[viper,3.4,-1]]){
    f.x=x; f.y=0; f.vy=0; f.hp=100; f.facing=dir; f.state='idle'; f.t=0; f.block=false; f.crouch=false;
  }
  hero.meter=clamp(hero.meter,0,100); viper.meter=clamp(viper.meter,0,100);
  G.fightTimer=60; G.fightState='intro'; G.bannerT=1.7;
  banner(`ROUND ${G.fightRound}`); sfx.count();
  updateFightHUD();
}
function banner(txt){ $('fight-banner').textContent=txt; }
function updateFightHUD(){
  $('p-hp').style.width=hero.hp+'%'; $('e-hp').style.width=viper.hp+'%';
  $('p-meter').style.width=hero.meter+'%'; $('e-meter').style.width=viper.meter+'%';
  $('p-rounds').textContent='●'.repeat(hero.rounds);
  $('e-rounds').textContent='●'.repeat(viper.rounds);
  $('fight-timer').textContent=Math.max(0,Math.ceil(G.fightTimer));
}
function endRound(winner){
  G.fightState='over'; G.bannerT=2.6;
  const loser=winner===hero?viper:hero;
  if(loser.hp<=0){ loser.state='ko'; loser.t=0; banner('K.O.!'); sfx.ko(); }
  else { banner(winner===hero?'YOU WIN THE ROUND':'VIPER WINS THE ROUND'); sfx.go(); }
  winner.rounds++; updateFightHUD();
}
function endFight(){
  const won=hero.rounds>viper.rounds, reward=won?600:150;
  setCash(G.cash+reward);
  showOverlay(won?'🏆 CHAMPION!':'💀 DEFEATED',
    `${won?'You settled the vendetta.':'Viper keeps the rooftop… this time.'}\nRounds ${hero.rounds} — ${viper.rounds} · +$${reward}`,
    'BACK TO THE CITY', ()=>{ resetCar(238,6,Math.PI/2); enterDrive('roam'); });
}
function showOverlay(title,text,primaryLabel,onPrimary){
  G.paused=true;
  $('overlay-title').textContent=title; $('overlay-text').textContent=text;
  const btn=$('overlay-primary'); btn.textContent=primaryLabel;
  btn.onclick=()=>{ sfx.click(); G.paused=false; $('overlay').classList.add('hidden'); onPrimary&&onPrimary(); };
  $('overlay').classList.remove('hidden');
}
function toMenu(){
  G.mode='menu'; G.paused=false; banner('');
  $('overlay').classList.add('hidden'); $('hud').classList.add('hidden');
  $('fight-hud').classList.add('hidden'); $('touch').classList.add('hidden');
  $('touch-fight').classList.add('hidden'); $('menu').classList.remove('hidden');
  checkpointMesh.visible=false; showBest();
}
document.querySelectorAll('#menu [data-mode]').forEach(b=>b.onclick=()=>{
  initAudio(); sfx.click();
  if(b.dataset.mode==='race') startRace();
  else if(b.dataset.mode==='fight') startFight();
  else { resetCar(); enterDrive('roam'); }
});
$('overlay-menu').onclick=()=>{ sfx.click(); toMenu(); };

// ---------------- Input ----------------
const keys={};
const touch={};
addEventListener('keydown',e=>{
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if(e.repeat) return;
  keys[e.code]=true; initAudio();
  if(e.code==='KeyC' && (G.mode==='roam'||G.mode==='race')){
    player.camMode=(player.camMode+1)%3;
    toast(['📷 Chase cam','📷 Hood cam','📷 Top cam'][player.camMode],'#9fd8ff');
  }
  if(e.code==='KeyR' && (G.mode==='roam'||G.mode==='race')){
    const rx=ROADS.reduce((a,r)=>Math.abs(r-player.pos.x)<Math.abs(a-player.pos.x)?r:a,0);
    const rz=ROADS.reduce((a,r)=>Math.abs(r-player.pos.z)<Math.abs(a-player.pos.z)?r:a,0);
    if(Math.abs(rx-player.pos.x)<Math.abs(rz-player.pos.z)) resetCar(rx,player.pos.z,0);
    else resetCar(player.pos.x,rz,Math.PI/2);
    toast('Car reset','#9fd8ff');
  }
  if((e.code==='Escape'||e.code==='KeyP') && G.mode!=='menu'){
    if(G.paused){ G.paused=false; $('overlay').classList.add('hidden'); }
    else showOverlay('⏸ PAUSED','Take a breath. The city waits.','RESUME',null);
  }
  if(G.mode==='fight' && !G.paused && G.fightState==='run'){
    if(e.code==='KeyJ') startAttack(hero,'punch');
    if(e.code==='KeyK') startAttack(hero,'kick');
    if(e.code==='KeyL'){ if(!startAttack(hero,'special')) toast('⚡ Special needs a full meter!','#c9b3ff'); }
    if(e.code==='KeyW' && hero.y===0 && !['punch','kick','special','hurt','ko'].includes(hero.state)) hero.vy=8.6;
  }
});
addEventListener('keyup',e=>keys[e.code]=false);
document.querySelectorAll('#touch button,#touch-fight button').forEach(b=>{
  const k=b.dataset.k;
  const on=e=>{ e.preventDefault(); initAudio(); touch[k]=true;
    if(G.mode==='fight'&&G.fightState==='run'&&!G.paused){
      if(k==='punch')startAttack(hero,'punch');
      if(k==='kick')startAttack(hero,'kick');
      if(k==='special')startAttack(hero,'special');
      if(k==='jump'&&hero.y===0)hero.vy=8.6;
    } };
  const off=e=>{ e.preventDefault(); touch[k]=false; };
  b.addEventListener('pointerdown',on); b.addEventListener('pointerup',off);
  b.addEventListener('pointerleave',off); b.addEventListener('pointercancel',off);
});
function driveInput(){
  const gp=navigator.getGamepads?[...navigator.getGamepads()].find(g=>g&&g.connected):null;
  const ax=gp?gp.axes[0]:0, btn=i=>gp&&gp.buttons[i]&&gp.buttons[i].pressed;
  return {
    gas: keys.KeyW||keys.ArrowUp||touch.gas||btn(7),
    brake: keys.KeyS||keys.ArrowDown||touch.brake||btn(6),
    left: keys.KeyA||keys.ArrowLeft||touch.left||ax<-0.35,
    right: keys.KeyD||keys.ArrowRight||touch.right||ax>0.35,
    hand: keys.Space||btn(0),
    nitro: keys.ShiftLeft||keys.ShiftRight||touch.nitro||btn(5),
  };
}

// ---------------- Driving ----------------
const fwdOf=h=>new THREE.Vector3(-Math.sin(h),0,-Math.cos(h));
function updateDriving(dt){
  const inp=driveInput(), fwd=fwdOf(player.heading);
  const right=new THREE.Vector3(-fwd.z,0,fwd.x);
  let vF=player.vel.dot(fwd), vR=player.vel.dot(right);
  const usingNitro=inp.nitro&&inp.gas&&player.nitro>0.02;
  if(usingNitro) player.nitro=Math.max(0,player.nitro-dt*0.42);
  else player.nitro=Math.min(1,player.nitro+dt*0.09);
  const maxF=usingNitro?74:52;
  if(G.raceState!=='count'||G.mode!=='race'){
    if(inp.gas) vF+= (usingNitro?46:30)*dt*(1-clamp(vF/maxF,0,1)*0.75);
    if(inp.brake) vF-= (vF>1?44:20)*dt;
  }
  vF=clamp(vF,-17,maxF);
  vF-=vF*0.35*dt;                                   // drag
  if(!inp.gas&&!inp.brake) vF-=vF*0.8*dt;
  const steerTarget=(inp.left?1:0)-(inp.right?1:0);
  player.steer+=(steerTarget-player.steer)*Math.min(1,dt*9);
  const speedFac=clamp(Math.abs(vF)/14,0,1)/(1+Math.abs(vF)*0.012);
  player.heading+=player.steer*1.85*speedFac*dt*Math.sign(vF||1)*(inp.hand?1.45:1);
  const grip=inp.hand?1.6:9.5;
  vR-=vR*Math.min(1,grip*dt);
  const nf=fwdOf(player.heading), nr=new THREE.Vector3(-nf.z,0,nf.x);
  player.vel.copy(nf).multiplyScalar(vF).addScaledVector(nr,vR);
  player.pos.addScaledVector(player.vel,dt);
  player.pos.x=clamp(player.pos.x,-HALF+6,HALF-6);
  player.pos.z=clamp(player.pos.z,-HALF+6,HALF-6);

  // building collisions (circle vs AABB)
  for(const c of colliders){
    const cx=clamp(player.pos.x,c.minX,c.maxX), cz=clamp(player.pos.z,c.minZ,c.maxZ);
    const dx=player.pos.x-cx, dz=player.pos.z-cz, d2=dx*dx+dz*dz, R=2.0;
    if(d2<R*R){
      const d=Math.sqrt(d2)||0.001, nx=d2>0.0001?dx/d:(player.pos.x<(c.minX+c.maxX)/2?-1:1),
            nz=d2>0.0001?dz/d:0;
      player.pos.x=cx+nx*R; player.pos.z=cz+nz*R;
      const vn=player.vel.x*nx+player.vel.z*nz;
      if(vn<0){
        if(vn<-13){ sfx.crash(); G.shake=Math.min(1,-vn/34); toast('💥 Ouch!','#ff8a8a'); }
        player.vel.x-=vn*nx*1.25; player.vel.z-=vn*nz*1.25;
        player.vel.multiplyScalar(0.72);
      }
    }
  }
  // traffic collisions
  for(const t of traffic){
    const p=t.mesh.position, dx=player.pos.x-p.x, dz=player.pos.z-p.z, d2=dx*dx+dz*dz;
    if(d2<20.3&&d2>0.001){
      const d=Math.sqrt(d2), nx=dx/d, nz=dz/d;
      player.pos.x=p.x+nx*4.6; player.pos.z=p.z+nz*4.6;
      const vn=player.vel.x*nx+player.vel.z*nz;
      if(vn<0){ if(vn<-9){sfx.crash();G.shake=Math.min(1,-vn/30);}
        player.vel.x-=vn*nx*1.3; player.vel.z-=vn*nz*1.3; player.vel.multiplyScalar(0.78); }
    }
  }
  player.mesh.position.copy(player.pos);
  player.mesh.rotation.y=player.heading;
  player.mesh.rotation.z=clamp(-vR*0.012,-0.09,0.09);
  for(const w of player.mesh.userData.wheels) w.rotation.x-=vF*dt/0.42;
  for(const f of nitroFlames){ f.visible=usingNitro; f.scale.z=usingNitro?rand(0.8,1.5):1; }
  headlight.position.copy(player.pos).addScaledVector(nf,2.4).y=1.1;
  headlight.target.position.copy(player.pos).addScaledVector(nf,42);
  $('speed').textContent=Math.round(Math.abs(vF)*2.05);
  $('nitro-bar').style.width=(player.nitro*100)+'%';
  if(AC&&engineOsc){
    const rpm=55+Math.abs(vF)*4.6+(inp.gas?26:0)+(usingNitro?40:0);
    engineOsc.frequency.setTargetAtTime(rpm,AC.currentTime,0.06);
    engineOsc._sub.frequency.setTargetAtTime(rpm/2,AC.currentTime,0.06);
    engineFilter.frequency.setTargetAtTime(380+Math.abs(vF)*22,AC.currentTime,0.08);
    engineGain.gain.setTargetAtTime(G.paused?0:0.028+Math.abs(vF)*0.0009,AC.currentTime,0.1);
  }
  sunLight.position.set(player.pos.x-140,220,player.pos.z-90);
  sunLight.target.position.copy(player.pos);
  return {vF,usingNitro};
}
function updateCamera(dt,usingNitro){
  const fwd=fwdOf(player.heading);
  let desired, look;
  cam.up.set(0,1,0);
  if(player.camMode===1){
    desired=player.pos.clone().addScaledVector(fwd,0.4); desired.y=1.5;
    look=player.pos.clone().addScaledVector(fwd,30); look.y=1.1;
    cam.position.copy(desired); cam.lookAt(look);
  } else if(player.camMode===2){
    cam.up.copy(fwd);
    desired=player.pos.clone(); desired.y=78;
    cam.position.lerp(desired,Math.min(1,dt*4)); cam.lookAt(player.pos.x,0,player.pos.z);
  } else {
    desired=player.pos.clone().addScaledVector(fwd,-13.5); desired.y=6.4;
    cam.position.lerp(desired,Math.min(1,dt*4.2));
    look=player.pos.clone().addScaledVector(fwd,11); look.y=1.6;
    cam.lookAt(look);
  }
  if(G.shake>0.01){
    cam.position.x+=rand(-1,1)*G.shake*0.5; cam.position.y+=rand(-1,1)*G.shake*0.4;
    G.shake*=Math.pow(0.02,dt);
  }
  const targetFov=usingNitro?79:68;
  if(Math.abs(cam.fov-targetFov)>0.1){ cam.fov+=(targetFov-cam.fov)*Math.min(1,dt*5); cam.updateProjectionMatrix(); }
}
function updatePickups(dt,time){
  for(const p of pickups){
    p.mesh.rotation.y+=dt*2.6;
    p.mesh.position.y=1.5+Math.sin(time*2.4+p.phase)*0.35;
    if(player.pos.distanceTo(p.mesh.position)<4.2){
      setCash(G.cash+50); sfx.cash(); toast('💵 +$50');
      const vert=Math.random()<0.5, road=ROADS[randi(0,6)], at=rand(-290,290);
      p.mesh.position.set(vert?road+rand(-7,7):at,1.5,vert?at:road+rand(-7,7));
    }
  }
}
function drawMinimap(){
  const cv=$('minimap'), g=cv.getContext('2d'), S=cv.width, w2m=v=>(v+HALF)/(HALF*2)*S;
  g.fillStyle='#0a0620'; g.fillRect(0,0,S,S);
  g.strokeStyle='#3d2f7a'; g.lineWidth=5;
  for(const r of ROADS){
    g.beginPath(); g.moveTo(w2m(r),0); g.lineTo(w2m(r),S); g.stroke();
    g.beginPath(); g.moveTo(0,w2m(r)); g.lineTo(S,w2m(r)); g.stroke();
  }
  g.fillStyle='#2bff6e';
  for(const p of pickups) g.fillRect(w2m(p.mesh.position.x)-1.5,w2m(p.mesh.position.z)-1.5,3,3);
  const dot=(x,z,c,r)=>{ g.fillStyle=c; g.beginPath(); g.arc(w2m(x),w2m(z),r,0,7); g.fill(); };
  dot(raceGate.x,raceGate.z,'#ffe95d',5); dot(arenaGate.x,arenaGate.z,'#ff2e2e',5);
  if(G.mode==='race'&&G.raceState!=='done'){
    const [x,z]=CHECKPOINTS[G.raceIdx]; dot(x,z,'#ffffff',6); dot(x,z,'#ffe95d',4);
  }
  g.save(); g.translate(w2m(player.pos.x),w2m(player.pos.z));
  g.rotate(Math.atan2(-Math.cos(player.heading),-Math.sin(player.heading))+Math.PI/2);
  g.fillStyle='#00e5ff'; g.beginPath(); g.moveTo(0,-7); g.lineTo(4.5,5); g.lineTo(-4.5,5); g.closePath(); g.fill();
  g.restore();
}

// ---------------- Fight update ----------------
function fighterPhysics(f,dt){
  f.t+=dt;
  if(f.y>0||f.vy>0){ f.vy-=24*dt; f.y+=f.vy*dt; if(f.y<=0){f.y=0;f.vy=0;} }
  const a=ATTACKS[f.state];
  if(a&&f.t>=a.dur){ f.state='idle'; f.t=0; }
  if(f.state==='hurt'&&f.t>=0.32){ f.state='idle'; f.t=0; }
}
function attackCheck(att,def){
  const a=ATTACKS[att.state];
  if(!a||att.hitDone) return;
  if(att.t<a.active[0]||att.t>a.active[1]) return;
  const dx=def.x-att.x;
  if(Math.sign(dx)===att.facing&&Math.abs(dx)<a.range&&Math.abs(def.y-att.y)<1.7){
    att.hitDone=true; applyHit(att,def,att.state);
    if(def.hp<=0&&G.fightState==='run') endRound(att);
  }
}
function updateAI(dt){
  const f=viper, dist=hero.x-f.x, ad=Math.abs(dist), agg=0.55+G.fightRound*0.22;
  f.aiT-=dt;
  const busy=['punch','kick','special','hurt','ko'].includes(f.state);
  if(busy||G.fightState!=='run') return;
  f.block=false; f.crouch=false;
  // react to player attacks
  if(ATTACKS[hero.state]&&ad<3.2&&Math.random()<dt*7*agg){ f.block=true; f.crouch=Math.random()<0.4; return; }
  if(f.meter>=100&&ad<3.4){ startAttack(f,'special'); return; }
  if(f.aiT<=0){
    f.aiT=rand(0.25,0.7)/agg;
    const r=Math.random();
    if(ad<2.3&&r<0.62*agg){ startAttack(f,Math.random()<0.55?'punch':'kick'); return; }
    if(r<0.12&&f.y===0) f.vy=8.4;
    f.aiDir = ad>2.1?Math.sign(dist):(Math.random()<0.3?-Math.sign(dist):0);
  }
  if(f.aiDir!==0){ f.x=clamp(f.x+f.aiDir*3.4*dt,-8.6,8.6); f.state='walk'; }
  else f.state='idle';
}
function updateFight(dt,time){
  if(G.fightState==='intro'){
    G.bannerT-=dt;
    if(G.bannerT<0.75) banner('FIGHT!');
    if(G.bannerT<=0){ G.fightState='run'; banner(''); sfx.go(); }
  } else if(G.fightState==='run'){
    G.fightTimer-=dt; updateFightHUD();
    if(G.fightTimer<=0) endRound(hero.hp>=viper.hp?hero:viper);
    // player movement
    const busy=['punch','kick','special','hurt','ko'].includes(hero.state);
    hero.block=!!(keys.KeyS||keys.ArrowDown||touch.block)&&hero.y===0&&!busy;
    hero.crouch=hero.block;
    if(!busy&&!hero.block){
      const mv=((keys.KeyD||keys.ArrowRight||touch.right)?1:0)-((keys.KeyA||keys.ArrowLeft||touch.left)?1:0);
      if(mv!==0){ hero.x=clamp(hero.x+mv*4.4*dt,-8.6,8.6); hero.state='walk'; }
      else hero.state='idle';
    }
    updateAI(dt);
  } else if(G.fightState==='over'){
    G.bannerT-=dt;
    if(G.bannerT<=0){
      if(hero.rounds>=2||viper.rounds>=2) endFight();
      else { G.fightRound++; resetRound(); }
    }
  }
  hero.facing=viper.x>=hero.x?1:-1; viper.facing=-hero.facing;
  if(Math.abs(hero.x-viper.x)<1.05&&hero.y===0&&viper.y===0){
    const push=(1.05-Math.abs(hero.x-viper.x))/2*Math.sign(hero.x-viper.x||1);
    hero.x=clamp(hero.x+push,-8.6,8.6); viper.x=clamp(viper.x-push,-8.6,8.6);
  }
  fighterPhysics(hero,dt); fighterPhysics(viper,dt);
  if(G.fightState==='run'){ attackCheck(hero,viper); attackCheck(viper,hero); }
  poseFighter(hero,time); poseFighter(viper,time);
  for(let i=sparks.length-1;i>=0;i--){
    const s=sparks[i]; s.life-=dt; s.vy-=12*dt;
    s.m.position.x+=s.vx*dt; s.m.position.y+=s.vy*dt;
    if(s.life<=0){ fightScene.remove(s.m); sparks.splice(i,1); }
  }
  fightCam.position.x=((hero.x+viper.x)/2)*0.45;
  fightCam.position.z=13.5+Math.abs(hero.x-viper.x)*0.55;
  fightCam.lookAt((hero.x+viper.x)/2,2.1,0);
  if(AC&&engineGain) engineGain.gain.setTargetAtTime(0,AC.currentTime,0.1);
}

// ---------------- Main loop ----------------
const clock=new THREE.Clock();
let elapsed=0;
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),0.05);
  elapsed+=dt;
  raceGate.ring.rotation.y=Math.sin(elapsed*0.9)*0.5; arenaGate.ring.rotation.y=Math.sin(elapsed*0.9+2)*0.5;
  checkpointMesh.children[0].position.y=8+Math.sin(elapsed*2.2)*0.7;
  if(G.gateCool>0) G.gateCool-=dt;

  if(G.mode==='menu'){
    updateTraffic(dt);
    const a=elapsed*0.07;
    cam.up.set(0,1,0);
    cam.position.set(Math.cos(a)*150,58,Math.sin(a)*150);
    cam.lookAt(0,14,0);
    renderer.render(scene,cam);
    return;
  }
  if(G.paused){ renderer.render(G.mode==='fight'?fightScene:scene, G.mode==='fight'?fightCam:cam); return; }

  if(G.mode==='fight'){ updateFight(dt,elapsed); renderer.render(fightScene,fightCam); return; }

  updateTraffic(dt);
  const {usingNitro}=updateDriving(dt);
  updateCamera(dt,usingNitro);
  updatePickups(dt,elapsed);
  drawMinimap();

  if(G.mode==='roam'&&G.gateCool<=0){
    if(Math.hypot(player.pos.x-raceGate.x,player.pos.z-raceGate.z)<8.5) startRace();
    else if(Math.hypot(player.pos.x-arenaGate.x,player.pos.z-arenaGate.z)<8.5) startFight();
  }
  if(G.mode==='race'){
    if(G.raceState==='count'){
      G.bannerT-=dt;
      const n=Math.ceil(G.bannerT-0.2);
      $('objective').textContent=G.bannerT>0.2?`🏁 ${n}…`:'🏁 GO!';
      if(G.bannerT<=0){ G.raceState='run'; sfx.go(); updateRaceHUD(); }
      else if(Math.abs(G.bannerT%1)<dt) sfx.count();
    } else if(G.raceState==='run'){
      G.raceTime+=dt; updateRaceHUD();
      const [x,z]=CHECKPOINTS[G.raceIdx];
      const dx=x-player.pos.x, dz=z-player.pos.z;
      const target=Math.atan2(-dx,-dz);
      let diff=target-player.heading;
      while(diff>Math.PI)diff-=Math.PI*2; while(diff<-Math.PI)diff+=Math.PI*2;
      $('nav-arrow').style.transform=`translateX(-50%) rotate(${-diff-Math.PI/2}rad)`;
      if(Math.hypot(dx,dz)<10.5){
        G.raceIdx++;
        if(G.raceIdx>=CHECKPOINTS.length) finishRace();
        else { sfx.checkpoint(); toast(`✅ Checkpoint ${G.raceIdx}/${CHECKPOINTS.length}`,'#ffe95d');
               placeCheckpoint(); updateRaceHUD(); }
      }
    }
  }
  renderer.render(scene,cam);
}
resetCar();
setCash(0);
animate();
