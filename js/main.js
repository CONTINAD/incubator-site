/* $INCUBATOR front end. Everything shown comes from /api/state. No demo data. */
const API = (window.INCUBATOR_API || "").replace(/\/$/, "");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (w) => (w ? `${w.slice(0, 4)}…${w.slice(-4)}` : "");
const fmt = (n, d = 0) => (n == null || !isFinite(n) ? "0" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const fmtBig = (n) => {
  if (n == null || !isFinite(n)) return "0";
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return fmt(n, 0);
};
const sol = (n) => (n ? (n < 1 ? Number(n).toFixed(3) : fmt(n, 2)) : "0");
const httpsOnly = (u) => (typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);

let S = null;            // last state
let offset = 0;          // server clock minus local clock (ms)
let session = null;      // { token, wallet }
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

/* ---------------- toast ---------------- */
let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3800);
}

/* ---------------- giant wordmark fit ---------------- */
function fitWord() {
  const span = $("#word"), hero = $(".hero");
  span.style.fontSize = "100px";
  const r = document.createRange(); r.selectNodeContents(span);
  const w = r.getBoundingClientRect().width;
  const target = hero.clientWidth * (innerWidth < 900 ? 0.94 : 0.965);
  const fs = Math.min(100 * target / w, 420);
  span.style.fontSize = fs + "px";
  hero.style.setProperty("--word-pad", Math.round(fs * 0.66) + "px");
}

/* ---------------- egg ---------------- */
const egg = $("#egg");
let eggStage = 0;
function setEgg(n) {
  if (n === eggStage) return;
  eggStage = n;
  $$(".egg .st").forEach((im) => im.classList.toggle("on", +im.dataset.st === n));
}
function wobble(strong) {
  egg.classList.remove("wob", "wob2"); void egg.offsetWidth;
  egg.classList.add(strong ? "wob2" : "wob");
}
function flakes(count = 9) {
  const box = $("#flakes");
  const w = box.clientWidth, h = box.clientHeight;
  for (let i = 0; i < count; i++) {
    const f = document.createElement("i");
    const x0 = w * (0.42 + Math.random() * 0.16), y0 = h * (0.34 + Math.random() * 0.12);
    f.style.left = x0 + "px"; f.style.top = y0 + "px";
    box.appendChild(f);
    const dx = (Math.random() - 0.5) * w * 0.7, up = h * (0.12 + Math.random() * 0.18);
    const T = 0.9 + Math.random() * 0.5;
    const spin = (Math.random() - 0.5) * 720, sc = 0.6 + Math.random() * 0.8, t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / (T * 1000));
      const y = -up * 4 * p * (1 - p) + h * 0.22 * p * p;   // up, then down
      f.style.transform = `translate(${dx * p}px,${y}px) rotate(${spin * p}deg) scale(${sc})`;
      f.style.opacity = p > 0.75 ? String((1 - p) * 4) : "1";
      if (p < 1) requestAnimationFrame(step); else f.remove();
    };
    requestAnimationFrame(step);
  }
}
egg.addEventListener("click", () => {
  wobble(true);
  flakes(eggStage >= 1 ? 8 : 4);
});

