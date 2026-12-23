// Tote: Stocker's 3D helper. A plush canvas grocery bag with big eyes that keeps an eye on the house.
// One renderer and one canvas; the page moves the canvas to wherever the character should appear.
import * as T from './three.module.min.js';

let R = null, scene, cam, canvas, rig, raf = 0, failed = false;
const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => performance.now() / 1000;
const state = { mood: 'happy', talk: false, act: null, press: false, squash: 0, sv: 0, joy: 0, surprise: 0, stocked: 0, lid: 0, blink: 0, nextBlink: now() + 2,
  nextIdle: now() + 7, gx: 0, gy: 0, tgx: 0, tgy: 0, lastPointer: -10, drop: 0, built: 0, tilt: 0, lastTap: -9, party: 0, heartGap: 0 };

function build() {
const bag = new T.Group(), turn = new T.Group(); turn.add(bag); scene.add(turn);
/* ---- shape of the bag ---- */
const H=1.5, N=3.4;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function half(y){const u=clamp(y/H,0,1);let r=1;if(u<.2){const k=1-u/.2;r=.74+.26*Math.pow(Math.max(0,1-Math.pow(k,2.4)),1/2.4);}
  const puff=1+.05*Math.sin(Math.PI*u);return[(.88+.2*u)*r*puff,(.6-.06*u)*r*puff];}
function surfZ(x,y){const[w,d]=half(y);return d*Math.pow(Math.max(0,1-Math.pow(Math.abs(x/w),N)),1/N);}
function bodyGeo(){const n=80,m=44,P=[],I=[];
  for(let j=0;j<=m;j++){const y=H*j/m,[w,d]=half(y);for(let i=0;i<n;i++){const t=i/n*Math.PI*2,c=Math.cos(t),s=Math.sin(t);
    P.push(w*Math.sign(c)*Math.pow(Math.abs(c),2/N),y,d*Math.sign(s)*Math.pow(Math.abs(s),2/N));}}
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;I.push(a,a+n,b,b,a+n,b+n);}
  const c=P.length/3;P.push(0,0,0);for(let i=0;i<n;i++)I.push(c,i,(i+1)%n);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();return g;}

/* ---- fur: many thin shells, each cut into strands ---- */
const rgb=h=>new T.Vector3((h>>16&255)/255,(h>>8&255)/255,(h&255)/255);
const CREAM=0xf0e3c4, GREEN=0x23664d;
const sway={value:new T.Vector3()};
const VS=`uniform float uLayer,uLen,uFace;uniform vec3 uSway;varying vec3 vBase,vN,vV;
float hole(vec2 c,float r){return smoothstep(r*.8,r*1.35,distance(position.xy,c));}
void main(){vBase=position;float k=1.;
 if(uFace>.5&&position.z>0.){k=hole(vec2(-.235,.86),.19)*hole(vec2(.235,.86),.19)*hole(vec2(0.,.57),.13);k=.12+.88*k;}
 vec3 p=position+normal*uLen*uLayer*k+uSway*uLayer*uLayer+vec3(0.,-.3*uLen*uLayer*uLayer,0.);
 vec4 mv=modelViewMatrix*vec4(p,1.);vN=normalize(mat3(modelMatrix)*normal);vV=normalize(cameraPosition-(modelMatrix*vec4(p,1.)).xyz);
 gl_Position=projectionMatrix*mv;}`;
const FS=`uniform float uLayer,uSplit,uDen;uniform vec3 uTop,uBot;varying vec3 vBase,vN,vV;
vec3 hash(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return fract(sin(p)*43758.5453);}
void main(){vec3 q=mat3(.80,.36,-.48,-.48,.86,-.16,.36,.36,.86)*vBase*uDen,c=floor(q),h=hash(c);
 if(uLayer>0.){vec3 f=fract(q)-.5-(h-.5)*.35;if(uLayer>.5+.5*h.x||length(f)>.82*(1.-uLayer*.7))discard;}
 vec3 col=vBase.y>uSplit?uTop:uBot;col*=.93+.14*h.y;
 vec3 n=normalize(vN);float w=dot(n,normalize(vec3(-.5,.7,.6)))*.5+.5;
 col*=(.6+.48*w)*mix(.8,1.08,uLayer);
 col+=pow(1.-abs(dot(n,normalize(vV))),2.5)*.22*uLayer;
 gl_FragColor=vec4(col,1.);}`;
const furSets=[];
function fur(geo,top,bot,split,len,shells,face,den){const g=new T.Group(),list=[];
  for(let i=0;i<=shells;i++){const m=new T.ShaderMaterial({vertexShader:VS,fragmentShader:FS,uniforms:{uLayer:{value:i/shells},uLen:{value:len},uSway:sway,uFace:{value:face?1:0},uSplit:{value:split},uDen:{value:den},uTop:{value:rgb(top)},uBot:{value:rgb(bot)}}});
    const o=new T.Mesh(geo,m);o.frustumCulled=false;g.add(o);list.push(o);}
  furSets.push(list);g.userData.setGeo=ng=>{list.forEach(o=>o.geometry=ng);};return g;}

