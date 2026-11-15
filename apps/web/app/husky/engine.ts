/* Violet husky: a real-time 3D husky rendered by a signed-distance-field shader in plain WebGL.
   No images, no sprites, no SVG, no third-party 3D library. Two forms (pup / big dog) morph into each other. */

export type HuskyMode = "pup" | "big";
export type HuskyMood = "idle" | "happy" | "thinking" | "sad" | "talk";

export const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

export const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uB, uHappy, uSad, uThink, uBlink, uTalk, uFace, uBounce, uWag;
uniform vec2 uLook;

#define FUR 1.
#define EYE 2.
#define NOSE 3.
#define TONGUE 4.
#define INNER 5.
#define MOUTH 6.

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float sdE(vec3 p, vec3 r){ float k0=length(p/r); float k1=length(p/(r*r)); return k0*(k0-1.)/max(k1,1e-4); }
float sdCap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-r; }
float smin(float a, float b, float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
vec2 um(vec2 a, vec2 b){ return a.x<b.x ? a : b; }
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}

float GROUND(){ return mix(-.92, -1.38, uB); }
vec3 HEADC(){ return vec3(0., mix(.14, .62, uB) + .015*sin(uTime*1.7) + uBounce*.08, .12) ; }
vec3 HR(){ return mix(vec3(.58,.46,.5), vec3(.52,.42,.48), uB); }
float ER(){ return mix(.095, .076, uB) * (1. + uSad*.18); }
vec3 EC(float side){
  vec3 hr = HR(); float ex = mix(.2,.185,uB);
  float er = ER();
  float hs = 1. - pow(ex/hr.x, 2.) - pow(.07/hr.y, 2.);
  return vec3(side*ex, .07, hr.z*sqrt(max(hs,.01)) - er*.35);
}

vec3 headLocal(vec3 p){
  vec3 q = p - HEADC();
  float yaw = uLook.x*.42 + uThink*.16;
  float pitch = -uLook.y*.26 - uSad*.2 + uHappy*.04 + uThink*.08;
  float roll = uThink*.26 + .015*sin(uTime*1.3);
  q.xz = rot(yaw)*q.xz;
  q.yz = rot(pitch)*q.yz;
  q.xy = rot(roll)*q.xy;
  return q;
}
float bodyY(){ return GROUND() + mix(.40, .70, uB) - .04; }