/* ---------------- clock + stage ---------------- */
function tick() {
  const r = S?.round;
  const now = Date.now() + offset;
  let left, total;
  if (S?.live && r) {
    total = (r.minutes || 10) * 60000;
    left = Math.max(0, new Date(r.endsAt).getTime() - now);
  } else {
    total = (S?.rules?.roundMinutes || 10) * 60000;
    left = total;
  }
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  $("#mm").textContent = String(mm).padStart(2, "0");
  $("#ss").textContent = String(ss).padStart(2, "0");
  $("#footClock").textContent = `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  const p = S?.live && r ? 1 - left / total : 0;
  $("#barFill").style.width = (p * 100).toFixed(2) + "%";

  // the egg follows the clock; it shows the hatch for the first minute after a launch
  const lh = S?.lastHatch;
  const justHatched = lh && now - new Date(lh.at).getTime() < 75000;
  if (justHatched) setEgg(3);
  else if (!S?.live || !r) setEgg(0);
  else if (r.status !== "open") setEgg(2);
  else setEgg(p < 0.55 ? 0 : p < 0.86 ? 1 : 2);

  const tag = $("#hatchTag");
  if (justHatched) { tag.hidden = false; $("#hatchTicker").textContent = "$" + lh.ticker; }
  else tag.hidden = true;

  // nervous egg near zero
  if (S?.live && r && r.status === "open" && left < 60000 && left > 0 && Math.floor(now / 1000) % (left < 15000 ? 2 : 5) === 0 && !tick.lastWob?.[Math.floor(now / 1000)]) {
    tick.lastWob = { [Math.floor(now / 1000)]: 1 };
    wobble(left < 15000);
  }
}
setInterval(tick, 250);
// idle wobble so people see it's alive and tappable
setInterval(() => { if (!document.hidden && (!S?.live)) wobble(false); }, 6500);

/* ---------------- render ---------------- */
function render(s) {
  const prev = S; S = s;
  const live = !!s.live;
  const rules = s.rules || {};
  const mins = rules.roundMinutes || 10;
  $("#minsH").textContent = mins;
  const share = Math.round((rules.holderShareBps ?? 7000) / 100) + "%";
  $("#shareH").textContent = share; $("#shareF").textContent = share;

  // status pill
  const dot = $("#liveDot");
  dot.classList.toggle("live", live && s.engine?.status === "live");
  $("#liveText").textContent = !live ? "Opens at launch"
    : s.engine?.status === "live" ? `Round ${s.round?.id ?? ""} is live`
    : s.engine?.status === "dry_run" ? "Live, launches switched off" : "Paused";

  // CA
  const ca = s.token?.mint;
  $("#caText").textContent = ca ? short(ca) : "soon";
  $("#ca").disabled = !ca;
  $("#ca").title = ca ? "Copy contract address" : "";

  // round card
  $("#roundLbl").textContent = live && s.round ? `Round ${s.round.id}` : "Round 1";
  $("#roundState").textContent = !live ? "starts when $INCUBATOR launches"
    : !s.round ? "starting"
    : s.round.status === "open" ? "hatches in" : s.round.status === "closing" ? "counting votes" : "hatching";

  const ideas = (s.ideas || []).slice();
  const maxW = Math.max(1, ...ideas.map((i) => i.weight || 0));
  const totalW = ideas.reduce((a, i) => a + (i.weight || 0), 0);
  const top = ideas.slice(0, 3);
  $("#topVotes").innerHTML = top.map((i, n) => voteRow(i, n, totalW)).join("");
  $("#topEmpty").hidden = top.length > 0;
  $("#topEmpty").textContent = live
    ? "No pitches yet this round. Yours could be the first."
    : "No pitches yet. The first one goes up the minute the nest opens.";

  // last hatched
  const lh = s.lastHatch;
  $("#lastRow").innerHTML = lh
    ? `<img src="${esc(API + lh.logo)}" alt="" width="36" height="36"><span><a href="${esc(httpsOnly(lh.pump) || "#")}" target="_blank" rel="noopener">$${esc(lh.ticker)}</a> · ${esc(lh.name)}<br><span class="muted">Round ${esc(lh.round)} · pitched by ${esc(short(lh.by))}</span></span>`
    : `<span class="muted">Nothing hatched yet.</span>`;

  // full board
  $("#board").innerHTML = ideas.map((i, n) => boardRow(i, n, maxW, totalW, s.round)).join("");
  $("#board").hidden = ideas.length === 0;
  $("#boardEmpty").hidden = ideas.length > 0;

  // hatched grid
  const hs = s.hatches || [];
  $("#hgrid").innerHTML = hs.map((h) => `
    <a class="hcard" href="${esc(httpsOnly(h.pump) || "#")}" target="_blank" rel="noopener">
      <img src="${esc(API + h.logo)}" alt="$${esc(h.ticker)} logo" width="300" height="300" loading="lazy">
      <b>$${esc(h.ticker)}</b>
      <span>${esc(h.name)} · round ${esc(h.round)}</span>
      <span>pitched by ${esc(short(h.by))}</span>
    </a>`).join("");
  $("#hgrid").hidden = hs.length === 0;
  $("#hempty").hidden = hs.length > 0;
  const RL = { hatched: "hatched", no_quorum: "no quorum", no_ideas: "no pitches", waiting_gas: "waiting for gas", launch_failed: "launch failed", dry_run: "won, launches off", daily_cap: "won, daily cap reached" };
  $("#roundsLog").innerHTML = (s.rounds || []).map((r) =>
    `<li>Round <b>${esc(r.id)}</b> · ${r.ticker ? `<b>$${esc(r.ticker)}</b> ` : ""}${esc(RL[r.result] || "nothing hatched")}${r.hidden ? ` · ${esc(r.hidden)} hidden by mods` : ""}</li>`).join("");

  // stats
  const st = s.stats || {};
  const dash = (v) => (live ? v : "–");
  $("#sClaimed").textContent = dash(sol(st.claimedSol));
  $("#sPaid").textContent = dash(sol(st.paidSol));
  $("#sPayees").textContent = dash(fmt(st.payees));
  $("#sHatched").textContent = dash(fmt(st.hatched));

  // rules
  $$("[data-r]").forEach((el) => {
    const k = el.dataset.r, v = rules[k];
    if (v == null) return;
    el.textContent = /Hold$/.test(k) ? fmtBig(v) : v;
  });
  $("#pitchRule").textContent = rules.submitMinHold
    ? `Hold ${fmtBig(rules.submitMinHold)} $INCUBATOR to pitch. One pitch per wallet per ${(rules.submitCooldownMinutes || 60) === 60 ? "hour" : (rules.submitCooldownMinutes + " minutes")}.`
    : "Hold $INCUBATOR to pitch. One pitch per wallet per hour.";

  // links
  const L = s.links || {};
  [["#lPump", L.pump], ["#lDex", L.dex], ["#lX", L.x], ["#lTg", L.telegram]].forEach(([id, u]) => {
    const a = $(id), ok = httpsOnly(u);
    a.href = ok || "#"; a.setAttribute("aria-disabled", ok ? "false" : "true");
    if (ok) { a.target = "_blank"; a.rel = "noopener"; }
  });

  // form state
  formState();

  // a new hatch just landed
  if (lh && prev && lastHatchSeen && lh.mint !== lastHatchSeen) { wobble(true); flakes(14); toast(`$${lh.ticker} just hatched on pump.fun`); }
  if (lh) lastHatchSeen = lh.mint;
  tick();
}

