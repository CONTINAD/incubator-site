/* $INCUBATOR front end. Every number comes from /api/state. No demo data:
   before the contract address is set, every list shows its empty state. */
import { hatchlingSvg } from "./hatchling.js";
import { candle } from "./candle.js";

const API = (window.INCUBATOR_API || "").replace(/\/$/, "");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (w) => (w && w.length > 10 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w || "");
const fmt = (n, d = 0) => (n == null || !isFinite(n) ? "0" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d }));
const fmtBig = (n) => {
  if (n == null || !isFinite(n)) return "0";
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return fmt(n, 0);
};
const sol = (n) => (n ? (n < 1 ? Number(n).toFixed(3) : fmt(n, 2)) : "0");
const httpsOnly = (u) => (typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);
const pad = (n) => String(n).padStart(2, "0");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

let S = null;          // last /api/state
let offset = 0;        // server clock minus local clock (ms)
let session = null;    // { token, wallet, expiresAt }
let me = null;
let lastHatchSeen = null;

try { session = JSON.parse(sessionStorage.getItem("inc.session") || "null"); } catch {}
if (session && new Date(session.expiresAt) < new Date()) session = null;

/* ---------------- api ---------------- */
async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  const res = await fetch(API + path, { ...opts, headers, signal: AbortSignal.timeout(9000) });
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

let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3800);
}

/* ---------------- hatchling logos (same code the engine renders) ---------------- */
const mctx = document.createElement("canvas").getContext("2d");
function measure(text, size) {
  mctx.font = `700 ${size}px "Instrument Sans"`;
  const m = mctx.measureText(text);
  const ink = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || 0);
  return ink > 0 ? ink : m.width;
}
const logo = (ticker, id) => hatchlingSvg(ticker, { measure, id });

/* ---------------- the chamber ---------------- */
const chamber = $("#chamber");
const inside = $("#chInside");
const egg = candle($("#candle"), $("#eggSlot"));
if (!egg) chamber.classList.add("no-gl");

function leader() {
  const now = Date.now() + offset;
  const lh = S?.lastHatch;
  if (lh && now - new Date(lh.at).getTime() < 75000) return { kind: "hatched", t: lh.ticker };
  if (S?.live && S.ideas?.length) return { kind: "lead", t: S.ideas[0].ticker };
  const typed = cleanTicker($("#fTicker").value);
  if (typed.length >= 2) return { kind: "typed", t: typed };
  return { kind: "none", t: "" };
}
function paintInside() {
  const l = leader();
  egg?.setText(l.t);
  inside.innerHTML =
    l.kind === "hatched" ? `Hatched <b>$${esc(l.t)}</b> · now on pump.fun`
    : l.kind === "lead" ? `Inside: <b>$${esc(l.t)}</b> · leading this round`
    : l.kind === "typed" ? `Candling <b>$${esc(l.t)}</b> · your draft, not on the board`
    : `Empty shell · type a ticker to candle it`;
}

/* ---------------- clock ---------------- */
function tick() {
  const r = S?.round;
  const now = Date.now() + offset;
  const live = !!(S?.live && r);
  const total = (live ? r.minutes : S?.rules?.roundMinutes || 10) * 60000;
  const left = live ? Math.max(0, new Date(r.endsAt).getTime() - now) : total;
  $("#mm").textContent = pad(Math.floor(left / 60000));
  $("#ss").textContent = pad(Math.floor((left % 60000) / 1000));
  const p = live ? 1 - left / total : 0;
  $("#barFill").style.width = (p * 100).toFixed(2) + "%";
  egg?.setProgress(p, { live });
}
setInterval(tick, 250);

