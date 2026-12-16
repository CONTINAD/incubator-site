/* $INCUBATOR front end. Every number comes from /api/state. No demo data:
   before the contract goes live, every list shows its empty state. */
import { hatchlingSvg, FONT_FAMILY, FONT_WEIGHT } from "./hatchling.js";

const API = (window.INCUBATOR_API || "").replace(/\/$/, "");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (w) => (w && w.length > 10 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w || "");
const fmt = (n, d = 0) => (n == null || !isFinite(n) ? "0" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d }));
const big = (n) => {
  if (n == null || !isFinite(n)) return "0";
  const t = (v, s) => `${v.toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, "")}${s}`;
  if (n >= 1e9) return t(n / 1e9, "B");
  if (n >= 1e6) return t(n / 1e6, "M");
  if (n >= 1e3) return t(n / 1e3, "K");
  return fmt(n, 0);
};
const sol = (n) => `${!n ? "0" : n < 1 ? Number(n).toFixed(3) : fmt(n, 2)} SOL`;
const pad = (n) => String(n).padStart(2, "0");
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const safeUrl = (u) => (typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SYMBOL = "INCUBATOR";

let S = null;        // last /api/state
let offset = 0;      // server clock minus local clock (ms)
let session = null;  // { token, wallet, expiresAt }
let me = null;       // /api/me
const now = () => Date.now() + offset;

try { session = JSON.parse(sessionStorage.getItem("inc.session") || "null"); } catch {}
if (session && new Date(session.expiresAt) < new Date()) session = null;

/* ---------------- api ---------------- */
async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  const res = await fetch(API + path, { ...opts, headers, signal: AbortSignal.timeout(opts.timeout || 9000) });
  const date = res.headers.get("date");
  if (date) offset = new Date(date).getTime() - Date.now();
  let body = null;
  try { body = await res.json(); } catch {}
  if (!res.ok) {
    const e = new Error(body?.error || `Request failed (${res.status})`);
    e.code = body?.code; e.status = res.status; e.body = body;
    if (res.status === 401) signOut(true);
    throw e;
  }
  return body;
}
const imgUrl = (p) => (p ? (p.startsWith("http") ? p : API + p) : null);

let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3600);
}

/* ---------------- fallback art (same SVG the engine renders) ---------------- */
const mctx = document.createElement("canvas").getContext("2d");
function measure(text, size) {
  mctx.font = `${FONT_WEIGHT} ${size}px "${FONT_FAMILY}"`;
  return mctx.measureText(text).width;
}
const art = (ticker) => hatchlingSvg(ticker, { measure });
function thumb(idea) {
  const src = imgUrl(idea.image || idea.logo);
  return src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : art(idea.ticker);
}

/* ---------------- the pitch composer + launch card ---------------- */
const F = { name: $("#fName"), ticker: $("#fTicker"), pitch: $("#fPitch"), x: $("#fX"), site: $("#fSite"), file: $("#fImg") };
const PH = { name: F.name.placeholder, ticker: F.ticker.placeholder, pitch: "One line about the coin." };
let image = null;    // { data: dataURL sent to the API, url: object URL for preview, name }

function cleanTicker(v) { return v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10); }

function describe(pitch) {
  const round = S?.round?.id ? `, round ${S.round.id}` : "";
  const by = me ? short(me.wallet) : "you";
  return `Launched by $${SYMBOL} holders${round}. Pitched by ${by}. ${pitch}`;
}

let lastArt = "";
let EXV = null;   // the example pitch being typed onto the card while the form is untouched
function paintCard() {
  const name = F.name.value.trim();
  const ticker = cleanTicker(F.ticker.value);
  const pitch = F.pitch.value.trim();
  const ex = EXV && !name && !ticker && !pitch && !image ? EXV : null;
  const pn = ex ? ex.name : PH.name, pt = ex ? ex.ticker : PH.ticker, pp = ex ? ex.pitch : PH.pitch;
  $("#cName").textContent = name || pn;
  $("#cName").classList.toggle("ph", !name && !ex);
  $("#cName").classList.toggle("caret", !!ex && ex.at === "name");
  $("#cTick").textContent = `$${ticker || pt}`;
  $("#cDesc").textContent = describe(pitch || pp);
  $("#cDesc").classList.toggle("ph", !pitch && !ex);
  $("#cDesc").classList.toggle("caret", !!ex && ex.at === "pitch");
  $("#fCount").textContent = `${[...F.pitch.value].length}/140`;
  const box = $("#cardImg");
  if (image) {
    if (box.dataset.src !== image.url) { box.innerHTML = `<img src="${image.url}" alt="">`; box.dataset.src = image.url; }
    lastArt = "";
  } else {
    const t = ticker || pt || PH.ticker, key = `art:${t}`;
    if (lastArt !== key) { box.innerHTML = art(t); box.dataset.src = ""; lastArt = key; }
  }
  paintStoryCoin();
  paintDraft();
}
F.ticker.addEventListener("input", () => {
  const c = cleanTicker(F.ticker.value);
  if (c !== F.ticker.value) { const p = F.ticker.selectionStart; F.ticker.value = c; F.ticker.setSelectionRange(p, p); }
});
["input", "change"].forEach((ev) => [F.name, F.ticker, F.pitch].forEach((el) => el.addEventListener(ev, paintCard)));