vec2 map(vec3 p){
  float B = uB;
  vec3 q = headLocal(p);
  vec3 hr = HR();
  float head = sdE(q, hr);
  // wide fluffy cheek ruff (husky jowls)
  float ruff = sdE(q - vec3(sign(q.x)*mix(.33,.3,B), -.17, .02), vec3(mix(.30,.28,B), mix(.29,.27,B), mix(.34,.32,B)));
  head = smin(head, ruff, .13);
  // long wedge muzzle
  float mz = mix(.47,.56,B); vec3 mr = mix(vec3(.18,.15,.34), vec3(.17,.145,.44), B);
  float my = -.13;
  float muzzle = sdE(q - vec3(0., my, mz), mr);
  head = smin(head, muzzle, .13);
  // brow ridge over the eyes
  head = smin(head, sdE(q - vec3(sign(q.x)*.19, .17, .3), vec3(.16,.06,.16)), .06);
  vec2 res = vec2(head, FUR);

  float open = clamp(uHappy*.6 + uTalk, 0., 1.);
  float jaw = sdE(q - vec3(0., my - .085 - open*.07, mz - .04), vec3(mr.x*.82, .075, mr.z*.88));
  res.x = smin(res.x, jaw, .05);
  res = um(res, vec2(sdE(q - vec3(0., my - .06 - open*.03, mz + .02), vec3(mr.x*.76, .035 + open*.04, mr.z*.8)), MOUTH));
  float tl = open;
  res = um(res, vec2(sdE(q - vec3(0., my - .15 - tl*.05, mz + mr.z*.55), vec3(.055, .008+tl*.07, .04)), TONGUE));
  // big black nose
  res = um(res, vec2(sdE(q - vec3(0., my + .06, mz + mr.z*.9), vec3(.095,.068,.065)), NOSE));

  // almond eyes, outer corner tilted up
  float er = ER();
  float lid = 1. - clamp(uBlink + uHappy*.45, 0., .96);
  for(int i=0;i<2;i++){
    float sd = i==0 ? -1. : 1.;
    vec3 ec = EC(sd);
    vec3 e = q - ec; e.xy = rot(-sd*.28)*e.xy;
    res = um(res, vec2(sdE(e, vec3(er*1.5, er*.78*lid, er*.5)), EYE));
  }

  // tall erect triangular ears, tufted
  float side = sign(q.x);
  vec3 eq = q - vec3(side*mix(.35,.3,B), mix(.5,.46,B), -.12);
  float tilt = side*(.2 + uSad*.6 + uThink*(side>0.?.12:-.2));
  eq.xy = rot(tilt)*eq.xy;
  float taper = 1.3 - .95*smoothstep(-.3, .4, eq.y);
  eq.x /= taper;
  float eh = mix(.38,.46,B);
  float ear = sdE(eq, vec3(.17, eh, .085));
  res.x = smin(res.x, ear, .05);
  res = um(res, vec2(sdE(eq - vec3(0.,-.03,.045), vec3(.115, eh*.8, .05)), INNER));

  // body: sturdy chest with thick ruff
  float by = bodyY();
  vec3 br = mix(vec3(.5,.45,.42), vec3(.66,.72,.5), B);
  float body = sdE(p - vec3(0., by, -.05), br);
  float chest = sdE(p - vec3(0., by + mix(.04,.14,B), .24), mix(vec3(.36,.38,.26), vec3(.46,.52,.3), B));
  body = smin(body, chest, .16);
  float shoulders = sdE(p - vec3(0., by + br.y*.72, .02), vec3(br.x*1.0, .3, .42));
  body = smin(body, shoulders, .2);
  float neck = sdCap(p, vec3(0., by + br.y*.35, .04), vec3(0., HEADC().y - .2, .08), mix(.34,.44,B));
  body = smin(body, neck, .22);
  float lr = mix(.115,.13,B);
  float legs = 1e5;
  for(int i=0;i<2;i++){
    float sx = i==0 ? -1. : 1.;
    legs = min(legs, sdCap(p, vec3(sx*.21, by+.1, .24), vec3(sx*.2, GROUND()+.1, .32), lr));
  }
  body = smin(body, legs, .08);
  float paws = min(sdE(p-vec3(-.2,GROUND()+.07,.37), vec3(.12,.075,.17)), sdE(p-vec3(.2,GROUND()+.07,.37), vec3(.12,.075,.17)));
  body = smin(body, paws, .05);
  float hp = min(sdE(p-vec3(-.4,GROUND()+.17,-.12), vec3(.21,.17,.3)), sdE(p-vec3(.4,GROUND()+.17,-.12), vec3(.21,.17,.3)));
  body = smin(body, hp, .1);
  float wg = sin(uTime*(3.+uWag*9.))*(.07+uWag*.2);
  vec3 t0 = vec3(.3, GROUND()+.22, -.38), t1 = vec3(.52+wg, GROUND()+.45, -.5), t2 = vec3(.5+wg*1.6, GROUND()+mix(.8,1.15,B), -.52);
  float tail = min(sdCap(p,t0,t1,mix(.12,.14,B)), sdCap(p,t1,t2,mix(.16,.19,B)));
  body = smin(body, tail, .1);
  // blend head and body into one continuous soft form (no crease at the neck)
  if(res.y == FUR) res.x = smin(res.x, body, .085); else res = um(res, vec2(body, FUR));
  return res;
}

vec3 calcNormal(vec3 p){
  vec2 e = vec2(.004, 0.);
  return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x, map(p+e.yxy).x-map(p-e.yxy).x, map(p+e.yyx).x-map(p-e.yyx).x));
}
float ao(vec3 p, vec3 n){
  float o = 0., s = 1.;
  for(int i=1;i<=4;i++){ float h = .045*float(i)*float(i)*.8; o += (h - map(p+n*h).x)*s; s *= .62; }
  return clamp(1. - 2.2*o, 0., 1.);
}

const vec3 BLACK = vec3(.165,.18,.21);
const vec3 SLATE = vec3(.42,.45,.51);
const vec3 CREAM = vec3(.85,.77,.65);
const vec3 WHITE = vec3(.84,.855,.875);