/* ---------------- render ---------------- */
function render(s) {
  const prev = S; S = s;
  const live = !!s.live;
  const rules = s.rules || {};
  const mins = s.round?.minutes || rules.roundMinutes || 10;
  $$("[data-mins]").forEach((el) => (el.textContent = mins));
  const share = Math.round((rules.holderShareBps ?? 7000) / 100);
  $$("[data-share]").forEach((el) => (el.textContent = share + "%"));
  $$("[data-fund]").forEach((el) => (el.textContent = Math.round((rules.launchFundBps ?? 3000) / 100) + "%"));
  $$(".sp-a").forEach((el) => (el.style.flex = share));
  $$(".sp-b").forEach((el) => (el.style.flex = 100 - share));
  $$("[data-r]").forEach((el) => {
    const k = el.dataset.r, v = rules[k];
    if (v == null) return;
    el.textContent = /Hold$/.test(k) ? fmtBig(v) : v;
  });

  // status
  const st = s.engine?.status;
  const isLive = live && st === "live";
  $("#liveDot").classList.toggle("live", isLive);
  $("#chDot").classList.toggle("live", isLive);
  const rid = s.round?.id;
  $("#liveText").textContent = !live ? "Round 1 opens at launch"
    : st === "live" ? `Round ${rid ?? ""} is live` : st === "dry_run" ? "Live, launches switched off" : "Paused";
  $("#chRound").textContent = live && rid ? `Round ${rid}` : "Round 1";
  $("#chState").textContent = !live ? "Opens at launch"
    : !s.round ? "Starting" : s.round.status === "open" ? "Live" : s.round.status === "closing" ? "Counting" : "Hatching";
  $("#clockNote").innerHTML = !live
    ? `Round 1 starts the minute $INCUBATOR launches. Each round runs ${mins} minutes.`
    : !s.round ? "The next round is starting."
    : s.round.status === "open" ? `until Round ${rid} hatches. The top pitch launches at zero.`
    : s.round.status === "closing" ? "Snapshot taken. Counting the backing." : "Launching the winner on pump.fun.";

  // CA
  const ca = s.token?.mint;
  $("#caText").textContent = ca ? short(ca) : "at launch";
  $("#ca").disabled = !ca;

  // chamber top 3
  const ideas = (s.ideas || []).slice();
  const totalW = ideas.reduce((a, i) => a + (i.weight || 0), 0);
  const maxW = Math.max(1, ...ideas.map((i) => i.weight || 0));
  const top = ideas.slice(0, 3);
  const rows = top.map((i, n) => {
    const pct = totalW > 0 ? (i.weight || 0) / totalW : 0;
    const mine = me?.vote === i.id;
    return `<li class="t3"><span class="t3-n">${pad(n + 1)}</span><span class="t3-tk"><b>$${esc(i.ticker)}</b><span>${esc(i.name)}</span></span>
      <span class="t3-pct">${i.weight != null ? (pct * 100).toFixed(0) + "%" : "–"}</span>
      <button class="vb${mine ? " mine" : ""}" type="button" data-vote="${esc(i.id)}">${mine ? "Backed" : "Back"}</button></li>`;
  });
  for (let n = top.length; n < 3; n++) {
    rows.push(`<li class="t3 ghost"><span class="t3-n">${pad(n + 1)}</span><span class="t3-tk"><span>${live ? "Open slot. Pitch to fill it." : n ? "Open slot" : "Top pitches show here once Round 1 opens"}</span></span><span class="t3-pct">–</span><span></span></li>`);
  }
  $("#top3").innerHTML = rows.join("");

  // full board
  $("#boardList").innerHTML = ideas.map((i, n) => boardRow(i, n, maxW, totalW)).join("");
  $("#boardList").hidden = !ideas.length;
  $("#boardEmpty").hidden = !!ideas.length;
  $(".board-cols").hidden = !ideas.length;
  $("#boardEmptyTxt").textContent = live
    ? "No pitches this round yet. The first one shows up here the second it's sent."
    : "Round 1 opens when $INCUBATOR launches. Pitches show up here the second they're sent.";

  // round log (results + mod hides)
  const RL = { hatched: "hatched", no_quorum: "no quorum", no_ideas: "no pitches", waiting_gas: "waiting for gas", launch_failed: "launch failed", dry_run: "won, launches off", daily_cap: "won, daily cap" };
  const rl = s.rounds || [];
  $("#roundsLog").innerHTML = rl.map((r) => `<li><b>Round ${esc(r.id)}</b><span>${r.ticker ? `$${esc(r.ticker)} ` : ""}${esc(RL[r.result] || "nothing hatched")}${r.hidden ? ` · ${esc(r.hidden)} hidden by mods` : ""}</span></li>`).join("");
  $("#logEmpty").hidden = rl.length > 0;

  // hatchery
  const hs = s.hatches || [];
  $("#wall").innerHTML = hs.map((h) => `
    <a class="hcard" href="${esc(httpsOnly(h.pump) || "#")}" target="_blank" rel="noopener">
      <img src="${esc(API + h.logo)}" alt="$${esc(h.ticker)} logo" width="300" height="300" loading="lazy">
      <b>$${esc(h.ticker)}</b>
      <span>${esc(h.name)}</span>
      <span>Round ${esc(h.round)} · by ${esc(short(h.by))}</span>
      <span>${h.costSol != null ? `launch cost ${Number(h.costSol).toFixed(4)} SOL` : "launch cost not read"}</span>
    </a>`).join("");
  $("#wall").hidden = !hs.length;
  $("#wallEmpty").hidden = !!hs.length;

  // fees
  const stt = s.stats || {};
  const dash = (v) => (live ? v : "–");
  $("#sClaimed").textContent = dash(sol(stt.claimedSol));
  $("#sPaid").textContent = dash(sol(stt.paidSol));
  $("#sPayees").textContent = dash(fmt(stt.payees));
  $("#sHatched").textContent = dash(fmt(stt.hatched));
  $("#statsNote").textContent = live
    ? `${stt.roundsClosed ? fmt(stt.roundsClosed) + " rounds closed. " : ""}${stt.owedSol ? sol(stt.owedSol) + " SOL owed, paid out on the next runs." : "Numbers refresh every few seconds."}`
    : "Counts start at launch. Until then there's nothing to count.";

  // links + engine
  const L = s.links || {};
  [["#lPump", L.pump], ["#lDex", L.dex], ["#lX", L.x], ["#lTg", L.telegram], ["#ctaPump", L.pump]].forEach(([id, u]) => {
    const a = $(id), ok = httpsOnly(u);
    a.href = ok || "#"; a.setAttribute("aria-disabled", ok ? "false" : "true");
    if (ok) { a.target = "_blank"; a.rel = "noopener"; }
  });
  $("#engLine").textContent = !live ? "Waiting for the contract address. Launches and payouts switch on after."
    : `Engine ${st === "live" ? "running" : st === "dry_run" ? "running, launches off" : "paused"}. Launches ${s.engine?.launches ? "on" : "off"}, payouts ${s.engine?.payouts ? "on" : "off"}.`;

  formState();
  composer();

  // a new hatch just landed
  const lh = s.lastHatch;
  if (lh && prev && lastHatchSeen && lh.mint !== lastHatchSeen) { egg?.hatch(); toast(`$${lh.ticker} just hatched on pump.fun`); }
  if (lh) lastHatchSeen = lh.mint;
  tick();
}