const std=(c,r=.8,extra={})=>new T.MeshStandardMaterial({color:c,roughness:r,...extra});
const mesh=(g,m,p,s)=>{const o=new T.Mesh(g,m);if(p)o.position.set(...p);if(s)o.scale.set(...s);return o;};
const ball=new T.SphereGeometry(1,40,28);
const V=(x,y,z)=>new T.Vector3(x,y,z);
const tube=(pts,r,m,seg=40)=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),seg,r,10,false),m);

const bodyG=bodyGeo(), body=fur(bodyG,CREAM,GREEN,.42,.085,18,true,56);bag.add(body);
// opening: dark inside and a plush rim
const rimPts=[];for(let i=0;i<80;i++){const t=i/80*Math.PI*2,c=Math.cos(t),s=Math.sin(t),[w,d]=half(H);
  rimPts.push(V(w*Math.sign(c)*Math.pow(Math.abs(c),2/N),H,d*Math.sign(s)*Math.pow(Math.abs(s),2/N)));}
bag.add(fur(new T.TubeGeometry(new T.CatmullRomCurve3(rimPts,true),96,.055,10,true),CREAM,CREAM,0,.04,7,false,52));
const lidShape=new T.Shape(rimPts.map(p=>new T.Vector2(p.x*.98,p.z*.98)));
const lidM=mesh(new T.ShapeGeometry(lidShape),std(0x6b5a3e,1,{side:T.DoubleSide}),[0,H-.01,0]);lidM.rotation.x=Math.PI/2;bag.add(lidM);

/* ---- straps with stitches; handles droop with mood ---- */
const X=.56, thread=std(0xfaf1d8,.6), dash=new T.CapsuleGeometry(.011,.034,3,8), UP=V(0,1,0);
function path(front,drop){const P=[];const zf=y=>surfZ(X,y)+.085;
  if(front){for(let k=0;k<=7;k++){const y=.06+(H-.06)*k/7;P.push(V(-X,y,zf(y)));}}else P.push(V(-X,H-.1,-surfZ(X,H)));
  const h=.66-drop*(front?.55:.12), z=front?surfZ(X,H)+.085+drop*.28:-surfZ(X,H)-.02;
  [[-.93,.55],[-.62,.9],[0,1],[.62,.9],[.93,.55]].forEach(a=>P.push(V(a[0]*X,H+a[1]*h,z)));
  if(front){for(let k=7;k>=0;k--){const y=.06+(H-.06)*k/7;P.push(V(X,y,zf(y)));}}else P.push(V(X,H-.1,-surfZ(X,H)));
  return P;}
const straps=[true,false].map(front=>{const geo=new T.TubeGeometry(new T.CatmullRomCurve3(path(front,0)),72,.07,9,false);
  const f=fur(geo,GREEN,GREEN,0,.028,6,false,60);bag.add(f);
  const st=new T.InstancedMesh(dash,thread,front?70:28);st.frustumCulled=false;bag.add(st);return{front,f,st};});
function buildStraps(drop){const m=new T.Matrix4(),q=new T.Quaternion(),one=V(1,1,1);
  for(const s of straps){const c=new T.CatmullRomCurve3(path(s.front,drop));const g=new T.TubeGeometry(c,72,.07,9,false);
    const old=s.f.children[0].geometry;s.f.userData.setGeo(g);old.dispose();
    for(let i=0;i<s.st.count;i++){const u=(i+.5)/s.st.count,p=c.getPointAt(u),t=c.getTangentAt(u);p.z+=s.front?.095:-.095;
      q.setFromUnitVectors(UP,t);m.compose(p,q,one);s.st.setMatrixAt(i,m);}
    s.st.instanceMatrix.needsUpdate=true;}}
buildStraps(0);