/* image: square crop in the browser, re-encoded (drops EXIF), under 900 KB */
const MAX_BYTES = 880 * 1024;
const blobToData = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
const toBlob = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));
async function prepareImage(file) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Use a PNG, JPG, WebP or GIF.");
  if (file.size > 20 * 1024 * 1024) throw new Error("That file is over 20 MB. Pick a smaller one.");
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  if (s < 64) throw new Error("Use an image at least 64 px on each side.");
  // A small square GIF goes up as it is, so it keeps its animation.
  if (file.type === "image/gif" && file.size <= MAX_BYTES && bmp.width === bmp.height && s <= 2048)
    return { data: await blobToData(file), url: URL.createObjectURL(file), name: file.name };
  const out = Math.min(1024, s);
  const c = document.createElement("canvas");
  c.width = c.height = out;
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, out, out);
  let blob = await toBlob(c, "image/webp", 0.9);
  if (!blob || blob.type !== "image/webp") {
    const w = document.createElement("canvas"); w.width = w.height = out;
    const wg = w.getContext("2d"); wg.fillStyle = "#fff"; wg.fillRect(0, 0, out, out); wg.drawImage(c, 0, 0);
    blob = await toBlob(w, "image/jpeg", 0.9);
  }
  for (const q of [0.8, 0.7, 0.6]) {
    if (blob.size <= MAX_BYTES) break;
    blob = await toBlob(c, blob.type, q);
  }
  if (blob.size > MAX_BYTES) throw new Error("That image is too detailed to fit. Try a simpler one.");
  return { data: await blobToData(blob), url: URL.createObjectURL(blob), name: file.name };
}
async function useFile(file) {
  if (!file) return;
  try {
    const next = await prepareImage(file);
    if (image?.url) URL.revokeObjectURL(image.url);
    image = next;
    $("#fImgName").textContent = file.name;
    $("#fImgName").classList.add("set");
    $("#fImgClear").hidden = false;
    $("#fImgBtn").textContent = "Replace image";
    $("#fImgTh").style.backgroundImage = `url("${image.url}")`;
    $("#fImgTh").classList.add("set");
    paintCard();
  } catch (e) { msg(e.message || "That image couldn't be read.", "err"); }
}
function clearImage() {
  if (image?.url) URL.revokeObjectURL(image.url);
  image = null; F.file.value = "";
  $("#fImgName").textContent = "No image: we set your ticker in type.";
  $("#fImgClear").hidden = true;
  $("#fImgBtn").textContent = "Upload image";
  $("#fImgTh").style.backgroundImage = "";
  $("#fImgTh").classList.remove("set");
  paintCard();
}
$("#fImgBtn").addEventListener("click", () => F.file.click());
$("#fImgTh").addEventListener("click", () => F.file.click());
$("#cardImg").addEventListener("click", () => F.file.click());
$("#fImgClear").addEventListener("click", clearImage);
F.file.addEventListener("change", () => useFile(F.file.files[0]));
const card = $("#card");
["dragenter", "dragover"].forEach((ev) => $("#stage").addEventListener(ev, (e) => { e.preventDefault(); card.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => $("#stage").addEventListener(ev, (e) => { e.preventDefault(); if (ev === "drop" || !$("#stage").contains(e.relatedTarget)) card.classList.remove("drag"); }));
$("#stage").addEventListener("drop", (e) => useFile(e.dataTransfer?.files?.[0]));

/* share links: /p/:id on the engine unfurls as the pitch's own card, then lands on the board */
const shareUrl = (id) => `${API || location.origin}/p/${id}`;
const xIntent = (i) => `https://x.com/intent/post?text=${encodeURIComponent(`Back ${i.name} ($${i.ticker}) on $${SYMBOL}. The most-backed pitch launches on pump.fun.`)}&url=${encodeURIComponent(shareUrl(i.id))}`;
function showShare(i) {
  const box = $("#fShare");
  box.innerHTML = `<a class="btn ink sm" href="${esc(xIntent(i))}" target="_blank" rel="noopener">Post on X</a><button class="btn line sm" type="button" data-link="${esc(shareUrl(i.id))}">Copy link</button>`;
  box.hidden = false;
}
document.addEventListener("click", async (e) => {
  const c = e.target.closest("[data-link]"); if (!c) return;
  try { await navigator.clipboard.writeText(c.dataset.link); toast("Link copied"); } catch { toast(c.dataset.link); }
});
function msg(text, kind = "") { const m = $("#fMsg"); m.textContent = text; m.className = `form-msg ${kind}`; }

function submitState() {
  const b = $("#submit");
  let label = "Pitch it", off = false;
  if (!S) { label = "Loading…"; off = true; }
  else if (!S.live) { label = "Pitching opens at launch"; off = true; }
  else if (!me) label = "Connect wallet to pitch";
  else if (!me.canSubmit) { label = me.why ? "You can't pitch yet" : "Hold more to pitch"; off = true; }
  else if (me.nextSubmitAt && new Date(me.nextSubmitAt) > new Date(now())) {
    const t = new Date(me.nextSubmitAt); label = `Next pitch at ${pad(t.getHours())}:${pad(t.getMinutes())}`; off = true;
  }
  b.textContent = label; b.disabled = off;
}

$("#pitch").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!S?.live) return;
  if (!me) return openWallets();
  const body = {
    name: F.name.value.trim(),
    ticker: cleanTicker(F.ticker.value),
    pitch: F.pitch.value.trim(),
    x: F.x.value.trim() || undefined,
    site: F.site.value.trim() || undefined,
    image: image?.data,
  };
  if (!body.name) return msg("Give the coin a name.", "err"), F.name.focus();
  if (body.ticker.length < 2) return msg("Tickers are 2 to 10 letters or numbers.", "err"), F.ticker.focus();
  if (!body.pitch) return msg("Write the one line.", "err"), F.pitch.focus();
  const b = $("#submit"); b.disabled = true; b.textContent = "Sending…"; msg("");
  try {
    const made = await api("/api/ideas", { method: "POST", body: JSON.stringify(body), timeout: 30000 });
    msg(`$${body.ticker} is on the board. Post it so holders back it.`, "ok");
    if (made?.idea?.id) showShare(made.idea);
    [F.name, F.ticker, F.pitch, F.x, F.site].forEach((el) => (el.value = ""));
    clearImage();
    await Promise.all([load(), loadMe()]);
  } catch (err) {
    msg(err.message, "err");
  } finally { submitState(); }
});