function voteRow(i, n, totalW) {
  const pct = totalW > 0 ? (i.weight || 0) / totalW : 0;
  const mine = me?.vote === i.id;
  return `<li class="vrow">
    <span class="fill" style="width:${(pct * 100).toFixed(1)}%"></span>
    <span class="vrank">${n + 1}</span>
    <span class="vname"><b>$${esc(i.ticker)}</b><span>${esc(i.name)}${i.weight != null ? ` · ${(pct * 100).toFixed(0)}%` : ""}</span></span>
    <button class="vbtn${mine ? " mine" : ""}" type="button" data-vote="${esc(i.id)}">${mine ? "Backed" : "Back"}</button>
  </li>`;
}
function boardRow(i, n, maxW, totalW, round) {
  const mine = me?.vote === i.id;
  const x = httpsOnly(i.x);
  const pct = totalW > 0 ? (i.weight || 0) / totalW : 0;
  return `<div class="brow" role="listitem">
    <span class="b-rank">${String(n + 1).padStart(2, "0")}</span>
    <span class="b-tk">$${esc(i.ticker)}</span>
    <div class="b-mid"><b>${esc(i.name)}</b><p>${esc(i.pitch)}</p>
      <small>pitched by ${esc(short(i.by))}${x ? ` · <a href="${esc(x)}" target="_blank" rel="noopener">X</a>` : ""}</small></div>
    <div class="b-w">${i.weight != null ? fmtBig(i.weight) : "–"} <small>${fmt(i.votes)} backer${i.votes === 1 ? "" : "s"} · ${(pct * 100).toFixed(1)}%</small>
      <div class="b-wbar"><i style="width:${((i.weight || 0) / maxW * 100).toFixed(1)}%"></i></div></div>
    <div class="b-act"><button class="vbtn${mine ? " mine" : ""}" type="button" data-vote="${esc(i.id)}">${mine ? "Backed" : "Back this"}</button></div>
  </div>`;
}