/* ---- name label ---- */
function tex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;}
const labelT=tex(384,128,g=>{g.fillStyle='#f4ead0';g.beginPath();g.roundRect(4,4,376,120,18);g.fill();g.setLineDash([14,10]);g.lineWidth=4;g.strokeStyle='#23664d';g.beginPath();g.roundRect(18,18,348,92,10);g.stroke();
  g.fillStyle='#1f4d3d';g.font='600 76px "Instrument Sans",system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('tote',192,68);});
bag.add(mesh(new T.PlaneGeometry(.48,.16),new T.MeshBasicMaterial({map:labelT,transparent:true}),[0,.23,surfZ(0,.23)+.09]));

/* ---- face ---- */
const white=std(0xffffff,.25), iris=std(0x3a2414,.15), pupil=std(0x0b0807,.08), glint=new T.MeshBasicMaterial({color:0xffffff});
const lidMat=std(0xf0e3c4,1), ink=std(0x241610,.6);
const eyes=[-1,1].map(side=>{const g=new T.Group();g.position.set(side*.235,.86,surfZ(.235,.86)+.015);g.rotation.y=side*.08;
  g.add(mesh(ball,std(0x2b1d14,.7),[0,0,-.02],[.19,.21,.07]));
  g.add(mesh(ball,white,null,[.172,.193,.095]));
  const look=new T.Group();g.add(look);
  look.add(mesh(ball,iris,[0,0,.065],[.13,.148,.05]),mesh(ball,pupil,[0,0,.087],[.093,.108,.042]));
  look.add(mesh(ball,glint,[.045,.055,.128],[.038,.042,.012]),mesh(ball,glint,[-.042,-.048,.126],[.018,.018,.008]));
  const lid=new T.Group();lid.scale.set(.19,.212,.15);const dome=new T.Mesh(new T.SphereGeometry(1,32,16,0,Math.PI*2,0,Math.PI/2),lidMat);lid.add(dome);g.add(lid);
  const happy=tube([V(-.12,-.02,.14),V(0,.05,.165),V(.12,-.02,.14)],.018,ink,20), sleep=tube([V(-.12,.02,.14),V(0,-.045,.165),V(.12,.02,.14)],.018,ink,20);g.add(happy,sleep);
  const brow=tube([V(-.085,0,0),V(0,.028,.012),V(.085,0,0)],.017,ink,16);brow.position.set(0,.265,.075);g.add(brow);
  bag.add(g);return{g,look,dome,happy,sleep,brow,side};});
const mz=surfZ(0,.57)+.04, mouth=new T.Group();mouth.position.set(0,.575,mz);bag.add(mouth);
const smile=tube([V(-.085,.015,0),V(0,-.045,.015),V(.085,.015,0)],.017,ink,20), frown=tube([V(-.07,-.035,0),V(0,.012,.015),V(.07,-.035,0)],.017,ink,20);
const openM=new T.Group();{const s=new T.Shape();s.moveTo(-.1,.02);s.quadraticCurveTo(0,.045,.1,.02);s.bezierCurveTo(.085,-.13,-.085,-.13,-.1,.02);
  openM.add(mesh(new T.ShapeGeometry(s,24),std(0x4a1c14,.6),[0,0,.012]),mesh(ball,std(0xe4736a,.6),[0,-.062,.012],[.052,.028,.012]));}
const oh=mesh(ball,std(0x4a1c14,.5),[0,-.015,0],[.042,.052,.02]);mouth.add(smile,frown,openM,oh);
const blushT=tex(64,64,g=>{const r=g.createRadialGradient(32,32,2,32,32,30);r.addColorStop(0,'rgba(232,120,105,.55)');r.addColorStop(1,'rgba(232,120,105,0)');g.fillStyle=r;g.fillRect(0,0,64,64);});
for(const s of[-1,1])bag.add(mesh(new T.PlaneGeometry(.2,.14),new T.MeshBasicMaterial({map:blushT,transparent:true,depthWrite:false}),[s*.37,.62,surfZ(.37,.62)+.085]));
// little feet
const feet=[];
for(const s of[-1,1]){const g=new T.SphereGeometry(1,32,20);g.scale(.21,.11,.25);const f=fur(g,GREEN,GREEN,-9,.045,7,false,52);f.position.set(s*.46,.02,.34);turn.add(f);feet.push(f);}
// soft shadow
const shT=tex(128,128,g=>{const r=g.createRadialGradient(64,64,6,64,64,62);r.addColorStop(0,'rgba(20,25,20,.38)');r.addColorStop(1,'rgba(20,25,20,0)');g.fillStyle=r;g.fillRect(0,0,128,128);});
const sh=mesh(new T.PlaneGeometry(3.4,2),new T.MeshBasicMaterial({map:shT,transparent:true,depthWrite:false}),[0,-.1,0]);sh.rotation.x=-Math.PI/2;scene.add(sh);

/* ---- groceries ---- */
const env=(()=>{const sc=new T.Scene();sc.background=new T.Color(0x8d8a82);
  const panel=(c,x,y,z,w,h)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);sc.add(m);};
  panel(0xffffff,-4,4,4,4,4);panel(0xdfe8ff,5,1,2,2,5);panel(0xfff1d6,0,6,-2,7,3);panel(0x5a5348,0,-5,0,12,12);
  const p=new T.PMREMGenerator(R);const t=p.fromScene(sc,.04).texture;p.dispose();return t;})();
