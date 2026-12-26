// The pipeline spread from the side, the ground cut open: every crew at its work, from the bulldozers on untouched land (right) to the
// bund over the finished line (left), in daylight and at dusk. Nine crews stand at nine equal parts of the width, so the page can
// lay its nine buttons under them. The ground line is 14 units above the foot of the picture, of 46 (130 wide).
import * as T from 'three'
import { machine, R, noise, fbm, sm } from './machines.js'
const X0=-65,X1=65,YB=-14,YT=32,EYE=23,D=190,DEP=5.6,Q=Math.PI/2
window.make=(mode,W,H)=>{const night=mode==='night',C=h=>new T.Color(h)
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(W,H);document.body.replaceChildren(r.domElement);r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=night?1.12:.98
const S=new T.Scene();S.fog=new T.Fog(night?'#54466a':'#d3dfe3',D+30,D+420)
{const k=document.createElement('canvas');k.width=4;k.height=512;const q=k.getContext('2d'),g=q.createLinearGradient(0,0,0,512);(night?['#0b1530','#26345f','#80597a','#e89a60']:['#67abd9','#a5d0ea','#dfecf0','#f6e6cb']).forEach((h,i)=>g.addColorStop([0,.14,.27,.36][i],h));q.fillStyle=g;q.fillRect(0,0,4,512);const t=new T.CanvasTexture(k);t.colorSpace=T.SRGBColorSpace;S.background=t}
const cam=new T.PerspectiveCamera(20,W/H,1,900);cam.position.set(0,EYE,D);cam.lookAt(0,EYE,0);cam.updateMatrixWorld();cam.projectionMatrix.makePerspective(X0/D,X1/D,(YT-EYE)/D,(YB-EYE)/D,1,900);cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
const std=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:.85,...o}),put=(geo,mat,x,y,z,rx=0,ry=0,rz=0)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=m.receiveShadow=true;S.add(m);return m}
// the land behind: a graded strip, then dry hills
{const NX=520,NZ=300,g=new T.PlaneGeometry(420,330,NX-1,NZ-1);g.rotateX(-Q);g.translate(0,0,-4-165);const A=g.attributes.position,col=new Float32Array(A.count*3),o=C('#fff')
for(let i=0;i<A.count;i++){const x=A.getX(i),z=A.getZ(i),b=sm(-19,-60,z),raw=sm(53,57,x+noise(z*.3,3)*3),rest=sm(-59,-63,x);let h=b*b*3+b*7*fbm(x*.02+3,z*.02,5)+sm(-70,-250,z)*(17+34*Math.max(0,fbm(x*.011+7,z*.011+2,6)+.25));h+=raw*(1-b)*(.45+.6*fbm(x*.25,z*.25,3))*sm(-4,-6,z)+.07*noise(x*1.3,z*1.3);A.setY(i,h)
const n=fbm(x*.05,z*.05,4),f=fbm(x*.5,z*.5,3);o.set('#c4a873').lerp(C('#a98a5c'),sm(-.3,.5,f)*.5);const wild=Math.max(b>0.02?1:0,raw,rest*.8);const w=C('#bfa568').lerp(C('#8d9159'),sm(-.1,.5,n)*.85).lerp(C('#6b7d4a'),sm(.2,.7,n+f*.3)*.7);o.lerp(w,wild);const ro=sm(20,52,h+n*9);o.lerp(C('#9c7b66').lerp(C('#6d5a58'),sm(-.4,.5,f)),ro*.8);o.multiplyScalar(1+f*.16);if(!wild&&Math.abs((z+16.6)%2.6)<.45&&z<-14)o.multiplyScalar(.86);o.toArray(col,i*3)}
g.setAttribute('color',new T.BufferAttribute(col,3));g.computeVertexNormals();const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));m.receiveShadow=m.castShadow=true;S.add(m)}
// the cut face: strata, with the trench left open
const tex=(base,dots,w=2048,h=256)=>{const k=document.createElement('canvas');k.width=w;k.height=h;const q=k.getContext('2d');base(q,w,h);for(let i=0;i<dots;i++){const x=R()*w,y=R()*h,s=.6+R()*R()*5;q.fillStyle=R()>.5?`rgba(255,240,210,${.05+R()*.12})`:`rgba(20,10,6,${.06+R()*.16})`;q.beginPath();q.ellipse(x,y,s*1.4,s,R()*3,0,7);q.fill()}const t=new T.CanvasTexture(k);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;return t}
const strata=tex((q,w,h)=>{const L=[['#8f6c45',0],['#7d5a3a',.12],['#6a4a33',.34],['#59402f',.52],['#49362b',.72],['#3a2c26',.88]];L.forEach(([c,a],i)=>{q.fillStyle=c;q.beginPath();q.moveTo(0,h);for(let x=0;x<=w;x+=8)q.lineTo(x,i?h*(a+.03*Math.sin(x/w*Math.PI*2*(2+i))+.018*Math.sin(x/w*Math.PI*2*(9+i*3))):0);q.lineTo(w,h);q.fill()})},9000)
const face=(P,mat,z,sx=130,sy=14)=>{const s=new T.Shape(P.map(([a,b])=>new T.Vector2(a,b))),g=new T.ShapeGeometry(s),p=g.attributes.position,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,(p.getX(i)+65)/sx,1+p.getY(i)/sy);const m=new T.Mesh(g,mat);m.position.z=z;m.receiveShadow=true;S.add(m);return m}
const F=[[-80,-15],[80,-15],[80,0]];for(let x=57;x>=47.5;x-=.5)F.push([x,x>55?.25:0]);F.push([46,-1.4],[43.6,-DEP+.6],[42.4,-DEP]);F.push([-80,-DEP]);face(F,new T.MeshStandardMaterial({map:strata,roughness:1}),0)
// top strip in front where no trench is yet
{const m=put(new T.PlaneGeometry(40,4.2),std('#c0a471'),67.4,.02,-2,-Q);m.receiveShadow=true}
// back wall and floor
{const w=new T.MeshStandardMaterial({map:strata,color:'#b7a08c',roughness:1});face([[-80,-DEP],[42.4,-DEP],[43.6,-DEP+.6],[46,-1.4],[47.5,0],[-80,0]],w,-4.2);const f=put(new T.PlaneGeometry(123,4.4),std('#8a6b4b'),-19.3,-DEP+.01,-2.1,-Q);f.castShadow=false
const P=[[47.6,.02],[46,-1.4],[43.6,-DEP+.6],[42.3,-DEP]],V=[],I=[];P.forEach(([x,y],i)=>{V.push(x,y,.02,x,y,-4.3);if(i)I.push(i*2-2,i*2-1,i*2,i*2,i*2-1,i*2+1)});const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(V,3));g.setIndex(I);g.computeVertexNormals();const m=new T.Mesh(g,std('#8f6d49',{side:T.DoubleSide}));m.receiveShadow=true;S.add(m)}
// fill: bed and sand, earth, bund; the front half is cut away so the pipe shows
{const sand=new T.MeshStandardMaterial({map:tex((q,w,h)=>{q.fillStyle='#e3c078';q.fillRect(0,0,w,h)},6000),roughness:1}),soil=new T.MeshStandardMaterial({map:tex((q,w,h)=>{q.fillStyle='#96683d';q.fillRect(0,0,w,h)},12000),roughness:1}),grass=new T.MeshStandardMaterial({map:tex((q,w,h)=>{q.fillStyle='#a9834f';q.fillRect(0,0,w,h)},8000),roughness:1})
const ex=(P,mat,d,z)=>{const g=new T.ExtrudeGeometry(new T.Shape(P.map(p=>new T.Vector2(...p))),{depth:d,bevelEnabled:false}),p=g.attributes.position,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/40,(p.getY(i)+p.getZ(i))/6);const m=new T.Mesh(g,mat);m.position.z=z;m.castShadow=m.receiveShadow=true;S.add(m)}
const wav=(a,b,y,s)=>{const o=[];for(let x=a;x<=b;x+=.7)o.push([x,y+.16*noise(x*.7,s)]);return o}
ex([[-80,-DEP],[-46.4,-DEP],[-47.6,-DEP+1],[-49,-DEP+2.2],...wav(-79,-50.4,-DEP+3,1).reverse(),[-80,-DEP+3]],sand,2.1,-4.2)
ex([[-80,-DEP+2.9],[-51.6,-DEP+2.9],[-53,-DEP+4],[-54.8,-.6],...wav(-79,-56,0,4).reverse(),[-80,0]],soil,2.1,-4.2)
// the bund, rounded over the trench
const n=60,V=[],I=[];for(let i=0;i<=n;i++){const x=-80+i*(20.6/n),e=sm(-59.2,-63,x);for(let k=0;k<=10;k++){const a=(.5+k/20)*Math.PI;V.push(x,Math.sin(a)*(1.9*e)+.03+.1*noise(x,k)*e*(k>0),-2.1+Math.cos(a)*4.4)}}for(let i=0;i<n;i++)for(let k=0;k<10;k++){const a=i*11+k,b=a+11;I.push(a,a+1,b,b,a+1,b+1)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(V,3));g.setIndex(I);g.computeVertexNormals();const m=new T.Mesh(g,std('#b08a55',{side:T.DoubleSide}));m.castShadow=m.receiveShadow=true;S.add(m);const top=[];for(let x=-79;x<=-59.4;x+=.5)top.push([x,1.75*sm(-59.2,-63,x)+.05]);ex([[-79,-.05],[-59.2,-.05],...top.reverse()],soil,.3,-2.35)}
// pipe
const YEL='#eab02c',ST='#8d959c',PZ=-6.6,PY=1.75,RR=1.02
const path=x=>{const t=sm(-20,-36,x),l=Math.exp(-(((x+22)/7)**2))*1.5;return new T.Vector3(x,PY+l+( -DEP+RR+.15-PY)*t,PZ+(-2.15-PZ)*sm(-18,-31,x))}
const tube=(a,b,rad,mat)=>{const P=[];for(let i=0;i<=40;i++)P.push(path(a+(b-a)*i/40));const m=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(P),Math.ceil(Math.abs(b-a)*3),rad,28),mat);m.castShadow=m.receiveShadow=true;S.add(m)}
const skin=std(YEL,{roughness:.42,metalness:.1}),steel=std(ST,{roughness:.35,metalness:.6}),black=std('#1f2226',{roughness:.5})
tube(-80,-44.1,RR,skin);tube(-42.4,22,RR,skin)
const L=6.4;for(let x=22;x>-80;x-=L){if(Math.abs(x+43)<2)continue;const st=x>-13.5;tube(x-.42,x+.42,st?RR*1.015:RR*1.05,st?steel:black);if(st&&x<6)tube(x-.07,x+.07,RR*1.05,black)}
tube(-44.2,-43.7,RR,steel);tube(-42.8,-42.3,RR,steel)
// strung joints, on skids, not yet joined
for(const x of[25.4,32.2]){const g=new T.CylinderGeometry(RR,RR,6,32,1,true),m=put(g,new T.MeshStandardMaterial({color:YEL,roughness:.42,side:T.DoubleSide}),x,PY-.35,PZ+(x-25)*.03,0,.03,Q);for(const e of[-2.9,2.9])put(new T.CylinderGeometry(RR*1.01,RR*1.01,.5,32,1,true),new T.MeshStandardMaterial({color:ST,metalness:.6,roughness:.4,side:T.DoubleSide}),x+e,PY-.35,PZ+(x-25)*.03,0,.03,Q)}
const wood=std('#8a6238');for(let x=35;x>-17;x-=3.2)for(let k=0;k<2;k++)put(new T.BoxGeometry(k?.5:2.4,.34,k?2.2:.5),wood,x,.17+k*.34,PZ)
// spoil heap behind the crews
for(let x=43;x>-50;x-=2.1)put(new T.SphereGeometry(1,14,9),std(C('#a07a4e').multiplyScalar(.9+R()*.2)),x+R(),-.1,-17.2+R()*1.2,0,R()*3).scale.set(2.3+R(),1.7+R()*.9,1.9)
// bushes on the untouched land
for(let i=0;i<70;i++){const x=57+R()*24,z=-6-R()*14;put(new T.IcosahedronGeometry(1,1),std(['#6f7d45','#8a8a50','#5e6e40'][i%3]),x,.5,z,R(),R()).scale.setScalar(.35+R()*.6)}for(let i=0;i<9;i++)put(new T.DodecahedronGeometry(1),std('#8e8172'),56+R()*10,.35,-5-R()*4,R(),R()).scale.setScalar(.3+R()*.6)
const M=(k,x,z,o={})=>{const g=machine(k,night);g.position.set(x,o.y||0,z);g.scale.set(o.s||1.12,o.s||1.12,(o.s||1.12)*(o.m?-1:1));g.rotation.y=o.r||0;S.add(g);return g}
M('dozer',58.6,-5.2,{r:.1,s:1.22});M('dozer',62,-15,{r:.3,s:1.2,y:.9})
M('exc',39.6,-9.6,{m:1,s:1.22});M('pick',47,-7.2,{m:1,s:1.22,r:-.1})
M('haul',26,-13,{s:1.15,r:.04})
for(const x of[-20.4,-27.6,-34.4]){M('side',x,-10.6+(x+20.4)*-.17,{m:1,s:1.16})
 const p=path(x);put(new T.CylinderGeometry(.07,.07,Math.max(.6,6.6-p.y),8),black,x,(6.6+p.y+RR)/2,p.z+.1);put(new T.TorusGeometry(RR*1.12,.13,10,28),std('#c93a26'),x,p.y,p.z,0,Q)}