/* ---------------- state loop ---------------- */
let failing = 0;
async function load() {
  try {
    const s = await api("/api/state");
    failing = 0;
    render(s);
  } catch (e) {
    failing++;
    if (!S) render({ live: false, rules: {}, ideas: [], hatches: [], rounds: [], stats: {}, links: {}, engine: { status: "waiting_for_ca" } });
  }
  setTimeout(load, S?.live ? 5000 : Math.min(30000, 10000 + failing * 5000));
}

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
  else if (window.backpack?.isBackpack) out.push({ name: "Backpack", p: window.backpack });
  if (!out.length && window.solana) out.push({ name: "Solana wallet", p: window.solana });
  return out;
}
function openWallets() {
  const list = providers();
  $("#wMsg").textContent = ""; $("#wMsg").className = "form-msg";
  $("#wlist").innerHTML = list.length
    ? list.map((w, i) => `<button class="wbtn" type="button" data-w="${i}">${esc(w.name)} <small>sign a message</small></button>`).join("")
    : `<p class="muted">No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or open this page inside your wallet's browser.</p>`;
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
    msg.textContent = e?.status ? e.message : e?.code === 4001 || /reject/i.test(e?.message || "") ? "You cancelled the signature." : "Sign-in didn't work. The nest may not be open yet.";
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
  const b = $("#connect");
  b.textContent = me ? short(me.wallet) : "Connect";
  $("#mine").hidden = !me;
  if (me) {
    $("#mWallet").textContent = short(me.wallet);
    $("#mBal").textContent = me.balance == null ? "–" : fmtBig(me.balance);
    $("#mOwed").textContent = sol(me.owedSol); $("#mPaid").textContent = sol(me.paidSol);
  }
  formState();
}
$("#connect").addEventListener("click", () => (me ? (confirm("Sign out?") && signOut()) : openWallets()));
$("#wClose").addEventListener("click", () => ($("#wmodal").hidden = true));
$("#wmodal").addEventListener("click", (e) => { if (e.target.id === "wmodal") $("#wmodal").hidden = true; });
addEventListener("keydown", (e) => { if (e.key === "Escape") $("#wmodal").hidden = true; });

$("#ca").addEventListener("click", async () => {
  const ca = S?.token?.mint; if (!ca) return;
  try { await navigator.clipboard.writeText(ca); toast("Contract address copied"); } catch { toast(ca); }
});