const pbr=(o)=>new T.MeshPhysicalMaterial({envMap:env,envMapIntensity:.55,...o});
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
function noiseTex(base,specks,n,w=256,h=256){return tex(w,h,g=>{g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<n;i++){g.fillStyle=specks[i%specks.length];g.beginPath();g.arc(rnd()*w,rnd()*h,.6+rnd()*2.2,0,7);g.fill();}});}
/* a tube whose thickness, colour and bumps change along its length */
function sweep(pts,rad,col,sides,seg,facet=0){const c=new T.CatmullRomCurve3(pts),F=c.computeFrenetFrames(seg,false),P=[],C=[],I=[],k=new T.Color();
  for(let j=0;j<=seg;j++){const u=j/seg,p=c.getPointAt(u);for(let i=0;i<=sides;i++){const a=i/sides*Math.PI*2;
    const d=F.normals[j].clone().multiplyScalar(Math.cos(a)).addScaledVector(F.binormals[j],Math.sin(a));
    const rr=rad(u,d)*(1+facet*Math.cos(a*5));P.push(p.x+d.x*rr,p.y+d.y*rr,p.z+d.z*rr);col(k,u,d);C.push(k.r,k.g,k.b);}}
  for(let j=0;j<seg;j++)for(let i=0;i<sides;i++){const q=j*(sides+1)+i;I.push(q,q+1,q+sides+1,q+1,q+sides+2,q+sides+1);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();return g;}
const mix=(k,a,b,t)=>k.setHex(a).lerp(new T.Color(b),clamp(t,0,1));
const crumbT=noiseTex('#808080',['#999999','#6a6a6a','#8a8a8a'],2600);crumbT.wrapS=crumbT.wrapT=T.RepeatWrapping;crumbT.colorSpace=T.NoColorSpace;crumbT.repeat.set(3,6);
const breadM=pbr({vertexColors:true,roughness:.68,bumpMap:crumbT,bumpScale:2.2,envMapIntensity:.3});
function loaf(){const g=new T.Group();
  const slash=(u,d)=>{if(d.z<.25)return 0;const v=(u*4.2+d.x*.55)%1;return u>.14&&u<.9?Math.max(0,1-Math.abs(v-.5)/.17)*clamp((d.z-.25)*2,0,1):0;};
  g.add(new T.Mesh(sweep([V(0,-.62,0),V(.015,-.2,0),V(-.012,.22,0),V(0,.64,0)],
    (u,d)=>.135*Math.pow(Math.sin(Math.PI*clamp(u*.94+.03,0,1)),.42)*(1+.035*Math.sin(u*31+d.x*5))*(1+.09*slash(u,d)),
    (k,u,d)=>{mix(k,0xd99a4e,0x8e4f1d,.45+.5*Math.sin(u*9+d.x*3)*.5+(d.z-.4)*.5);k.lerp(new T.Color(0xf3d7a2),slash(u,d));},40,90),breadM));return g;}
const cartonT=side=>tex(256,512,g=>{g.fillStyle='#fbfaf6';g.fillRect(0,0,256,512);
  g.fillStyle='#1f5fae';g.beginPath();g.moveTo(0,200);g.bezierCurveTo(70,150,170,250,256,190);g.lineTo(256,512);g.lineTo(0,512);g.fill();
  g.textAlign='center';
  if(side){g.fillStyle='#1b2d45';g.font='600 22px system-ui';g.fillText('Nutrition Facts',128,52);g.fillRect(36,62,184,6);g.font='16px system-ui';
    ['Serving size 1 cup','Calories 150','Total fat 8g','Protein 8g','Calcium 25%'].forEach((t,i)=>{g.fillText(t,128,92+i*22);g.fillRect(36,99+i*22,184,1);});}
  else{g.fillStyle='#1f5fae';g.font='800 92px system-ui';g.fillText('MILK',128,112);g.font='600 26px system-ui';g.fillText('WHOLE',128,148);
    g.fillStyle='#fff';g.beginPath();g.moveTo(128,252);g.bezierCurveTo(96,300,84,322,84,344);g.arc(128,344,44,Math.PI,0,true);g.bezierCurveTo(172,322,160,300,128,252);g.fill();
    g.font='600 22px system-ui';g.fillText('Vitamin D  |  Half gallon',128,452);}});
function milk(){const g=new T.Group(),card=t=>pbr({map:t,roughness:.42,clearcoat:.35,clearcoatRoughness:.35}),f=card(cartonT(false)),sd=card(cartonT(true)),w=pbr({color:0xf6f5f0,roughness:.45,clearcoat:.3});
  g.add(mesh(new T.BoxGeometry(.34,.68,.3,2,2,2),[sd,sd,w,w,f,f]));
  const x=.17,z=.15,y0=.34,y1=.47,P=[],tri=(...v)=>v.forEach(q=>P.push(...q));
  tri([-x,y0,z],[x,y0,z],[x,y1,0]);tri([-x,y0,z],[x,y1,0],[-x,y1,0]);tri([x,y0,-z],[-x,y0,-z],[-x,y1,0]);tri([x,y0,-z],[-x,y1,0],[x,y1,0]);
  tri([x,y0,z],[x,y0,-z],[x,y1,0]);tri([-x,y0,-z],[-x,y0,z],[-x,y1,0]);
  const rg=new T.BufferGeometry();rg.setAttribute('position',new T.Float32BufferAttribute(P,3));rg.computeVertexNormals();g.add(new T.Mesh(rg,w));
  g.add(mesh(new T.BoxGeometry(.34,.055,.022),w,[0,.495,0]));
  const cap=mesh(new T.CylinderGeometry(.05,.05,.04,28),pbr({color:0x1f5fae,roughness:.35}),[.05,.425,.078]);cap.rotation.x=.86;g.add(cap);return g;}
const leafT=tex(256,512,g=>{const gr=g.createLinearGradient(0,0,256,0);gr.addColorStop(0,'#2f7a2c');gr.addColorStop(.5,'#4c9a38');gr.addColorStop(1,'#2c7029');g.fillStyle=gr;g.fillRect(0,0,256,512);
  for(let i=0;i<1400;i++){g.fillStyle=i%2?'rgba(20,70,20,.16)':'rgba(150,200,110,.14)';g.beginPath();g.arc(rnd()*256,rnd()*512,1+rnd()*4,0,7);g.fill();}
  g.strokeStyle='#b7d68e';g.lineCap='round';g.lineWidth=9;g.beginPath();g.moveTo(128,512);g.lineTo(128,30);g.stroke();
  g.lineWidth=3.5;for(let i=0;i<6;i++){const y=440-i*66;for(const d of[-1,1]){g.beginPath();g.moveTo(128,y);g.quadraticCurveTo(128+d*50,y-22,128+d*108,y-76);g.stroke();}}});
const leafM=pbr({map:leafT,roughness:.5,side:T.DoubleSide,envMapIntensity:.35});
function leafGeo(len,wid){const g=new T.PlaneGeometry(1,1,12,20),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const sx=p.getX(i)*2,u=p.getY(i)+.5,w=wid*Math.pow(Math.sin(Math.PI*clamp(u*.9+.06,0,1)),.75)*(1-.28*u);
    p.setXYZ(i,sx*w,u*len,sx*sx*w*.55+u*u*len*.16+Math.sin(u*19+sx*4)*.012*Math.abs(sx));}
  g.computeVertexNormals();return g;}