vec3 furColor(vec3 p, float streak){
  vec3 q = headLocal(p);
  float ax = abs(q.x);
  // dark cap with grizzled grey, running down the outer cheeks
  vec3 cap = mix(BLACK, SLATE, smoothstep(.35,.85,streak)*.7);
  // face: cream between black mask and white muzzle
  float warp = .035*(vnoise(vec3(q.x*4., q.y*4., q.z*4.)) - .5);
  float capLine = .05 - .13*smoothstep(.08,.4,ax) + warp;
  float isCap = smoothstep(capLine-.07, capLine+.07, q.y);
  float outer = smoothstep(.34,.52, ax + warp) * smoothstep(-.36,.02, q.y) * .85;   // dark side-burns down the cheeks
  float dark = clamp(max(isCap, outer), 0., 1.);
  // cream patches around the inner eye
  vec2 e1 = (q.xy - vec2(sign(q.x)*.15,.0))*vec2(1.,1.15);
  float inner = 1. - smoothstep(.09,.27, length(e1));
  // white blaze between eyes and up the forehead
  float blaze = (1. - smoothstep(.02,.055, ax - .02*smoothstep(-.05,.2,q.y))) * smoothstep(-.05,.12,q.y) * (1. - smoothstep(.34,.5,q.y));
  // eyebrow spots
  float brow = 1. - smoothstep(.015,.05, length((q.xy - vec2(sign(q.x)*.2,.2))*vec2(1.,1.6)));
  vec3 face = mix(WHITE, CREAM, smoothstep(-.3,.05,q.y)*.9);
  vec3 hc = mix(face, cap, dark);
  hc = mix(hc, CREAM, inner*(.75));
  hc = mix(hc, mix(CREAM, WHITE, .5), max(blaze*.9, brow*.8)*step(0.,q.z));
  // black eyeliner / mask hugging the eyes
  float liner = 1. - smoothstep(.04,.1, length((q.xy - vec2(sign(q.x)*.2,.07))*vec2(.8,1.25)));
  hc = mix(hc, vec3(.09,.10,.12), liner*.8);
  // muzzle white, with dark lip line
  float mzone = 1. - smoothstep(.55,1., length((q-vec3(0.,-.14,.5))/vec3(.3,.26,.5)));
  hc = mix(hc, WHITE, mzone*(1.-blaze*.0)*.9);
  // ears: black backs, cream fur inside (INNER material handles the inside)
  hc = mix(hc, mix(BLACK, SLATE, streak*.5), smoothstep(.1,-.2,q.z)*smoothstep(.22,.45,q.y));
  // ---- body: dark saddle, white chest/legs
  float chestW = smoothstep(.08,.3, p.z) * (1. - smoothstep(.3,.55, abs(p.x)));
  float belly = 1. - smoothstep(-.1,.15, p.y - (GROUND() + .3));
  float legW = (1. - smoothstep(.0,.2, p.y - (GROUND()+.55))) * step(.12,abs(p.x)) * step(.0,p.z);
  float bw = clamp(max(max(chestW, belly*.85), legW), 0., 1.);
  bw *= 1. - smoothstep(-.2,-.3,p.z)*step(.3,abs(p.x));
  vec3 saddle = mix(SLATE*1.08, BLACK*1.2, smoothstep(.0,.6, p.y - bodyY() + .3));
  saddle = mix(saddle, SLATE*1.3, smoothstep(.45,.9,streak)*.6);
  vec3 bc = mix(saddle, mix(WHITE, CREAM, .25), bw);
  float isHead = smoothstep(.0,.25, p.y - (HEADC().y - .6));
  return mix(bc, hc, isHead);
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float id){
  vec3 L = normalize(vec3(-.55,.85,.65));    // big soft key, upper left
  vec3 L2 = normalize(vec3(.85,.2,-.45));    // cool back rim
  vec3 L3 = normalize(vec3(.6,-.1,.7));      // gentle fill from the right
  vec3 base; float spec = 0.; float rough = 1.;
  vec3 q = headLocal(p);
  float streak = vnoise(p*2.6);              // very low frequency: soft tonal drift only
  if(id == EYE){
    float side = sign(q.x);
    vec3 ec = EC(side);
    vec2 l = q.xy - ec.xy; l = rot(-side*.28)*l; l /= (ER()*.78);
    l -= uLook*vec2(.3,.18) + vec2(0., uThink*.14);
    float r = length(l);
    vec3 c1 = side < 0. ? vec3(.42,.70,.97) : vec3(.74,.46,.20);
    vec3 c2 = side < 0. ? vec3(.16,.36,.72) : vec3(.32,.16,.07);
    vec3 iris = mix(c2, c1, smoothstep(.25,.75,r));
    iris *= .9 + .2*vnoise(vec3(atan(l.y,l.x)*3., r*5., 0.));
    float pr = mix(.3,.42,uSad*.7);
    vec3 e = mix(vec3(.02), iris, smoothstep(pr-.05,pr+.05,r));
    e = mix(e, vec3(.05,.045,.05), smoothstep(.8,1.05,r));
    float hl = (1.-smoothstep(.1,.24,length(l-vec2(-.35,.4)))) + .45*(1.-smoothstep(.05,.14,length(l-vec2(.38,-.3))));
    float diff = .7 + .3*dot(n,L);
    return clamp(e*diff + vec3(1.)*clamp(hl,0.,1.)*.85, 0., 1.);
  } else if(id == NOSE){ base = vec3(.09,.09,.105); spec = .55; rough = 18.; }
  else if(id == TONGUE){ base = vec3(.93,.52,.58); spec = .2; rough = 10.; }
  else if(id == INNER){ base = mix(vec3(.9,.8,.66), WHITE, .4) * (.96 + .08*streak); }
  else if(id == MOUTH){ base = vec3(.24,.1,.12); }
  else { base = furColor(p, streak); spec = .05; rough = 6.; }

  // matte clay lighting: wrapped, smoothed diffuse + hemispheric bounce + soft occlusion
  float ndl = dot(n, L);
  float wrap = clamp((ndl + .7)/1.7, 0., 1.); wrap = wrap*wrap*(3. - 2.*wrap); wrap = pow(wrap, 1.3);
  float fill = clamp((dot(n,L3) + .5)/1.5, 0., 1.);
  float occ = ao(p, n);
  vec3 amb = mix(vec3(.26,.34,.37), vec3(.66,.74,.79), n.y*.5 + .5);
  vec3 light = amb*.50*occ + vec3(1.,.975,.94)*wrap*.80*(.30 + .70*occ) + vec3(.50,.64,.72)*fill*.15;
  vec3 col = base*light;
  // soft subsurface blush in the terminator
  float term = smoothstep(.0,.5,wrap)*(1. - smoothstep(.5,.95,wrap));
  col += base*vec3(.10,.06,.05)*term*.5;
  // velvet sheen: broad, cool, never sparkly
  float fres = pow(1. - max(dot(n,-rd),0.), 2.5);
  col += vec3(.80,.90,.96) * fres * ((id==FUR || id==INNER) ? .20 : .07) * (.3 + .7*clamp(dot(n,L2) + .5, 0., 1.));
  vec3 hv = normalize(L - rd);
  col += vec3(1.) * spec * pow(max(dot(n,hv),0.), rough);
  return col;
}