/* ---------------- state ---------------- */
async function load() {
  try {
    S = await api("/api/state");
    render();
  } catch {
    if (!S) { $("#rClockL").textContent = "Couldn't reach the engine. Retrying."; }
  }
}
function rule(k) {
  const r = S?.rules || {};
  return {
    mins: `${r.roundMinutes ?? 10} minutes`,
    share: `${(r.holderShareBps ?? 7000) / 100}%`,
    fund: `${(r.launchFundBps ?? 3000) / 100}%`,
    ttl: `${r.ideaTtlHours ?? 24} hours`,
    cool: `${r.submitCooldownMinutes ?? 60} minutes`,
    pitchHold: big(r.submitMinHold ?? 1e6),
    backHold: big(r.voteMinHold ?? 1e4),
    quorum: `${r.quorumPct ?? 0.05}%`,
    minpay: `${r.minPayoutSol ?? 0.002} SOL`,
    dev: `${r.devBuySol ?? 0} SOL`,
    cap: fmt(r.maxLaunchesPerDay ?? 48),
  }[k];
}
function render() {
  if (!S) return;
  const r = S.rules || {};
  $$("[data-rule]").forEach((el) => { const v = rule(el.dataset.rule); if (v != null) el.textContent = v; });
  const n = { mins: `${pad(r.roundMinutes ?? 10)}:00`, pitch: big(r.submitMinHold), back: big(r.voteMinHold), quorum: `${r.quorumPct}%`, share: `${r.holderShareBps / 100}%` };
  $$("[data-n]").forEach((el) => { if (n[el.dataset.n] != null && !/undefined|NaN/.test(n[el.dataset.n])) el.textContent = n[el.dataset.n]; });
  $("#tPitch").textContent = `${big(r.submitMinHold)} $${SYMBOL}`;
  $("#tBack").textContent = `${big(r.voteMinHold)} $${SYMBOL}`;
  $("#tQuorum").textContent = `${r.quorumPct}% of supply`;
  $("#cDev").textContent = `${r.devBuySol ?? 0} SOL`;
  $("#cFees").textContent = `${r.holderShareBps / 100}% holders · ${r.launchFundBps / 100}% launch fund`;

  // contract
  const mint = S.token?.mint;
  $("#caVal").textContent = mint || "Launching on pump.fun";
  $("#caPillVal").textContent = mint ? short(mint) : "At launch";
  $("#caCopy").disabled = !mint; $("#caPill").disabled = !mint;
  $("#caScan").hidden = !mint; if (mint) $("#caScan").href = `https://solscan.io/token/${mint}`;
  $("#tTok").textContent = mint || "Launching on pump.fun";
  $("#tTokScan").hidden = !mint; if (mint) $("#tTokScan").href = `https://solscan.io/token/${mint}`;
  const lw = S.launchWallet;
  $("#tWal").textContent = lw || "Shown at launch";
  $("#tWalScan").hidden = !lw; if (lw) $("#tWalScan").href = `https://solscan.io/account/${lw}`;
  $$("[data-copy]").forEach((b) => (b.disabled = !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test($("#" + b.dataset.copy).textContent)));
  const L = S.links || {};
  [["lX", L.x], ["lTg", L.telegram], ["lPump", L.pump], ["lDex", L.dex]].forEach(([id, u]) => { const a = $("#" + id), s = safeUrl(u); a.hidden = !s; if (s) a.href = s; });
  $("#lState").href = `${API || ""}/api/state`;
  $("#lState2").href = `${API || ""}/api/state`;
  $("#lNone").hidden = !!(safeUrl(L.x) || safeUrl(L.telegram));
  $("#fCa").textContent = mint ? short(mint) : "Launching on pump.fun";
  $("#closeTxt").textContent = S.live ? (S.round ? `Round ${S.round.id} closes on the clock. The most-backed pitch launches.` : "The next round is starting.") : "Write it now. It's ready to send when Round 1 opens.";

  renderRound(); renderBoard(); renderFees(); paintMe(); paintCard();
}