function boardRow(i, n, maxW, totalW) {
  const mine = me?.vote === i.id;
  const x = httpsOnly(i.x);
  const pct = totalW > 0 ? (i.weight || 0) / totalW : 0;
  return `<div class="brow" role="listitem">
    <span class="b-rank">${pad(n + 1)}</span>
    <div class="b-mid"><span class="b-logo">${logo(i.ticker, "b" + i.id)}</span>
      <div><p class="b-t">$${esc(i.ticker)}<span>${esc(i.name)}</span></p><p>${esc(i.pitch)}</p>
      <small>by ${esc(short(i.by))}${x ? ` · <a href="${esc(x)}" target="_blank" rel="noopener">X post</a>` : ""} · ${i.roundsLeft != null ? esc(i.roundsLeft) + " rounds left" : ""}</small></div></div>
    <div class="b-w">${i.weight != null ? fmtBig(i.weight) : "–"}<small>${fmt(i.votes)} backer${i.votes === 1 ? "" : "s"} · ${(pct * 100).toFixed(1)}%</small>
      <div class="b-bar"><i style="width:${(((i.weight || 0) / maxW) * 100).toFixed(1)}%"></i></div></div>
    <button class="vb${mine ? " mine" : ""}" type="button" data-vote="${esc(i.id)}">${mine ? "Backed" : "Back this"}</button>
  </div>`;
}