/* ---------------- pitch ---------------- */
function formState() {
  const live = !!S?.live;
  const ok = live && (!me || me.canSubmit);
  ["#fTicker", "#fName", "#fPitch", "#fX"].forEach((id) => ($(id).disabled = !live));
  $("#fGo").disabled = !live;
  const m = $("#fMsg");
  if (!m.dataset.sticky) {
    m.className = "form-msg";
    m.textContent = !live ? "Pitching opens when $INCUBATOR launches."
      : !me ? "Connect your wallet to pitch."
      : !ok ? (me.why || "You can't pitch right now.") : "";
  }
}
$("#mTicker").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
$("#mini").addEventListener("submit", (e) => {
  e.preventDefault();
  if ($("#mTicker").value) $("#fTicker").value = $("#mTicker").value;
  if ($("#mName").value) $("#fName").value = $("#mName").value;
  const el = $("#pitch"), off = -(parseInt(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) + 16);
  if (window.__lenis) window.__lenis.scrollTo(el, { offset: off }); else el.scrollIntoView({ behavior: "smooth" });
  setTimeout(() => { const t = !$("#fTicker").value ? "#fTicker" : !$("#fName").value ? "#fName" : "#fPitch"; if (!$(t).disabled) $(t).focus({ preventScroll: true }); }, 900);
});
$("#fTicker").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
$("#pform").addEventListener("submit", async (e) => {
  e.preventDefault();
  const m = $("#fMsg");
  if (!S?.live) return;
  if (!me) return openWallets();
  const body = { ticker: $("#fTicker").value.trim(), name: $("#fName").value.trim(), pitch: $("#fPitch").value.trim() };
  const x = $("#fX").value.trim(); if (x) body.x = x;
  if (!/^[A-Z0-9]{2,10}$/.test(body.ticker)) { m.className = "form-msg err"; m.textContent = "Ticker: 2 to 10 letters or digits."; return; }
  if (!body.name || !body.pitch) { m.className = "form-msg err"; m.textContent = "Add a name and a one-line pitch."; return; }
  $("#fGo").disabled = true;
  try {
    await api("/api/ideas", { method: "POST", body: JSON.stringify(body) });
    m.dataset.sticky = "1"; m.className = "form-msg ok"; m.textContent = `$${body.ticker} is in the clutch.`;
    setTimeout(() => delete m.dataset.sticky, 6000);
    $("#pform").reset(); wobble(true); flakes(6);
    await Promise.all([loadMe(), api("/api/state").then(render)]);
  } catch (err) {
    m.dataset.sticky = "1"; setTimeout(() => delete m.dataset.sticky, 6000);
    m.className = "form-msg err"; m.textContent = err.message;
  } finally { $("#fGo").disabled = !S?.live; }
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
    await loadMe(); wobble(false);
  } catch (err) { toast(err.message); }
});

/* ---------------- nav colour ---------------- */
function navTheme() {
  const nav = $("#nav"), y = nav.offsetHeight / 2;
  const at = document.elementsFromPoint(innerWidth / 2, y).find((el) => el.closest("section, footer") && !el.closest(".nav"));
  const sec = at?.closest("section, footer");
  const dark = sec?.classList.contains("hatched");
  nav.classList.toggle("dark", !!dark);
  nav.classList.toggle("solid", scrollY > 40);
  const bg = sec ? getComputedStyle(sec).backgroundColor : "transparent";
  nav.style.setProperty("--navbg", bg === "rgba(0, 0, 0, 0)" ? "var(--shell)" : bg);
}
addEventListener("scroll", navTheme, { passive: true });

/* ---------------- motion ---------------- */
function enter() {
  if (!window.gsap || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from("#word", { yPercent: 70, duration: 1.2 })
    .from(".egg-stage", { y: -60, scale: 0.92, opacity: 0, duration: 1.0, ease: "back.out(1.6)" }, 0.15)
    .from(".hero-l > *", { y: 24, opacity: 0, duration: 0.8, stagger: 0.07 }, 0.25)
    .from(".round", { y: 30, opacity: 0, duration: 0.9 }, 0.35)
    .add(() => wobble(true), 1.1);
  if (window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".egg-stage", { yPercent: -8, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });
    $$(".step").forEach((st, i) => gsap.from(st.querySelector("figure"), {
      y: 40, opacity: 0, duration: 0.9, ease: "expo.out", delay: i * 0.08,
      scrollTrigger: { trigger: ".steps", start: "top 80%" } }));
  }
}
function smooth() {
  if (!window.Lenis || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const lenis = new Lenis({ lerp: 0.12 });
  window.__lenis = lenis;
  if (window.gsap) { gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); lenis.on("scroll", () => window.ScrollTrigger?.update()); }
  $$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
    const id = a.getAttribute("href"); if (id.length < 2) return;
    const el = $(id); if (!el) return; e.preventDefault();
    lenis.scrollTo(el, { offset: id === "#top" ? 0 : -(parseInt(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) + 16) });
  }));
}

/* ---------------- boot ---------------- */
document.fonts?.ready.then(() => { fitWord(); window.ScrollTrigger?.refresh(); });
fitWord();
addEventListener("resize", () => { fitWord(); navTheme(); });
smooth(); enter(); navTheme(); tick();
load(); loadMe();