/* ---------------- round panel ---------------- */
const ranked = () => [...(S?.ideas || [])].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || b.votes - a.votes || a.id - b.id);
function renderRound() {
  const st = S.engine?.status;
  const chip = $("#rChip");
  const live = S.live && S.round;
  chip.className = `chip${live ? " live" : ""}`;
  chip.textContent = !S.live ? "Opens at launch" : st === "paused" ? "Paused" : live ? "Live" : "Starting";
  $("#rNo").textContent = live ? S.round.id : "";
  $("#eyebrow").classList.toggle("live", !!live);
  $("#eyebrowTxt").textContent = !S.live ? `Round 1 opens when $${SYMBOL} goes live` : live ? `Round ${S.round.id} is open · ${(S.ideas || []).length} on the board` : "Next round starting";
  if (!S.live && EXR.on) { chip.textContent = "Example round"; return; }
  const ideas = ranked();
  $("#rCount").textContent = `${ideas.length} pitch${ideas.length === 1 ? "" : "es"}`;
  $("#rTop").innerHTML = ideas.length
    ? ideas.slice(0, 3).map((i, k) => `<li class="${k === 0 && i.weight ? "lead" : ""}"><span class="th">${thumb(i)}</span><span><b>${esc(i.name)}</b><small>$${esc(i.ticker)}</small></span><span class="w">${big(i.weight ?? 0)}</span></li>`).join("")
    : `<li class="empty">${S.live ? "No pitches this round yet. Yours would be first." : "The board opens with Round 1. The first pitches land here."}</li>`;
  tick();
}
function tick() {
  if (!S) return;
  const r = S.round, mins = S.rules?.roundMinutes ?? 10;
  if (!S.live && EXR.on) { submitState(); return; }
  if (S.live && r?.endsAt) {
    const end = new Date(r.endsAt).getTime(), start = new Date(r.startsAt).getTime();
    const left = end - now();
    $("#rClock").textContent = mmss(left);
    $("#rClockL").textContent = left > 0 ? `until Round ${r.id} closes and the top pitch launches` : "Counting the snapshot…";
    $("#rBar").style.width = `${Math.min(100, Math.max(0, ((now() - start) / (end - start)) * 100))}%`;
  } else {
    $("#rClock").textContent = `${pad(mins)}:00`;
    $("#rClockL").textContent = `Each round runs ${mins} minutes. Round 1 starts at launch.`;
    $("#rBar").style.width = "0%";
  }
  submitState();
}
setInterval(tick, 1000);

/* ---------------- board ---------------- */
/* arriving from a share link (?p=ID): pick that pitch out on the board, once */
const focusId = new URLSearchParams(location.search).get("p");
let focusDone = !focusId;
function focusShared() {
  if (focusDone || !S) return;
  const card = document.querySelector(`.pitch-card[data-id="${CSS.escape(focusId)}"]`);
  focusDone = true;
  if (!card) return;
  card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  const name = card.querySelector(".pc-top b")?.textContent;
  if (name) setTimeout(() => toast(`Back ${name} before the round closes.`), 600);
}
function renderBoard() {
  const ideas = ranked();
  const list = $("#boardList");
  $("#boardMeta").textContent = S.live && S.round ? `Round ${S.round.id} · ${ideas.length} open` : "";
  list.classList.toggle("is-empty", !ideas.length);
  if (!ideas.length) {
    list.innerHTML = `<article class="pitch-card draft" id="draftCard"></article>
      <div class="slot"><span class="mono">#02</span><p>${S.live ? "Open. Write the first pitch and it's the one to beat." : "Open slot. Pitches land here once Round 1 opens."}</p><a class="mini" href="#desk">Write a pitch</a></div>
      <div class="slot dim"><span class="mono">#03</span><p>Ranked by backing at the close. Bags that sold don't count.</p></div>`;
    paintDraft();
  } else {
    const canVote = me?.canVote;
    list.innerHTML = ideas.map((i, k) => {
      const mine = me?.vote === i.id;
      const x = safeUrl(i.x), site = safeUrl(i.site);
      return `<article class="pitch-card${k === 0 && i.weight ? " lead" : ""}${+focusId === i.id ? " focus" : ""}" data-id="${i.id}">
        <span class="th">${thumb(i)}</span>
        <div class="pc-body">
          <div class="pc-top"><b>${esc(i.name)}</b><small>$${esc(i.ticker)}</small></div>
          <p class="pc-pitch">${esc(i.pitch)}</p>
          <div class="pc-foot"><span><span class="w">${big(i.weight ?? 0)}</span> backing · ${i.votes} wallet${i.votes === 1 ? "" : "s"}${x ? ` · <a href="${esc(x)}" target="_blank" rel="noopener">X</a>` : ""}${site ? ` · <a href="${esc(site)}" target="_blank" rel="noopener">Site</a>` : ""} · <a href="${esc(xIntent(i))}" target="_blank" rel="noopener">Share</a></span>
          <button class="mini${mine ? " on" : ""}" type="button" data-vote="${i.id}" ${me && !canVote ? "disabled" : ""}>${mine ? "Backing" : "Back"}</button></div>
        </div></article>`;
    }).join("");
  }
  setTimeout(focusShared, 300);
  const h = S.hatches || [];
  $("#hatched").innerHTML = h.length
    ? h.map((x) => `<a class="hatch" href="${esc(safeUrl(x.pump) || "#")}" target="_blank" rel="noopener"><span class="th">${thumb(x)}</span><span><b>$${esc(x.ticker)}</b><small>Round ${x.round} · ${short(x.by)}</small></span><span class="mini">pump.fun</span></a>`).join("")
    : `<p class="empty-line"><span class="hs-slot" aria-hidden="true"><i></i><i></i><i></i></span>${S.live ? "Nothing has launched yet. The first winner shows up here with its pump.fun page." : "Nothing has launched yet. Round 1 starts when the contract goes live."}</p>`;
}
/* the empty board shows the visitor's own draft as the first card: their words, clearly marked as not sent */
function paintDraft() {
  const el = $("#draftCard"); if (!el) return;
  const name = F.name.value.trim(), ticker = cleanTicker(F.ticker.value), pitch = F.pitch.value.trim();
  const has = name || ticker || pitch || image;
  const t = ticker || "TICKER";
  const key = image ? `img:${image.url}` : `art:${t}`;
  if (el.dataset.k !== key) {
    el.innerHTML = `<span class="th"></span><div class="pc-body"><div class="pc-top"><b></b><small></small></div><p class="pc-pitch"></p><div class="pc-foot"><span class="d-tag">Your draft · not sent</span><a class="mini" href="#desk">Edit</a></div></div>`;
    el.querySelector(".th").innerHTML = image ? `<img src="${image.url}" alt="">` : art(t);
    el.dataset.k = key;
  }
  el.querySelector(".pc-top b").textContent = name || "Your coin";
  el.querySelector(".pc-top small").textContent = `$${t}`;
  el.querySelector(".pc-pitch").textContent = pitch || (has ? "Add one line about the coin." : "Type a pitch in the desk above and it shows up here, exactly as holders will see it.");
  el.classList.toggle("blank", !has);
}
$("#boardList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-vote]"); if (!b) return;
  if (!me) return openWallets();
  const id = +b.dataset.vote;
  try {
    if (me.vote === id) await api("/api/vote", { method: "DELETE" });
    else await api("/api/vote", { method: "POST", body: JSON.stringify({ ideaId: id }) });
    await loadMe(); await load();
  } catch (err) { toast(err.message); }
});