/* empty hatchery slots */
const EGG_OUTLINE = `<svg viewBox="0 0 60 80" aria-hidden="true"><path d="M30 3C16 3 5 27 5 48c0 16 11 29 25 29s25-13 25-29C55 27 44 3 30 3Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 4" opacity=".45"/></svg>`;
$("#wallEmpty").innerHTML = Array.from({ length: 6 }, (_, k) => `
  <div class="slot${k ? "" : " first"}"><div class="slot-egg">${EGG_OUTLINE}</div><b>#${String(k + 1).padStart(3, "0")}</b><span>${k ? "Empty" : "Round 1's winner"}</span></div>`).join("");

/* ---------------- state loop ---------------- */
let failing = 0;
async function load() {
  try {
    render(await api("/api/state"));
    failing = 0;
  } catch {
    failing++;
    if (!S) render({ live: false, rules: {}, ideas: [], hatches: [], rounds: [], stats: {}, links: {}, engine: { status: "waiting_for_ca" } });
  }
  setTimeout(load, S?.live ? 5000 : Math.min(30000, 10000 + failing * 5000));
}

/* ---------------- composer ---------------- */
const cleanTicker = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
const slot = (t) => `<span class="var">${esc(t)}</span>`;
let lastLogo = null;
function composer() {
  const ticker = cleanTicker($("#fTicker").value);
  const name = $("#fName").value.trim();
  const pitch = $("#fPitch").value.trim();
  if (ticker !== lastLogo) {
    lastLogo = ticker;
    $("#cLogo").innerHTML = logo(ticker, "c");
    $("#pLogo").innerHTML = logo(ticker, "p");
    $("#sLogo").innerHTML = logo(ticker, "s");
  }
  const tk = ticker ? "$" + ticker : "$TICKER";
  $("#pName").textContent = name || "Coin name";
  $("#pName").classList.toggle("muted", !name);
  $("#pTicker").textContent = tk;
  const roundN = S?.live && S.round?.id ? S.round.id : 1;
  $("#pDesc").innerHTML = `Hatched by $INCUBATOR holders, round ${slot(roundN)}. Pitched by ${me ? esc(short(me.wallet)) : slot("your wallet")}. ${pitch ? esc(pitch) : slot("your pitch")}`;
  $("#pitchCount").textContent = `${[...pitch].length} / 140`;
  $("#logoCap").textContent = ticker.length >= 2
    ? `$${ticker}, drawn by the same code the engine uploads to pump.fun.`
    : "Type a ticker. This is the logo the engine draws and uploads.";
  const png = $("#savePng"), ok = /^[A-Z0-9]{2,10}$/.test(ticker);
  png.href = ok ? `${API}/api/logo/${ticker}.png` : "#";
  png.setAttribute("aria-disabled", ok ? "false" : "true");
  // follow-one-pitch cards
  $("#sTicker").textContent = tk;
  $("#sName").textContent = name || "Coin name";
  $("#sPitch").textContent = pitch || "Your one-line pitch.";
  $("#sBack").textContent = "Back " + tk;
  // the launch call, as the engine would send it
  const str = (v, ph) => (v ? `<span class="s">"${esc(v)}"</span>` : `<span class="var">${esc(ph)}</span>`);
  const desc = `<span class="s">"Hatched by $INCUBATOR holders, round </span><span class="var">${esc(roundN)}</span><span class="s">. Pitched by </span>${me ? `<span class="s">${esc(short(me.wallet))}</span>` : `<span class="var">your wallet</span>`}<span class="s">. ${pitch ? esc(pitch) : ""}</span>${pitch ? "" : `<span class="var">your pitch</span>`}<span class="s">"</span>`;
  const xv = $("#fX").value.trim();
  $("#codeMeta").innerHTML =
`<span class="k">file</span>        ${ticker ? `<span class="s">${esc(ticker)}.png</span>` : `<span class="var">TICKER.png</span>`} <span class="k">(1000×1000, drawn by the engine)</span>
<span class="k">name</span>        ${str(name, "coin name")}
<span class="k">symbol</span>      ${str(ticker, "TICKER")}
<span class="k">description</span> ${desc}
<span class="k">twitter</span>     ${xv ? `<span class="s">"${esc(xv)}"</span>` : `<span class="s">""</span>`}
<span class="k">website</span>     <span class="s">"the $INCUBATOR site"</span>
<span class="k">showName</span>    <span class="s">"true"</span>`;
  $("#codeCreate").innerHTML =
`{
  <span class="k">"action"</span>: <span class="s">"create"</span>,
  <span class="k">"tokenMetadata"</span>: { <span class="k">"name"</span>: ${str(name, "coin name")}, <span class="k">"symbol"</span>: ${str(ticker, "TICKER")}, <span class="k">"uri"</span>: <span class="var">metadataUri from step 1</span> },
  <span class="k">"mint"</span>: <span class="var">fresh keypair</span>,
  <span class="k">"denominatedInSol"</span>: <span class="s">"true"</span>,
  <span class="k">"amount"</span>: <span class="n">0</span>,
  <span class="k">"pool"</span>: <span class="s">"pump"</span>
}`;
  paintInside();
}
["#fName", "#fTicker", "#fPitch", "#fX"].forEach((id) => $(id).addEventListener("input", (e) => {
  if (id === "#fTicker") e.target.value = cleanTicker(e.target.value);
  composer();
}));