function greens(){const g=new T.Group(),stem=pbr({color:0x9cc06a,roughness:.55});
  [[-.62,.56,.02],[-.3,.74,-.05],[-.02,.66,.07],[.26,.78,-.02],[.55,.6,.05],[.8,.46,-.04]].forEach(([a,l,z],i)=>{const p=new T.Group();p.rotation.set(0,(i%3-1)*.5,-a);
    p.add(mesh(leafGeo(l*.78,.14+(i%2)*.025),leafM,[0,l*.24,z]),tube([V(0,0,0),V(0,l*.14,z*.6),V(0,l*.3,z)],.016,stem,10));g.add(p);});return g;}
const tomM=pbr({vertexColors:true,roughness:.2,clearcoat:1,clearcoatRoughness:.12}),sepM=pbr({color:0x4f7d2a,roughness:.6,side:T.DoubleSide});
function tomato(){const g=new T.Group(),s=new T.SphereGeometry(.175,56,40),p=s.attributes.position,C=[],k=new T.Color();
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(z,x),top=clamp(y/.175,0,1);
    const f=1+.04*Math.cos(a*6)*top*top-.09*Math.pow(top,9);p.setXYZ(i,x*f,y*.88*f,z*f);
    mix(k,0xc81f14,0xe8531f,Math.pow(top,3)*.7+.12*Math.sin(a*3+y*30));C.push(k.r,k.g,k.b);}
  s.setAttribute('color',new T.Float32BufferAttribute(C,3));s.computeVertexNormals();g.add(new T.Mesh(s,tomM));
  for(let i=0;i<6;i++){const h=new T.Group();h.position.y=.14;h.rotation.y=i*1.047+.2;const l=mesh(leafGeo(.13,.022),sepM);l.rotation.x=1.45;h.add(l);g.add(h);}
  g.add(tube([V(0,.13,0),V(.008,.18,0),V(.03,.215,0)],.014,sepM,10));return g;}
const place=(o,x,y,z,rz=0)=>{o.position.set(x,y,z);o.rotation.z=rz;o.userData.home=V(x,y,z);o.scale.setScalar(.01);bag.add(o);return o;};
const stock={loaf:place(loaf(),-.6,H+.36,-.1,.38),milk:place(milk(),.02,H+.18,-.22),greens:place(greens(),.6,H+.04,-.08,-.14),tomato:place(tomato(),-.2,H+.2,.18)};
const SHOW={hello:['loaf','milk','greens'],soon:['loaf','greens'],stocked:['loaf','milk','greens','tomato'],rest:['greens']};


// hearts for petting, confetti for good news
const heartT = tex(64, 64, (g) => { g.fillStyle = '#e2645a'; g.beginPath(); g.moveTo(32, 56); g.bezierCurveTo(-6, 30, 10, 2, 32, 20); g.bezierCurveTo(54, 2, 70, 30, 32, 56); g.fill(); });
const hearts = [];
function heart() { if (hearts.length > 10) return; const h = new T.Sprite(new T.SpriteMaterial({ map: heartT, transparent: true, depthWrite: false }));
  h.position.set((Math.random() - .5) * 1.7, 1.3 + Math.random() * .5, .95); h.scale.setScalar(.2 + Math.random() * .12); scene.add(h); hearts.push({ h, age: 0 }); }
