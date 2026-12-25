import { useEffect, useRef } from 'react'

const VERT = 'attribute vec2 a;varying vec2 p;void main(){p=vec2(a.x,a.y*.5+.5);gl_Position=vec4(a,0.,1.);}'
/** A flare's flame: turbulence carried upwards by the hot gas and bent by the wind, coloured by its heat. */
const FRAG = `precision highp float;varying vec2 p;uniform float t,seed;
float h(vec2 v){v=fract(v*vec2(123.34,456.21));v+=dot(v,v+45.32);return fract(v.x*v.y);}
float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 v){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(v);v=v*2.03+7.1;a*=.5;}return s;}
void main(){
  float y=p.y,T=t+seed*17.;
  float gust=.34+.30*(n(vec2(T*.55,seed*9.))-.5)+.12*(n(vec2(T*1.7,3.))-.5);
  float x=p.x+.34-gust*pow(y,1.45)*1.9;
  x+=(n(vec2(y*3.2-T*2.1,seed*5.))-.5)*.42*smoothstep(.05,.9,y);
  float len=.86+.16*(n(vec2(T*2.3,seed*3.))-.5)*2.;
  float w=.035+.265*smoothstep(0.,.36,y)*(1.-.62*smoothstep(.42,1.,y));
  float big=fb(vec2(x*2.6,y*2.3-T*1.9)+seed*11.),fine=fb(vec2(x*7.,y*5.2-T*3.6)+seed*4.);
  float body=1.17-abs(x)/w*.95-pow(y/len,1.5)*1.05+(big-.47)*3.1*smoothstep(.02,.55,y)+(fine-.47)*1.1*smoothstep(0.,.3,y);
  float a=smoothstep(.02,.62,body)*smoothstep(0.,.03,y)*(1.-smoothstep(.86,1.,y))*(1.-smoothstep(.8,1.,abs(p.x)));
  float q=clamp(body*.92-y*.34,0.,1.2);
  vec3 c=mix(vec3(.62,.10,.02),vec3(1.,.36,.05),smoothstep(.02,.34,q));c=mix(c,vec3(1.,.72,.24),smoothstep(.32,.68,q));c=mix(c,vec3(1.,.95,.76),smoothstep(.66,1.08,q));
  a*=.96;gl_FragColor=vec4(c*a,a);}`
const W = 176, H = 208

/** The burning tips of the scene, `at` in per cent of the picture. One small WebGL canvas draws every flame in turn, thirty
 * times a second; it stops when the page is hidden, and with «reduced motion» the flames stand still. */
export function FlareFlames({ flames }: { flames: { at: [number, number]; size: number }[] }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const nodes = [...(root.current?.children ?? [])] as HTMLElement[], out = nodes.map((x) => x.querySelector('canvas')!.getContext('2d'))
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const gl = c.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true, antialias: false }); if (!gl) return
    const prog = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s) }
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const a = gl.getAttribLocation(prog, 'a'), ut = gl.getUniformLocation(prog, 't'), us = gl.getUniformLocation(prog, 'seed'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, W, H)
    const draw = (t: number) => nodes.forEach((node, i) => {
      gl.uniform1f(ut, t); gl.uniform1f(us, i * 0.37 + 0.21); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3)
      const x = out[i]; if (x) { x.clearRect(0, 0, W, H); x.drawImage(c, 0, 0) }
      // the light it throws around follows the same unrest
      node.style.setProperty('--burn', (0.8 + 0.12 * Math.sin(t * 7.3 + i * 2) + 0.08 * Math.sin(t * 13.7 + i)).toFixed(3))
    })
    draw(3.4)
    let raf = 0, last = 0
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) { const tick = (now: number) => { raf = requestAnimationFrame(tick); if (now - last < 32) return; last = now; draw((now / 1000) % 3600) }; raf = requestAnimationFrame(tick) }
    return () => { cancelAnimationFrame(raf); gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }, [])
  return <div ref={root} aria-hidden="true">{flames.map((f, i) => <span key={i} className="dh-flame" style={{ left: `${f.at[0]}%`, top: `${f.at[1]}%`, width: `${f.size}%` }}><i /><canvas width={W} height={H} /></span>)}</div>
}