void main(){
  vec2 uv = (gl_FragCoord.xy*2. - uRes) / uRes.y;
  float B = uB;
  float fullY = mix(-.2, -.2, B), fullZoom = mix(1.62, 2.2, B);
  float faceY = HEADC().y - .12, faceZoom = mix(1.2, 1.25, B);
  float ty = mix(fullY, faceY, uFace), zoom = mix(fullZoom, faceZoom, uFace);
  vec3 ro = vec3(0., ty, 6.);
  vec3 rd = normalize(vec3(uv.x*zoom/6., uv.y*zoom/6., -1.));
  float px = 2.*zoom/(6.*uRes.y);            // pixel footprint per unit of ray distance

  float t = 3., minD = 1e3, tm = 3., idm = FUR; vec2 h = vec2(1e3, 0.); bool hit = false;
  for(int i=0;i<84;i++){
    vec3 p = ro + rd*t;
    h = map(p);
    if(h.x < minD){ minD = h.x; tm = t; idm = h.y; }
    if(h.x < .0012){ hit = true; break; }
    t += h.x*.9;
    if(t > 9.) break;
  }
  // coverage: full on a hit, fading over ~1px just outside the silhouette (anti-aliased edge)
  float cov = hit ? 1. : 1. - smoothstep(0., px*tm*1.3, minD);
  vec3 bodyCol = vec3(0.);
  if(cov > .003){
    float ts = hit ? t : tm;
    vec3 p = ro + rd*ts;
    vec3 n = calcNormal(p);
    bodyCol = shade(p, n, rd, hit ? h.y : idm);
    bodyCol = bodyCol/(1. + .12*bodyCol);
  }
  // soft, cool contact shadow on the floor
  float sh = 0.;
  float gy = GROUND();
  float tg = (gy - ro.y)/rd.y;
  if(tg > 0. && rd.y < 0.){
    vec3 gp = ro + rd*tg;
    float sd = length(gp.xz*vec2(1., 1.25) - vec2(0.,-.05));
    float R = mix(.8, .95, B);
    float wide = 1. - smoothstep(.0, R*1.2, sd);
    float tight = 1. - smoothstep(.0, R*.6, sd);
    sh = (wide*wide*.30 + tight*tight*.22) * (1. - uFace*.85);
  }
  vec3 shc = vec3(.06,.09,.11);
  float a = cov + sh*(1. - cov);
  vec3 rgb = a > .001 ? (bodyCol*cov + shc*sh*(1. - cov))/a : vec3(0.);
  gl_FragColor = vec4(rgb, a);
}
`;

type Target = { b: number; happy: number; sad: number; think: number; talk: number; wag: number; face: number };

export type HuskyOptions = { mode: HuskyMode; mood: HuskyMood; face?: boolean; interactive?: boolean; reduceMotion?: boolean };

export class HuskyEngine {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null> = {};
  cur: Target = { b: 0, happy: 0, sad: 0, think: 0, talk: 0, wag: 0.3, face: 0 };
  tgt: Target = { b: 0, happy: 0, sad: 0, think: 0, talk: 0, wag: 0.3, face: 0 };
  look = [0, 0]; lookTgt = [0, 0];
  blink = 0; nextBlink = 2; bounce = 0; t = 0; last = 0; scale = 1; slow = 0;
  lost = false;

  canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL unavailable");
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader error");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link error");
    this.prog = p; gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["uRes", "uTime", "uB", "uHappy", "uSad", "uThink", "uBlink", "uTalk", "uFace", "uBounce", "uWag", "uLook"]) this.u[n] = gl.getUniformLocation(p, n);
    gl.disable(gl.BLEND);
  }

  set(o: HuskyOptions) {
    this.tgt.b = o.mode === "big" ? 1 : 0;
    this.tgt.face = o.face ? 1 : 0;
    this.tgt.happy = o.mood === "happy" ? 1 : 0;
    this.tgt.sad = o.mood === "sad" ? 1 : 0;
    this.tgt.think = o.mood === "thinking" ? 1 : 0;
    this.tgt.talk = o.mood === "talk" ? 1 : 0;
    this.tgt.wag = o.mood === "happy" ? 1 : o.mood === "sad" ? 0 : 0.25;
    if (o.reduceMotion) this.cur = { ...this.tgt };
  }
  setLook(x: number, y: number) { this.lookTgt = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))]; }
  poke() { this.bounce = 1; }

  resize(cssW: number, cssH: number, dpr: number) {
    const s = Math.min(dpr, 2) * this.scale;
    const w = Math.max(2, Math.round(cssW * s)), h = Math.max(2, Math.round(cssH * s));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  /** Returns the frame time in ms. dt in seconds. */
  frame(now: number, snap = false): number {
    const t0 = performance.now();
    const dt = this.last ? Math.min((now - this.last) / 1000, .1) : .016; this.last = now;
    this.t += dt;
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    (Object.keys(this.cur) as (keyof Target)[]).forEach((key) => { this.cur[key] += (this.tgt[key] - this.cur[key]) * k; });
    const lk = snap ? 1 : 1 - Math.exp(-dt * 8);
    this.look[0] += (this.lookTgt[0] - this.look[0]) * lk; this.look[1] += (this.lookTgt[1] - this.look[1]) * lk;
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blink = 1; this.nextBlink = 2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt * 8);
    this.bounce = Math.max(0, this.bounce - dt * 2.2);
    const talk = this.cur.talk * (.5 + .5 * Math.sin(this.t * 14));
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uTime, this.t);
    gl.uniform1f(u.uB, this.cur.b);
    gl.uniform1f(u.uHappy, this.cur.happy);
    gl.uniform1f(u.uSad, this.cur.sad);
    gl.uniform1f(u.uThink, this.cur.think);
    gl.uniform1f(u.uBlink, Math.sin(Math.min(1, this.blink) * Math.PI));
    gl.uniform1f(u.uTalk, talk);
    gl.uniform1f(u.uFace, this.cur.face);
    gl.uniform1f(u.uBounce, Math.sin(this.bounce * Math.PI) * this.bounce);
    gl.uniform1f(u.uWag, this.cur.wag);
    gl.uniform2f(u.uLook, this.look[0], this.look[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return performance.now() - t0;
  }
}
