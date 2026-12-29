(() => {
  const $ = s => document.querySelector(s);
  const APPS = JSON.parse($('#data').textContent);
  const N = APPS.length;
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t;
  const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  const random = i => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const play = document.body.classList.contains('play');   // the multiplayer page: other formation, same stage
  let wake = () => {}, layout = () => {};

  /* ================= Store: search, categories, order ================= */
  const grid = $('#cards');
  const cards = [...grid.children].sort((a, b) => a.dataset.i - b.dataset.i);
  const norm = s => s.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const words = APPS.map(a => norm(a.words));
  const byName = new Intl.Collator('ja', {numeric:true, sensitivity:'base'});
  const orders = {new:(a, b) => APPS[b].at - APPS[a].at, rate:(a, b) => APPS[b].rate - APPS[a].rate || APPS[b].at - APPS[a].at,
    name:(a, b) => byName.compare(APPS[a].name, APPS[b].name), best:(a, b) => a - b};
  let cat = '', visible = [];
  function filter() {
    const query = norm($('#q').value).trim().split(/\s+/);
    visible = APPS.map((_, i) => i).filter(i => (!cat || APPS[i].cat.split(' ').includes(cat)) && query.every(w => words[i].includes(w)));
    visible.sort(orders[$('#sort').value]);
    const on = new Set(visible);
    cards.forEach((c, i) => { c.hidden = !on.has(i); });
    grid.append(...visible.map(i => cards[i]));
    $('#none').hidden = visible.length > 0;
    $('#lucky').disabled = !visible.length;
    layout();
  }
  const toTop = () => { if (scrollY > $('#store').offsetTop) scrollTo({top:$('#store').offsetTop, behavior:'instant'}); };
  $('#q').addEventListener('input', () => { filter(); toTop(); });
  $('#sort').addEventListener('change', () => { filter(); toTop(); });
  const cats = [...document.querySelectorAll('.cats button')];
  cats.forEach(b => b.addEventListener('click', () => {
    cat = b.dataset.c;
    cats.forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    b.scrollIntoView({block:'nearest', inline:'nearest'});
    filter();
    toTop();
  }));

  /* ================= One app, up close ================= */
  const dialog = $('#app');
  let picked = -1, spin = 0, spinSpeed = 0, rest = 0, opener = null;
  function show(i, dir = 1) {
    const app = APPS[i], [y, m, d] = app.date.split('-').map(Number);
    if (!dialog.open) opener = document.activeElement;
    picked = i;
    spin = still.matches ? 0 : -Math.PI * 2 * dir;
    spinSpeed = rest = 0;
    // Half-width characters take about half the room of kana.
    const len = [...app.name].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? .6 : 1), 0);
    dialog.style.setProperty('--len', len > 13 ? Math.max(8, len / 2 + 1.5) : Math.max(5, len + .3));
    $('.meta').textContent = `${app.catName}　${y}年${m}月${d}日`;
    $('#appName').textContent = app.name;
    $('.info .sub').textContent = app.sub === app.name ? '' : app.sub;
    $('.desc').textContent = app.desc === app.sub ? '' : app.desc;
    $('#toStore').href = app.url;
    $('#toMore').href = `apps/${app.id}.html`;
    $('.extra').replaceChildren(...app.links.map(([label, url]) =>
      Object.assign(document.createElement('a'), {textContent:label, href:url, target:'_blank', rel:'noopener noreferrer'})));
    if (!dialog.open) {
      document.body.classList.add('picked');
      dialog.showModal();
    }
    // The stage is almost black, with a trace of the icon's colour; the dock fades into it.
    dialog.style.setProperty('--room', `rgb(${app.light.map(v => Math.round(255 * ((v / 255) ** 2.2 * .05 + .002) ** (1 / 2.2)))})`);
    dialog.scrollTop = 0;
    if (!still.matches) $('.info').getAnimations({subtree:true}).forEach(a => { a.cancel(); a.play(); });
    wake();
  }
  function neighbour(dir) {
    const pool = visible.includes(picked) ? visible : APPS.map((_, i) => N - 1 - i);
    show(pool[(pool.indexOf(picked) + dir + pool.length) % pool.length], dir);
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;   // closed and reopened before this event arrived
    picked = -1;
    document.body.classList.remove('picked');
    opener?.focus({preventScroll:true});
    wake();
  });
  $('#close').addEventListener('click', () => dialog.close());
  $('#prev').addEventListener('click', () => neighbour(-1));
  $('#next').addEventListener('click', () => neighbour(1));
  dialog.addEventListener('scroll', () => wake(), {passive:true});
  dialog.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') neighbour(1);
    if (e.key === 'ArrowLeft') neighbour(-1);
  });
  $('#lucky').addEventListener('click', () => {
    const pool = visible.length > 1 ? visible.filter(i => i !== $('#lucky').last) : visible;
    if (pool.length) show($('#lucky').last = pool[Math.floor(Math.random() * pool.length)]);
  });

  /* ================= WebGL ================= */
  const canvas = $('#stage');
  const gl = canvas.getContext('webgl2', {antialias:false, alpha:false, powerPreference:'high-performance'});
  filter();
  const HDR = gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  let flat = false;
  try { flat = sessionStorage.flat; delete sessionStorage.flat; } catch {}
  if (!HDR || flat) return;            // The page is a normal store with <img> icons.

  const THICK = .28;
  const PLACE = `
    layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
    layout(location=2) in vec4 iPos; layout(location=3) in vec4 iRot; layout(location=4) in vec4 iTint;
    vec3 turn(vec3 v){return v+2.*cross(iRot.xyz,cross(iRot.xyz,v)+iRot.w*v);}
    vec3 place(){return iPos.xyz+turn(aPos*iPos.w);}`;
  const SHADOW = `
    uniform sampler2D uShadow; uniform mat4 uLight; uniform float uTexel,uSoft,uBias;
    float shade(vec3 w){
      vec3 p=(uLight*vec4(w,1)).xyz*.5+.5;
      if(any(greaterThan(abs(p-.5),vec3(.499))))return 1.;
      float a=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float z=p.z-uBias, sum=0., n=0.;
      for(int i=0;i<8;i++){
        float r=sqrt((float(i)+.5)/8.), t=float(i)*2.39996+a;
        float d=texture(uShadow,p.xy+vec2(cos(t),sin(t))*r*uTexel*30.).r;
        if(d<z){sum+=d;n++;}
      }
      if(n<.5)return 1.;
      float wide=clamp((z-sum/n)*uSoft,1.5,30.), lit=0.;
      for(int i=0;i<16;i++){
        float r=sqrt((float(i)+.5)/16.), t=float(i)*2.39996+a;
        lit+=step(z,texture(uShadow,p.xy+vec2(cos(t),sin(t))*r*uTexel*wide).r);
      }
      return lit/16.;
    }`;
  const STUDIO = `
      // A photo studio written as a function: one overhead softbox, two strip lights, a dim fill.
      vec3 studio(vec3 d){
        float side=atan(d.x,d.z);
        float top=smoothstep(.42,.72,d.y)*smoothstep(.95,.55,abs(d.x));
        float left=smoothstep(.2,.1,abs(side+1.05))*smoothstep(.85,.55,abs(d.y));
        float right=smoothstep(.1,.04,abs(side-1.25))*smoothstep(.7,.4,abs(d.y));
        return vec3(1.,.98,.95)*top*2.4+vec3(.86,.93,1.)*left*2.+vec3(1.,.9,.82)*right*1.6+.05+.1*max(d.y,0.);
      }`;
  const BACKDROP = `
    uniform vec3 uRoom,uGlow; uniform vec4 uSpot; uniform vec2 uSize;
    vec3 backdrop(){
      vec2 q=(gl_FragCoord.xy/uSize-uSpot.xy)*vec2(uSize.x/uSize.y,1);
      return uRoom+uGlow*exp(-dot(q,q)*uSpot.z);
    }`;
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp sampler2DArray;precision highp sampler2D;\n' + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const {name} = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return {p, u};
  }
  let tileProg, backProg, wallProg, nameProg, depthProg, slabProg, slabDepth, halfProg, blurProg, downProg, upProg, finalProg;
  try {
    depthProg = program(PLACE + 'uniform mat4 uLight;void main(){gl_Position=uLight*vec4(place(),1);}', 'void main(){}');
    tileProg = program(PLACE + `
      uniform mat4 uView; out vec3 vW,vN,vL,vLN; flat out vec4 vT;
      void main(){vW=place();vN=turn(aNor);vL=aPos;vLN=aNor;vT=iTint;gl_Position=uView*vec4(vW,1);}`, BACKDROP + SHADOW + STUDIO + `
      uniform sampler2DArray uIcons; uniform float uReady,uNight,uFog; uniform vec3 uSun,uEye;
      in vec3 vW,vN,vL,vLN; flat in vec4 vT; out vec4 o;
      void main(){
        vec3 n=normalize(vN), v=normalize(uEye-vW), h=normalize(v+uSun), r=reflect(-v,n);
        vec2 uv=vec2(vLN.z>0.?vL.x:-vL.x,-vL.y)+.5;
        vec3 icon=texture(uIcons,vec3(uv,vT.w)).rgb;
        float face=smoothstep(.55,.8,abs(vLN.z)), nv=max(dot(n,v),0.);
        float sh=shade(vW+n*.02), sun=max(dot(n,uSun),0.)*sh;
        float fres=.04+.96*pow(1.-nv,5.);
        vec3 env=studio(r);
        vec3 day=mix(uRoom*.5,vec3(.74),n.y*.5+.5)+sun*.62;
        vec3 night=vec3(.27+.1*n.y)+sun*.72;
        vec3 light=mix(day,night,uNight);
        // Icon under clear glass; the rim is polished metal in the icon's own colour.
        vec3 front=mix(vT.rgb,icon,uReady)*light+env*fres*mix(.35,.8,uNight)*mix(.5,1.,sh);
        vec3 metal=vT.rgb*light*mix(.85,.3,uNight)+env*mix(vT.rgb,vec3(1),.35)*mix(.22,.6,uNight);
        vec3 c=mix(metal,front,face)+pow(max(dot(n,h),0.),90.)*.16*sh;
        float d=distance(uEye,vW);
        c=mix(backdrop(),c,exp(-pow(d*uFog,3.)));
        o=vec4(min(c,4.),1);
      }`);
    const FULL = 'layout(location=0) in vec2 aQ;';
    backProg = program(FULL + 'void main(){gl_Position=vec4(aQ,.99999,1);}', BACKDROP + `
      out vec4 o;
      void main(){o=vec4(backdrop(),1);}`);
    // The store wall has the backdrop's colour, so only the shadows on it show.
    wallProg = program(FULL + `
      uniform mat4 uView; uniform float uWall; out vec3 vW;
      void main(){vW=vec3(aQ*200.,uWall);gl_Position=uView*vec4(vW,1);}`, BACKDROP + SHADOW + `
      uniform float uStrength; in vec3 vW; out vec4 o;
      void main(){
        vec3 b=backdrop(), dark=b*b*.5+b*.14;
        o=vec4(mix(b,dark,(1.-shade(vW))*uStrength),1);
      }`);
    /* The name is a pane of domed glass: it bends the scene behind it, splits the
       colours a little, and catches the studio lights on its rounded edges. */
    nameProg = program(FULL + `
      uniform mat4 uView; uniform vec3 uO,uU,uV; out vec2 vQ;
      void main(){vQ=vec2(aQ.x*.5+.5,.5-aQ.y*.5);gl_Position=uView*vec4(uO+uU*aQ.x+uV*aQ.y,1);}`, STUDIO + `
      uniform sampler2D uName,uScene; uniform vec2 uSize,uTexelN; uniform vec3 uBX,uBY,uBZ; uniform vec4 uTouch; uniform float uAlpha;
      in vec2 vQ; out vec4 o;
      void main(){
        float d=texture(uName,vQ).r, cover=smoothstep(-.7,.7,d/max(fwidth(d),1e-4));
        if(cover<.01)discard;
        vec2 e=uTexelN*1.5;
        vec2 g=vec2(texture(uName,vQ+vec2(e.x,0)).g-texture(uName,vQ-vec2(e.x,0)).g,
                    texture(uName,vQ+vec2(0,e.y)).g-texture(uName,vQ-vec2(0,e.y)).g)/3.;
        vec3 n=normalize(vec3(-g.x,g.y,.85));
        vec2 at=gl_FragCoord.xy/uSize, bend=-n.xy*vec2(uSize.y/uSize.x,1)*.11;
        vec3 seen=vec3(textureLod(uScene,at+bend*.9,1.2).r,textureLod(uScene,at+bend,1.2).g,textureLod(uScene,at+bend*1.12,1.2).b);
        vec3 w=uBX*n.x+uBY*n.y+uBZ*n.z, refl=reflect(-uBZ,w);
        float rim=1.-n.z, fres=.05+.95*pow(rim,2.4);
        vec3 c=seen*1.3+vec3(.2,.21,.235)*mix(1.5,.55,smoothstep(.15,.85,vQ.y));
        c+=studio(refl)*fres*1.15+vec3(.85,.92,1.)*pow(rim,2.2)*.8;
        // A small light rides with the pointer.
        vec3 l=normalize(vec3((uTouch.xy-at)*vec2(uSize.x/uSize.y,1)*2.2,.55));
        c+=uTouch.z*pow(max(dot(n,normalize(l+vec3(0,0,1))),0.),46.)*vec3(1.,.97,.92)*1.5;
        o=vec4(min(c,4.),cover*uAlpha);
      }`);
    /* Screenshots: rounded slabs whose corners keep their radius at any proportion. */
    const SLAB = `
      layout(location=0) in vec4 aRim; layout(location=1) in vec3 aNor;
      uniform vec3 uAt,uHalf; uniform vec4 uTurn; uniform float uScale;
      vec3 turn(vec3 v){return v+2.*cross(uTurn.xyz,cross(uTurn.xyz,v)+uTurn.w*v);}
      vec3 local(){
        float rad=min(uHalf.x,uHalf.y)*.16, soft=uHalf.z*.8;
        return vec3(aRim.w<.5?vec2(0):sign(aRim.xy)*(uHalf.xy-rad)+aRim.xy*(rad-soft*(1.-length(aNor.xy))),sign(aRim.z)*(uHalf.z-soft)+aNor.z*soft);
      }`;
    slabProg = program(SLAB + `
      uniform mat4 uView; out vec3 vW,vN,vLN; out vec2 vUv;
      void main(){vec3 p=local();vW=uAt+turn(p*uScale);vN=turn(aNor);vLN=aNor;vUv=p.xy/(2.*uHalf.xy)+.5;gl_Position=uView*vec4(vW,1);}`, SHADOW + STUDIO + `
      uniform sampler2D uShot; uniform vec3 uTint,uEye,uSun; uniform float uShow;
      in vec3 vW,vN,vLN; in vec2 vUv; out vec4 o;
      void main(){
        vec3 n=normalize(vN), v=normalize(uEye-vW), env=studio(reflect(-v,n));
        float fres=.03+.97*pow(1.-max(dot(n,v),0.),5.), sh=shade(vW+n*.03);
        vec3 screen=mix(uTint*.4,texture(uShot,vec2(vUv.x,1.-vUv.y)).rgb,uShow)*mix(.8,1.,sh)+env*fres*.5;
        vec3 metal=uTint*(.35+.3*max(dot(n,uSun),0.))+env*.6;
        o=vec4(min(mix(metal,screen,smoothstep(.6,.85,vLN.z)),4.),1);
      }`);
    slabDepth = program(SLAB + 'uniform mat4 uLight;void main(){gl_Position=uLight*vec4(uAt+turn(local()*uScale),1);}', 'void main(){}');

    /* ---- Lens ---- */
    const SCREEN = FULL + 'out vec2 vQ;void main(){vQ=aQ*.5+.5;gl_Position=vec4(aQ,0,1);}';
    // Half size, with the signed blur amount (near is negative) kept in alpha.
    halfProg = program(SCREEN, `
      uniform sampler2D uScene,uDepth; uniform vec3 uFocus; uniform vec2 uSize; in vec2 vQ; out vec4 o;
      void main(){
        vec2 e=.5/uSize; vec4 z=vec4(texture(uDepth,vQ+e).r,texture(uDepth,vQ-e).r,texture(uDepth,vQ+vec2(e.x,-e.y)).r,texture(uDepth,vQ+vec2(-e.x,e.y)).r);
        float d=min(min(z.x,z.y),min(z.z,z.w)), far=400., near=.4, l=2.*far*near/(far+near-(d*2.-1.)*(far-near));
        float k=(l-uFocus.x)/l*uFocus.y; k=sign(k)*max(abs(k)-uFocus.z,0.);
        o=vec4(texture(uScene,vQ).rgb,clamp(k,-1.,1.));
      }`);
    blurProg = program(SCREEN, `
      uniform sampler2D uHalf; uniform vec2 uStep; in vec2 vQ; out vec4 o;
      void main(){
        vec4 c=texture(uHalf,vQ); vec3 sum=c.rgb; float total=1., veil=0.;
        for(int i=1;i<30;i++){
          float r=sqrt(float(i)/30.), t=float(i)*2.39996;
          vec4 s=texture(uHalf,vQ+vec2(cos(t),sin(t))*r*uStep);
          float k=s.a>c.a?min(abs(s.a),abs(c.a)*1.5):abs(s.a), w=smoothstep(r-.12,r+.04,k);
          sum+=mix(sum/total,s.rgb,w); total++; if(s.a<0.)veil+=w;
        }
        o=vec4(sum/total,max(abs(c.a),clamp(veil/14.,0.,1.)));
      }`);
    downProg = program(SCREEN, `
      uniform sampler2D uFrom; uniform vec2 uTexelF; uniform float uCut; in vec2 vQ; out vec4 o;
      vec3 at(vec2 k){return texture(uFrom,vQ+k*uTexelF).rgb;}
      void main(){
        vec3 c=at(vec2(0))*.5+(at(vec2(1,1))+at(vec2(-1,1))+at(vec2(1,-1))+at(vec2(-1,-1)))*.125;
        o=vec4(c*smoothstep(uCut,uCut+.7,max(c.r,max(c.g,c.b))+(uCut>0.?0.:1.)),1);
      }`);
    upProg = program(SCREEN, `
      uniform sampler2D uFrom; uniform vec2 uTexelF; in vec2 vQ; out vec4 o;
      vec3 at(vec2 k){return texture(uFrom,vQ+k*uTexelF).rgb;}
      void main(){o=vec4((at(vec2(1,1))+at(vec2(-1,1))+at(vec2(1,-1))+at(vec2(-1,-1)))/6.+(at(vec2(2,0))+at(vec2(-2,0))+at(vec2(0,2))+at(vec2(0,-2)))/12.,1);}`);
    finalProg = program(SCREEN, `
      uniform sampler2D uScene,uSoft2,uBloomT; uniform vec4 uLens; uniform vec2 uHub; in vec2 vQ; out vec4 o;
      vec3 look(vec2 q){
        vec3 c=texture(uScene,q).rgb;
        if(uLens.y>0.){vec4 s=texture(uSoft2,q);c=mix(c,s.rgb,smoothstep(.03,.22,s.a));}
        return c;
      }
      void main(){
        vec2 ray=vQ-uHub; vec3 c;
        float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(uLens.x>.003){
          // Speed: smear along the line of travel, colours parting toward the edge.
          c=vec3(0);
          for(int i=0;i<10;i++){
            float k=(float(i)+grain)/10.;
            vec2 q=vQ-ray*k*uLens.x;
            vec3 s=look(q);
            c+=s*(k<.34?vec3(1.9,.6,.5):k<.67?vec3(.6,1.8,.6):vec3(.5,.6,1.9));
          }
          c/=vec3(9.9,9.9,10.2);
        }else c=look(vQ);
        c+=texture(uBloomT,vQ).rgb*uLens.z;
        c*=1.-uLens.w*smoothstep(.35,.95,length(vQ-.5)*1.25);
        o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2))+(grain-.5)/220.,1);
      }`);
  } catch (error) {
    console.error(error);
    canvas.hidden = true;
    return;
  }
  document.documentElement.classList.add('gl');

  /* A thick squircle with a rounded rim; its icon faces are +Z and -Z. */
  const mesh = (() => {
    const SEG = 64, B = .06, verts = [], idx = [], rings = [];
    const push = (...v) => verts.push(...v) / 6 - 1;
    for (const side of [1, -1]) for (let j = 0; j <= 5; j++) {
      const t = (side > 0 ? j : 5 - j) / 5 * Math.PI / 2, out = Math.sin(t), nz = Math.cos(t) * side, ring = [];
      for (let k = 0; k < SEG; k++) {
        const a = k / SEG * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const x = Math.sign(c) * Math.abs(c) ** .4, y = Math.sign(s) * Math.abs(s) ** .4;
        let nx = x * Math.abs(x) ** 3, ny = y * Math.abs(y) ** 3;
        const l = Math.hypot(nx, ny), inset = B * (1 - out);
        nx /= l; ny /= l;
        ring.push(push(x * .5 - nx * inset, y * .5 - ny * inset, side * (THICK / 2 - B) + nz * B, nx * out, ny * out, nz));
      }
      rings.push(ring);
    }
    for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < SEG; k++) {
      const n = (k + 1) % SEG, a = rings[r][k], b = rings[r][n], c = rings[r + 1][k], d = rings[r + 1][n];
      idx.push(a, c, b, b, c, d);
    }
    const f = push(0, 0, THICK / 2, 0, 0, 1), g = push(0, 0, -THICK / 2, 0, 0, -1), z = rings[rings.length - 1];
    for (let k = 0; k < SEG; k++) idx.push(f, rings[0][k], rings[0][(k + 1) % SEG], g, z[(k + 1) % SEG], z[k]);
    return {verts:new Float32Array(verts), idx:new Uint16Array(idx)};
  })();
  const buffer = (target, data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const inst = new Float32Array(N * 12);
  const lin = c => c.map(v => (v / 255) ** 2.2);
  const tints = APPS.map(a => lin(a.color)), lights = APPS.map(a => lin(a.light));
  const tileVao = gl.createVertexArray();
  gl.bindVertexArray(tileVao);
  buffer(gl.ARRAY_BUFFER, mesh.verts);
  [0, 1].forEach(i => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); });
  buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
  const instBuf = buffer(gl.ARRAY_BUFFER, inst, gl.DYNAMIC_DRAW);
  [2, 3, 4].forEach((loc, k) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 48, k * 16);
    gl.vertexAttribDivisor(loc, 1);
  });
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  /* Slab rim: direction round the corner, side, and 0 for the centre of each face. */
  const slabMesh = (() => {
    const SEG = 48, verts = [], idx = [], rings = [];
    const add = (...v) => verts.push(...v) / 7 - 1;
    for (const side of [1, -1]) for (let j = 0; j <= 4; j++) {
      const t = (side > 0 ? j : 4 - j) / 4 * Math.PI / 2, ring = [];
      for (let k = 0; k < SEG; k++) {
        const a = (k + .5) / SEG * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        ring.push(add(c, s, side, 1, c * Math.sin(t), s * Math.sin(t), Math.cos(t) * side));
      }
      rings.push(ring);
    }
    for (let q = 0; q + 1 < rings.length; q++) for (let k = 0; k < SEG; k++) {
      const n = (k + 1) % SEG;
      idx.push(rings[q][k], rings[q + 1][k], rings[q][n], rings[q][n], rings[q + 1][k], rings[q + 1][n]);
    }
    const f = add(0, 0, 1, 0, 0, 0, 1), g = add(0, 0, -1, 0, 0, 0, -1), z = rings[rings.length - 1];
    for (let k = 0; k < SEG; k++) idx.push(f, rings[0][k], rings[0][(k + 1) % SEG], g, z[(k + 1) % SEG], z[k]);
    return {verts:new Float32Array(verts), idx:new Uint16Array(idx)};
  })();
  const slabVao = gl.createVertexArray();
  gl.bindVertexArray(slabVao);
  buffer(gl.ARRAY_BUFFER, slabMesh.verts);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
  buffer(gl.ELEMENT_ARRAY_BUFFER, slabMesh.idx);
  gl.bindVertexArray(null);

  /* Everything is drawn in linear light to an off-screen frame, then seen through a lens. */
  const UNIT = {shadow:0, icons:1, name:2, scene:3, depth:4, work:5, soft:6, bloom:7, shot:8};
  let lens = null;
  function texture2D(w, h, format, levels, filter) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + UNIT.work);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(w, h, levels = 1, depth = false) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const t = {w, h, tex:texture2D(w, h, gl.RGBA16F, levels, gl.LINEAR), fbo:gl.createFramebuffer()};
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (depth) {
      t.depth = texture2D(w, h, gl.DEPTH_COMPONENT24, 1, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0);
    }
    return t;
  }
  function buildLens(w, h) {
    if (lens && lens.w === w && lens.h === h) return;
    if (lens) {
      for (const t of [lens.scene, lens.half, lens.soft, ...lens.bloom]) {
        gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex);
        if (t.depth) gl.deleteTexture(t.depth);
      }
      gl.deleteFramebuffer(lens.fbo); lens.buffers.forEach(b => gl.deleteRenderbuffer(b));
    }
    const samples = Math.min(4, ...[gl.RGBA16F, gl.DEPTH_COMPONENT24].map(f => gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES)?.[0] || 0));
    lens = {w, h, scene:target(w, h, 4, true), half:target(w / 2, h / 2), soft:target(w / 2, h / 2),
      bloom:[4, 8, 16, 32, 64].map(k => target(w / k, h / k)), fbo:gl.createFramebuffer(), buffers:[]};
    gl.bindFramebuffer(gl.FRAMEBUFFER, lens.fbo);
    for (const [format, slot] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, b);
      lens.buffers.push(b);
    }
  }

  const SM = 2048;
  gl.activeTexture(gl.TEXTURE0);
  const shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  const shadowFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);

  const CELL = 256, COLS = 11;
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.SRGB8_ALPHA8, CELL, CELL, N);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  /* The name, as an object in the scene */
  const nameTex = gl.createTexture();
  let nameRatio = 1, nameSize = [1, 1], nameWide = null;
  /* Exact distance to the nearest letter edge (Felzenszwalb), one row or column at a time. */
  function distances(grid, w, h) {
    const n = Math.max(w, h), f = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
    const line = (start, step, len) => {
      v[0] = 0; z[0] = -1e20; z[1] = 1e20; f[0] = grid[start];
      for (let q = 1, k = 0, s = 0; q < len; q++) {
        f[q] = grid[start + q * step];
        do { const m = v[k]; s = (f[q] - f[m] + q * q - m * m) / (q - m) / 2; } while (s <= z[k] && --k > -1);
        k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
      }
      for (let q = 0, k = 0; q < len; q++) { while (z[k + 1] < q) k++; const m = v[k]; grid[start + q * step] = f[m] + (q - m) ** 2; }
    };
    for (let x = 0; x < w; x++) line(x, w, h);
    for (let y = 0; y < h; y++) line(y * w, 1, w);
  }
  function soften(a, w, h, r) {
    const b = new Float32Array(a.length);
    for (const [from, to, step, lines, len, jump] of [[a, b, 1, h, w, w], [b, a, w, w, h, 1]]) for (let i = 0; i < lines; i++) {
      let sum = 0; const o = i * jump;
      for (let k = -r; k < len; k++) {
        if (k + r < len) sum += from[o + (k + r) * step];
        if (k - r - 1 >= 0) sum -= from[o + (k - r - 1) * step];
        if (k >= 0) to[o + k * step] = sum / (2 * r + 1);
      }
    }
  }
  function paintName() {
    if (nameWide === wide) return;
    nameWide = wide;
    const title = $('h1'), lines = wide ? [title.textContent] : title.dataset.lines.split('|');
    const c = document.createElement('canvas'), g = c.getContext('2d', {willReadFrequently:true}), size = 236;
    const setup = () => {
      g.font = `800 ${size}px -apple-system,BlinkMacSystemFont,"SF Pro Display","Helvetica Neue","Hiragino Sans","Noto Sans JP",Arial,sans-serif`;
      if ('letterSpacing' in g) g.letterSpacing = -size * .02 + 'px';
    };
    setup();
    const w = c.width = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width)) + size * .16);
    const h = c.height = Math.ceil(size * (.98 * lines.length + .32));
    setup();
    g.textAlign = 'center';
    lines.forEach((l, i) => g.fillText(l, w / 2, size * (.93 + i * .98)));
    const ink = g.getImageData(0, 0, w, h).data, outer = new Float64Array(w * h), inner = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const a = ink[i * 4 + 3] / 255;
      outer[i] = a === 1 ? 0 : a === 0 ? 1e20 : Math.max(0, .5 - a) ** 2;
      inner[i] = a === 0 ? 0 : a === 1 ? 1e20 : Math.max(0, a - .5) ** 2;
    }
    distances(outer, w, h); distances(inner, w, h);
    const edge = new Float32Array(w * h), dome = new Float32Array(w * h), BEVEL = 17;
    for (let i = 0; i < w * h; i++) {
      edge[i] = Math.sqrt(inner[i]) - Math.sqrt(outer[i]);
      const t = 1 - clamp(edge[i] / BEVEL);
      dome[i] = BEVEL * Math.sqrt(1 - t * t);
    }
    soften(dome, w, h, 4); soften(dome, w, h, 3);
    const both = new Float32Array(w * h * 2);
    for (let i = 0; i < w * h; i++) { both[i * 2] = edge[i]; both[i * 2 + 1] = dome[i]; }
    nameRatio = h / w; nameSize = [w, h];
    gl.activeTexture(gl.TEXTURE0 + UNIT.name);
    gl.bindTexture(gl.TEXTURE_2D, nameTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, both);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  /* Screenshots of the chosen app, fetched from the App Store when it is opened. */
  const THUMBS = 'https://is1-ssl.mzstatic.com/image/thumb/';
  let shotList = null, album = [], albumOf = -1, albumOn = 0, page = 0, pageGoal = 0, pageTurn = 0;
  const shotsReady = fetch('assets/next/shots.json').then(q => q.json()).then(list => { shotList = list; }).catch(() => {});
  function openAlbum(i) {
    album.forEach(s => { if (s.tex) gl.deleteTexture(s.tex); });
    album = []; albumOf = i; albumOn = 0; page = pageGoal = 0; pageTurn = performance.now() + 4200;
    if (i < 0) return;
    shotsReady.then(() => {
      if (albumOf !== i || !shotList) return;
      const list = shotList[APPS[i].at], mine = album = list.map(() => ({show:0, ratio:0}));
      list.forEach((path, k) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (album !== mine) return;
          const s = mine[k];
          s.tex = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + UNIT.shot);
          gl.bindTexture(gl.TEXTURE_2D, s.tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
          s.ratio = img.naturalWidth / img.naturalHeight;
          wake();
        };
        img.src = THUMBS + path + '/900x1300bb.jpg';
      });
    });
  }
  let ready = 0, loaded = false;
  const atlas = new Image();
  atlas.onload = () => {
    const c = document.createElement('canvas');
    c.width = c.height = CELL;
    const g = c.getContext('2d', {willReadFrequently:true});
    gl.activeTexture(gl.TEXTURE1);
    for (let i = 0; i < N; i++) {
      const {at} = APPS[i];
      g.drawImage(atlas, at % COLS * CELL, Math.floor(at / COLS) * CELL, CELL, CELL, 0, 0, CELL, CELL);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, CELL, CELL, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    loaded = true;
    wake();
  };
  // Without the icons there is nothing to show in 3D: reload once as the plain page.
  atlas.onerror = () => { try { sessionStorage.flat = 1; location.reload(); } catch {} };
  atlas.src = 'assets/next/icons.webp';

  /* ================= Math ================= */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  function lookAt(eye, at) {
    const z = unit(sub(eye, at)), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
    return {x, y, z, m:new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1])};
  }
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const turnY = a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
  const turnX = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];

  /* Rotation whose columns are the given right, up and front. */
  function basis(X, Y, Z) {
    const t = X[0] + Y[1] + Z[2];
    let q;
    if (t > 0) { const k = Math.sqrt(t + 1) * 2; q = [(Y[2] - Z[1]) / k, (Z[0] - X[2]) / k, (X[1] - Y[0]) / k, k / 4]; }
    else if (X[0] > Y[1] && X[0] > Z[2]) { const k = Math.sqrt(1 + X[0] - Y[1] - Z[2]) * 2; q = [k / 4, (Y[0] + X[1]) / k, (Z[0] + X[2]) / k, (Y[2] - Z[1]) / k]; }
    else if (Y[1] > Z[2]) { const k = Math.sqrt(1 + Y[1] - X[0] - Z[2]) * 2; q = [(Y[0] + X[1]) / k, k / 4, (Z[1] + Y[2]) / k, (Z[0] - X[2]) / k]; }
    else { const k = Math.sqrt(1 + Z[2] - X[0] - Y[1]) * 2; q = [(Z[0] + X[2]) / k, (Z[1] + Y[2]) / k, k / 4, (X[1] - Y[0]) / k]; }
    return q;
  }
  function slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const s = d < 0 ? -1 : 1;
    d = Math.min(1, d * s);
    let u = 1 - t, v = t;
    if (d < .9995) { const w = Math.acos(d), k = Math.sin(w); u = Math.sin(w * (1 - t)) / k; v = Math.sin(w * t) / k; }
    const q = a.map((x, i) => x * u + b[i] * v * s), l = Math.hypot(...q);
    return q.map(x => x / l);
  }
  const facingFrom = (at, eye) => {
    const z = unit(sub(eye, at)), x = unit(cross([0, 1, 0], z));
    return basis(x, cross(z, x), z);
  };

  /* ================= Formation 1: a one-sided ribbon =================
     Three tiles wide with a half twist, so the outer row is a single line that
     goes round twice. Tiles travel along it; the twist itself stays in place. */
  const RADIUS = 7.1, TWISTS = 3, core = Math.round(N / 3), edge = N - core;
  const twist = u => u * TWISTS / 2 + .5;
  let tall = null;   // how phones frame the ribbon
  function onRibbon(i, flow) {
    const inner = i % 3 === 1 && (i - 1) / 3 < core;
    const k = inner ? (i - 1) / 3 : i - Math.min(core, Math.ceil((i - 1) / 3));
    const u = (inner ? k / core : k / edge * 2) * Math.PI * 2 + flow, w = inner ? 0 : 1.13;
    const e = [Math.cos(u), 0, Math.sin(u)], along = [-Math.sin(u), 0, Math.cos(u)];
    const f = twist(u), up = [Math.sin(f) * e[0], Math.cos(f), Math.sin(f) * e[2]];
    const front = cross(along, up);
    // Tiles turn over in place as the twist carries them past level, so icons stay upright.
    const roll = Math.PI * ease(.5 - Math.cos(f) / .7);
    return {P:[e[0] * RADIUS + up[0] * w, up[1] * w, e[2] * RADIUS + up[2] * w], Q:qmul(basis(along, up, front), [0, 0, Math.sin(roll / 2), Math.cos(roll / 2)])};
  }

  /* The multiplayer page: two crossing orbits that turn against each other around the title. */
  const orbits = [{r:6.3, tilt:.21, way:1, n:Math.round(N * .56)}, {r:5, tilt:-.21, way:-1}];
  orbits[1].n = N - orbits[0].n;
  const orbitPoint = ({r, tilt}, a) => [Math.cos(a) * r * Math.cos(tilt), Math.cos(a) * r * Math.sin(tilt), Math.sin(a) * r];
  function onOrbit(i, flow, eye) {
    const o = orbits[i < orbits[0].n ? 0 : 1], k = i < orbits[0].n ? i : i - orbits[0].n;
    const P = orbitPoint(o, k / o.n * Math.PI * 2 + flow * o.way * 1.6), out = unit(P), side = unit(cross([0, 1, 0], out));
    // Tiles lean outward like seats on a carousel, yet always show their icon to the viewer.
    return {P, Q:slerp(facingFrom(P, eye), basis(side, cross(out, side), out), .3)};
  }

  /* Step back until every tile is inside the screen, then centre the formation between
     the header and the button, with the title in the middle. On wide windows the ribbon
     has its own framing. */
  function fitRing() {
    tall = null;
    if (wide && !play) return;
    const TAN0 = .42, a = W / H, elev = play ? wide ? .55 : .85 : .9, turn = play ? -.12 : -.3, heroTop = $('#hero').getBoundingClientRect().top;
    const top = 1 - 2 * ($('header').offsetHeight + 4) / H, low = 1 - 2 * ($('.copy .solid').getBoundingClientRect().top - heroTop - 14) / H;
    const way = [Math.sin(turn) * Math.cos(elev), Math.sin(elev), Math.cos(turn) * Math.cos(elev)], v = lookAt(way, [0, 0, 0]);
    const points = [];
    if (play) for (const o of orbits) for (let k = 0; k < 60; k++) points.push(orbitPoint(o, k / 30 * Math.PI));
    else for (let k = 0; k < 90; k++) {
      const u = k / 90 * Math.PI * 2, f = twist(u);
      for (const w of [-1.13, 1.13]) points.push([Math.cos(u) * (RADIUS + Math.sin(f) * w), Math.cos(f) * w, Math.sin(u) * (RADIUS + Math.sin(f) * w)]);
    }
    const extent = dist => {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const q of points) {
        const d = (dist - dot(q, v.z)) * TAN0, r = .58 / d, x = dot(q, v.x) / d / a, y = dot(q, v.y) / d;
        x0 = Math.min(x0, x - r / a); x1 = Math.max(x1, x + r / a); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
      }
      return {x0, x1, y0, y1};
    };
    let near = 10, far = 90;
    for (let n = 0; n < 16; n++) {
      const m = (near + far) / 2, q = extent(m);
      if (q.x1 - q.x0 <= 2 - 32 / W && q.y1 - q.y0 <= top - low) far = m; else near = m;
    }
    const q = extent(far);
    tall = {dist:far, eye:way.map(k => k * far), mid:[(q.x0 + q.x1) / 2 * a * far * TAN0, (q.y0 + q.y1) / 2 * far * TAN0], half:(q.x1 - q.x0) / 2 * a * far * TAN0 * (play ? wide ? .47 : .5 : .68), lift:wide ? .06 : (RADIUS + 1.6) / far,
      shift:[-(q.x0 + q.x1) / 2, (top + low) / 2 - (q.y0 + q.y1) / 2]};
  }

  /* ================= Formation 2: a tunnel around the camera ================= */
  const STEP = Math.max(.36, 38 / N), LENGTH = N * STEP, TUNNEL = 3.5, EYE = 18;
  function inTunnel(i, travel) {
    const z = EYE + 2.5 - LENGTH + (((travel + i * STEP) % LENGTH) + LENGTH) % LENGTH;
    const a = i * Math.PI * 2 / 8.62 + z * .04;
    const out = [Math.cos(a), Math.sin(a), 0], front = unit([-out[0] * .8, -out[1] * .8, .75]);
    const x = unit(cross([0, 1, .001], front));
    return {P:[out[0] * TUNNEL, out[1] * TUNNEL, z], Q:basis(x, cross(front, x), front)};
  }

  /* ================= Layout and formation 3: slots in the store ================= */
  const HALF = THICK / 2;
  let quality = 1, late = 0, pace = 0, trial = null, settled = false, canCoarsen = false;
  let W, H, wide, unitPx = 88, heroH, storeTop;
  const slots = APPS.map(() => ({x:0, y:0, on:0, tx:0, ty:0, seen:false}));
  layout = () => {
    const box = cards.find(c => !c.hidden)?.querySelector('.slot');
    if (box) unitPx = box.offsetWidth;
    const top = scrollY, on = new Set(visible);
    cards.forEach((c, i) => {
      const s = slots[i];
      s.live = on.has(i);
      if (!s.live) return;
      const r = c.querySelector('.slot').getBoundingClientRect();
      s.tx = r.left + r.width / 2;
      s.ty = r.top + r.height / 2 + top;
      if (!s.seen || !s.on) { s.x = s.tx; s.y = s.ty; s.seen = true; }
    });
    wake();
  };
  function measure() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    // Full retina where it fits, less on huge windows, and less again if frames run late.
    const best = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.6e6 / (W * H)));
    const dpr = Math.max(best * quality, Math.min(1, best));
    canCoarsen = dpr > 1.05;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    buildLens(canvas.width, canvas.height);
    wide = W > 760 && W > H;
    heroH = $('#hero').offsetHeight;
    storeTop = $('#store').offsetTop;
    paintName();
    fitRing();
    layout();
    slots.forEach(s => { s.x = s.tx; s.y = s.ty; });
  }

  /* Each shot has its own lens: the tunnel is wide, the store is long and flat. */
  let TAN = .4;
  const LONG = Math.tan(15.5 * Math.PI / 180);
  function shots() {
    const elev = .4, dist = Math.max(16.2, 25.5 / (W / H));
    return [
      tall ? {eye:tall.eye, at:[0, 0, 0], shift:tall.shift, span:14, tan:.42} : {eye:[-.3 * dist * Math.cos(elev), Math.sin(elev) * dist, .954 * dist * Math.cos(elev)], at:[0, 0, 0], shift:[0, .13], span:10, tan:.42},
      {eye:[0, 0, EYE], at:[0, 0, EYE - 9], shift:[0, 0], span:13, tan:.72},
      {eye:[0, 0, H / unitPx / (2 * LONG)], at:[0, 0, 0], shift:[0, 0], span:Math.max(W, H) / unitPx / 2 + 2, tan:LONG},
    ];
  }

  /* ================= Frame ================= */
  let SUN;
  const heroCopy = $('.copy'), shelf = $('#cards');
  const BLACK = [.0012, .0012, .0018], STORE = lin([245, 245, 247]);
  let raf = 0, last = 0, pos = null, room = null, glow = null, spot = null, cam = null, hoverCard = -1, tipFor = -1;
  let intro = still.matches || scrollY > 60 ? Infinity : 0, introFrom = 0;
  let flow = 0, flowSpeed = 0, travel = 0, dragBand = null, pulse = null;
  const pointer = {x:0, y:0, on:false}, drift = [0, 0], tilt = [0, 0];
  const push = new Float32Array(N), chosen = new Float32Array(N), gone = new Float32Array(N);
  let prevScroll = scrollY, lean = 0, warp = 0, hold = null, gather = 0, gatherV = 0, swirl = 0;

  let lastBall = [0, 0, 0];
  wake = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  function frame(now) {
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    const gap = now - last;
    if (last && gap > 0 && gap < 200 && !settled) {
      pace = pace ? mix(pace, gap, .06) : gap;
      if (trial) {
        // Coarser must also mean faster (a battery saver caps the rate either way); if not, go back.
        if (++trial.frames > 60) {
          if (pace > trial.pace * .9) { quality = trial.quality; settled = true; measure(); }
          trial = null; late = 0;
        }
      } else {
        late = gap > 24 ? late + 1 : Math.max(0, late - .5);
        if (late > 45 && canCoarsen) { trial = {pace, quality, frames:0}; quality *= .8; measure(); }
      }
    }
    last = now;
    let busy = false;
    const follow = (value, goal, rate, eps) => {
      if (still.matches || Math.abs(goal - value) < eps) return goal;
      busy = true;
      return value + (goal - value) * (1 - Math.exp(-dt * rate));
    };
    const calm = still.matches;
    if (loaded) ready = follow(ready, 1, 9, .01);
    if (intro < 3.4) { introFrom ||= now; intro = (now - introFrom) / 1000; busy = true; }

    const y = scrollY, before = pos;
    pos = pos === null ? y : follow(pos, y, 8, .3);
    const q1 = clamp(pos / (heroH * 1.05));
    const q2 = clamp((pos - (storeTop - H * 1.15)) / (H * 1.1));
    lean = follow(lean, clamp((y - prevScroll) / 60, -1, 1), 10, .004);
    prevScroll = y;

    heroCopy.style.opacity = clamp(1 - q1 * 3.4);
    shelf.style.opacity = clamp((q2 - .6) / .35);
    heroCopy.style.visibility = q1 > .3 ? 'hidden' : '';

    /* Camera */
    const zoom = tall ? tall.dist / 21 : 1;   // how much farther back than the original phone view
    const set = shots(), e1 = ease(q1), e2 = ease(q2);
    const join = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, mix(a[k], b[k], t)]));
    SUN = unit(mix(mix([-.5, .85, .7], [-.42, .62, 1.5], e2), wide ? [-.1, .75, 1.9] : [-.1, .25, 2.4], Math.max(...chosen)));
    const view = join(join(set[0], set[1], e1), set[2], e2);
    const speed = pos === null || before === null ? 0 : Math.abs(pos - before) / H / Math.max(dt, .004);   // dt is 0 on the first frame
    warp = follow(warp, calm ? 0 : clamp(speed * .1) * e1 * (1 - ease(q2 * 1.6)), 6, .002);
    TAN = view.tan * (1 + warp * .22);
    drift[0] = follow(drift[0], pointer.on ? pointer.x / W * 2 - 1 : 0, 3, .002);
    drift[1] = follow(drift[1], pointer.on ? 1 - pointer.y / H * 2 : 0, 3, .002);
    const reach = Math.hypot(...sub(view.eye, view.at));
    const base = lookAt(view.eye, view.at), sway = calm ? 0 : reach * mix(.11, .06, e1) * (1 - e2);
    const eye = view.eye.map((v, i) => v + (base.x[i] * drift[0] + base.y[i] * drift[1] * .6) * sway);
    cam = {eye, at:view.at, shift:view.shift, span:view.span, a:W / H, reach, ...lookAt(eye, view.at)};

    /* The ribbon keeps flowing; dragging throws it. The tunnel moves with the scroll. */
    const live = q1 < 1 && picked < 0 && !calm;
    if (live) busy = true;
    if (!dragBand) flowSpeed += ((calm ? 0 : .075) - flowSpeed) * (1 - Math.exp(-dt * 1.1));
    if (live && !dragBand) flow += flowSpeed * dt;
    if (q2 <= 0) {
      travel += (pos - (before ?? pos)) / H * 15;
      if (!calm && q1 > .2 && picked < 0) { travel += dt * .9; busy = true; }
    }
    /* Hold: every tile spirals into a ball at the pointer. Let go: it bursts and springs back. */
    if (hold && !hold.on && !dragged && now - hold.t0 > 260 && picked < 0) { hold.on = dragged = true; }
    if (hold) busy = true;
    const pull = hold?.on ? 1 : 0;
    gatherV += ((pull - gather) * (pull ? 30 : 46) - gatherV * (pull ? 10 : 4.6)) * dt;
    gather = Math.max(-.8, gather + gatherV * dt);
    if (!pull && Math.abs(gather) < .002 && Math.abs(gatherV) < .01) gather = gatherV = 0; else busy = true;
    swirl += dt * (1.2 + Math.max(0, gather) * 4.5);
    const ball = hold ? unproject(hold.x, hold.y, reach * .8) : lastBall;
    lastBall = ball;
    if (pulse && (pulse.t += dt) > 1.6) pulse = null;
    if (pulse) busy = true;

    /* Close-up of the chosen app */
    const lift = picked >= 0 ? dialog.scrollTop : 0;   // on phones the pictures scroll away with the text
    const anchor = wide ? [W * .27, H * .5, Math.min(W * .27, H * .5, 380)] : [W * .5, H * .275 - lift, Math.min(W * .56, H * .3)];
    const depth = Math.min(reach * .9, 14), pxWorld = 2 * TAN * depth / H;
    const near = unproject(anchor[0], anchor[1], depth);
    tilt[0] = follow(tilt[0], picked >= 0 && pointer.on ? clamp((pointer.x - anchor[0]) / W, -1, 1) * .7 : 0, 6, .002);
    tilt[1] = follow(tilt[1], picked >= 0 && pointer.on ? clamp((pointer.y - anchor[1]) / H, -1, 1) * .6 : 0, 6, .002);
    if (picked >= 0 && !dragging) {
      if (Math.abs(spinSpeed) > .4) { spin += spinSpeed * dt; spinSpeed *= Math.exp(-dt * 2.2); rest = Math.round(spin / (Math.PI * 2)) * Math.PI * 2; busy = true; }
      else spin = follow(spin, rest, 4.2, .002);
    }
    const front = basis(cam.x, cam.y, cam.z);
    if (picked !== albumOf) openAlbum(picked);
    const pages = album.filter(s => s.ratio);
    albumOn = follow(albumOn, picked >= 0 && pages.length && Math.abs(spin - rest) < 2.2 ? 1 : 0, 3.6, .002);
    if (pages.length > 1 && !calm && albumOn > .5) {
      busy = true;
      if (!dragging && now > pageTurn) { pageGoal++; pageTurn = now + 3800; }
    }
    if (!dragging) page = follow(page, pageGoal, 5, .001);
    // Tall screenshots turn left and right; wide ones roll up and down, clear of the text.
    const slabs = [], roll = pages[0]?.ratio > 1, lead = anchorSlab(anchor, pages[((Math.round(page) % pages.length) + pages.length) % pages.length]);
    if (albumOn > 0) pages.forEach((s, k) => {
      const n = pages.length;
      let o = k - page;
      o -= Math.round(o / n) * n;
      const far = Math.abs(o);
      if (far > 2.6) return;
      s.show = follow(s.show, 1, 5, .01);
      const box = anchorSlab(anchor, s), side = Math.sign(o) * Math.min(1, far), depthBack = Math.min(far, 1) * 1.1 + Math.max(0, far - 1) * .9;
      const x = roll ? 0 : side * Math.min(box.w * .5 + lead.w * .2, W * (wide ? .16 : .3)) + Math.sign(o) * Math.max(0, far - 1) * box.w * .16;
      const rise = roll ? -side * (box.h * .5 + lead.h * .32) - Math.sign(o) * Math.max(0, far - 1) * box.h * .2 : 0;
      const fade = clamp((roll && !wide ? 1.5 : n > 4 ? 2.5 : n / 2 + .05) - far, 0, .5) * 2, open = ease(albumOn * 1.25 - .12 * far);
      const c = [0, 1, 2].map(j => near[j] + cam.x[j] * x * open * pxWorld + cam.y[j] * (rise * open * pxWorld - (1 - open) * .6) - cam.z[j] * (depthBack + .5) * box.h * pxWorld * .28);
      if (fade * open > .01) slabs.push({s, at:c, half:[box.w * pxWorld / 2, box.h * pxWorld / 2, Math.min(box.w, box.h) * pxWorld * .022], scale:fade * open,
        turn:qmul(front, qmul(turnY((roll ? 0 : -side * .85 * open) + tilt[0] * .45), turnX((roll ? -side * .8 * open : 0) + tilt[1] * .4)))});
    });

    for (let i = 0; i < N; i++) {
      const r = random(i), r2 = random(i + 500), s = slots[i];
      const a1 = ease(q1 * 1.5 - .5 * r2), a2 = ease(q2 * 1.4 - .4 * r);
      let P, Q, scale = 1;

      if (a1 < 1) {
        const lag = clamp((intro - r * .5) / 1.6), k = 1 - (1 - lag) ** 4;
        ({P, Q} = play ? onOrbit(i, flow - (1 - k) * 2.4, set[0].eye) : onRibbon(i, flow - (1 - k) * 2.4));
        if (k < 1) {
          P = P.map((v, j) => v * (1 + (1 - k) * (1.2 + r2)) + (j === 1 ? (1 - k) * (r - .5) * 14 : 0));
          Q = qmul(Q, turnY((1 - k) * 5 * (r - .5)));
          scale = clamp(lag * 5);
        }
      }
      if (a1 > 0) {
        const t = inTunnel(i, travel), bulge = Math.sin(a1 * Math.PI);
        P = a1 < 1 ? mix(P, t.P, a1).map((v, j) => v + bulge * [(r - .5) * 5, (r2 - .5) * 4, 0][j]) : t.P;
        Q = a1 < 1 ? slerp(Q, t.Q, a1) : t.Q;
      }
      if (gather && a2 <= 0) {
        const y1 = 1 - 2 * (i + .5) / N, ring = Math.sqrt(1 - y1 * y1), a = i * 2.39996 + swirl * (.7 + .6 * Math.abs(y1));
        const out = [Math.cos(a) * ring, y1, Math.sin(a) * ring], size = (2.35 + Math.sin(swirl * 2.2) * .08) * zoom * Math.min(1, Math.sqrt(N / 100));   // fewer tiles, smaller ball
        const share = gather * (.86 + .28 * r);
        P = mix(P, ball.map((v, j) => v + out[j] * size), share);
        const x = unit(cross([0, 1, .01], out));
        Q = share > 0 ? slerp(Q, basis(x, cross(out, x), out), Math.min(1, share)) : qmul(Q, turnY(share * (r - .5) * 9));
        scale *= 1 - (1 - .58 * zoom) * clamp(share);
      }
      s.on = follow(s.on, s.live ? 1 : 0, 9, .004);
      if (a2 > 0) {
        const speed = 6.5 + r * 3;
        s.x = follow(s.x, s.tx, speed, .3);
        s.y = follow(s.y, s.ty, speed, .3);
        const gap = clamp(Math.hypot(s.tx - s.x, s.ty - s.y) / 500);
        const cy = clamp(s.y - y, -240, H + 240);
        const slot = [(s.x - W / 2) / unitPx, (H / 2 - cy) / unitPx, -HALF + gap * (2 + r * 3)];
        P = mix(P, slot, a2);
        Q = slerp(Q, qmul(turnY(gap * (r - .5) * 5), turnX(lean * .55)), a2);
        scale *= mix(1, s.on, a2);
      }

      // Near the pointer a tile rises and turns to look at you; a press sends a ripple.
      let goal = 0;
      if (a2 < .5 && picked < 0 && !pull && (pointer.on || pulse)) {
        const [px, py, away] = project(P);
        if (away > 1) {
          if (pointer.on && !pointer.overLink) goal = Math.exp(-((px - pointer.x) ** 2 + (py - pointer.y) ** 2) / (H * .13) ** 2);
          if (pulse) goal = Math.max(goal, Math.exp(-(((Math.hypot(px - pulse.x, py - pulse.y) - pulse.t * H * 1.1) / (H * .09)) ** 2)) * (1 - pulse.t / 1.6));
        }
      }
      if (hoverCard === i && picked < 0 && a2 > .5) goal = .6;
      push[i] = follow(push[i], goal, goal > push[i] ? 12 : 4, .003);
      if (push[i] > 0) {
        if (a2 > .5) { P = [P[0], P[1], P[2] + push[i]]; Q = qmul(turnY(push[i] * .8), Q); }
        else {
          const toEye = unit(sub(eye, P));
          P = P.map((v, j) => v + toEye[j] * push[i] * 1.3);
          Q = slerp(Q, facingFrom(P, eye), Math.min(1, push[i] * 1.15));
          scale *= 1 + push[i] * .22;
        }
      }

      // Selection: one tile comes to the front, the rest clear the stage.
      const c = chosen[i] = follow(chosen[i], picked === i ? 1 : 0, picked === i ? 6 : 9, .001);
      const g = gone[i] = follow(gone[i], picked >= 0 && picked !== i ? 1 : 0, 7 + r * 5, .004);
      if (c > 0) {
        // The icon steps to the corner of its own screenshots once they are ready.
        const aside = ease(albumOn), small = Math.min(lead.h * (roll ? wide ? .5 : .4 : .27), lead.w * .62);
        // On phones it stays inside the screen, and hangs below a wide picture instead of covering its title.
        const inset = wide ? 0 : small * (roll ? .35 : .1), drop = roll && !wide ? -small * .12 : small * .32;
        const spotP = near.map((v, j) => v + aside * pxWorld * (cam.x[j] * (inset - lead.w * .5) + cam.y[j] * (drop - lead.h * .5) + cam.z[j] * lead.h * .16));
        P = mix(P, spotP, c);
        scale = mix(scale, mix(anchor[2], small, aside) * pxWorld, c);
        const show = picked === i ? qmul(front, qmul(turnY(tilt[0] + spin), turnX(tilt[1]))) : front;
        Q = slerp(Q, show, c);
      }
      if (g > 0) scale *= 1 - ease(g);
      inst.set(P, i * 12);
      inst[i * 12 + 3] = Math.max(scale, 0);
      inst.set(Q, i * 12 + 4);
      inst.set(tints[i], i * 12 + 8);
      inst[i * 12 + 11] = i;
    }

    /* Light: a black studio, a glow at the end of the tunnel, then daylight. */
    const inside = ease((pos - heroH) / (storeTop - H * .5 - heroH));
    const dawn = ease(q2 * 1.7);
    const chosenNow = picked >= 0;
    const goalRoom = chosenNow ? lights[picked].map(v => v * .05 + .002) : mix(BLACK, STORE, dawn);
    const goalGlow = chosenNow ? lights[picked].map(v => v * .95) : mix(mix([.012, .013, .017], [1, 1, 1], inside ** 2 * e1), [0, 0, 0], dawn);
    const goalSpot = chosenNow ? [anchor[0] / W, 1 - anchor[1] / H, wide ? 5 : 13, 0] : [.5, .5 + view.shift[1] * .5, mix(mix(3.4, 26, e1), 1.2, ease(inside)), 0];
    const rate = chosenNow ? 6 : 14, chase = (from, to) => from ? from.map((v, k) => follow(v, to[k], rate, .0006)) : to;
    room = chase(room, goalRoom); glow = chase(glow, goalGlow); spot = chase(spot, goalSpot);

    const named = clamp((intro - .2) / .9) * clamp(1 - q1 * 3.2) * (1 - Math.max(...gone));
    draw({night:Math.max(1 - e2, ...chosen), wall:mix(-14, -THICK - .22, ease(q2 * 1.15)), wallOn:ease(q2 * 2 - .7),
      fog:mix(mix(.026 / zoom, .047, e1), 0, ease(q2 * 1.6)) * (1 - Math.max(...chosen)), named, base, slabs, tint:tints[Math.max(0, picked)],
      focus:[mix((Math.hypot(...set[0].eye) - (wide ? 1.2 : 0)) * .84, 7, e1),   // just in front of the name, whatever the window
         mix(.62, 0, ease(q2 * 2)) * (1 - Math.max(...chosen)) + Math.max(0, gather) * .3, .12],
      warp:warp * .34 + Math.max(0, gatherV) * .004 * (pull ? 1 : 0) + (pull ? 0 : Math.min(.12, Math.max(0, -gatherV) * .02)),
      bloom:mix(.5 + Math.max(0, gather) * .5, 0, dawn) * (chosenNow ? .3 : 1),
      dusk:.5 * (1 - inside) * (1 - dawn) * (1 - Math.max(...chosen))});
    updateTip(q2);
    raf = busy ? requestAnimationFrame(frame) : 0;
  }

  /* Size on screen, in pixels, of a screenshot shown beside the text. */
  function anchorSlab(anchor, s) {
    const ratio = s?.ratio || .46, maxH = wide ? Math.min(H * .74, W * .5) : H * (ratio > 1 ? .19 : .385), maxW = wide ? W * .4 : W * .84;
    const h = Math.min(maxH, maxW / ratio);
    return {w:h * ratio, h};
  }
  function rayAt(x, y) {
    const sx = (x / W * 2 - 1 - cam.shift[0]) * TAN * cam.a, sy = (1 - y / H * 2 - cam.shift[1]) * TAN;
    return [0, 1, 2].map(i => cam.x[i] * sx + cam.y[i] * sy - cam.z[i]);
  }
  const unproject = (x, y, depth) => { const r = rayAt(x, y); return cam.eye.map((v, i) => v + r[i] * depth); };
  function project(w) {
    const d = sub(w, cam.eye), z = -dot(d, cam.z);
    return [(dot(d, cam.x) / (z * TAN * cam.a) + cam.shift[0] + 1) * W / 2, (1 - dot(d, cam.y) / (z * TAN) - cam.shift[1]) * H / 2, z];
  }

  function draw({night, wall, wallOn, fog, named, base, slabs, tint, focus, warp, bloom, dusk}) {
    const n = .4, f = 400;
    const proj = new Float32Array([1 / (TAN * cam.a), 0, 0, 0, 0, 1 / TAN, 0, 0, -cam.shift[0], -cam.shift[1], (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
    const view = mul(proj, cam.m);
    const s = 1 / cam.span, R = cam.span + 16;
    const light = mul(new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, -1 / R, 0, 0, 0, -1, 1]), lookAt(cam.at.map((v, i) => v + SUN[i] * R), cam.at).m);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst);
    gl.enable(gl.DEPTH_TEST);
    // Unbind the shadow texture while it is the render target.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, SM, SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depthProg.p);
    gl.uniformMatrix4fv(depthProg.u.uLight, false, light);
    gl.bindVertexArray(tileVao);
    gl.drawElementsInstanced(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0, N);
    const drawSlabs = u => {
      gl.bindVertexArray(slabVao);
      for (const {s, at, half, scale, turn} of slabs) {
        gl.uniform3fv(u.uAt, at); gl.uniform3fv(u.uHalf, half); gl.uniform4fv(u.uTurn, turn); gl.uniform1f(u.uScale, scale);
        if (u.uShot) {
          gl.activeTexture(gl.TEXTURE0 + UNIT.shot);
          gl.bindTexture(gl.TEXTURE_2D, s.tex);
          gl.uniform1i(u.uShot, UNIT.shot);
          gl.uniform1f(u.uShow, s.show);
        }
        gl.drawElements(gl.TRIANGLES, slabMesh.idx.length, gl.UNSIGNED_SHORT, 0);
      }
    };
    if (slabs.length) {
      gl.useProgram(slabDepth.p);
      gl.uniformMatrix4fv(slabDepth.u.uLight, false, light);
      drawSlabs(slabDepth.u);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, lens.fbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const use = ({p, u}) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uView, false, view);
      gl.uniformMatrix4fv(u.uLight, false, light);
      gl.uniform1i(u.uShadow, 0);
      gl.uniform1f(u.uTexel, 1 / SM);
      gl.uniform1f(u.uSoft, 2 * R * .13 * SM / (2 * cam.span));
      gl.uniform1f(u.uBias, .035 / (2 * R));
      gl.uniform3fv(u.uRoom, room);
      gl.uniform3fv(u.uGlow, glow);
      gl.uniform4fv(u.uSpot, spot);
      gl.uniform2f(u.uSize, canvas.width, canvas.height);
      return u;
    };
    gl.bindVertexArray(quadVao);
    gl.depthMask(false);
    use(backProg);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);

    let u = use(tileProg);
    gl.uniform1i(u.uIcons, 1);
    gl.uniform1f(u.uReady, ready);
    gl.uniform1f(u.uNight, night);
    gl.uniform1f(u.uFog, fog);
    gl.uniform3fv(u.uSun, SUN);
    gl.uniform3fv(u.uEye, cam.eye);
    gl.bindVertexArray(tileVao);
    gl.drawElementsInstanced(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0, N);

    gl.bindVertexArray(quadVao);
    if (wallOn > 0) {
      u = use(wallProg);
      gl.uniform1f(u.uWall, wall);
      gl.uniform1f(u.uStrength, wallOn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (slabs.length) {
      u = use(slabProg);
      gl.uniform3fv(u.uTint, tint);
      gl.uniform3fv(u.uEye, cam.eye);
      gl.uniform3fv(u.uSun, SUN);
      drawSlabs(u);
    }

    const resolve = () => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, lens.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, lens.scene.fbo);
      gl.blitFramebuffer(0, 0, lens.w, lens.h, 0, 0, lens.w, lens.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    };
    const feed = (u, name, unit, tex) => {
      if (!u[name]) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u[name], unit);
    };
    resolve();
    if (named > 0) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.scene);
      gl.bindTexture(gl.TEXTURE_2D, lens.scene.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindFramebuffer(gl.FRAMEBUFFER, lens.fbo);
      u = use(nameProg);
      // On phones the pane floats just in front of the ring, so no tile covers a letter.
      const lift = tall ? tall.lift : 0, half = tall ? tall.half * (1 - lift) : 7.9;
      feed(u, 'uScene', UNIT.scene, lens.scene.tex);
      gl.uniform1i(u.uName, UNIT.name);
      gl.uniform1f(u.uAlpha, named);
      gl.uniform2f(u.uTexelN, 1 / nameSize[0], 1 / nameSize[1]);
      gl.uniform3fv(u.uBX, base.x); gl.uniform3fv(u.uBY, base.y); gl.uniform3fv(u.uBZ, base.z);
      gl.uniform4f(u.uTouch, pointer.x / W, 1 - pointer.y / H, pointer.on ? 1 : 0, 0);
      gl.uniform3fv(u.uO, base.y.map((v, j) => tall ? (base.x[j] * tall.mid[0] + v * tall.mid[1]) * (1 - lift) + base.z[j] * lift * tall.dist : v * 1.75 - base.z[j] * (wide ? 1.2 : 0)));
      gl.uniform3fv(u.uU, base.x.map(v => v * half));
      gl.uniform3fv(u.uV, base.y.map(v => v * half * nameRatio));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      resolve();
    }

    /* Through the lens: focus, glow, speed, then to the screen. */
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(quadVao);
    const pass = ({p, u}, to, set) => {
      gl.useProgram(p);
      set(u);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fbo : null);
      gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    gl.activeTexture(gl.TEXTURE0 + UNIT.scene);
    gl.bindTexture(gl.TEXTURE_2D, lens.scene.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const blurred = focus[1] > .01, glowing = bloom > .01;
    if (blurred || glowing) pass(halfProg, lens.half, u => {
      feed(u, 'uScene', UNIT.scene, lens.scene.tex);
      feed(u, 'uDepth', UNIT.depth, lens.scene.depth);
      gl.uniform3fv(u.uFocus, focus);
      gl.uniform2f(u.uSize, lens.w, lens.h);
    });
    if (blurred) pass(blurProg, lens.soft, u => {
      feed(u, 'uHalf', UNIT.work, lens.half.tex);
      gl.uniform2f(u.uStep, .026 * lens.h / lens.w, .026);
    });
    if (glowing) {
      [lens.half, ...lens.bloom].reduce((from, to, k) => {
        pass(downProg, to, u => {
          feed(u, 'uFrom', UNIT.work, from.tex);
          gl.uniform2f(u.uTexelF, 1 / from.w, 1 / from.h);
          gl.uniform1f(u.uCut, k === 1 ? .85 : 0);
        });
        return to;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let k = lens.bloom.length - 1; k > 0; k--) pass(upProg, lens.bloom[k - 1], u => {
        feed(u, 'uFrom', UNIT.work, lens.bloom[k].tex);
        gl.uniform2f(u.uTexelF, .5 / lens.bloom[k].w, .5 / lens.bloom[k].h);
      });
      gl.disable(gl.BLEND);
    }
    pass(finalProg, null, u => {
      feed(u, 'uScene', UNIT.scene, lens.scene.tex);
      feed(u, 'uSoft2', UNIT.soft, lens.soft.tex);
      feed(u, 'uBloomT', UNIT.bloom, lens.bloom[0].tex);
      gl.uniform4f(u.uLens, warp, blurred ? 1 : 0, glowing ? bloom * .2 : 0, dusk);
      gl.uniform2f(u.uHub, cam.shift[0] * .5 + .5, cam.shift[1] * .5 + .5);
    });
    gl.activeTexture(gl.TEXTURE0 + UNIT.scene);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.enable(gl.DEPTH_TEST);
  }

  /* ================= Pointer ================= */
  function pick(x, y) {
    if (!cam) return -1;
    let found = -1, near = Infinity;
    for (let i = 0; i < N; i++) {
      const o = i * 12, [px, py] = project([inst[o], inst[o + 1], inst[o + 2]]);
      const d = Math.hypot(...sub([inst[o], inst[o + 1], inst[o + 2]], cam.eye));
      const half = inst[o + 3] * .5 * H / (2 * TAN * d);
      if (dot(sub([inst[o], inst[o + 1], inst[o + 2]], cam.eye), cam.z) > -1) continue;
      if (Math.abs(px - x) < half && Math.abs(py - y) < half && d < near) { near = d; found = i; }
    }
    return found;
  }
  const tip = $('#tip');
  function updateTip(q2) {
    const i = pointer.on && picked < 0 && q2 < .05 && !pointer.overLink && !dragBand ? pick(pointer.x, pointer.y) : -1;
    if (i !== tipFor) {
      tipFor = i;
      tip.hidden = i < 0;
      document.body.style.cursor = i < 0 ? '' : 'pointer';
      if (i >= 0) tip.textContent = APPS[i].name;
    }
    if (i >= 0) {
      const w = tip.offsetWidth;
      tip.style.transform = `translate(${clamp(pointer.x - w / 2, 8, W - w - 8)}px,${Math.max(8, pointer.y - 56)}px)`;
    }
  }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true;
    pointer.overLink = !!e.target.closest?.('a,button,input,select');
    const li = e.target.closest?.('#cards li');
    hoverCard = li ? Number(li.dataset.i) : -1;
    wake();
  });
  document.documentElement.addEventListener('pointerleave', () => { pointer.on = false; hoverCard = -1; wake(); });
  document.addEventListener('click', e => {
    if (dialog.contains(e.target)) return;
    const open = e.target.closest('.open');
    if (open) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      show(Number(open.parentNode.dataset.i));
      return;
    }
    if (e.target.closest('a,button,input,select,label') || pos > storeTop - H || dragged) return;
    const i = pick(e.clientX, e.clientY);
    if (i >= 0) show(i);
  });

  /* Drag the ribbon to throw it, press anywhere to send a ripple through it. */
  let dragged = false;
  canvas.addEventListener('pointerdown', e => {
    dragged = false;
    if (pos > storeTop - H * 1.1 || still.matches || e.button) return;
    hold = {x:e.clientX, y:e.clientY, t0:performance.now(), on:false};
    pulse = {x:e.clientX, y:e.clientY, t:0};
    if (pos < heroH * .6) { dragBand = {x:e.clientX, from:e.clientX, t:e.timeStamp}; canvas.setPointerCapture(e.pointerId); }
    wake();
  });
  canvas.addEventListener('pointermove', e => {
    if (hold) { hold.x = e.clientX; hold.y = e.clientY; }
    if (hold?.on && dragBand) { dragBand.x = e.clientX; dragBand.t = e.timeStamp; wake(); return; }
    if (!dragBand) return;
    const d = -(e.clientX - dragBand.x) / W * 2.6, t = Math.max(1, e.timeStamp - dragBand.t) / 1000;
    if (Math.abs(e.clientX - dragBand.from) > 6) dragged = true;
    flow += d;
    flowSpeed = mix(flowSpeed, clamp(d / t, -7, 7), .5);
    dragBand.x = e.clientX; dragBand.t = e.timeStamp;
    wake();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => {
    if (hold?.on) { gatherV = -7.5; pulse = {x:hold.x, y:hold.y, t:0}; }
    dragBand = hold = null;
    wake();
  });
  canvas.addEventListener('touchmove', e => { if (hold?.on) e.preventDefault(); }, {passive:false});
  canvas.addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse') e.preventDefault(); });

  /* Drag the chosen app to spin it. */
  let dragging = false, dragX = 0, dragY = 0, dragT = 0, flick = 0;
  dialog.addEventListener('pointerdown', e => {
    if (e.target.closest('a,button,.info') || still.matches) return;
    dragging = true; dragX = e.clientX; dragY = e.clientY; dragT = e.timeStamp; spinSpeed = flick = 0;
    dialog.setPointerCapture(e.pointerId);
  });
  dialog.addEventListener('pointermove', e => {
    if (!dragging) return;
    if (albumOn > .5) {
      // With screenshots out, dragging leafs through them.
      const step = -((e.clientX - dragX) + (album[0]?.ratio > 1 ? e.clientY - dragY : 0)) / (wide ? 260 : 190);
      dragY = e.clientY;
      page += step; flick = mix(flick, step / Math.max(.004, (e.timeStamp - dragT) / 1000), .4);
      dragX = e.clientX; dragT = e.timeStamp;
      wake();
      return;
    }
    const d = (e.clientX - dragX) * .011, t = Math.max(1, e.timeStamp - dragT) / 1000;
    spin += d;
    spinSpeed = mix(spinSpeed, clamp(d / t, -24, 24), .5);
    dragX = e.clientX; dragT = e.timeStamp;
    wake();
  });
  for (const type of ['pointerup', 'pointercancel']) dialog.addEventListener(type, () => {
    if (!dragging) return;
    dragging = false;
    if (albumOn > .5) { pageGoal = Math.round(page + clamp(flick * .14, -.9, .9)); pageTurn = performance.now() + 9000; }
    rest = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
    wake();
  });

  /* In-page links travel through the scene instead of jumping past it. */
  let glide = 0;
  document.querySelectorAll('a[href="#store"]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const to = $('#store').offsetTop, from = scrollY, t0 = performance.now();
    if (still.matches) { scrollTo({top:to, behavior:'instant'}); return; }
    cancelAnimationFrame(glide);
    const tick = now => {
      const t = clamp((now - t0) / 3600);
      scrollTo({top:mix(from, to, t * t * (3 - 2 * t)), behavior:'instant'});
      if (t < 1) glide = requestAnimationFrame(tick);
    };
    glide = requestAnimationFrame(tick);
  }));
  for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, () => cancelAnimationFrame(glide), {passive:true});

  addEventListener('scroll', () => wake(), {passive:true});
  addEventListener('resize', measure);
  still.addEventListener('change', () => wake());
  canvas.addEventListener('webglcontextlost', () => location.reload());
  measure();
})();
