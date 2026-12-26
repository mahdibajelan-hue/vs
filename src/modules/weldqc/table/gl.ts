/**
 * The film on the light table, drawn by the graphics card: the strip between two rollers, the part already read wrapped on
 * one and the part still to come on the other. The film keeps its full resolution (it lies in tiles), and light, contrast and
 * the levelled ground are applied while drawing, so a film of 2.4 metres moves as smoothly as a small picture.
 */
export interface Look { /** darkest and lightest film value shown, 0…1 */ lo: number; hi: number; gamma: number; lamp: number; negative: number; /** 0 as it is … 1 the ground levelled, only the detail left */ flat: number; gain: number }
export interface Scene { cx: number; cy: number; s: number; look: Look; /** roller radius on the left and right, css px */ rl: number; rr: number; /** shutters, share of the bed closed from each side */ sl: number; sr: number; lens: null | { x: number; y: number; r: number; zoom: number }; second: number; split: number; /** 0 lamp off … 1 on */ on: number }
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'
const FS = `precision highp float;
uniform sampler2D T[4];uniform sampler2D M;uniform vec2 R,F;uniform float dpr,cx,cy,s,lo,hi,gam,lamp,neg,flatK,gain,rl,rr,sl,sr,on,split,row2;uniform vec4 lens;uniform vec2 tile;uniform float t0;
float tx(vec2 f){float i=floor(f.x/tile.x);vec2 q=vec2((f.x-i*tile.x+.5)/tile.y,(f.y+.5)/F.y);float k=i-t0;if(k<.5)return texture2D(T[0],q).r;if(k<1.5)return texture2D(T[1],q).r;if(k<2.5)return texture2D(T[2],q).r;return texture2D(T[3],q).r;}
float film(vec2 f){vec2 g=clamp(f,vec2(1.),F-2.);float i=floor(g.x/tile.x);if(i<t0||i>t0+3.5)return texture2D(M,g/F).r;return tx(g);}
float tone(float v,float m,float fk,float gn,float l,float h){float a=pow(clamp((v-l)/max(.02,h-l),0.,1.),gam);float b=clamp(.46+(v-m)/max(.05,m+.04)*gn,0.,1.);float o=mix(a,b,fk);return mix(o,1.-o,neg);}
void main(){vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/dpr;vec2 W=R/dpr;
 float cl=rl+6.,cr=W.x-rr-6.;float xs=p.x,shade=1.,lit=1.,spec=0.,edge=1.;
 if(p.x<cl){float u=(cl-p.x)/rl;if(u>=1.){gl_FragColor=vec4(0.);return;}float a=asin(u);xs=cl-rl*a;shade=cos(a);lit=0.;spec=pow(max(0.,cos(a-.75)),26.);}
 else if(p.x>cr){float u=(p.x-cr)/rr;if(u>=1.){gl_FragColor=vec4(0.);return;}float a=asin(u);xs=cr+rr*a;shade=cos(a);lit=0.;spec=pow(max(0.,cos(a-.75)),26.);}
 else{lit=smoothstep(cl,cl+26.,p.x)*smoothstep(cr,cr-26.,p.x);}
 bool inLens=false;vec2 q=vec2(xs,p.y);float ring=0.;
 if(lens.z>0.){vec2 d=p-lens.xy;float r=length(d)/lens.z;if(r<1.){inLens=true;float bulge=1.-.10*(r*r*r);q=lens.xy+d/(lens.w*bulge);ring=smoothstep(.86,1.,r);}}
 vec2 f=vec2((q.x-W.x*.5)/s+cx,(q.y-W.y*.5)/s+cy);
 bool off=f.y<0.||f.y>F.y||f.x<0.||f.x>F.x;float v=film(f);float m=texture2D(M,clamp(f/F,0.,1.)).r;
 float fk=inLens?max(flatK,.0):flatK;float o=tone(v,m,fk,gain,lo,hi);
 float bed=(cl+cr)*.5,half_=(cr-cl)*.5;float lx=p.x/W.x;float shut=smoothstep(sl-.004,sl+.004,lx)*(1.-smoothstep(1.-sr-.004,1.-sr+.004,lx));
 vec3 warm=mix(vec3(1.,.93,.82),vec3(.97,.985,1.),o);float glow=1.-.16*pow(abs(p.x-bed)/half_,2.2)-.10*pow(abs(p.y/W.y-.5)*2.,3.);
 vec3 c=warm*o*lamp*glow*on*(inLens?1.06:1.);
 if(off){float g=.035+.02*step(.5,fract((f.x+f.y)*.02));c=vec3(g,g*1.04,g*1.1)*on;}
 vec3 back=vec3(.045,.05,.058)+vec3(o)*.10;vec3 roll=back*(.35+.75*shade)+vec3(.62,.68,.76)*spec*.34;if(off)roll=vec3(.03)*(.4+shade)+vec3(.5)*spec*.12;
 c=mix(roll,c,lit);if(lit>0.&&!inLens)c*=mix(.045,1.,shut);
 if(inLens){c=mix(c,c*.55+vec3(.03,.035,.04),ring);}
 float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);c+=(n-.5)*.008;
 gl_FragColor=vec4(c,1.);}`