const bits = []; for (let k = 0; k < 15; k++) { const b = mesh(new T.BoxGeometry(.11, .11, .02), new T.MeshBasicMaterial({ color: [0xf6c453, 0xe8604c, 0x2e8b78, 0x9fd3c4, 0xf59a8b][k % 5] })); b.visible = false; scene.add(b); bits.push(b); }
const uniforms = furSets.flatMap((l) => l.map((o) => ({ u: o.material.uniforms.uDen, base: o.material.uniforms.uDen.value })));
return { bag, turn, eyes, smile, frown, openM, oh, stock, SHOW, feet, sh, leafM, sway, buildStraps, heart, hearts, bits, uniforms };
}

const DUR = { jump: .95, wiggle: 1.3, dance: 3.2, spin: 1.15 };
function trick(type) { if (still || !DUR[type]) return; state.act = { type, t: 0, landed: false }; }
function motion(dt) {
  const m = { y: 0, x: 0, s: 0, rz: 0, ry: 0, step: 0, joy: false }, act = state.act; if (!act) return m;
  act.t += dt; const t = act.t, D = DUR[act.type];
  if (act.type === 'jump' || act.type === 'spin') {
    if (t < .18) m.s = -.17 * Math.sin(t / .18 * Math.PI * .75);
    else if (t < .74) { const p = (t - .18) / .56; m.y = .5 * Math.sin(Math.PI * p); m.s = .11 * Math.abs(Math.cos(Math.PI * p)); if (act.type === 'spin') m.ry = Math.PI * 2 * (p * p * (3 - 2 * p)); m.joy = true; }
    else { if (!act.landed) { act.landed = true; state.sv -= 2.6; } m.joy = true; }
  }
  if (act.type === 'wiggle') { const f = Math.max(0, 1 - t / D); m.rz = Math.sin(t * 21) * .19 * f; m.x = Math.sin(t * 21) * .1 * f; m.s = Math.sin(t * 42) * .035 * f; m.step = 1; m.joy = true; }
  if (act.type === 'dance') { const b = t * 6.2, f = Math.max(0, Math.min(1, (D - t) * 2)); m.y = Math.abs(Math.sin(b)) * .22 * f; m.rz = Math.sin(b) * .15 * f; m.ry = Math.sin(b / 2) * .55 * f; m.x = Math.sin(b / 2) * .18 * f; m.s = -Math.pow(1 - Math.abs(Math.sin(b)), 3) * .09 * f; m.step = 1; m.joy = true; }
  if (t > D) state.act = null;
  return m;
}

function poke() {
  const t = now(); if (t - state.lastTap < .4) { state.lastTap = -9; trick('jump'); return; }
  state.lastTap = t; state.sv -= 3.2; state.surprise = .45; setTimeout(() => { state.joy = 1.1; }, 450);
}

function init() {
  if (R || failed) return;
  try {
    canvas = document.createElement('canvas'); canvas.className = 'tote3d'; canvas.setAttribute('role', 'img');
    R = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    scene = new T.Scene(); cam = new T.PerspectiveCamera(28, 1, .1, 60);
    const d = 1.55 / Math.tan(14 * Math.PI / 180); cam.position.set(0, 1.42 + d * .09, d); cam.lookAt(0, 1.42, 0);
    scene.add(new T.HemisphereLight(0xffffff, 0x9a8f7a, 1.7));
    const sun = new T.DirectionalLight(0xfff2df, 1.9); sun.position.set(-3, 4, 4); scene.add(sun);
    rig = build();
  } catch (e) { failed = true; R = null; return; }
  let downAt = 0, moved = 0, lx = 0, ly = 0;
  canvas.addEventListener('pointerdown', (e) => { state.press = true; downAt = now(); moved = 0; lx = e.clientX; ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch (er) {} try { if (navigator.vibrate) navigator.vibrate(8); } catch (er) {} });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.press) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 16) { state.joy = .6; state.tilt = Math.max(-.2, Math.min(.2, state.tilt + dx * .004)); if (!still && now() > state.heartGap) { state.heartGap = now() + .2; rig.heart(); } }
  });
  canvas.addEventListener('pointerup', () => { if (!state.press) return; state.press = false; if (moved <= 16 && now() - downAt < .45) { if (api.onTap) { state.sv -= 2; api.onTap(); } else poke(); } });
  canvas.addEventListener('pointercancel', () => { state.press = false; });
  window.addEventListener('pointermove', (e) => {
    if (!canvas.isConnected) return; const r = canvas.getBoundingClientRect();
    state.tgx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 220)); state.tgy = Math.max(-1, Math.min(1, (r.top + r.height / 2 - e.clientY) / 220)); state.lastPointer = now();
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loop(); });
}