/* ---------------- fees ---------------- */
function renderFees() {
  const s = S.stats || {};
  $("#sClaimed").textContent = sol(s.claimedSol);
  $("#sPaid").textContent = sol(s.paidSol);
  $("#sOwed").textContent = sol(s.owedSol);
  $("#sPayees").textContent = fmt(s.payees);
  [["sClaimed", s.claimedSol], ["sPaid", s.paidSol], ["sOwed", s.owedSol], ["sPayees", s.payees]].forEach(([id, v]) => $("#" + id).classList.toggle("zero", !v));
  $("#sClaimedK").textContent = S.live ? "Since launch, from the claim transactions" : "Starts at launch";
  $("#sPaidK").textContent = S.live ? "Since launch, sent in SOL" : "Starts at launch";
  $("#feesMeta").textContent = S.live ? "Totals are since launch, straight from the ledger." : "Totals start at launch, straight from the ledger.";
  const a = S.rules?.holderShareBps / 100, b = S.rules?.launchFundBps / 100;
  if (a && b) { $("#splitA").style.setProperty("--w", `${a}%`); $("#splitB").style.setProperty("--w", `${b}%`); $$(".ss-split b").forEach((el, k) => el.style.setProperty("--w", `${k ? b : a}%`)); }
}

/* ---------------- copy buttons ---------------- */
async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); toast(`${label} copied`); } catch { toast(text); }
}
$("#caCopy").addEventListener("click", () => S?.token?.mint && copy(S.token.mint, "Contract address"));
$("#caPill").addEventListener("click", () => S?.token?.mint && copy(S.token.mint, "Contract address"));
$$("[data-copy]").forEach((b) => b.addEventListener("click", () => copy($("#" + b.dataset.copy).textContent, "Address")));

