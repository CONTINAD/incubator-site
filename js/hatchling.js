/* ============================================================
   hatchling.js: the code-made logo every winning pitch gets.
   Shared by the site (live preview in the pitch composer) and the
   engine (src/logo.js renders this exact SVG to the 1000x1000 PNG
   it uploads to pump.fun). Pure string building: no DOM, no Node.
   Text width comes from a measure(text, size) the caller passes in.

   Look: one bold colour field, a soft-shaded egg split along a
   seeded zigzag crack, the cap lifted off, warm light spilling out
   of the opening, and the ticker set on the shell in ink.
   ============================================================ */

export const PALETTE = ["#FF5A1F", "#2F5BFF", "#0E9F6E", "#E5395F", "#7046FF", "#F2A900", "#16120E"];
export const FONT_FAMILY = "Instrument Sans";
export const FONT_WEIGHT = 700;
export const SIZE = 1000;

/** FNV-1a over the upper-cased ticker. Same number in Node and the browser. */
export function hash(str) {
  let h = 2166136261 >>> 0;
  for (const ch of String(str)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
export function colourFor(ticker) {
  return PALETTE[hash(String(ticker).toUpperCase()) % PALETTE.length];
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const f = (n) => (Math.round(n * 10) / 10).toString();

// Egg: narrow end up. x = A sin t (1 - K cos t), y = CY - B cos t.
const CX = 500, CY = 532, A = 262, B = 352, K = 0.12;
const YC = CY - 0.17 * B; // crack line

function eggPath(n = 144) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = CX + A * Math.sin(t) * (1 - K * Math.cos(t));
    const y = CY - B * Math.cos(t);
    d += (i ? "L" : "M") + f(x) + " " + f(y);
  }
  return d + "Z";
}
/** Half the egg's width at height y (sampled). */
function halfWidthAt(y) {
  let best = 0, bestErr = 1e9;
  for (let i = 0; i <= 400; i++) {
    const t = (i / 400) * Math.PI;
    const yy = CY - B * Math.cos(t);
    const err = Math.abs(yy - y);
    if (err < bestErr) { bestErr = err; best = A * Math.sin(t) * (1 - K * Math.cos(t)); }
  }
  return best;
}

/**
 * @param {string} tickerRaw  2-10 letters/digits
 * @param {{measure:(text:string,size:number)=>number, id?:string}} opts
 */
export function hatchlingSvg(tickerRaw, opts = {}) {
  const ticker = String(tickerRaw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  const p = (opts.id || "h").replace(/[^a-z0-9]/gi, "");
  const r = rng(hash("crack:" + ticker));
  const bg = colourFor(ticker);
  const dark = bg === "#16120E";

  // zigzag crack, well past both edges so the clips cover the egg
  const teeth = 7 + Math.floor(r() * 3);
  const x0 = CX - 330, x1 = CX + 330;
  const zig = [];
  for (let i = 0; i <= teeth; i++) {
    const x = x0 + ((x1 - x0) * i) / teeth + (i && i < teeth ? (r() - 0.5) * 22 : 0);
    const amp = 18 + r() * 16;
    zig.push([x, YC + (i % 2 ? -amp : amp * 0.7)]);
  }
  const zigD = zig.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L");
  const bodyClip = `M${zigD} L${x1} 1000 L${x0} 1000Z`;
  const capClip = `M${zigD} L${x1} 0 L${x0} 0Z`;

  const dir = r() < 0.5 ? -1 : 1;
  const ang = dir * (9 + r() * 6);
  const lift = 64 + r() * 18;
  const dx = dir * (8 + r() * 10);

  // ticker on the body, fitted to the shell's width there
  const ty = CY + 0.36 * B;
  const room = halfWidthAt(ty) * 2 * 0.74;
  const measure = typeof opts.measure === "function" ? opts.measure : (t, s) => t.length * s * 0.62;
  const w100 = Math.max(1, measure(ticker || "XX", 100));
  const size = Math.max(40, Math.min(176, Math.floor((room / w100) * 100)));
  const baseline = ty + size * 0.36;
  const rimW = halfWidthAt(YC);

  const egg = eggPath();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="$${esc(ticker)} hatchling logo">
<defs>
<radialGradient id="${p}lit" cx="0.5" cy="0.34" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="${dark ? 0.1 : 0.2}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}vig" cx="0.5" cy="0.45" r="0.78"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></radialGradient>
<radialGradient id="${p}shell" cx="0.36" cy="0.28" r="0.86"><stop offset="0" stop-color="#FFFDF8"/><stop offset="0.5" stop-color="#F4ECDD"/><stop offset="0.86" stop-color="#DCCDB3"/><stop offset="1" stop-color="#C9B697"/></radialGradient>
<radialGradient id="${p}glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#FFF4D2"/><stop offset="0.55" stop-color="#FFC86A"/><stop offset="1" stop-color="#F08A2C"/></radialGradient>
<radialGradient id="${p}spill" cx="0.5" cy="0.62" r="0.5"><stop offset="0" stop-color="#FFF6DC" stop-opacity="1"/><stop offset="0.35" stop-color="#FFD98A" stop-opacity="0.75"/><stop offset="1" stop-color="#FFC45C" stop-opacity="0"/></radialGradient>
<filter id="${p}soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="${p}hi" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>
<clipPath id="${p}body"><path d="${bodyClip}"/></clipPath>
<clipPath id="${p}cap"><path d="${capClip}"/></clipPath>
</defs>
<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>
<rect width="${SIZE}" height="${SIZE}" fill="url(#${p}lit)"/>
<rect width="${SIZE}" height="${SIZE}" fill="url(#${p}vig)"/>
<ellipse cx="${CX + 6}" cy="${CY + B + 10}" rx="${A * 0.92}" ry="30" fill="#000" fill-opacity="0.38" filter="url(#${p}soft)"/>
<ellipse cx="${CX}" cy="${f(YC - 36)}" rx="${f(rimW * 1.12)}" ry="118" fill="url(#${p}spill)" filter="url(#${p}hi)"/>
<ellipse cx="${CX}" cy="${f(YC + 4)}" rx="${f(rimW * 0.96)}" ry="54" fill="url(#${p}glow)"/>
<g clip-path="url(#${p}body)">
<path d="${egg}" fill="url(#${p}shell)"/>
<ellipse cx="${CX - 118}" cy="${f(YC + 120)}" rx="38" ry="74" fill="#fff" fill-opacity="0.55" filter="url(#${p}hi)"/>
<text x="${CX}" y="${f(baseline)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="${FONT_WEIGHT}" font-size="${size}" fill="#16120E">${esc(ticker)}</text>
</g>
<g transform="translate(${f(dx)} ${f(-lift)}) rotate(${f(ang)} ${CX} ${f(YC - 90)})">
<g clip-path="url(#${p}cap)">
<path d="${egg}" fill="url(#${p}shell)"/>
<ellipse cx="${CX - 92}" cy="${f(CY - B + 120)}" rx="30" ry="52" fill="#fff" fill-opacity="0.6" filter="url(#${p}hi)"/>
</g>
</g>
</svg>`;
}
