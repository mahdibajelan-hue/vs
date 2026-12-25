import face from './face.webp'

/** Paints the mountain: two curves come in as one row of numbers, the slopes from face.webp (scripts/climb-scene). Nothing
 * moves by itself, so it is drawn only when something changes and costs nothing in between. */
export interface View { width: number; height: number; /** the plot inside the canvas, in CSS pixels */ left: number; right: number; top: number; bottom: number; /** 0…1 of the time axis */ now: number; dark: boolean }
const POINTS = 2048
const SHADER = `
#version 300 es
precision highp float;out vec4 O;uniform sampler2D T,F;uniform vec4 B;uniform float now,dark,px;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y)*2.-1.;}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=ns(p)*a;a*=.5;p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;}return s;}
// a real slope: layered rock, forest below, snow above, lit by one low sun; near = in front and in full colour
vec4 rock(vec2 q,float crest,vec2 sh,float near){float d=crest-q.y;if(d<0.)return vec4(0);vec2 uv=vec2(q.x*.36+sh.x,.98-q.y*.8+sh.y);vec3 s=texture(F,uv).rgb;vec2 g=(s.rg*2.-1.)*1.04+(texture(F,uv*vec2(3.7,3.1)+.37).rg*2.-1.)*.38+(texture(F,uv*vec2(9.1,7.7)+.11).rg*2.-1.)*.16;vec3 n=normalize(vec3(-g.x,g.y,sqrt(max(.10,1.-dot(g,g)))));vec3 l=normalize(vec3(-.68,.50,.53));float D=clamp(dot(n,l),0.,1.),steep=smoothstep(.45,.95,length(g)),up=q.y,big=fb(q*vec2(2.2,2.6)+sh*9.),fine=fb(q*26.);
 float str=.5+.5*sin((q.y*1.0+q.x*.13+big*.09)*74.+fine*1.6);vec3 rk=mix(vec3(.34,.29,.27),vec3(.70,.57,.45),clamp(.45+big*.7+str*.22,0.,1.));rk=mix(rk,vec3(.47,.46,.49),smoothstep(.45,.9,up)*.5);rk*=.9+.22*fine;
 vec3 al=mix(mix(vec3(.62,.55,.44),rk,.55),rk,steep);
 // meadows and forest climb the gentler ground to a ragged tree line
 float wood=smoothstep(.10,-.10,up-.36-big*.22)*(1.-smoothstep(.72,1.02,length(g)));float tree=fb(q*vec2(95.,80.))*.5+.5;vec3 gr=mix(vec3(.50,.55,.24),vec3(.11,.26,.13),smoothstep(.12,-.16,up-.27-big*.25)*.75+.2);gr*=.62+.75*tree;al=mix(al,gr,wood*.92);
 // snow lies high, on ledges and in hollows, not on walls
 float snow=smoothstep(-.035,.035,up-.70+big*.24-steep*.17+fine*.10+(s.b-.6)*.12);al=mix(al,vec3(.93,.95,.99),snow*.94);
 vec3 amb=mix(vec3(.50,.60,.76),mix(vec3(.15,.20,.33),vec3(.24,.24,.34),near),dark),sun=mix(vec3(1.62,1.36,1.02),mix(vec3(.56,.64,.76),vec3(2.15,1.28,.74),near),dark);float lit=smoothstep(.30,.95,s.b);
 vec3 c=al*(amb*(.45+.65*s.b)+sun*D*lit*1.02);c=1.-exp(-c*mix(1.95,1.32,dark));c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.16);float mist=exp(-max(0.,up)*4.2);
 vec3 air=mix(vec3(.74,.83,.90),vec3(.15,.21,.36),dark);c=mix(c,air,near>.5?mist*.10:mix(.13,.22,dark)+mist*.34);
 float k=q.y/.05,fw=fwidth(k);c=mix(c,mix(vec3(.1,.2,.3),vec3(.85,.92,1.),dark),(1.-smoothstep(.3,1.3,abs(fract(k+.5)-.5)/fw))*.05);return vec4(c,1.);}
void main(){vec2 f=gl_FragCoord.xy;vec2 a=vec2((f.x-B.x)/(B.y-B.x),(f.y-B.z)/(B.w-B.z));float u=1.-a.x;vec4 s=texture(T,vec2(clamp(u,0.,1.),.5));float asp=(B.y-B.x)/(B.w-B.z);vec2 q=vec2(a.x*asp,a.y);vec4 c=vec4(0);
 float pv=px/(B.w-B.z);if(u>-.2){vec4 r=rock(q,s.r,vec2(.12,0.),0.);float al=smoothstep(0.,pv*1.5,s.r-a.y);c=vec4(r.rgb,al*r.a);
  if(u>now&&c.a>0.)c.rgb=mix(c.rgb,mix(vec3(.80,.88,.94),vec3(.13,.20,.36),dark),.22);
  if(u<now){vec4 g=rock(q,s.g,vec2(.565,.0),1.);float ag=smoothstep(0.,pv*1.5,s.g-a.y)*smoothstep(now,now-.0012,u);if(g.a>0.)c=vec4(mix(c.rgb,g.rgb,ag),max(c.a,ag));}}
 if(a.y<0.)c=vec4(mix(vec3(.80,.86,.88),vec3(.075,.13,.23),dark),1.);O=c;}`
export function makeClimb(canvas: HTMLCanvasElement, plan: (u: number) => number, done: (u: number) => number, redraw: () => void): { draw(v: View): void; dispose(): void } | null {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false }); if (!gl) return null
  const part = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src.trim()); gl.compileShader(s); return s }, prog = gl.createProgram()
  gl.attachShader(prog, part(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}')); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, SHADER)); gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[dashboard] mountain not drawn', gl.getProgramInfoLog(prog)); return null }
  gl.useProgram(prog); const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const at = (n: string) => gl.getUniformLocation(prog, n), data = new Float32Array(POINTS * 4); for (let i = 0; i < POINTS; i++) { const u = i / (POINTS - 1); data[i * 4] = plan(u) / 100; data[i * 4 + 1] = done(u) / 100 }
  const soft = gl.getExtension('OES_texture_float_linear') ? gl.LINEAR : gl.NEAREST, set = (k: number, v: number) => gl.texParameteri(gl.TEXTURE_2D, k, v), curves = gl.createTexture(), slope = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, curves); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, POINTS, 1, 0, gl.RGBA, gl.FLOAT, data); set(gl.TEXTURE_MIN_FILTER, soft); set(gl.TEXTURE_MAG_FILTER, soft); set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.uniform1i(at('T'), 0); gl.uniform1i(at('F'), 1)
  let ready = false, gone = false; const img = new Image()
  img.onload = () => { if (gone) return; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, slope); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); set(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); set(gl.TEXTURE_WRAP_S, gl.REPEAT); set(gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT); ready = true; redraw() }; img.src = face
  return {
    draw(v) {
      if (!ready) return
      const r = Math.min(window.devicePixelRatio || 1, 1.5), W = Math.round(v.width * r), H = Math.round(v.height * r); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
      gl.viewport(0, 0, W, H); gl.uniform4f(at('B'), v.left * r, v.right * r, (v.height - v.bottom) * r, (v.height - v.top) * r); gl.uniform1f(at('now'), v.now); gl.uniform1f(at('dark'), v.dark ? 1 : 0); gl.uniform1f(at('px'), r); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() { gone = true; img.onload = null; gl.deleteTexture(curves); gl.deleteTexture(slope); gl.deleteBuffer(buf); gl.deleteProgram(prog) },
  }
}