/* ---------------- wallet sign-in (message only) ---------------- */
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(bytes) {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}
function providers() {
  const out = [];
  const ph = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
  if (ph) out.push({ name: "Phantom", p: ph });
  if (window.solflare?.isSolflare) out.push({ name: "Solflare", p: window.solflare });
  if (window.backpack?.solana) out.push({ name: "Backpack", p: window.backpack.solana });
  if (!out.length && window.solana) out.push({ name: "Solana wallet", p: window.solana });
  return out;
}
function openWallets() {
  const list = providers();
  $("#wMsg").textContent = ""; $("#wMsg").className = "form-msg";
  $("#wlist").innerHTML = list.length
    ? list.map((w, i) => `<button class="wbtn" type="button" data-w="${i}">${esc(w.name)} <small>sign a message</small></button>`).join("")
    : `<p class="soft">No Solana wallet in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's browser.</p>`;
  $$("#wlist [data-w]").forEach((b) => b.addEventListener("click", () => signIn(list[+b.dataset.w])));
  $("#wmodal").hidden = false;
}
async function signIn(w) {
  const m = $("#wMsg");
  try {
    m.textContent = "Connecting…";
    const r = await w.p.connect();
    const wallet = (r?.publicKey || w.p.publicKey).toString();
    m.textContent = "Check your wallet and sign the message.";
    const { message, nonce } = await api(`/api/auth/nonce?wallet=${encodeURIComponent(wallet)}`);
    const signed = await w.p.signMessage(new TextEncoder().encode(message), "utf8");
    const sig = signed?.signature || signed;
    const out = await api("/api/auth/verify", { method: "POST", body: JSON.stringify({ wallet, nonce, signature: b58(new Uint8Array(sig)) }) });
    session = out; sessionStorage.setItem("inc.session", JSON.stringify(out));
    $("#wmodal").hidden = true;
    await loadMe();
    toast(`Signed in as ${short(wallet)}`);
  } catch (e) {
    m.className = "form-msg err";
    m.textContent = e?.status ? e.message : e?.code === 4001 || /reject/i.test(e?.message || "") ? "You cancelled the signature." : "Sign-in didn't work. Try again.";
  }
}
function signOut(silent) {
  session = null; me = null; sessionStorage.removeItem("inc.session");
  paintMe(); if (!silent) toast("Signed out");
}
async function loadMe() {
  if (!session) return paintMe();
  try { me = await api("/api/me"); } catch { me = null; }
  paintMe();
  if (S) { renderBoard(); paintCard(); }
}
function paintMe() {
  $("#connect").textContent = me ? short(me.wallet) : "Connect";
  const y = $("#youTxt");
  if (!me) y.innerHTML = S?.live ? "Connect a wallet to see if you can pitch and back." : "At launch, connect a wallet here to pitch and back.";
  else {
    const backing = (S?.ideas || []).find((i) => i.id === me.vote);
    y.innerHTML = `<b>${short(me.wallet)}</b> holds <b>${me.balance == null ? "–" : big(me.balance)}</b> $${SYMBOL}. ` +
      (me.canSubmit ? "You can pitch and back." : me.canVote ? "You can back a pitch." : esc(me.why || "Hold more to take part.")) +
      (backing ? ` Backing <b>$${esc(backing.ticker)}</b>.` : "") +
      (me.owedSol ? ` Owed <b>${sol(me.owedSol)}</b>.` : "");
  }
  submitState();
}
$("#connect").addEventListener("click", () => (me ? confirm("Sign out?") && signOut() : openWallets()));
$("#wClose").addEventListener("click", () => ($("#wmodal").hidden = true));
$("#wmodal").addEventListener("click", (e) => { if (e.target.id === "wmodal") $("#wmodal").hidden = true; });
addEventListener("keydown", (e) => { if (e.key === "Escape") $("#wmodal").hidden = true; });

/* ---------------- one round, start to finish ----------------
   An example round with your pitch in it: it lands on the board, holders back it past
   quorum, the snapshot drops sold bags, and it launches. Bars only, no invented numbers. */
const STEP_MS = 4200;
const stage = $("#storyStage"), board = $("#ssBoard");
let sIdx = 0, sT0 = 0, sPlaying = !reduce, sVisible = false, lastDot = 0;
const QUORUM = .62;
$$("#ssBoard [data-art]").forEach((el) => { el.innerHTML = art(el.dataset.art); });
function paintStoryCoin() {
  const ticker = cleanTicker(F.ticker.value);
  $("#ssName").textContent = F.name.value.trim() || "Your coin";
  $("#ssTick").textContent = `$${ticker || "TICKER"}`;
  const want = image ? `img:${image.url}` : `art:${ticker}`;
  const box = $("#ssImg");
  if (box.dataset.k !== want) { box.innerHTML = image ? `<img src="${image.url}" alt="">` : art(ticker || "YOU"); box.dataset.k = want; }
}
const ease3 = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
function vals(i, p) {
  if (i === 0) return { you: .05 * ease3(p * 2), a: .48, b: .34, c: .22 };
  if (i === 1) { const k = ease3(p); return { you: .05 + .77 * k, a: .48 + .08 * k, b: .34 + .07 * k, c: .22 + .04 * k }; }
  if (i === 2) { const k = ease3((p - .3) / .4); return { you: .82, a: .56 - .2 * k, b: .41, c: .26 }; }
  return { you: .82, a: .36, b: .41, c: .26 };
}
function tags(i, p) {
  return {
    you: ["New", p > .7 ? "Over quorum" : "", "Winner", "Live"][i],
    a: i === 2 && p > .5 ? "Sold bags dropped" : "",
    b: "", c: "",
  };
}
function paintBoard(i, p) {
  const v = vals(i, p), t = tags(i, p), rowH = $("#ssYou").offsetHeight + 10;
  const order = Object.keys(v).sort((x, y) => v[y] - v[x]);
  $$("#ssBoard .ss-row").forEach((row) => {
    const k = row.dataset.k;
    row.style.top = `${order.indexOf(k) * rowH}px`;
    row.querySelector(".ss-meter i").style.width = `${(v[k] * 100).toFixed(1)}%`;
    const tag = row.querySelector(".ss-tag");
    if (tag.textContent !== t[k]) tag.textContent = t[k];
    tag.classList.toggle("on", !!t[k]);
    row.classList.toggle("over", v[k] >= QUORUM);
  });
}
function backerDot() { // a wallet backs your pitch
  const you = $("#ssYou"), m = you.querySelector(".ss-meter i");
  const b = board.getBoundingClientRect(), r = m.getBoundingClientRect();
  const d = document.createElement("i"); d.className = "ss-dot"; board.appendChild(d);
  const x0 = b.width + 10, y0 = 20 + Math.random() * (b.height - 40);
  const x1 = r.right - b.left - 4, y1 = r.top - b.top + 3;
  d.animate([{ transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 0 }, { opacity: 1, offset: .25 }, { transform: `translate(${x1}px, ${y1}px) scale(.6)`, opacity: .2 }], { duration: 700, easing: "cubic-bezier(.3,.7,.2,1)" }).onfinish = () => d.remove();
}
function setStep(i) {
  sIdx = i;
  stage.dataset.s = i;
  $$("#steps li").forEach((li, k) => { li.classList.toggle("on", k === i); li.style.setProperty("--p", k < i ? "100%" : "0%"); });
  const tick = $("#ssTick").textContent;
  $("#ssBadge").textContent = ["Your pitch is on the board", "Holders backing", `Winner: ${tick}`, "Live on pump.fun"][i];
  $("#ssLabel").textContent = ["Round open", "Holders backing", "Snapshot at zero", "Launched"][i];
  paintBoard(i, sPlaying ? 0 : 1);
}
function storyFrame(t) {
  requestAnimationFrame(storyFrame);
  if (!sPlaying || !sVisible) return;
  if (!sT0) sT0 = t;
  const p = (t - sT0) / STEP_MS;
  if (p >= 1) { sT0 = t; setStep((sIdx + 1) % 4); return; }
  $$("#steps li")[sIdx].style.setProperty("--p", `${p * 100}%`);
  const mins = S?.rules?.roundMinutes ?? 10, total = mins * 60_000;
  const left = sIdx < 2 ? total * (1 - (sIdx + p) / 2) : 0;
  $("#ssClock").textContent = mmss(left);
  paintBoard(sIdx, p);
  if (sIdx === 1 && p < .85 && t - lastDot > 170) { lastDot = t; backerDot(); }
}
$$("#steps button").forEach((b) => b.addEventListener("click", () => { sT0 = 0; setStep(+b.dataset.step); if (!sPlaying) { const mins = S?.rules?.roundMinutes ?? 10; $("#ssClock").textContent = mmss(+b.dataset.step < 2 ? mins * 60_000 * (1 - +b.dataset.step / 2) : 0); } }));
$("#storyBtn").addEventListener("click", () => {
  sPlaying = !sPlaying; sT0 = 0;
  $("#storyBtn").textContent = sPlaying ? "Pause" : "Play";
  $("#storyBtn").setAttribute("aria-pressed", String(!sPlaying));
  if (!sPlaying) paintBoard(sIdx, 1);
});
if (!sPlaying) $("#storyBtn").textContent = "Play";
new IntersectionObserver(([e]) => { sVisible = e.isIntersecting; sT0 = 0; }, { threshold: 0.35 }).observe(stage);
new ResizeObserver(() => paintBoard(sIdx, sPlaying ? 0 : 1)).observe(board);
setStep(0);
$("#ssClock").textContent = mmss((S?.rules?.roundMinutes ?? 10) * 60_000);
requestAnimationFrame(storyFrame);