const ease = (a, b, r, dt) => a + (b - a) * Math.min(1, r * dt);
function frame(dt) {
  const s = state, p = rig, t = now();
  const sleeping = s.mood === 'sleepy', worried = s.mood === 'alert' || s.mood === 'oops';
  // handles droop when something wants using, or at rest
  s.drop = ease(s.drop, s.mood === 'alert' ? .45 : sleeping ? .85 : 0, 4, dt);
  if (Math.abs(s.drop - s.built) > .03) { p.buildStraps(s.drop); s.built = s.drop; }
  s.sv += (-s.squash * 130 - s.sv * 9) * dt; s.squash += s.sv * dt;
  const mo = motion(dt);
  // small moves of its own when nobody is busy with it
  if (t > s.nextIdle) { s.nextIdle = t + 7 + Math.random() * 8; if (!s.act && !s.press && s.mood === 'happy' && !s.talk) trick(Math.random() < .5 ? 'jump' : 'wiggle'); }
  const breathe = still ? 0 : Math.sin(t * (sleeping ? 1.4 : 2.3)) * (sleeping ? .018 : .01);
  const sq = Math.max(-.18, Math.min(.18, s.squash * .5)) + breathe - s.drop * .05 + mo.s + (s.press ? -.08 : 0);
  p.bag.scale.set(1 - sq * .55, 1 + sq, 1 - sq * .55);
  s.tilt = ease(s.tilt, 0, 5, dt); s.joy -= dt; s.surprise -= dt;
  // eyes: follow the finger, look up while thinking, or glance around
  let ax = s.tgx, ay = s.tgy;
  if (s.mood === 'think') { ax = -.7; ay = .8; } else if (s.mood === 'oops') { ax = 0; ay = -.6; }
  else if (t - s.lastPointer > 3) { ax = still ? 0 : Math.sin(t * .7) * .55 * (Math.sin(t * .23) > 0 ? 1 : 0); ay = still ? 0 : Math.sin(t * .41) * .25; }
  s.gx = ease(s.gx, ax, 9, dt); s.gy = ease(s.gy, ay, 9, dt);
  p.turn.position.set(mo.x, mo.y, 0); p.turn.rotation.y = mo.ry + s.gx * .14 + (still ? 0 : Math.sin(t * .5) * .05);
  p.bag.rotation.z = mo.rz + s.tilt + (still ? 0 : Math.sin(t * 1.1) * .012);
  p.sway.value.x = ease(p.sway.value.x, -s.tilt * .2 + (still ? 0 : Math.sin(t * 1.7) * .006), 6, dt);
  p.feet.forEach((f, i) => { f.position.y = .02 + (mo.step ? Math.max(0, Math.sin(t * 14 + i * Math.PI)) * .11 : 0); });
  // face
  if (t > s.nextBlink) { s.blink = t + .16; s.nextBlink = t + 2 + Math.random() * 3; }
  const joyful = (s.joy > 0 || mo.joy) && !sleeping, shut = sleeping || joyful, blinking = t < s.blink;
  s.lid = ease(s.lid, shut || blinking ? 1 : s.mood === 'alert' && s.surprise <= 0 ? .3 : 0, blinking ? 40 : 14, dt);
  const wide = s.surprise > 0 ? 1.12 : 1, closed = (shut && s.lid > .6) || (blinking && s.lid > .3);
  for (const e of p.eyes) {
    e.look.position.set(s.gx * .045, s.gy * .04, 0); e.g.scale.setScalar(ease(e.g.scale.x, wide, 14, dt)); e.dome.rotation.x = -1.25 + s.lid * (Math.PI / 2 + 1.25);
    e.g.children.forEach((c) => { if (c !== e.happy && c !== e.sleep && c !== e.brow) c.visible = !closed; });
    e.happy.visible = joyful && closed; e.sleep.visible = !joyful && closed;
    e.brow.rotation.z = worried ? -e.side * .38 : 0; e.brow.position.y = .265 + (s.surprise > 0 ? .04 : 0) - (sleeping ? .02 : 0);
  }
  p.oh.visible = !s.talk && (s.surprise > 0 || s.mood === 'oops');
  p.openM.visible = s.talk || (!p.oh.visible && joyful); p.openM.scale.y = s.talk ? .35 + .75 * Math.abs(Math.sin(t * 13)) : 1;
  p.frown.visible = !p.oh.visible && !p.openM.visible && s.mood === 'alert'; p.smile.visible = !p.oh.visible && !p.openM.visible && !p.frown.visible;
  // what it carries
  p.leafM.color.setHex(s.mood === 'alert' ? 0xf0c860 : 0xffffff);
  const show = p.SHOW[t < s.stocked ? 'stocked' : sleeping ? 'rest' : s.mood === 'alert' ? 'soon' : 'hello'];
  for (const k in p.stock) {
    const it = p.stock[k], on = show.includes(k), w = k === 'greens' && s.mood === 'alert';
    it.scale.setScalar(ease(it.scale.x, on ? 1 : .01, 8, dt)); it.visible = it.scale.x > .03;
    it.rotation.x = ease(it.rotation.x, w ? 1.75 : 0, 4, dt); it.position.z = ease(it.position.z, w ? .3 : it.userData.home.z, 6, dt);
    it.userData.y = ease(it.userData.y == null ? it.userData.home.y : it.userData.y, it.userData.home.y + (w ? .22 : 0), 6, dt);
    it.position.y = it.userData.y + mo.y * .22 + Math.max(0, -s.squash) * .16;
  }
  p.sh.position.x = mo.x; p.sh.scale.setScalar(1 - sq * .5 - mo.y * .45);
  for (let i = p.hearts.length - 1; i >= 0; i--) { const h = p.hearts[i]; h.age += dt; h.h.position.y += dt * .6; h.h.material.opacity = 1 - h.age / 1.3; if (h.age > 1.3) { scene.remove(h.h); h.h.material.dispose(); p.hearts.splice(i, 1); } }
  const pk = s.party ? (t - s.party) / 1.6 : 1; if (pk >= 1) s.party = 0;
  p.bits.forEach((b, k) => { b.visible = !!s.party; if (!s.party) return; const a = k / p.bits.length * Math.PI * 2, rr = .4 + pk * (.8 + (k % 3) * .2); b.position.set(Math.cos(a) * rr, 1.8 + pk * 2 - pk * pk * 3.2 + (k % 4) * .1, .9 + Math.sin(a) * .3); b.rotation.set(pk * 9 + k, pk * 7, k); });
  R.render(scene, cam);
}

