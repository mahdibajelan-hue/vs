/**
 * Radin: one picture bent in the browser, as Avid's is (../avid/shader.ts). Coordinates are those of the picture (120..945 across, 5..975 down).
 * T: the whole figure with the drawing open. HT: what is behind the drawing, from y 545 down. MT: red where the drawing is and no finger, green where skin is, which lies before the closed drawing.
 * `fold` opens the drawing: at 0 it is a closed tube held in both fists, at 1 it is the painting itself. The drawing and both hands move together, as one holds a sheet.
 */
export const FRAGMENT = `precision highp float;
varying vec2 v;uniform sampler2D T,HT,MT;uniform float fold,breath,yaw,pitch,roll,blinkL,blinkR,gx,gy,brow,frown,smile,open_,wide,glow,show;uniform vec4 arm;
const float PI=3.14159265;
float ga(vec2 p,vec2 c,vec2 s){vec2 d=(p-c)/s;return exp(-dot(d,d));}
float ss(float a,float b,float x){return smoothstep(a,b,x);}
vec2 turn(vec2 p,vec2 o,float a){vec2 d=p-o;return o+vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a));}
// one eye: a and b are its corners, up and lo how far the lids stand from the line between them
vec2 eye(vec2 p,vec2 a,vec2 b,float up,float lo,float c,out float inE){
  inE=0.;float u=(p.x-a.x)/(b.x-a.x);if(u<-.06||u>1.06)return p;
  float uc=clamp(u,0.,1.),s=sin(PI*uc),ch=mix(a.y,b.y,u),yu=ch-up*pow(max(s,0.),.62),yl=ch+lo*pow(max(s,0.),.8);
  float line=mix(yu,yl+1.,c),top=yu-7.;
  if(p.y>top&&p.y<line)return vec2(p.x,mix(top,yu,(p.y-top)/max(line-top,.01)));
  if(p.y>=line&&p.y<yl)inE=ss(0.,3.,yl-p.y)*ss(0.,3.,p.y-yu)*ss(0.,.2,uc)*ss(0.,.2,1.-uc);
  return p;}
// the painting is handed over with its colour already weighed by its opacity, so that hair and cloth have no dark rim when made small
vec4 art(sampler2D s,vec2 u){vec4 c=texture2D(s,u);if(c.a>.002)c.rgb/=c.a;return c;}
// over: b lies on a, in the strength m
vec4 over(vec4 a,vec3 b,float m){float n=m+a.a*(1.-m);return vec4((b*m+a.rgb*a.a*(1.-m))/max(n,.0001),n);}
// paper wound into a tube, looked at from the side: n runs over it from -1 to 1
vec3 wound(float n){float z=sqrt(max(0.,1.-n*n)),l=.52+.5*pow(max(0.,z*.86-n*.42),.8);
  vec3 c=vec3(.93,.94,1.)*l;c=mix(c,vec3(.36,.47,.72),.5*exp(-(n-.34)*(n-.34)/.0016));c*=1.-.2*exp(-(n-.41)*(n-.41)/.0035);return c+.1*exp(-(n+.36)*(n+.36)/.012);}
// its open end: the turns of the paper, the inmost ones in the dark
vec3 end_(vec2 e){float d=length(e),w=fract(d*4.2-atan(e.y,e.x)/(2.*PI));vec3 c=mix(vec3(.42,.47,.62),vec3(.95,.96,1.),ss(0.,.3,w)*ss(1.,.72,w));return mix(vec3(.16,.19,.3),c,ss(.12,.34,d));}
// q is a place on the painting, from its own corner. Closed, the drawing is a tube with a band round it, held in both fists; opened, the band slips off, the tube parts in two and the sheet stands between them
vec4 drawing(vec2 q,vec4 c){
  if(fold>.999||q.y<542.)return c;
  vec2 u=vec2(q.x/825.,(q.y-540.)/430.);vec3 m=texture2D(MT,u).rgb;float on=m.r,hand=m.g,x=q.x;
  float axis=806.-.108*(x-165.),top=((2.745e-7*x-.0015556)*x+1.2108)*x+452.7,low=(-.00049841*x+.37581)*x+832.2;
  float k=ss(.1,1.,fold),f=ss(.74,.97,fold),r=mix(mix(41.,20.,ss(.06,.42,fold)),6.,ss(.5,1.,fold)),yt=mix(axis,top,k)-40.*ss(.9,1.,fold),yb=mix(axis,low,k)+40.*ss(.9,1.,fold);
  if(on<.004&&abs(q.y-axis)>90.)return c;
  // behind it: the shirt, and the shade the drawing throws on it
  vec4 o=art(HT,u);o.rgb*=1.-.42*(1.-f)*step(yb,q.y)*exp(-max(q.y-yb-r*.7,0.)/15.)*(1.-hand);
  o=over(o,c.rgb,clamp(min(q.y-yt,yb-q.y)+.5,0.,1.)*on*c.a);o=mix(c,o,ss(0.,.5,on));
  // the tube reaches out of both fists and draws back into them as it opens
  float out_=ss(.04,.3,fold),xl=mix(28.,112.,out_),xr=mix(794.,742.,out_),vis=(1.-f)*(1.-hand*(1.-on*ss(.08,.3,fold)));
  for(int i=0;i<2;i++){float n=(q.y-(i==0?yt:yb))/r,bow=r*.3*sqrt(max(0.,1.-n*n));
    float in_=clamp((1.-abs(n))*r+.5,0.,1.)*clamp(x-xl+bow+.5,0.,1.)*clamp(xr-x+.5,0.,1.);vec3 w=wound(n);
    w*=1.-.3*(1.-out_)*(exp(-abs(x-200.)/20.)+exp(-abs(x-700.)/20.));
    float band=ss(0.,.1,fold),bx=(x-452.-7.*(1.-n*n)-band*60.)/17.;w=mix(w,vec3(.98,.66,.1)*(.5+.62*pow(max(0.,sqrt(max(0.,1.-n*n))*.86-n*.42),.8)),clamp((1.-abs(bx))*17.,0.,1.)*(1.-band));
    o=over(o,w,in_*vis);
    vec2 e=vec2((x-xr)/(r*.34),n);o=over(o,end_(e)*(.84+.16*-n),clamp((1.-length(e))*r*.5,0.,1.)*vis);}
  return o;}
vec4 shade(vec2 v){
  vec2 p=vec2(120.+v.x*825.,5.+v.y*970.);
  p.y+=breath*2.6*ss(900.,420.,p.y);p.x+=breath*1.*ss(330.,430.,p.y)*ss(700.,520.,p.y)*((p.x-520.)/300.);
  // the sheet with both hands
  {float w=ss(560.,700.,p.y)*ss(960.,900.,p.y);p=turn(p,vec2(560.,980.),-arm.z*.28*w);p-=arm.xy*vec2(.55,.6)*w;}
  // the head: a tilt about the neck, and a turn that moves near parts more than far ones
  float r=length((p-vec2(493.,178.))/vec2(140.,178.)),w=ss(1.28,.84,r);
  p=turn(p,vec2(497.,348.),-roll*w);
  float e=length((p-vec2(503.,215.))/vec2(92.,128.)),D=sqrt(max(0.,1.-min(e,1.)*min(e,1.)))+.3*ga(p,vec2(508.,236.),vec2(20.,26.));
  p-=vec2(yaw*(3.5*w+10.*D*w),pitch*(3.*w+8.*D*w));
  p.y+=brow*5.*(ga(p,vec2(463.,180.),vec2(36.,13.))+ga(p,vec2(542.,170.),vec2(34.,13.)))-frown*3.4*(ga(p,vec2(486.,178.),vec2(17.,11.))+ga(p,vec2(519.,173.),vec2(16.,11.)));
  p.x+=-frown*2.4*ga(p,vec2(484.,177.),vec2(18.,12.))+frown*2.4*ga(p,vec2(521.,172.),vec2(17.,12.));
  {float cl=ga(p,vec2(468.,273.),vec2(16.,11.)),cr=ga(p,vec2(549.,267.),vec2(16.,11.));p.y+=smile*3.4*(cl+cr);p.x+=smile*2.6*(cl-cr);}
  float mw=ga(p,vec2(508.,277.),vec2(50.,17.));p.x=mix(p.x,508.+(p.x-508.)/(1.+wide*.17),mw);
  float u=(p.x-469.)/(548.-469.),uc=clamp(u,0.,1.),sh=sin(PI*uc),seam=mix(274.,267.,u)+8.*pow(max(sh,0.),.8)*step(0.,u)*step(u,1.);
  float g=open_*17.*pow(max(sh,0.),.8),up=g*.14,lo=g*.86,s=p.y-seam,dark=0.,teeth=0.;
  float jaw=open_*11.*ga(vec2(p.x,0.),vec2(508.,0.),vec2(70.,1.))*ss(352.,300.,p.y);
  if(s>=0.){if(s<lo){dark=ss(0.,1.2,min(lo-s,s+up));teeth=ss(.4,1.6,s+up)*(1.-ss(2.+g*.22,3.2+g*.3,s+up))*ss(3.5,8.,g)*ss(.1,.28,uc)*ss(.1,.28,1.-uc);}
    else p.y-=mix(lo-1.4*min(1.,g*.5)*ss(0.,.1,uc)*ss(0.,.1,1.-uc),jaw,ss(3.,26.,s-lo));}
  else{if(s>-up)dark=ss(0.,1.2,min(lo-s,s+up));else p.y+=up*ss(-14.,-2.,s);}
  float iL,iR;p=eye(p,vec2(444.,208.),vec2(486.,209.5),16.5,5.,blinkL,iL);p=eye(p,vec2(520.,204.5),vec2(561.,194.5),16.,6.5,blinkR,iR);
  p-=vec2(gx*3.6,gy*2.4)*(iL+iR);
  vec2 tc=(p-vec2(120.,5.))/vec2(825.,970.);if(tc.x<0.||tc.x>1.||tc.y<0.||tc.y>1.)return vec4(0.);vec4 c=drawing(p-vec2(120.,5.),art(T,tc));
  c.rgb=mix(c.rgb,mix(vec3(.2,.07,.06),vec3(.11,.03,.03),sh),dark*.96);c.rgb=mix(c.rgb,vec3(.93,.9,.86),teeth*.9);
  c.rgb+=c.rgb*glow*.12*ga(p,vec2(560.,790.),vec2(260.,110.));
  return vec4(c.rgb*c.a,c.a)*ss(0.,1.,show);}
// lids and lips have hard edges: nine samples there, one everywhere else
void main(){vec2 f=vec2(120.+v.x*825.,5.+v.y*970.);
  if(f.x>425.&&f.x<585.&&f.y>150.&&f.y<320.){vec4 s=vec4(0.);for(int i=0;i<3;i++)for(int j=0;j<3;j++)s+=shade(v+(vec2(float(i),float(j))-1.)*vec2(.7/825.,.7/970.));gl_FragColor=s/9.;}
  else gl_FragColor=shade(v);}`