/* ---------------- nav ---------------- */
function navTheme() {
  const nav = $("#nav"), y = nav.offsetHeight / 2;
  const under = document.elementsFromPoint(innerWidth / 2, y).find((el) => !el.closest(".nav"));
  nav.classList.toggle("dark", !!under?.closest(".fees"));
  nav.classList.toggle("solid", scrollY > 8);
}
addEventListener("scroll", navTheme, { passive: true });
addEventListener("resize", navTheme);

/* ---------------- motion: one entrance, smooth scroll ---------------- */
function enter() {
  if (!window.gsap || reduce) return;
  gsap.timeline({ defaults: { ease: "expo.out" } })
    .from(".h1 .ln", { yPercent: 40, opacity: 0, duration: 1.1, stagger: 0.08 }, 0.05)
    .from(".hero-aside > *", { y: 14, opacity: 0, duration: 0.9, stagger: 0.06 }, 0.25)
    .from(".desk", { y: 28, opacity: 0, duration: 1.1 }, 0.3)
    .from(".card", { y: 16, scale: 0.98, duration: 1.2 }, 0.45);
}
function smooth() {
  if (!window.Lenis || reduce) return;
  const lenis = new Lenis({ lerp: 0.12 });
  if (window.gsap) { gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }
  else { const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); }; requestAnimationFrame(raf); }
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const id = a.getAttribute("href"); if (id.length < 2) return;
    const el = $(id); if (!el) return; e.preventDefault();
    // html { scroll-padding-top } already keeps targets below the nav; Lenis reads it.
    lenis.scrollTo(id === "#top" ? 0 : el);
    if (id === "#desk") setTimeout(() => F.name.focus({ preventScroll: true }), 900);
  });
}

/* ---------------- boot ---------------- */
paintCard();

/* Example pitches type themselves onto the card until someone touches the form.
   Tagged "Example" in the stage head; gone the moment you type. */
