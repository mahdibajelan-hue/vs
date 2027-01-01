/**
 * The one picture of Avid, bent in the browser: every pixel asks where it comes from, so a blink, a word or a turn of the head moves the painted face itself
 * and the same man stays in every state. Coordinates are those of the picture (60..1220 across, 0..960 down).
 * T: body, with the robe filled in behind the hand · HT: the open hand · MT: the medallion with the lower end of its chain
 */
export const FRAGMENT = `precision highp float;
varying vec2 v;uniform sampler2D T;uniform float t,breath,yaw,pitch,roll,blinkL,blinkR,gx,gy,brow,frown,smile,open_,wide,glow,show,swing,glint,lamp;uniform vec4 arm;uniform vec3 hnd;uniform sampler2D HT,MT;
const float PI=3.14159265;
float ga(vec2 p,vec2 c,vec2 s){vec2 d=(p-c)/s;return exp(-dot(d,d));}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
// one eye: a and b are its corners, up and lo how far the lids stand from the line between them
vec2 eye(vec2 p,vec2 a,vec2 b,float up,float lo,float c,out float inE){
  inE=0.;float u=(p.x-a.x)/(b.x-a.x);if(u<-.12||u>1.12)return p;
  float uc=clamp(u,0.,1.),s=sin(PI*uc),ch=mix(a.y,b.y,u),yu=ch-up*pow(max(s,0.),.7),yl=ch+lo*s*(1.-.75*uc);
  float line=mix(yu,yl+1.8,c),top=yu-9.;
  if(p.y>top&&p.y<line)return vec2(p.x,mix(top,yu,(p.y-top)/max(line-top,.01)));
  if(p.y>=line&&p.y<yl)inE=ss(0.,2.5,yl-p.y)*ss(0.,2.5,p.y-yu)*ss(0.,.2,uc)*ss(0.,.2,1.-uc);
  return p;}
// the painting is handed over with its colour already weighed by its opacity, so that hair and cloth have no dark rim when made small
vec4 art(sampler2D s,vec2 u){vec4 c=texture2D(s,u);if(c.a>.002)c.rgb/=c.a;return c;}
vec4 tex(sampler2D s,vec2 u){return u.x<0.||u.x>1.||u.y<0.||u.y>1.?vec4(0.):art(s,u);}
vec2 turn(vec2 p,vec2 o,float a){vec2 d=p-o;return o+vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a));}
// forearm, then wrist, then fingers and thumb: each bends about its own joint and carries what is beyond it
vec2 handUV(vec2 p){p-=arm.xy;vec2 W=vec2(312.,775.);float w=ss(302.,372.,p.x+.25*(775.-p.y));
  p=mix(p,W+(p-W)/(1.+hnd.y*.07),w);p=turn(p,W,-arm.z*w);
  float fg=ss(385.,470.,p.x)*ss(640.,690.,p.y);p=turn(p,vec2(392.,772.),-arm.w*fg);
  float tip=ss(440.,520.,p.x)*ss(680.,710.,p.y);p=turn(p,vec2(455.,765.),-arm.w*.55*tip);
  float th=ss(668.,618.,p.y)*ss(400.,384.,p.x);p=turn(p,vec2(350.,672.),-hnd.x*th);
  return (p-vec2(270.,540.))/vec2(300.,320.);}
vec4 hand4(vec2 p){return tex(HT,handUV(p));}
float shadeHand(vec2 p){if(p.x<290.||p.x>600.||p.y<520.||p.y>860.)return 0.;float s=0.;for(int i=0;i<4;i++){float f=float(i)*1.5708+.6;s+=hand4(p+vec2(cos(f),sin(f))*7.).a;}return s*.25;}
vec4 shade(vec2 v){
  vec2 p=vec2(60.+v.x*1160.,v.y*960.);float y0=p.y;
  // breathing
  p.y+=breath*3.2*ss(930.,420.,p.y);p.x+=breath*1.3*ss(250.,420.,p.y)*ss(930.,600.,p.y)*((p.x-560.)/400.);
  vec2 pb=p;
  // the sleeve follows the arm; the robe behind the hand stays where it is
  p-=arm.xy*ss(1.,.25,length((p-vec2(228.,770.))/vec2(190.,200.)))*ss(430.,330.,p.x);
  // the head: a tilt about the neck, and a turn that moves near parts more than far ones
  vec2 hc=vec2(618.,182.);float r=length((p-hc)/vec2(178.,205.)),w=ss(1.32,.72,r);
  {float a=-roll*w;vec2 o=vec2(600.,345.),d=p-o;p=o+vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a));}
  float e=length((p-vec2(632.,195.))/vec2(125.,180.)),D=sqrt(max(0.,1.-min(e,1.)*min(e,1.)))+.32*ga(p,vec2(664.,226.),vec2(19.,30.));
  p-=vec2(yaw*(4.*w+11.*D*w),pitch*(3.*w+9.*D*w));
  vec2 q=p;
  // eyebrows
  float bl=ga(p,vec2(628.,163.),vec2(34.,11.)),br=ga(p,vec2(700.,182.),vec2(24.,10.));
  p.y+=brow*4.5*(bl+br)-frown*2.6*(ga(p,vec2(648.,168.),vec2(15.,10.))+ga(p,vec2(686.,180.),vec2(11.,9.)));
  p.x+=-frown*2.2*ga(p,vec2(648.,168.),vec2(15.,11.))+frown*1.6*ga(p,vec2(686.,180.),vec2(10.,10.));
  // mouth corners
  float cl=ga(p,vec2(606.,266.),vec2(15.,11.)),cr=ga(p,vec2(675.,285.),vec2(12.,11.));
  p.y+=smile*3.2*(cl+cr);p.x+=smile*2.4*(cl-cr);
  // lips and jaw
  float mid=641.,mw=ga(p,vec2(641.,276.),vec2(44.,17.));p.x=mix(p.x,mid+(p.x-mid)/(1.+wide*.16),mw);
  float u=(p.x-609.)/(673.-609.),uc=clamp(u,0.,1.),sh=sin(PI*uc),seam=mix(266.,284.5,u)-3.8*sh*step(0.,u)*step(u,1.);
  float g=open_*13.*pow(max(sh,0.),.75),up=g*.16,lo=g*.84,s=p.y-seam;float dark=0.,teeth=0.;
  float jaw=open_*9.*ga(vec2(p.x,0.),vec2(645.,0.),vec2(62.,1.))*ss(372.,318.,p.y);
  if(s>=0.){ if(s<lo){dark=ss(0.,1.2,min(lo-s,s+up));teeth=ss(.6,1.8,s+up)*(1.-ss(1.6+g*.14,2.8+g*.24,s+up))*ss(4.5,9.5,g)*ss(.12,.34,uc)*ss(.12,.38,1.-uc);}
    else p.y-=mix(lo-1.7*min(1.,g*.5)*ss(0.,.12,uc)*ss(0.,.12,1.-uc),jaw,ss(3.,30.,s-lo)); }
  else { if(s>-up)dark=ss(0.,1.2,min(lo-s,s+up)); else p.y+=up*ss(-16.,-2.,s); }
  // eyes
  float iL,iR;p=eye(p,vec2(599.,178.5),vec2(641.,190.5),10.6,5.5,blinkL,iL);p=eye(p,vec2(675.,200.),vec2(711.,212.),9.6,3.,blinkR,iR);
  p-=vec2(gx*3.,gy*1.6)*(iL+iR*.8);
  vec2 tc=(p-vec2(60.,0.))/vec2(1160.,960.);vec4 c=art(T,tc);c.rgb*=1.-.3*shadeHand(pb+vec2(9.,-15.))*ss(0.,1.,1.);if(tc.x<0.||tc.x>1.||tc.y<0.||tc.y>1.)c=vec4(0.);
  c.rgb=mix(c.rgb,mix(vec3(.16,.055,.05),vec3(.09,.03,.03),sh),dark*.96);c.rgb=mix(c.rgb,vec3(.74,.67,.6),teeth*.5);
  // light from the pages on the book, the robe and the beard
  float gl=ga(q,vec2(905.,590.),vec2(150.,90.))*.55+ga(q,vec2(1060.,560.),vec2(60.,80.))*.6+ga(q,vec2(700.,600.),vec2(90.,160.))*.16;
  c.rgb+=c.rgb*gl*glow*vec3(1.1,.85,.45);
  // the medallion hangs from under the scarf and swings a little
  {vec2 o=vec2(664.,560.),d=pb-o;float a=-swing;vec2 m=o+vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a)),uvm=(m-vec2(589.,548.))/vec2(150.,190.),us=(m-vec2(3.,4.)-vec2(589.,548.))/vec2(150.,190.);
   float x=pb.x-640.,edge=ss(-.6,1.,pb.y-(560.+.735*x-.00115*x*x));
   if(uvm.x>-.1&&uvm.x<1.1&&uvm.y>-.1&&uvm.y<1.1){
     float sh=0.;for(int k=0;k<5;k++){float f=float(k)*1.2566;sh+=tex(MT,us+vec2(cos(f),sin(f))*.018).a;}c.rgb*=1.-.11*sh*edge*ss(.99,.9,uvm.y);
     vec4 q=tex(MT,uvm);float lum=dot(q.rgb,vec3(.4,.45,.15));vec3 mc=q.rgb;
     float band=ga(vec2(uvm.x*.8+uvm.y*.6,0.),vec2(glint*2.4-.5,0.),vec2(.09,1.));mc+=vec3(.9,.7,.5)*band*ss(.3,.8,lum)*.3;
     // it hears a voice: the enamel glows turquoise and the golden bird stands bright in it
     float in_=ss(1.05,.8,length((uvm-vec2(.545,.685))/vec2(.2,.24))),gold=ss(.05,.3,q.r-q.b);mc+=lamp*in_*mix(vec3(.02,.62,.72),vec3(1.,.78,.36)*(.35+lum),gold);mc+=lamp*(1.-in_)*q.rgb*vec3(.7,.75,.6);
     c.rgb=mix(c.rgb,mc,q.a*edge);}}
  {vec4 hd=hand4(pb);c.rgb=mix(c.rgb,hd.rgb,hd.a);}
  // appearing out of the light, from the book upwards
  if(show<1.){float k=n(v*vec2(9.,8.)+t*.6)*.35+n(v*30.)*.1,f=show*1.55-(1.-v.y)*.75-k*.6-length((v-vec2(.55,.6))*vec2(.5,.3))*.3;float a=ss(0.,.16,f);c.rgb=mix(vec3(1.,.86,.52),c.rgb,ss(.04,.34,f));c.a*=a;}
  return vec4(c.rgb*c.a,c.a);}
// lids and lips have hard edges: nine samples there, one everywhere else
void main(){vec2 f=vec2(60.+v.x*1160.,v.y*960.);
  if(f.x>575.&&f.x<745.&&f.y>150.&&f.y<325.){vec4 s=vec4(0.);for(int i=0;i<3;i++)for(int j=0;j<3;j++)s+=shade(v+(vec2(float(i),float(j))-1.)*vec2(.36/1160.,.36/960.));gl_FragColor=s/9.;}
  else gl_FragColor=shade(v);}`