export interface Renderer { draw: (s: Scene) => void; size: (w: number, h: number) => void; free: () => void }
export function makeRenderer(cv: HTMLCanvasElement, src: CanvasImageSource & { width: number; height: number }, F: { w: number; h: number }): Renderer | null {
  const gl = cv.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: 'high-performance' }); if (!gl) return null
  const sh = (t: number, c: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, c); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) ?? 'shader'); return o }
  const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const U = new Map<string, WebGLUniformLocation | null>(), u = (n: string) => { if (!U.has(n)) U.set(n, gl.getUniformLocation(pr, n)); return U.get(n)! }
  // tiles overlap by a few points so that smoothing never shows a seam
  const max = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number), step = max - 8, n = Math.ceil(src.width / step), tiles: (WebGLTexture | null)[] = [], c = document.createElement('canvas')
  const setup = (mip: boolean) => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR) }
  const TH = Math.min(1024, max)
  const tileOf = (i: number) => { if (tiles[i]) return tiles[i]; c.width = max; c.height = TH; const x = c.getContext('2d', { alpha: false })!; x.imageSmoothingQuality = 'high'; x.drawImage(src, i * step, 0, max, src.height, 0, 0, max, TH); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c); setup(true); gl.generateMipmap(gl.TEXTURE_2D); return (tiles[i] = t) }
  // the ground of the film: a very small, soft copy
  c.width = 1024; c.height = 64; { const x = c.getContext('2d', { alpha: false })!; x.imageSmoothingQuality = 'high'; const a = document.createElement('canvas'); a.width = 1024; a.height = 64; const y = a.getContext('2d', { alpha: false })!; y.imageSmoothingQuality = 'high'; y.drawImage(src, 0, 0, 1024, 64); x.filter = 'blur(1.6px)'; x.drawImage(a, 0, 0) }
  const M = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, M); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c); setup(false)
  const k = F.w / src.width, f1 = (n2: string, v: number) => gl.uniform1f(u(n2), v); let W = 0, H = 0, dpr = 1
  gl.uniform1iv(u('T[0]'), [0, 1, 2, 3]); gl.uniform1i(u('M'), 4); gl.uniform2f(u('F'), F.w, F.h); gl.uniform2f(u('tile'), step * k, max * k)
  return {
    size: (w, h) => { dpr = Math.min(2, window.devicePixelRatio || 1); W = Math.round(w * dpr); H = Math.round(h * dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H } gl.viewport(0, 0, W, H) },
    draw: (q) => {
      const left = q.cx - W / dpr / 2 / q.s, t0 = Math.max(0, Math.min(Math.max(0, n - 4), Math.floor(left / (step * k))))
      for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tileOf(Math.min(n - 1, t0 + i))) } gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, M)
      gl.uniform2f(u('R'), W, H); f1('dpr', dpr); f1('t0', t0); f1('cx', q.cx); f1('cy', q.cy); f1('s', q.s); f1('lo', q.look.lo); f1('hi', q.look.hi); f1('gam', q.look.gamma); f1('lamp', q.look.lamp); f1('neg', q.look.negative); f1('flatK', q.look.flat); f1('gain', q.look.gain)
      f1('rl', q.rl); f1('rr', q.rr); f1('sl', q.sl); f1('sr', q.sr); f1('on', q.on); gl.uniform4f(u('lens'), q.lens?.x ?? 0, q.lens?.y ?? 0, q.lens?.r ?? 0, q.lens?.zoom ?? 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    free: () => { tiles.forEach((t) => gl.deleteTexture(t)); gl.deleteTexture(M); setTimeout(() => { if (!cv.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext() }, 0) },
  }
}