(() => {
  const EX = [
    { name: "Toast Club", ticker: "TOAST", pitch: "For everyone who burned breakfast this week. Hold it, don't butter it." },
    { name: "Night Shift", ticker: "SHIFT", pitch: "A coin for people awake at 4am. Every chart looks better at 4am." },
    { name: "Pocket Moon", ticker: "PMOON", pitch: "A small moon you can keep in your pocket. It launches when holders say so." },
  ];
  const deck = $("#deck"), tag = $("#exTag");
  if (!deck || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let k = 0, timers = [], stopped = false;
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const touched = () => F.name.value || F.ticker.value || F.pitch.value || image;
  function stop() {
    if (stopped) return; stopped = true; timers.forEach(clearTimeout); EXV = null; tag.hidden = true;
    deck.classList.remove("launch", "land"); paintCard();
  }
  [F.name, F.ticker, F.pitch].forEach((el) => el.addEventListener("focus", stop));
  F.file.addEventListener("change", stop);
  function typeField(field, text, at, done) {
    let i = 0;
    const tick = () => {
      if (stopped || touched()) return stop();
      EXV[field] = text.slice(0, ++i); EXV.at = at; paintCard();
      if (i < text.length) later(field === "pitch" ? 26 : 70, tick); else done();
    };
    tick();
  }
  function run() {
    if (stopped) return;
    const e = EX[k % EX.length];
    EXV = { name: "", ticker: e.ticker, pitch: "", at: "name" }; tag.hidden = false;
    deck.classList.remove("launch"); deck.classList.add("land"); paintCard();
    later(600, () => deck.classList.remove("land"));
    typeField("name", e.name, "name", () => later(200, () => typeField("pitch", e.pitch, "pitch", () => {
      EXV.at = ""; paintCard();
      later(3200, () => { if (stopped) return; deck.classList.add("launch"); later(560, () => { k++; run(); }); });
    })));
  }
  later(900, run);
  // a little depth: the card leans toward the pointer
  const stage = $("#stage"), card = $("#card");
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    stage.addEventListener("pointermove", (ev) => {
      const r = card.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      card.style.transform = `rotateY(${(x - .5) * 7}deg) rotateX(${(.5 - y) * 6}deg)`;
      card.style.setProperty("--mx", x * 100 + "%"); card.style.setProperty("--my", y * 100 + "%");
    });
    stage.addEventListener("pointerleave", () => { card.style.transform = ""; });
  }
})();
/* Before launch the round panel plays an example round, sped up and tagged as one:
   three example pitches land, backing bars fill, the clock runs out, the leader launches.
   No numbers are shown, only bars. It stops for good once the engine says we're live. */
const EXR = { on: false };
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const EX = [["Toast Club", "TOAST"], ["Night Shift", "SHIFT"], ["Pocket Moon", "PMOON"]];
  const list = $("#rTop"), clock = $("#rClock"), lab = $("#rClockL"), bar = $("#rBar"), count = $("#rCount");
  let loop = 0;
  const p2 = (n) => String(n).padStart(2, "0");
  function paint(rows, lead, done) {
    list.innerHTML = rows.map((r, k) => `<li class="ex-row${k === lead ? " lead" : ""}${done && k === lead ? " won" : ""}"><span class="th">${art(r.t)}</span><span><b>${esc(r.n)}</b><small>$${esc(r.t)}</small></span><span class="bk"><i style="width:${Math.round(r.v * 100)}%"></i></span>${done && k === lead ? '<em class="won-tag">Launches</em>' : ""}</li>`).join("");
  }
  function stopIfLive() { if (S && S.live) { EXR.on = false; renderRound(); return true; } return false; }
  function round() {
    if (stopIfLive()) return;
    EXR.on = true;
    $("#rChip").textContent = "Example round";
    const order = [0, 1, 2].map((i) => EX[(i + loop) % 3]);
    const speed = [0.9 + Math.random() * .3, 0.6 + Math.random() * .3, 0.45 + Math.random() * .3].sort(() => Math.random() - .5);
    const arrive = [0, 1200, 2600];
    const rows = [];
    const T = 9000, t0 = performance.now();
    let lastPaint = 0;
    lab.textContent = `Example, sped up. A real round runs ${S?.rules?.roundMinutes ?? 10} minutes.`;
    const step = (t) => {
      if (stopIfLive()) return;
      const e = t - t0, k = Math.min(1, e / T);
      arrive.forEach((a, i) => { if (e >= a && !rows[i]) rows[i] = { n: order[i][0], t: order[i][1], v: 0, s: speed[i] }; });
      rows.forEach((r) => { r.v = Math.min(.96, r.v + r.s * 0.0016 * (1 + Math.sin(e / 300 + r.s * 9) * .5)); });
      const ranked = rows.map((r, i) => [r.v, i]).sort((a, b) => b[0] - a[0]);
      const left = Math.max(0, (S?.rules?.roundMinutes ?? 10) * 60 * (1 - k));
      clock.textContent = `${p2(Math.floor(left / 60))}:${p2(Math.floor(left % 60))}`;
      bar.style.transition = "none"; bar.style.width = `${k * 100}%`;
      count.textContent = `${rows.length} pitch${rows.length === 1 ? "" : "es"}`;
      if (t - lastPaint > 80) { paint(rows, rows.length ? ranked[0][1] : -1, false); lastPaint = t; }
      if (k < 1) requestAnimationFrame(step);
      else {
        paint(rows, ranked[0][1], true);
        lab.textContent = `${rows[ranked[0][1]].n} launches. Holders get ${(S?.rules?.holderShareBps ?? 7000) / 100}% of its fees.`;
        loop++; setTimeout(round, 3200);
      }
    };
    requestAnimationFrame(step);
  }
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); setTimeout(round, 600); } });
  io.observe($("#round"));
})();
document.fonts?.ready.then(() => { lastArt = ""; paintCard(); $("#ssImg").dataset.k = ""; paintStoryCoin(); });
smooth(); enter(); navTheme(); tick();
load(); loadMe();
setInterval(() => { if (!document.hidden) load(); }, 12000);
window.__inc = { get state() { return S; }, render };