/* Drawing costs battery and can stall a slow phone, so: 30 pictures a second at rest, every frame only
   while Tote is moving, and on a device that cannot keep up, half the fur and a picture only now and then. */
let last = 0, seen = 0, cost = 0, drew = false, light = false;
function thin() { light = true; let k = 0; scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uLayer) { if (k++ % 2) o.visible = false; } }); }
function loop() {
  cancelAnimationFrame(raf); last = seen = performance.now(); drew = false;
  const step = (ms) => {
    if (!R || !canvas.isConnected || document.hidden) return; // stop drawing when off screen
    // the gap after a drawn frame is what that frame cost
    if (drew) { cost += (Math.min(400, ms - seen) - cost) * .25; drew = false; if (!light && cost > 45) thin(); }
    seen = ms;
    const moving = state.act || state.press || state.party || state.talk;
    const wait = light && cost > 45 ? Math.min(1200, cost * (moving ? 2 : 8)) : (moving ? 0 : 30);
    if (ms - last >= wait) { frame(Math.max(0, Math.min(.08, (ms - last) / 1000))); last = ms; drew = true; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

/* With no graphics chip the browser draws on the processor, and the live Tote would stall the page: show a picture of it. */
function noChip() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return /swiftshader|llvmpipe|software/i.test(name);
  } catch (e) { return false; }
}
const flat = noChip();
let pic = null;
function mountPicture(host, px, label) {
  if (!pic) { pic = new Image(); pic.src = '/vendor/tote-still.png'; pic.className = 'tote3d'; pic.addEventListener('click', () => { if (api.onTap) api.onTap(); }); }
  pic.style.width = px + 'px'; pic.style.height = px + 'px'; pic.alt = label || 'Tote, your helper';
  if (pic.parentNode !== host) host.appendChild(pic);
  return true;
}

const api = {
  onTap: null,
  ok() { if (flat) return true; init(); return !failed; },
  // put the character inside a host element, at a size in CSS pixels
  mount(host, size, label) {
    if (flat) return !!host && mountPicture(host, size || 120, label);
    init(); if (failed || !host) return false;
    const px = size || 120;
    canvas.style.width = px + 'px'; canvas.style.height = px + 'px'; R.setSize(px, px, false);
    // finer strands only when there are pixels enough to draw them
    const fine = Math.min(1, px * R.getPixelRatio() / 3.4 * .45 / 56);
    rig.uniforms.forEach((x) => { x.u.value = x.base * fine; });
    canvas.setAttribute('aria-label', label || 'Tote, your helper');
    if (canvas.parentNode !== host) host.appendChild(canvas);
    frame(0); loop(); return true;
  },
  mood(m) { state.mood = ['alert', 'sleepy', 'oops', 'think'].indexOf(m) > -1 ? m : 'happy'; },
  celebrate() { if (still) return; state.party = now(); state.stocked = now() + 4; trick('dance'); },
  talk(on) { state.talk = !!on; },
  hop() { trick('jump'); },
  wave() { trick('wiggle'); },
  trick(name) { state.joy = 0; if (state.mood === 'sleepy') state.mood = 'happy'; trick(name); },
  // a still picture, for places that cannot run the live character
  snapshot() { if (flat) return pic ? pic.src : ''; if (!R) return ''; frame(0); return canvas.toDataURL('image/png'); },
};
window.Tote = api;
window.dispatchEvent(new Event('tote-ready'));
