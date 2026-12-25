// The face of the project dashboard's mountain: a long slope worn by simulated rain. Red and green hold its lean, blue its light
// (hollows and the shadows of one low sun). It repeats sideways without a seam.
let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647
const G = Array.from({ length: 256 }, () => { const a = R() * 6.2832; return [Math.cos(a), Math.sin(a)] }), P = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]] }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, d = (a, b) => { const g = G[P[(P[(i + a) & 255] + j + b) & 255]]; return g[0] * (u - a) + g[1] * (v - b) }, p = fade(u), q = fade(v); return ((d(0, 0) * (1 - p) + d(1, 0) * p) * (1 - q) + (d(0, 1) * (1 - p) + d(1, 1) * p) * q) * 1.5 }
// every octave is turned, so no straight edges of the noise grid show in the hills
const turn = (x, y) => [x * 1.62 - y * 1.21 + 5.3, x * 1.21 + y * 1.62 + 1.7]
const fbm = (x, y, o) => { let s = 0, a = 1; while (o--) { s += noise(x, y) * a; a *= .47; [x, y] = turn(x, y) } return s }
const ridge = (x, y) => { let s = 0, a = 1, w = 1; for (let o = 0; o < 7; o++) { let r = 1 - Math.abs(noise(x, y)) * 1.35; r = Math.max(0, r) ** 2 * w; w = Math.min(1, r * 1.5); s += r * a; a *= .44; [x, y] = turn(x, y) } return s }
const NX = 1800, NZ = 800, SX = 940, SZ = 672, wx = (i) => (i / (NX - 1) - .5) * SX, wz = (j) => (j / (NZ - 1) - .5) * SZ
const H = new Float32Array(NX * NZ)
const at = (x, y) => { const i = Math.min(NX - 2, Math.max(0, x | 0)), j = Math.min(NZ - 2, Math.max(0, y | 0)), u = x - i, v = y - j, k = j * NX + i, a = H[k], b = H[k + 1], c = H[k + NX], d = H[k + NX + 1]; return { h: (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, gx: (b - a) * (1 - v) + (d - c) * v, gy: (c - a) * (1 - u) + (d - b) * u } }
const put = (x, y, q) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * NX + i; H[k] += q * (1 - u) * (1 - v); H[k + 1] += q * u * (1 - v); H[k + NX] += q * (1 - u) * v; H[k + NX + 1] += q * u * v }
function rain(n) {
  const B = []; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const w = 3.4 - Math.hypot(a, b); if (w > 0) B.push([a, b, w]) } const bs = B.reduce((s, b) => s + b[2], 0)
  while (n--) {
    let x = 4 + R() * (NX - 9), y = 4 + R() * (NZ - 9), dx = 0, dy = 0, v = 1, w = 1, s = 0
    for (let t = 0; t < 70; t++) {
      const p = at(x, y); dx = dx * .08 - p.gx * .92; dy = dy * .08 - p.gy * .92; const l = Math.hypot(dx, dy); if (l < 1e-6) break; dx /= l; dy /= l
      const nx = x + dx, ny = y + dy; if (nx < 4 || ny < 4 || nx > NX - 5 || ny > NZ - 5) break
      const dh = at(nx, ny).h - p.h, cap = Math.max(-dh, .004) * v * w * 5
      if (s > cap || dh > 0) { const q = dh > 0 ? Math.min(dh, s) : (s - cap) * .3; s -= q; put(x, y, q) } else { const q = Math.min((cap - s) * .28, -dh); s += q; const i = x | 0, j = y | 0; for (const [a, b, c] of B) H[(j + b) * NX + i + a] -= q * c / bs }
      v = Math.sqrt(Math.max(.01, v * v - dh * 3)); w *= .985; x = nx; y = ny; 
    }
  }
}

window.face=()=>{for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){const x=i/200,y=j/200;H[j*NX+i]=(NZ-j)*.16+58*ridge(x*.62+3+.3*noise(x*1.1,y*.8),y*.3+2)*(.75+.5*fbm(x*.5+9,y*.4,2))+5*fbm(x*2.6,y*1.7,6)}
rain(700000);const WX=1600,FX=NX-WX,Q=new Float32Array(WX*NZ);for(let j=0;j<NZ;j++)for(let i=0;i<WX;i++){const t=i<FX?sm(0,1,i/FX):1;Q[j*WX+i]=H[j*NX+i]*t+(t<1?H[j*NX+i+WX]*(1-t):0)}return bake(Q,WX,NZ)}
function bake(H,NX,NZ){const at2=(i,j)=>H[Math.min(NZ-1,Math.max(0,j))*NX+((i%NX)+NX)%NX];const c=document.createElement('canvas');c.width=NX;c.height=NZ;const g=c.getContext('2d'),im=g.createImageData(NX,NZ),d=im.data;
const B=new Float32Array(NX*NZ),t=new Float32Array(NX*NZ),r=9;for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){let s=0,n=0;for(let q=-r;q<=r;q+=2){s+=at2(i+q,j);n++}t[j*NX+i]=s/n}for(let i=0;i<NX;i++)for(let j=0;j<NZ;j++){let s=0,n=0;for(let q=-r;q<=r;q+=2){s+=t[Math.min(NZ-1,Math.max(0,j+q))*NX+i];n++}B[j*NX+i]=s/n}
const Lx=-.80,Ly=-.60,up=.62,SH=new Float32Array(NX*NZ);
for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){let s=1;const h=H[j*NX+i];for(let t=2;t<120;t*=1.22){const x=i+Lx*t,y=j+Ly*t;if(y<0||y>=NZ-1)break;const o=at2(Math.floor(x),y|0)-(h+t*up);if(o>0)s=Math.min(s,1-Math.min(1,o/(t*.10+.6)))}SH[j*NX+i]=s}
for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){const k=j*NX+i,x=(at2(i+1,j)-at2(i-1,j))/2,y=(H[Math.min(NZ-1,j+1)*NX+i]-H[Math.max(0,j-1)*NX+i])/2+.16,l=1/Math.hypot(x,y,1),ao=Math.max(0,Math.min(1,.5+(H[k]-B[k])*.075));let sh=0,n=0;for(let q=-1;q<=1;q++)for(let w=-1;w<=1;w++){sh+=SH[Math.min(NZ-1,Math.max(0,j+q))*NX+(i+w+NX)%NX];n++}d[k*4]=128+127*x*l;d[k*4+1]=128+127*y*l;d[k*4+2]=255*(ao*.45+.55*sh/n);d[k*4+3]=255}
g.putImageData(im,0,0);return c.toDataURL('image/webp',.8)}