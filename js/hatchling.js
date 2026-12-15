/* ============================================================
   hatchling.js: the fallback image for a pitch with no picture.
   Shared by the site (live preview on the launch card) and the
   engine (src/logo.js rasterises this exact SVG to the 1000x1000
   PNG it uploads to pump.fun). Pure string building: no DOM, no
   Node. Text width comes from a measure(text, size) the caller
   passes in.

   Look: one flat colour field picked from the ticker, the ticker
   set large and tight, the Incubator mark top left and a small
   $INCUBATOR line bottom left. Same type-and-colour language as
   the site, nothing illustrated.
   ============================================================ */

export const PALETTE = ["#0E0E10", "#2E4BFF", "#11553D", "#8A2432", "#C9502A", "#E3B23C", "#E9E7E0", "#3A4656"];
const INK = { "#E3B23C": "#1A1406", "#E9E7E0": "#0E0E10" };
const PAPER = "#F6F6F3";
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
export function colourFor(ticker) {
  return PALETTE[hash(String(ticker).toUpperCase()) % PALETTE.length];
}
export const inkFor = (bg) => INK[bg] ?? PAPER;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const f = (n) => (Math.round(n * 10) / 10).toString();
const TRACK = -0.035; // em

/** The Incubator mark: a coin half out of a slot, drawn at (x, y), s px square. */
export function markPath(x, y, s, fill) {
  const k = s / 32;
  const P = (n) => f(n * k);
  return `<g transform="translate(${f(x)} ${f(y)})" fill="${fill}"><path d="M${P(8)} ${P(19)}A${P(8)} ${P(8)} 0 0 1 ${P(24)} ${P(19)}Z"/><rect x="${P(5)}" y="${P(21.5)}" width="${P(22)}" height="${P(3)}" rx="${P(1.5)}"/></g>`;
}

/**
 * @param {string} tickerRaw  2-10 letters or digits
 * @param {{measure:(text:string,size:number)=>number, ghost?:boolean}} opts
 */
export function hatchlingSvg(tickerRaw, opts = {}) {
  const ticker = String(tickerRaw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  const shown = ticker || "TICKER";
  const bg = !ticker ? "#E9E7E0" : colourFor(ticker);
  const ink = inkFor(bg);
  const measure = typeof opts.measure === "function" ? opts.measure : (t, s) => t.length * s * 0.62;

  // Fit the ticker to 76% of the width, tracking included, capped at 340px.
  const w100 = Math.max(1, measure(shown, 100));
  const per = w100 / 100 + TRACK * (shown.length - 1);
  const size = Math.min(340, (SIZE * 0.76) / Math.max(per, 0.01));
  const y = SIZE / 2 + size * 0.355;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="$${esc(shown)}"><rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>${markPath(64, 56, 80, ink)}<text x="${SIZE / 2}" y="${f(y)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="${FONT_WEIGHT}" font-size="${f(size)}" letter-spacing="${f(size * TRACK)}" fill="${ink}"${ticker ? "" : ' fill-opacity=".22"'}>${esc(shown)}</text><text x="72" y="934" font-family="${FONT_FAMILY}" font-weight="${FONT_WEIGHT}" font-size="30" letter-spacing=".6" fill="${ink}" fill-opacity=".55">$INCUBATOR</text></svg>`;
}