M('loader',-54.6,-8.6,{r:-1.05,s:1.12});M('exc',-61,-10.6,{m:1,s:1.05})
// welding shelters over the line
for(const x of[9.2,15.6]){M('weld',x,PZ-.2,{s:1.02});const l=new T.PointLight('#bfe0ff',night?90:26,16);l.position.set(x+1,2.4,PZ+3.2);S.add(l)}
// radiography: source van, warning barrier, film round the joint
{const b=(w,h,d,x,y,z,c,o)=>put(new T.BoxGeometry(w,h,d),std(c,o),x,y,z);b(6.4,3.6,2.6,-.6,3,-12.6,'#eef2f4');b(2.1,2.4,2.5,3.7,2.3,-12.6,'#dfe6ea');b(1.3,1,2.54,3.95,3,-12.6,'#2f4555');b(6.44,.6,2.64,-.6,3.7,-12.6,'#2a79b8');for(const w of[-.7,4])for(const z of[-11.5,-13.7])put(new T.CylinderGeometry(.6,.6,.45,20),black,w,.6,z,Q)
const k=document.createElement('canvas');k.width=128;k.height=128;const q=k.getContext('2d');q.fillStyle='#ffd21f';q.beginPath();q.moveTo(64,4);q.lineTo(126,118);q.lineTo(2,118);q.fill();q.fillStyle='#16181b';q.beginPath();q.arc(64,80,8,0,7);q.fill();for(let i=0;i<3;i++){q.beginPath();q.arc(64,80,30,i*2.094+Q-.5,i*2.094+Q+.5);q.arc(64,80,13,i*2.094+Q+.5,i*2.094+Q-.5,true);q.fill()}const t=new T.CanvasTexture(k);t.colorSpace=T.SRGBColorSpace;for(const x of[-5.2,5]){const m=new T.Mesh(new T.PlaneGeometry(1.7,1.7),new T.MeshStandardMaterial({map:t,transparent:true}));m.position.set(x,2.2,-4.7);S.add(m);put(new T.CylinderGeometry(.06,.06,1.6,8),black,x,.8,-4.75)}
for(let x=-5.2;x<5;x+=.85)b(.85,.13,.03,x+.42,1.25,-4.72,Math.round(x/.85)%2?'#e23b2b':'#f7f3ea')
for(const x of[2.8,-3.6]){const c=x>0?'#38a7e8':'#ff4a36';put(new T.TorusGeometry(RR*1.16,.17,12,32),std(c,{emissive:c,emissiveIntensity:night?1.8:.6}),x,PY,PZ,0,Q)}}
// coating: open shelter, compressor, sleeve being shrunk
{const b=(w,h,d,x,y,z,c,o)=>put(new T.BoxGeometry(w,h,d),std(c,o),x,y,z);for(const x of[-16.2,-11.2])for(const z of[PZ-2.2,PZ+2])b(.18,4.4,.18,x,2.2,z,'#d8dcdf');b(5.6,.22,5,-13.7,4.5,PZ-.1,'#7a53b8');b(5.6,.7,.1,-13.7,4.1,PZ+2.4,'#8f68cc');b(2.6,1.6,1.6,-8.6,1.3,-10.6,'#e2682c');for(const x of[-9.4,-7.8])put(new T.CylinderGeometry(.42,.42,.3,16),black,x,.42,-9.7,Q);const l=new T.PointLight('#ff9b3d',night?70:16,11);l.position.set(-13.4,2.6,PZ+2.6);S.add(l)}
// tie-in: shored bell hole
{const b=(w,h,d,x,y,z,c,o)=>put(new T.BoxGeometry(w,h,d),std(c,o),x,y,z);for(const x of[-47,-39.6]){b(.25,DEP+.7,.3,x,-DEP/2+.3,-3.9,'#3f6d94')}for(let y=-1;y>-DEP;y-=1.5)b(7.6,.22,.22,-43.3,y,-3.95,'#4b80ab');M('weld',-43.4,-9.4,{s:.86});const l=new T.PointLight('#cfe8ff',night?110:40,12);l.position.set(-43.2,-3,-.6);S.add(l);const s=put(new T.SphereGeometry(.24,12,8),new T.MeshBasicMaterial({color:'#f4fbff'}),-43.25,-3.4,-1.05);s.castShadow=false}
const man=(x,y,z,ry=0,v='#ff7a1a')=>{const n0=S.children.length;put(new T.CapsuleGeometry(.27,.62,4,10),std(v,{emissive:v,emissiveIntensity:night?.25:0}),x,y+1.15,z);put(new T.CapsuleGeometry(.2,.55,4,8),std('#2b3550'),x,y+.5,z);put(new T.SphereGeometry(.22,12,10),std('#d9a987'),x,y+1.78,z);put(new T.SphereGeometry(.26,12,8,0,7,0,1.6),std('#fff4d8'),x,y+1.85,z);S.children.slice(n0).forEach(m=>{m.position.y=y+(m.position.y-y)*1.22;m.scale.multiplyScalar(1.22)})}
;[[59.2,.3,-5],[47.4,0,-6],[36.6,0,-4.9],[27.6,0,-10],[23,0,-4.8],[19.6,0,-4.8,,'#ffd21f'],[12.2,0,-4.6],[5.9,0,-9.4],[-2.2,0,-9.5,,'#ffd21f'],[-10.6,0,-4.8],[-16.9,0,-4.8,,'#ffd21f'],[-24,0,-4.9],[-31.2,0,-4.9],[-38.6,0,-5.2,,'#ffd21f'],[-41.6,-DEP,-1],[-45.4,-DEP,-1.2],[-49.8,0,-5.2],[-57.6,0,-5.4,,'#ffd21f']].forEach(a=>man(...a))
S.add(new T.HemisphereLight(night?'#8f9be0':'#d6e6f5',night?'#4a4056':'#9a8866',night?1.7:1.75));const l=new T.DirectionalLight(night?'#ffab74':'#fff0d2',night?2.1:3.1);l.position.set(-90,70,85);l.castShadow=true;l.shadow.mapSize.set(8192,4096);Object.assign(l.shadow.camera,{left:-110,right:110,top:60,bottom:-60,near:1,far:400});l.shadow.normalBias=.06;l.shadow.radius=2;S.add(l)
r.render(S,cam);return r.domElement.toDataURL('image/webp',.9)}