function formState() {
  const live = !!S?.live;
  const b = $("#fGo");
  b.textContent = !live ? "Pitching opens at launch" : !me ? "Connect to pitch" : "Submit pitch";
  b.disabled = !live || (me && !me.canSubmit);
  const m = $("#fMsg");
  if (!m.dataset.sticky) {
    m.className = "form-msg";
    m.textContent = !live ? `Hold ${fmtBig(S?.rules?.submitMinHold ?? 1e6)} $INCUBATOR to pitch once Round 1 opens.`
      : !me ? `Pitching takes ${fmtBig(S.rules?.submitMinHold ?? 1e6)} $INCUBATOR. Sign in with a message, no transaction.`
      : !me.canSubmit ? me.why || "You can't pitch right now." : "";
  }
}

$("#pform").addEventListener("submit", async (e) => {
  e.preventDefault();
  const m = $("#fMsg");
  if (!S?.live) return;
  if (!me) return openWallets();
  const body = { ticker: cleanTicker($("#fTicker").value), name: $("#fName").value.trim(), pitch: $("#fPitch").value.trim() };
  const x = $("#fX").value.trim(); if (x) body.x = x;
  const fail = (t) => { m.dataset.sticky = "1"; setTimeout(() => delete m.dataset.sticky, 6000); m.className = "form-msg err"; m.textContent = t; };
  if (!/^[A-Z0-9]{2,10}$/.test(body.ticker)) return fail("Ticker: 2 to 10 letters or digits.");
  if (!body.name || !body.pitch) return fail("Add a name and a one-line pitch.");
  $("#fGo").disabled = true;
  try {
    await api("/api/ideas", { method: "POST", body: JSON.stringify(body) });
    m.dataset.sticky = "1"; m.className = "form-msg ok"; m.textContent = `$${body.ticker} is on the board.`;
    setTimeout(() => delete m.dataset.sticky, 6000);
    $("#pform").reset(); composer();
    await Promise.all([loadMe(), api("/api/state").then(render)]);
  } catch (err) {
    fail(err.message);
  } finally { formState(); }
});

