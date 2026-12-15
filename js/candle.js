/* candle.js: the candled egg in the chamber, drawn by one fragment shader.
   A candler's light shines through the shell from behind. The ticker inside
   (the round leader, or the pitch being typed) shows as a dark shape that
   sharpens as the round runs; cracks of light spread over the last part of
   the round, and the shell flashes at the hatch. The pointer moves the light. */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform vec2 uCenter; uniform float uScale;
uniform float uTime, uCrack, uHatch, uHasTex, uFocus, uVein;
uniform vec2 uLight;
uniform sampler2D uTex;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
vec3 ramp(float x){
  x = clamp(x, 0., 1.);
  vec3 c0 = vec3(.09, .02, .006), c1 = vec3(.40, .075, .014), c2 = vec3(.85, .29, .05), c3 = vec3(1., .61, .19), c4 = vec3(1., .93, .74);
  if (x < .25) return mix(c0, c1, x / .25);
  if (x < .5) return mix(c1, c2, (x - .25) / .25);
  if (x < .75) return mix(c2, c3, (x - .5) / .25);
  return mix(c3, c4, (x - .75) / .25);
}
vec2 voro(vec2 p){
  vec2 n = floor(p), f = fract(p); float d1 = 8., d2 = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(hash(n + g), hash(n + g + 19.7));
    vec2 r = g + o - f; float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; } else if (d < d2){ d2 = d; }
  }
  return vec2(sqrt(d1), sqrt(d2) - sqrt(d1));
}
void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 q = (frag - uCenter) / uScale;
  float A = .74, K = .12;
  float wy = A * (1. - K * clamp(q.y, -1., 1.));
  vec2 e = vec2(q.x / wy, q.y);
  float r = length(e);
  float aa = 1.6 / uScale;
  float inside = 1. - smoothstep(1. - aa * 1.4, 1. + aa * .3, r);
  float z = sqrt(max(0., 1. - r * r));
  vec3 n = normalize(vec3(e.x, e.y * .9, z + .0001));

  float lightD = length(q - uLight);
  vec3 bg = vec3(.050, .038, .030);
  float halo = exp(-max(r - 1., 0.) * 2.4);
  vec3 col = bg + vec3(.95, .38, .08) * halo * .17 * (.5 + .5 * exp(-lightD * .8)) * (1. - inside);
  float fy = q.y + 1.03;
  float pool = exp(-pow(q.x / 1.3, 2.) - pow(fy / .09, 2.));
  col += vec3(1., .5, .16) * pool * .26 * (1. - inside);

  float mott = fbm(q * 2.6 + vec2(0., uTime * .015));
  float I = exp(-lightD * 1.12);
  I *= mix(.45, 1.08, z);
  I *= .78 + .36 * mott;
  I = I * .9 + .05;

  vec2 E = vec2(0., .02);
  float ed = length(q - E);
  vec2 w = q * 3.1 + vec2(fbm(q * 2. + 3.1), fbm(q * 2. - 7.4)) * 1.3;
  float vn = 1. - abs(fbm(w) * 2. - 1.);
  float vein = pow(vn, 14.) * smoothstep(.95, .15, ed) * uVein;

  float sh = 0.;
  if (uHasTex > .5){
    vec2 tuv = (q - E + vec2(mott - .5, mott - .5) * .02) / vec2(.6, .3) * .5 + .5;
    float br = mix(.05, .016, uFocus);
    float acc = texture2D(uTex, tuv).a * 2.;
    for (int k = 0; k < 8; k++){
      float a = float(k) * .785398;
      acc += texture2D(uTex, tuv + vec2(cos(a), sin(a) * 2.) * br * .5).a;
      acc += texture2D(uTex, tuv + vec2(cos(a + .39), sin(a + .39) * 2.) * br).a * .6;
    }
    sh = acc / 14.8;
    sh *= step(0., tuv.x) * step(tuv.x, 1.) * step(0., tuv.y) * step(tuv.y, 1.);
  }
  vec3 eggc = ramp(I);
  eggc = mix(eggc, eggc * vec3(.5, .16, .07), vein * .75);
  eggc *= 1. - sh * mix(.5, .74, uFocus) * (.75 + .25 * z);
  float pore = smoothstep(.9, .98, noise(q * uScale * .2));
  eggc *= 1. - pore * .06;
  float spec = pow(max(dot(n, normalize(vec3(-.45, .55, .7))), 0.), 26.);
  eggc += vec3(1., .9, .75) * spec * .09;
  eggc *= .7 + .3 * smoothstep(0., .35, z);

  if (uCrack > 0.){
    vec2 cp = q * 4.2 + vec2(fbm(q * 5.), fbm(q * 5. + 4.)) * .55;
    vec2 v = voro(cp);
    float region = smoothstep(uCrack * 1.6, uCrack * 1.6 - .35, length(q - vec2(.2, .6)));
    float keep = step(.4, noise(cp * .9 + 2.));
    float line = 1. - smoothstep(0., .034, v.y);
    eggc += vec3(1., .87, .62) * line * region * keep * 1.5 + vec3(1., .6, .2) * (1. - smoothstep(0., .22, v.y)) * region * keep * .22;
  }

  eggc = mix(eggc, vec3(1., .95, .83), uHatch * .85);
  col = mix(col, eggc, inside);
  col += vec3(1., .7, .35) * uHatch * .35 * halo * (1. - inside);

  vec2 uv = frag / uRes;
  col *= 1. - .38 * pow(length(uv - vec2(.5, .56)) * 1.15, 2.2);
  col += (hash(frag + fract(uTime) * 91.) - .5) * .03;
  gl_FragColor = vec4(col, 1.);
}`;

export function candle(canvas, slot, opts = {}) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  try {
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    console.warn("candle: shader failed", e);
    return null;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ["uRes", "uCenter", "uScale", "uTime", "uCrack", "uHatch", "uHasTex", "uFocus", "uVein", "uLight", "uTex"].forEach((k) => (U[k] = gl.getUniformLocation(prog, k)));

  // ticker texture (2:1)
  const tc = document.createElement("canvas"); tc.width = 1024; tc.height = 512;
  const tx = tc.getContext("2d");
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let hasTex = 0, text = "";
  function setText(t) {
    t = String(t || "").toUpperCase();
    if (t === text) return;
    text = t;
    tx.clearRect(0, 0, 1024, 512);
    hasTex = t ? 1 : 0;
    if (t) {
      let size = 300;
      tx.font = `700 ${size}px "Instrument Sans", sans-serif`;
      const w = tx.measureText(t).width;
      size = Math.min(300, Math.floor((size * 800) / Math.max(1, w)));
      tx.font = `700 ${size}px "Instrument Sans", sans-serif`;
      tx.fillStyle = "#fff"; tx.textAlign = "center"; tx.textBaseline = "middle";
      tx.fillText(t, 512, 262);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
    draw();
  }
  setText("");

  // geometry from the slot element
  let dpr = 1, geo = { cx: 0, cy: 0, h: 100, W: 1, H: 1 };
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || 1.75);
    const cr = canvas.getBoundingClientRect(), sr = slot.getBoundingClientRect();
    const W = Math.max(1, Math.round(cr.width * dpr)), H = Math.max(1, Math.round(cr.height * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const h = Math.min(sr.height * 0.45, sr.width * 0.48);
    geo = { cx: sr.left - cr.left + sr.width / 2, cy: sr.top - cr.top + sr.height / 2 + sr.height * 0.02, h, W: cr.width, H: cr.height };
    gl.viewport(0, 0, W, H);
    opts.onGeometry?.(geo);
    draw();
  }

  // light: idle drift, or follows the pointer
  const light = { x: 0, y: -0.45 }, target = { x: 0, y: -0.45 };
  let pointerAt = 0;
  canvas.parentElement.addEventListener("pointermove", (e) => {
    const cr = canvas.getBoundingClientRect();
    const x = (e.clientX - cr.left - geo.cx) / geo.h, y = -(e.clientY - cr.top - geo.cy) / geo.h;
    const len = Math.hypot(x, y), k = len > 1.25 ? 1.25 / len : 1;
    target.x = x * k; target.y = y * k; pointerAt = performance.now();
  });

  let crack = 0, focus = 0, vein = 0.35, hatchT = -1, t0 = performance.now(), visible = true, raf = 0;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function draw(now = performance.now()) {
    const t = (now - t0) / 1000;
    if (now - pointerAt > 2600) {
      target.x = Math.sin(t * 0.35) * 0.22;
      target.y = -0.42 + Math.cos(t * 0.27) * 0.12;
    }
    light.x += (target.x - light.x) * 0.06; light.y += (target.y - light.y) * 0.06;
    let hatch = 0;
    if (hatchT >= 0) {
      const k = (now - hatchT) / 2600;
      hatch = k < 0.12 ? k / 0.12 : Math.max(0, 1 - (k - 0.12) / 0.88);
      if (k > 1) hatchT = -1;
    }
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform2f(U.uCenter, geo.cx * dpr, (geo.H - geo.cy) * dpr);
    gl.uniform1f(U.uScale, geo.h * dpr);
    gl.uniform1f(U.uTime, reduce ? 0 : t);
    gl.uniform1f(U.uCrack, crack);
    gl.uniform1f(U.uHatch, hatch);
    gl.uniform1f(U.uHasTex, hasTex);
    gl.uniform1f(U.uFocus, focus);
    gl.uniform1f(U.uVein, vein);
    gl.uniform2f(U.uLight, light.x, light.y);
    gl.uniform1i(U.uTex, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    draw(now);
    if (!reduce || hatchT >= 0) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); }).observe(canvas);
  document.addEventListener("visibilitychange", kick);
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize(); kick();

  return {
    setText,
    /** p: 0..1 through the round (0 = before any round). */
    setProgress(p, { live = false } = {}) {
      focus = live ? Math.min(1, p * 1.1) : 0.82;
      crack = live ? Math.max(0, (p - 0.55) / 0.45) : 0;
      vein = live ? 0.3 + p * 0.7 : 0.45;
      if (reduce) draw();
    },
    hatch() { hatchT = performance.now(); kick(); },
    geometry: () => geo,
  };
}