/* ---------------- vote ---------------- */
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-vote]"); if (!b) return;
  if (!S?.live) return;
  if (!me) return openWallets();
  const id = Number(b.dataset.vote);
  try {
    if (me.vote === id) await api("/api/vote", { method: "DELETE" });
    else await api("/api/vote", { method: "POST", body: JSON.stringify({ ideaId: id }) });
    await loadMe();
  } catch (err) { toast(err.message); }
});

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
    : `<p class="muted">No Solana wallet in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's browser.</p>`;
  $$("#wlist [data-w]").forEach((b) => b.addEventListener("click", () => signIn(list[+b.dataset.w])));
  $("#wmodal").hidden = false;
}
async function signIn(w) {
  const msg = $("#wMsg");
  try {
    msg.textContent = "Connecting…";
    const r = await w.p.connect();
    const wallet = (r?.publicKey || w.p.publicKey).toString();
    msg.textContent = "Check your wallet and sign the message.";
    const { message, nonce } = await api(`/api/auth/nonce?wallet=${encodeURIComponent(wallet)}`);
    const signed = await w.p.signMessage(new TextEncoder().encode(message), "utf8");
    const sig = signed?.signature || signed;
    const out = await api("/api/auth/verify", { method: "POST", body: JSON.stringify({ wallet, nonce, signature: b58(new Uint8Array(sig)) }) });
    session = out; sessionStorage.setItem("inc.session", JSON.stringify(out));
    $("#wmodal").hidden = true;
    await loadMe();
    toast(`Signed in as ${short(wallet)}`);
  } catch (e) {
    msg.className = "form-msg err";
    msg.textContent = e?.status ? e.message : e?.code === 4001 || /reject/i.test(e?.message || "") ? "You cancelled the signature." : "Sign-in didn't work. Sign-in opens with Round 1.";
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
  if (S) render(S);
}
function paintMe() {
  $("#connect").textContent = me ? short(me.wallet) : innerWidth < 720 ? "Connect" : "Connect wallet";
  $("#mine").hidden = !me;
  if (me) {
    $("#mWallet").textContent = short(me.wallet);
    $("#mBal").textContent = me.balance == null ? "–" : fmtBig(me.balance);
    $("#mOwed").textContent = sol(me.owedSol); $("#mPaid").textContent = sol(me.paidSol);
  }
  formState(); composer();
}
$("#connect").addEventListener("click", () => (me ? confirm("Sign out?") && signOut() : openWallets()));
$("#wClose").addEventListener("click", () => ($("#wmodal").hidden = true));
$("#wmodal").addEventListener("click", (e) => { if (e.target.id === "wmodal") $("#wmodal").hidden = true; });
addEventListener("keydown", (e) => { if (e.key === "Escape") $("#wmodal").hidden = true; });
$("#ca").addEventListener("click", async () => {
  const ca = S?.token?.mint; if (!ca) return;
  try { await navigator.clipboard.writeText(ca); toast("Contract address copied"); } catch { toast(ca); }
});

/* ---------------- nav ---------------- */
function navTheme() {
  const nav = $("#nav"), y = nav.offsetHeight / 2;
  const under = document.elementsFromPoint(innerWidth / 2, y).find((el) => !el.closest(".nav"));
  nav.classList.toggle("dark", !!under?.closest("[data-dark], .chamber"));
  nav.classList.toggle("solid", scrollY > 8);
}
addEventListener("scroll", navTheme, { passive: true });
addEventListener("resize", navTheme);

/* ---------------- motion: one entrance, smooth scroll ---------------- */
function enter() {
  if (!window.gsap || reduce) return;
  gsap.timeline({ defaults: { ease: "expo.out" } })
    .from(".hero-copy > *", { y: 18, opacity: 0, duration: 0.9, stagger: 0.06 }, 0.05)
    .from(".chamber", { opacity: 0, scale: 0.985, duration: 1.1 }, 0)
    .from(".composer", { y: 26, opacity: 0, duration: 0.9 }, 0.2);
}
function smooth() {
  if (!window.Lenis || reduce) return;
  const lenis = new Lenis({ lerp: 0.12 });
  window.__lenis = lenis;
  if (window.gsap) { gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }
  $$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
    const id = a.getAttribute("href"); if (id.length < 2) return;
    const el = $(id); if (!el) return; e.preventDefault();
    const navH = $("#nav").offsetHeight;
    lenis.scrollTo(el, { offset: id === "#top" ? 0 : -(navH + 12) });
    if (id === "#composer") setTimeout(() => $("#fName").focus({ preventScroll: true }), 900);
  }));
}

/* ---------------- boot ---------------- */
composer();
document.fonts?.ready.then(() => { lastLogo = null; composer(); const t = leader().t; egg?.setText(""); egg?.setText(t); });
smooth(); enter(); navTheme(); tick();
load(); loadMe();
window.__inc = { render, get state() { return S; } };
