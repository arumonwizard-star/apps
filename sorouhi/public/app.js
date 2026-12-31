import { STEP, WD, ymd, utc, addDays, today, wday, md, hm, label, slotKey, need, people, rank, split, hit, parseIcs } from "./logic.js";
const VER = "0.1";
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");

// ---------- 小さな道具 ----------
function h(tag, a = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return e;
}
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
let toastT;
const toast = (t) => { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove("on"), 1300); };
let loads = 0;
async function loading(p) {
  loads++; const t = setTimeout(() => document.body.classList.add("load"), 150);
  try { return await p; } finally { clearTimeout(t); if (!--loads) document.body.classList.remove("load"); }
}
async function api(path, method = "GET", body, key) {
  const r = await fetch("/api/" + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(key ? { "x-key": key } : {}) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.msg || "error"), { status: r.status });
  return j;
}
// 戻せない操作は2回押し
function danger(text, sure, fn) {
  let t; const b = h("button", { onclick() { if (b.classList.contains("armed")) { clearTimeout(t); off(); fn(); } else { b.classList.add("armed"); b.textContent = sure; t = setTimeout(off, 4000); } } }, text);
  const off = () => { b.classList.remove("armed"); b.textContent = text; };
  return b;
}
const seg = (cls, opts, cur, fn) => h("div", { class: "seg " + cls }, opts.map(([v, t]) => h("button", { class: v === cur ? "on" : "", "aria-pressed": String(v === cur), onclick(e) { for (const b of e.currentTarget.parentNode.children) { const on = b === e.currentTarget; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); } fn(v); } }, t)));
const times = (a, b) => { const o = []; for (let m = a; m <= b; m += STEP) o.push(m); return o; };
const select = (opts, cur, fn, name) => h("select", { "aria-label": name, onchange(e) { fn(+e.target.value); } }, opts.map(([v, t]) => h("option", { value: v, selected: v === cur }, t)));
const timeSel = (a, b, cur, fn, name) => select(times(a, b).map((m) => [m, hm(m)]), cur, fn, name);
function modal(title, ...kids) {
  const d = h("dialog", { "aria-label": title, onclick(e) { if (e.target === d) d.close(); }, onclose() { d.remove(); } }, h("h1", {}, title), kids);
  document.body.append(d); d.showModal(); document.activeElement?.blur?.();
  return d;
}
const shake = (e) => { e.classList.remove("err"); void e.offsetWidth; e.classList.add("err"); e.focus(); };
const onEnter = (fn) => (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); fn(); } };
document.addEventListener("click", (e) => { if (e.detail) e.target.closest?.("button")?.blur(); });

// ---------- 予定の一覧（この端末が作った・開いたもの） ----------
const mine = () => store.get("events", []);
const keyOf = (id) => mine().find((e) => e.id === id)?.key || "";
function remember(id, patch) {
  const l = mine(), i = l.findIndex((e) => e.id === id), o = { ...(i >= 0 ? l[i] : { id }), ...patch };
  if (i >= 0) l[i] = o; else l.unshift(o);
  store.set("events", l.slice(0, 100));
}
const forget = (id) => { store.set("events", mine().filter((e) => e.id !== id)); store.del("draft:" + id); store.del("me:" + id); };

// ---------- 画面の切り替え ----------
let stop = null;
function go(path, replace) { history[replace ? "replaceState" : "pushState"](null, "", path); route(); }
addEventListener("popstate", () => route());
function route() {
  stop?.(); stop = null; document.querySelectorAll("dialog").forEach((d) => d.close()); scrollTo(0, 0);
  const m = location.pathname.match(/^\/e\/([a-z0-9]{12})$/);
  if (m) {
    const k = location.hash.match(/^#k=([a-z0-9]{24})$/)?.[1];
    if (k) { remember(m[1], { key: k }); history.replaceState(null, "", location.pathname); }
    return eventPage(m[1]);
  }
  if (location.pathname === "/new") return newPage();
  home();
}
function home() {
  document.title = "ソロウヒ";
  const l = mine();
  app.replaceChildren(h("div", { class: "top" }, h("h1", {}, "ソロウヒ")),
    l.length ? h("div", { class: "list" }, l.map((e) => h("button", { class: "item", onclick: () => go("/e/" + e.id) }, h("b", { class: "grow" }, e.title || "無題"), e.when ? h("span", { class: "tag", style: "font-size:13px" }, e.when) : null, e.key ? h("span", { class: "chip" }, "管理") : null))) : h("div", { class: "empty" }, "予定なし"),
    h("div", { class: "ver" }, VER), h("div", { class: "foot" }, h("button", { class: "main", onclick: () => go("/new") }, "新規作成")));
}

// ---------- 日付の選択（なぞって複数選択） ----------
function datePicker(sel, onchange) {
  let cur = ([...sel].sort()[0] || today()).slice(0, 7);
  const box = h("div", { class: "cal" });
  const shift = (n) => { const [y, m] = cur.split("-").map(Number); cur = ymd(Date.UTC(y, m - 1 + n, 1)).slice(0, 7); draw(); };
  function draw() {
    const first = cur + "-01", days = [], t = today();
    for (let d = first; d.slice(0, 7) === cur; d = addDays(d, 1)) days.push(d);
    const g = h("div", { class: "days" }, [...WD].map((w, i) => h("span", { class: "h" + (i === 0 ? " sun" : i === 6 ? " sat" : "") }, w)), Array(wday(first)).fill(0).map(() => h("i")),
      days.map((d) => h("span", { class: [sel.has(d) ? "on" : "", d < t && !sel.has(d) ? "past" : "", wday(d) === 0 ? "sun" : wday(d) === 6 ? "sat" : ""].join(" "), "data-d": d }, +d.slice(8))));
    let from = null, add, base;
    const at = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-d]")?.dataset.d;
    const paint = (to) => {
      const [a, b] = from < to ? [from, to] : [to, from];
      for (const el of g.querySelectorAll("[data-d]")) {
        const d = el.dataset.d, on = d >= a && d <= b && (d >= t || base.has(d)) ? add : base.has(d);
        el.classList.toggle("on", on); on ? sel.add(d) : sel.delete(d);
      }
    };
    g.addEventListener("pointerdown", (e) => { const d = at(e); if (!d || (d < t && !sel.has(d))) return; from = d; add = !sel.has(d); base = new Set(sel); g.setPointerCapture(e.pointerId); paint(d); });
    g.addEventListener("pointermove", (e) => { if (!from) return; const d = at(e); if (d) paint(d); });
    const end = () => { if (from) { from = null; onchange?.(); } };
    g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
    box.replaceChildren(h("div", { class: "month" }, h("button", { class: "ghost", "aria-label": "前月", onclick: () => shift(-1) }, "‹"), `${+cur.slice(0, 4)}年${+cur.slice(5)}月`, h("button", { class: "ghost", "aria-label": "翌月", onclick: () => shift(1) }, "›")), g);
  }
  draw();
  return { el: box, draw };
}

// ---------- 作成・編集フォーム ----------
function form(ev, submitText, onsubmit) {
  const s = ev ? structuredClone(ev) : { title: "", mode: "paint", dates: [], start: 600, end: 1320, need: 120, slots: [], members: [], required: [] };
  const sel = new Set(s.dates || []), req = new Set(s.required), pickS = { s: 1080, e: 1260 };
  s.slots ||= [];
  const title = h("input", { value: s.title, maxLength: 60, placeholder: "予定名", "aria-label": "予定名", style: "width:100%", autocomplete: "off" });
  const when = h("div"), mem = h("div");
  function drawWhen() {
    const dp = datePicker(sel);
    if (s.mode === "paint") {
      const nd = h("span"), draw = () => {
        s.need = Math.min(s.need, s.end - s.start);
        nd.replaceChildren(select(times(30, s.end - s.start).map((m) => [m, need(m)]), s.need, (v) => (s.need = v), "所要時間"));
        rg.replaceChildren(timeSel(0, s.end - 30, s.start, (v) => { s.start = v; draw(); }, "開始"), "–", timeSel(s.start + 30, 1440, s.end, (v) => { s.end = v; draw(); }, "終了"));
      }, rg = h("span", { class: "row" });
      draw();
      when.replaceChildren(h("h2", {}, "日付"), dp.el, h("div", { class: "row wrap", style: "gap:24px" }, h("div", {}, h("h2", {}, "時間帯"), rg), h("div", {}, h("h2", {}, "所要時間"), nd)));
    } else {
      const rg = h("span", { class: "row" }), list = h("div", { class: "row wrap", style: "margin-top:12px" });
      const drawR = () => rg.replaceChildren(timeSel(0, 1410, pickS.s, (v) => { const w = pickS.e - pickS.s; pickS.s = v; pickS.e = Math.min(1440, v + w); drawR(); }, "開始"), "–", timeSel(pickS.s + 30, 1440, pickS.e, (v) => (pickS.e = v), "終了"));
      const drawL = () => list.replaceChildren(...s.slots.map((x) => h("span", { class: "chip" }, `${label(x.d)} ${hm(x.s)}–${hm(x.e)}`, h("button", { class: "ghost", style: "min-height:34px;padding:0 4px", "aria-label": "候補を削除", onclick() { s.slots = s.slots.filter((y) => y !== x); drawL(); } }, "×"))));
      const addB = h("button", { onclick() {
        if (!sel.size) return toast("日付なし");
        for (const d of [...sel].sort()) if (!s.slots.some((y) => y.d === d && y.s === pickS.s && y.e === pickS.e)) s.slots.push({ d, s: pickS.s, e: pickS.e });
        s.slots.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.s - b.s)); sel.clear(); dp.draw(); drawL();
      } }, "候補追加");
      drawR(); drawL();
      when.replaceChildren(h("h2", {}, "候補"), dp.el, h("div", { class: "row wrap", style: "margin-top:12px" }, rg, addB), list);
    }
  }
  function drawMem() {
    const inp = h("input", { placeholder: "名前", "aria-label": "メンバー名", class: "grow", maxLength: 400, autocomplete: "off", onkeydown: onEnter(() => add(true)) });
    const add = (focus) => { for (const n of inp.value.split(/[、,，\n\t]/).map((x) => x.trim().slice(0, 30)).filter(Boolean)) if (!s.members.includes(n)) s.members.push(n); drawMem(); if (focus) $("input", mem).focus(); };
    form.flush = () => inp.value.trim() && add();
    const last = store.get("roster", []).filter((n) => !s.members.includes(n));
    mem.replaceChildren(h("h2", {}, "メンバー"), h("div", { class: "row" }, inp, h("button", { onclick: () => add(true) }, "追加")),
      last.length ? h("div", { style: "margin-top:8px" }, h("button", { onclick() { s.members.push(...last); drawMem(); } }, "前回のメンバー追加")) : "",
      s.members.length ? h("div", { class: "list", style: "margin-top:10px" }, s.members.map((n) => h("div", { class: "item", style: "padding:4px 6px 4px 12px;min-height:46px" }, h("b", { class: "grow" }, n),
        h("label", { class: "row" }, h("input", { type: "checkbox", checked: req.has(n), onchange(e) { e.target.checked ? req.add(n) : req.delete(n); } }), "必須"),
        h("button", { class: "ghost", "aria-label": n + "を削除", onclick() { s.members = s.members.filter((x) => x !== n); req.delete(n); drawMem(); } }, "×")))) : "");
  }
  drawWhen(); drawMem();
  const submit = async () => {
    form.flush();
    s.title = title.value.trim(); s.dates = [...sel].sort(); s.required = s.members.filter((n) => req.has(n));
    if (!s.title) return shake(title);
    if (s.mode === "paint" ? !s.dates.length : !s.slots.length) return toast(s.mode === "paint" ? "日付なし" : "候補なし");
    if (s.members.length) store.set("roster", s.members);
    btn.disabled = true;
    try { await loading(onsubmit(s)); } catch (e) { toast(e.status ? "保存失敗" : "接続なし"); } finally { btn.disabled = false; }
  };
  const btn = h("button", { class: "main", onclick: submit }, submitText);
  return { el: h("div", {}, h("div", { class: "two" }, h("div", {}, title, ev ? null : h("div", { style: "margin-top:16px" }, seg("", [["paint", "時間帯"], ["choice", "候補日"]], s.mode, (v) => { s.mode = v; sel.clear(); drawWhen(); })), when), mem)), btn };
}
function newPage() {
  document.title = "新規作成";
  const f = form(null, "作成", async (s) => { const r = await api("new", "POST", s); remember(r.id, { title: s.title, key: r.key }); go("/e/" + r.id, true); });
  app.replaceChildren(h("div", { class: "top" }, h("button", { class: "back", "aria-label": "一覧", onclick: () => go("/") }, "‹"), h("h1", {}, "新規作成")), f.el, h("div", { class: "foot" }, f.btn));
}

// ---------- カレンダー連携 ----------
let conf = { google: "" };
const Cal = { blocks: [], range: "", google: null };
const cals = () => store.get("cals", []);
async function loadCals(d0, d1) {
  const ICAL = (await import("./ical.js")).default, out = [], bad = [];
  await Promise.all(cals().map(async (c) => {
    try {
      const r = await fetch("/api/cal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: c.url }) });
      const t = await r.text();
      if (!r.ok || !t.includes("BEGIN:VCALENDAR")) throw 0;
      out.push(...parseIcs(ICAL, t, d0, d1));
    } catch { bad.push(c.name); }
  }));
  return { out, bad };
}
const script = (src) => new Promise((ok, ng) => document.head.append(h("script", { src, onload: ok, onerror: ng })));
async function googleBusy(d0, d1) {
  if (!window.google?.accounts?.oauth2) await script("https://accounts.google.com/gsi/client");
  const tok = await new Promise((ok, ng) => google.accounts.oauth2.initTokenClient({ client_id: conf.google, scope: "https://www.googleapis.com/auth/calendar.freebusy", callback: (r) => (r.access_token ? ok(r.access_token) : ng(r)), error_callback: ng }).requestAccessToken({ prompt: "" }));
  const r = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ timeMin: new Date(utc(d0) - 324e5).toISOString(), timeMax: new Date(utc(d1) + 864e5 - 324e5).toISOString(), items: [{ id: "primary" }] }) });
  if (!r.ok) throw new Error("google");
  return (await r.json()).calendars.primary.busy.flatMap((b) => split(Date.parse(b.start), Date.parse(b.end), ""));
}
function calDialog(range, done) {
  const box = h("div"), d = modal("カレンダー連携", box);
  const calName = (u) => (/google/.test(u) ? "Google" : /icloud/.test(u) ? "iPhone" : /outlook/.test(u) ? "Outlook" : "Yahoo!");
  (function draw() {
    const inp = h("input", { type: "url", placeholder: "カレンダーURL", "aria-label": "カレンダーURL", class: "grow", autocomplete: "off", onkeydown: onEnter(() => add()) });
    const add = async () => {
      const url = inp.value.trim(), l = cals();
      if (!/^(https?|webcals?):\/\/\S+$/i.test(url)) return shake(inp);
      if (l.some((c) => c.url === url)) return draw();
      store.set("cals", [...l, { url, name: calName(url) }]);
      const r = await loading(loadCals(...range)).catch(() => ({ bad: [1], out: [] }));
      if (r.bad.length) { store.set("cals", l); toast("読み込み失敗"); return shake(inp); }
      Cal.blocks = r.out; done(true); d.close();
    };
    box.replaceChildren(
      conf.google ? h("div", { style: "text-align:center;margin-bottom:14px" }, h("button", { class: "main", async onclick() { try { Cal.google = await loading(googleBusy(...range)); done(true); d.close(); } catch { toast("連携失敗"); } } }, "Googleカレンダー")) : "",
      h("div", { class: "row" }, inp, h("button", { class: "main", onclick: add }, "追加")),
      h("h2", { style: "text-align:center" }, "URLの取得方法"),
      h("div", { class: "links" }, [["iPhone", "https://support.apple.com/ja-jp/guide/iphone/iph7613c4fb/ios"], ["Google", "https://support.google.com/calendar/answer/37648?hl=ja"]].map(([t, u]) => h("a", { href: u, target: "_blank", rel: "noopener" }, t))),
      cals().length ? h("div", { class: "list", style: "margin-top:14px" }, cals().map((c) => h("div", { class: "item", style: "background:var(--bg)" }, h("b", { class: "grow" }, c.name), danger("解除", "解除を確定", async () => { store.set("cals", cals().filter((x) => x.url !== c.url)); draw(); const r = await loadCals(...range); Cal.blocks = r.out; done(false); })))) : "");
  })();
}

// ---------- 予定のページ ----------
function eventPage(id) {
  let st = null, tab = "answer", page = 0, me = "", v = {}, note = "", brush = "2", undo = [], who = "", picked = null, online = true, dirty = false, saveT = null, alive = true, updating = false, seq = 0;
  const cols = () => (innerWidth >= 900 ? 7 : innerWidth < 360 ? 5 : 7);
  const root = h("div"); app.replaceChildren(root);
  const cal = () => [...Cal.blocks, ...(Cal.google || [])];
  const mineAns = () => st.ans.find((a) => a.name === me);
  const range = () => { const d = st.ev.mode === "paint" ? st.ev.dates : st.ev.slots.map((s) => s.d); return [d[0], d[d.length - 1]]; };
  const draft = () => store.set("draft:" + id, { v, note });

  function take(s) {
    if (s.ver && s.ver !== VER && !updating) { updating = true; navigator.serviceWorker?.controller?.postMessage("refresh"); }
    if (s.same || !alive) return false;
    st = s; remember(id, { title: s.ev.title, when: s.decided ? `${label(s.decided.d)} ${hm(s.decided.s)}` : "" });
    document.title = s.ev.title;
    const a = me && mineAns(); if (a && !dirty) { v = { ...a.v }; note = a.note || ""; }
    return true;
  }
  const typing = () => /INPUT|SELECT/.test(document.activeElement?.tagName || "") || $("dialog[open]") || drag;
  let drag = false, pend = false;
  async function poll() {
    if (document.hidden || !st) return;
    try {
      const s = await api(`e/${id}?rev=${st.rev}`); const was = online; online = true;
      const ch = take(s);
      if (ch) pend = true;
      if (!was) $(".dot")?.classList.remove("off");
    } catch (e) { if (e.status === 404) return gone(); online = false; $(".dot")?.classList.add("off"); }
    if (pend && !typing() && tab !== "edit") { pend = false; draw(); }
  }
  const timer = setInterval(poll, 8000), vis = () => { if (!document.hidden) poll(); };
  document.addEventListener("visibilitychange", vis);
  let rw = innerWidth; const rs = () => { if (st && innerWidth !== rw && tab !== "edit" && !typing()) { rw = innerWidth; draw(); } }; addEventListener("resize", rs);
  stop = () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", vis); removeEventListener("resize", rs); if (saveT) { clearTimeout(saveT); save(); } };
  const gone = () => { alive = false; clearInterval(timer); root.replaceChildren(h("div", { class: "top" }, h("button", { class: "back", "aria-label": "一覧", onclick: () => go("/") }, "‹"), h("h1", {}, "")), h("div", { class: "empty" }, "予定なし"), h("div", { style: "text-align:center" }, danger("一覧から削除", "削除を確定", () => { forget(id); go("/"); }))); };

  // --- 回答の保存 ---
  async function save() {
    clearTimeout(saveT); saveT = null; const n = ++seq;
    const full = {};
    if (st.ev.mode === "paint") Object.assign(full, v); else for (const s of st.ev.slots) full[slotKey(s)] = v[slotKey(s)] || "0";
    try {
      const s = await loading(api(`e/${id}/answer`, "PUT", { name: me, v: full, note }));
      if (n === seq && !saveT) dirty = false;
      online = true; take(s); store.del("draft:" + id); return true;
    } catch (e) { online = false; $(".dot")?.classList.add("off"); if (alive && !e.status) saveT = setTimeout(save, 4000); else toast("保存失敗"); return false; }
  }
  function changed() { dirty = true; draft(); if (me && mineAns()) { clearTimeout(saveT); saveT = setTimeout(save, 700); } }
  const keep = () => { undo.push(JSON.stringify(v)); if (undo.length > 30) undo.shift(); };
  function setMe(n) {
    me = n.trim().slice(0, 30); if (!me) return;
    store.set("name", me); store.set("me:" + id, me);
    const a = mineAns(); if (a) { v = { ...a.v }; note = a.note || ""; dirty = false; undo = []; } else { dirty = true; }
    draw();
  }
  function applyCal() {
    keep(); const b = cal();
    if (st.ev.mode === "paint") for (const d of st.ev.dates) v[d] = Array.from({ length: 48 }, (_, c) => { const m = c * STEP; return m < st.ev.start || m >= st.ev.end ? (v[d]?.[c] || "0") : hit(b, d, m, m + STEP) ? "0" : "2"; }).join("");
    else for (const s of st.ev.slots) v[slotKey(s)] = hit(b, s.d, s.s, s.e) ? "0" : "2";
    changed(); draw();
  }
  async function refreshCal(auto) {
    if (!cals().length) return;
    const r = await loading(loadCals(...range())).catch(() => ({ out: [], bad: [1] }));
    if (!alive) return; Cal.blocks = r.out;
    if (r.bad.length) toast("カレンダー読み込み失敗");
    if (auto && !r.bad.length && !Object.keys(v).length && !(me && mineAns())) applyCal(); else if (!typing()) draw();
  }

  // --- 時間の表 ---
  function grid(o) {
    const ev = st.ev, n = cols(), pages = Math.ceil(ev.dates.length / n); page = Math.max(0, Math.min(page, pages - 1));
    const ds = ev.dates.slice(page * n, page * n + n), a = ev.start / STEP, rows = ev.end / STEP - a;
    const ch = Math.max(15, Math.min(28, Math.floor((innerHeight - 330) / rows)));
    const cells = [];
    const g = h("div", { class: "cells " + (o.paint ? "paint" : ""), style: `grid-template:repeat(${rows},${ch}px)/repeat(${ds.length},1fr)` });
    for (let r = 0; r < rows; r++) for (let c = 0; c < ds.length; c++) {
      const e = h("div"); e.dataset.b = "c" + ((a + r) % 2 === 0 ? " hr" : "") + (c && addDays(ds[c - 1], 1) !== ds[c] ? " gap" : "");
      cells.push(e); g.append(e);
    }
    const draw = () => { for (let r = 0; r < rows; r++) for (let c = 0; c < ds.length; c++) { const e = cells[r * ds.length + c], [k, s] = o.cell(ds[c], a + r); const cl = e.dataset.b + " " + k; if (e.className !== cl) e.className = cl; if (e.style.background !== s) e.style.background = s || ""; } };
    if (o.events) for (const b of o.events) { const c = ds.indexOf(b.d); if (c < 0 || b.e <= ev.start || b.s >= ev.end) continue; const s = Math.max(b.s, ev.start), e = Math.min(b.e, ev.end); g.append(h("div", { class: "ev" + (b.busy ? "" : " free"), style: `left:${(c / ds.length) * 100}%;width:${(b.busy ? 100 : 60) / ds.length}%;top:${((s - ev.start) / STEP) * ch}px;height:${((e - s) / STEP) * ch}px` }, b.t)); }
    const at = (e) => { const r = g.getBoundingClientRect(); return [Math.max(0, Math.min(ds.length - 1, Math.floor(((e.clientX - r.left) / r.width) * ds.length))), Math.max(0, Math.min(rows - 1, Math.floor((e.clientY - r.top) / ch)))]; };
    if (o.paint) {
      let p0 = null, base, last;
      const fill = ([c1, r1]) => { const [c0, r0] = p0; v = { ...base }; for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) { const x = [...(base[ds[c]] || "0".repeat(48))]; for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) x[a + r] = brush; v[ds[c]] = x.join(""); } draw(); };
      g.addEventListener("pointerdown", (e) => { if (e.button || p0) return; document.activeElement?.blur?.(); keep(); drag = true; p0 = at(e); base = { ...v }; last = p0.join(); g.setPointerCapture(e.pointerId); fill(p0); });
      g.addEventListener("pointermove", (e) => { if (!p0) return; const p = at(e); if (p.join() !== last) { last = p.join(); fill(p); } });
      const end = () => { if (p0) { p0 = null; drag = false; changed(); o.after?.(); } }; g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
    } else g.addEventListener("click", (e) => { const [c, r] = at(e); o.tap(ds[c], a + r); draw(); });
    draw();
    const el = h("div", {}, pages > 1 ? h("div", { class: "pager" }, h("button", { disabled: !page, "aria-label": "前", onclick() { page--; o.redraw(); } }, "‹"), `${label(ds[0])} – ${label(ds[ds.length - 1])}`, h("button", { disabled: page >= pages - 1, "aria-label": "次", onclick() { page++; o.redraw(); } }, "›")) : null,
      h("div", { class: "grid", style: `grid-template-columns:42px repeat(${ds.length},1fr);grid-template-rows:auto repeat(${rows},${ch}px)` }, h("i"),
        ds.map((d, c) => h(o.paint ? "button" : "div", { class: "hd" + (wday(d) === 0 ? " sun" : wday(d) === 6 ? " sat" : ""), style: `grid-row:1;grid-column:${c + 2};background:none;min-height:0`, onclick: o.paint ? () => { keep(); const x = [...(v[d] || "0".repeat(48))]; for (let r = 0; r < rows; r++) x[a + r] = brush; v[d] = x.join(""); changed(); draw(); o.after?.(); } : null }, md(d), h("br"), WD[wday(d)])),
        Array.from({ length: rows }, (_, r) => ((a + r) % 2 === 0 ? h("div", { class: "tm", style: `grid-column:1;grid-row:${r + 2}` }, hm((a + r) * STEP)) : null)), g));
    return el;
  }

  // --- 回答 ---
  function answerView() {
    const ev = st.ev, box = h("div"), p = people(ev, st.ans);
    if (!me) {
      const inp = h("input", { placeholder: "名前", "aria-label": "名前", class: "grow", id: "name", maxLength: 30, autocomplete: "nickname", onkeydown: onEnter(() => setMe(inp.value)) });
      box.append(p.all.length ? h("div", { class: "row wrap", style: "margin-bottom:10px" }, p.all.map((n) => h("button", { class: "chip" + (p.pending.includes(n) ? " wait" : ""), onclick: () => setMe(n) }, n))) : "", h("div", { class: "row", style: "max-width:380px" }, inp, h("button", { onclick: () => (inp.value.trim() ? setMe(inp.value) : shake(inp)) }, "決定")));
    } else box.append(h("div", { class: "row" }, h("b", { class: "grow", style: "font-size:17px;overflow-wrap:anywhere" }, me), h("button", { onclick() { me = ""; store.del("me:" + id); v = {}; note = ""; dirty = false; undo = []; draw(); } }, "名前変更")));
    const has = cals().length || Cal.google;
    box.append(h("div", { class: "row wrap", style: "margin:14px 0 10px" }, h("button", { onclick: () => calDialog(range(), (apply) => (apply ? applyCal() : draw())) }, "カレンダー連携"), has ? h("button", { class: "main", onclick: applyCal }, "カレンダー反映") : null));
    const un = h("button", { disabled: !undo.length, onclick() { if (!undo.length) return; v = JSON.parse(undo.pop()); changed(); draw(); } }, "取消"), after = () => (un.disabled = !undo.length);
    if (ev.mode === "paint") {
      box.append(h("div", { class: "row wrap" }, seg("brush", [["2", "○"], ["1", "△"], ["0", "×"]], brush, (x) => (brush = x)), h("button", { onclick() { keep(); for (const d of ev.dates) { const x = [...(v[d] || "0".repeat(48))]; for (let c = ev.start / STEP; c < ev.end / STEP; c++) x[c] = brush; v[d] = x.join(""); } changed(); draw(); } }, "全選択"), un),
        grid({ paint: true, events: cal(), cell: (d, c) => ["v" + (v[d]?.[c] || "0"), ""], after, redraw: draw }));
    } else {
      const b = cal();
      box.append(h("div", { class: "list" }, ev.slots.map((s) => {
        const k = slotKey(s), hits = b.filter((x) => x.busy && x.d === s.d && x.s < s.e && x.e > s.s);
        return h("div", { class: "item" }, h("div", { class: "grow" }, h("b", { style: "white-space:nowrap" }, label(s.d)), h("div", { style: "white-space:nowrap" }, `${hm(s.s)}–${hm(s.e)}`), hits.length ? h("div", { style: "font-size:12px;color:#ffc4c4" }, hits.map((x) => x.t || "予定").join("・")) : null),
          seg("brush", [["2", "○"], ["1", "△"], ["0", "×"]], v[k], (x) => { keep(); v = { ...v, [k]: x }; changed(); }));
      })));
    }
    box.append(h("h2", {}, "コメント"), h("input", { value: note, "aria-label": "コメント", maxLength: 200, style: "width:100%;max-width:480px", autocomplete: "off", onchange(e) { note = e.target.value.trim(); changed(); } }));
    return box;
  }
  const sendBtn = () => (me && mineAns() ? null : h("div", { class: "foot" }, h("button", { class: "main", async onclick(e) {
    if (!me) { const i = $("#name"); if (i.value.trim()) { const keepV = v, keepN = note, exists = st.ans.some((a) => a.name === i.value.trim()); setMe(i.value); if (exists) return; v = keepV; note = keepN; } else { i.scrollIntoView({ block: "center" }); return shake(i); } }
    e.target.disabled = true; const ok = await save(); e.target.disabled = false;
    if (ok) { toast("回答完了"); draw(); }
  } }, "回答")));

  // --- 集計 ---
  function resultView() {
    const ev = st.ev, ans = st.ans, p = people(ev, ans), max = ans.length, box = h("div", { class: "two" }), left = h("div"), right = h("div");
    if (who && !ans.some((a) => a.name === who)) who = "";
    if (!max) left.append(h("div", { class: "empty" }, "回答なし"));
    else {
      const cs = rank(ev, ans), full = (c) => p.all.length > 1 && c.ok.length === p.all.length;
      left.append(h("h2", { style: "margin-top:4px" }, "候補"), cs.length ? h("div", { class: "list" }, cs.map((c) => h(keyOf(id) ? "button" : "div", { class: "cand" + (full(c) ? " full" : ""), onclick: keyOf(id) ? () => decide(c) : null },
        h("div", { class: "t" }, h("span", {}, `${label(c.d)} ${hm(c.s)}–${hm(c.e)}`), h("span", { class: "n" }, full(c) ? "全員" : `${c.ok.length}/${p.all.length}`)),
        c.maybe.length ? h("small", {}, "△ " + c.maybe.join("・")) : null, c.no.length ? h("small", {}, "× " + c.no.join("・")) : null))) : h("div", { class: "empty" }, "候補なし"));
    }
    if (p.pending.length) left.append(h("h2", {}, `未回答 ${p.pending.length}`), h("div", { class: "row wrap" }, p.pending.map((n) => h("span", { class: "chip wait" }, n, ev.required.includes(n) ? h("span", { class: "tag" }, "必須") : null))));
    const notes = ans.filter((a) => a.note); if (notes.length) left.append(h("h2", {}, "コメント"), h("div", { class: "list" }, notes.map((a) => h("div", {}, h("b", {}, a.name), " ", a.note))));
    if (max) {
      right.append(h("h2", { style: "margin-top:4px" }, `回答 ${max}`));
      if (ev.mode === "paint") {
        const chip = (n, t) => h("button", { class: "chip" + (who === n ? " on" : ""), "aria-pressed": String(who === n), onclick() { who = n; draw(); } }, t, ev.required.includes(n) ? h("span", { class: "tag" }, "必須") : null);
        const info = h("div", { class: "who" });
        const show = () => { if (!picked) return info.replaceChildren(); const [d, c] = picked, by = { 2: [], 1: [], 0: [] }; for (const a of ans) by[a.v[d]?.[c] || "0"].push(a.name); info.replaceChildren(h("b", {}, `${label(d)} ${hm(c * STEP)}`), ...[["2", "○"], ["1", "△"], ["0", "×"]].filter(([k]) => by[k].length).map(([k, m]) => h("div", {}, h("span", { class: "mk" }, m), by[k].join("・")))); };
        const cell = (d, c) => {
          const s = picked && picked[0] === d && picked[1] === c ? " sel" : "";
          if (who) return ["v" + (ans.find((a) => a.name === who).v[d]?.[c] || "0") + s, ""];
          let n = 0; for (const a of ans) if ((a.v[d]?.[c] || "0") !== "0") n++;
          return [(n === max && max > 1 ? "all" : "") + s, n ? `rgba(143, 155, 255, ${(0.12 + 0.78 * n / max).toFixed(2)})` : ""];
        };
        right.append(h("div", { class: "row wrap" }, chip("", "全員"), ans.map((a) => chip(a.name, a.name))), grid({ cell, tap(d, c) { picked = [d, c]; show(); }, redraw: draw }), info); show();
      } else right.append(h("div", { class: "mx" }, h("table", {}, h("tr", {}, h("th"), ans.map((a) => h("th", {}, a.name))), ev.slots.map((s) => h("tr", {}, h("th", {}, `${label(s.d)} ${hm(s.s)}–${hm(s.e)}`), ans.map((a) => { const x = a.v[slotKey(s)] || "0"; return h("td", { class: "o" + x }, "×△○"[x]); }))))));
    }
    box.append(left, right); return box;
  }
  function decide(c) {
    const x = { d: c.d, s: c.s, e: st.ev.mode === "paint" ? Math.min(c.e, c.s + st.ev.need) : c.e }, rg = h("div", { class: "row", style: "justify-content:center" });
    const dr = () => rg.replaceChildren(timeSel(0, 1410, x.s, (t) => { const w = x.e - x.s; x.s = t; x.e = Math.min(1440, t + w); dr(); }, "開始"), "–", timeSel(x.s + 30, 1440, x.e, (t) => (x.e = t), "終了")); dr();
    const d = modal(label(c.d), rg, h("div", { style: "text-align:center;margin-top:16px" }, h("button", { class: "main", async onclick() { try { take(await loading(api(`e/${id}/decide`, "PUT", { d: x }, keyOf(id)))); d.close(); draw(); scrollTo(0, 0); } catch { toast("保存失敗"); } } }, "日程確定")));
  }

  // --- 設定（作成者だけ） ---
  function editView() {
    const key = keyOf(id), f = form(st.ev, "保存", async (s) => { take(await api(`e/${id}`, "PUT", s, key)); tab = "result"; page = 0; draw(); toast("保存完了"); });
    return [h("div", {}, f.el,
      st.ans.length ? [h("h2", {}, "回答"), h("div", { class: "list" }, st.ans.map((a) => h("div", { class: "item" }, h("b", { class: "grow" }, a.name), danger("削除", "削除を確定", async () => { try { take(await loading(api(`e/${id}/answer`, "DELETE", { name: a.name }, key))); if (a.name === me) { v = {}; dirty = false; } draw(); } catch { toast("削除失敗"); } }))))] : null,
      h("h2", {}, "管理"), h("div", { class: "row wrap" }, h("button", { onclick: () => copy(`${location.origin}/e/${id}#k=${key}`) }, "管理用リンクのコピー"),
        danger("予定の削除", "削除を確定", async () => { try { await loading(api("e/" + id, "DELETE", null, key)); forget(id); go("/"); } catch { toast("削除失敗"); } }))), h("div", { class: "foot" }, f.btn)];
  }
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast("コピー完了"); } catch { const i = h("input", { value: t, readOnly: true, style: "width:100%" }); modal("リンク", i); i.select(); } };
  // LINE の中の画面ではなく普段のブラウザで開くよう印を付ける
  const share = async () => { const url = `${location.origin}/e/${id}?openExternalBrowser=1`; if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: st.ev.title, url }); } catch (e) { if (e.name !== "AbortError") copy(url); } } else copy(url); };

  function draw() {
    if (!alive || !st) return;
    const key = keyOf(id), d = st.decided; if (tab === "edit" && !key) tab = "answer";
    const view = tab === "answer" ? [answerView(), sendBtn()] : tab === "result" ? [resultView()] : editView();
    root.replaceChildren(h("div", { class: "top" }, h("button", { class: "back", "aria-label": "一覧", onclick: () => go("/") }, "‹"), h("h1", {}, st.ev.title), h("span", { class: "dot" + (online ? "" : " off"), role: "img", "aria-label": online ? "接続中" : "切断" }), h("button", { class: key ? "main" : "", onclick: share }, "共有")),
      d ? h("div", { class: "fixed" }, h("span", { class: "grow" }, `${label(d.d)} ${hm(d.s)}–${hm(d.e)}`), h("a", { href: `/api/e/${id}/event.ics` }, "カレンダー追加"), key ? danger("確定解除", "解除を確定", async () => { try { take(await loading(api(`e/${id}/decide`, "PUT", { d: null }, key))); draw(); } catch { toast("保存失敗"); } }) : null) : "",
      seg("tabs", [["answer", "回答"], ["result", "集計"], ...(key ? [["edit", "設定"]] : [])], tab, (t) => { tab = t; draw(); }), ...view.filter(Boolean));
  }

  (async () => {
    const [s, c] = await loading(Promise.all([api("e/" + id).catch((e) => e), api("conf").catch(() => conf)]));
    if (!alive) return; conf = c;
    if (s instanceof Error) { if (s.status === 404) return gone(); online = false; root.replaceChildren(h("div", { class: "empty" }, "接続なし")); stop(); const t = setTimeout(() => eventPage(id), 3000); stop = () => clearTimeout(t); return; }
    const df = store.get("draft:" + id, null), saved = store.get("me:" + id, ""), nm = store.get("name", "");
    st = s; me = saved || (nm && (!s.ev.members.length || s.ev.members.includes(nm)) && !s.ans.some((a) => a.name === nm) ? nm : "");
    if (df) { v = df.v || {}; note = df.note || ""; dirty = true; }
    take(s);
    if (keyOf(id) && s.decided) tab = "result";
    draw(); refreshCal(true);
    if (df && me && mineAns()) changed();
  })();
}

// ---------- 自動更新：新しい版を裏で取り込み、触っていないときに入れ替える ----------
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data !== "ready") return;
    const t = setInterval(() => { if (document.body.classList.contains("load") || $("dialog[open]") || /INPUT|SELECT/.test(document.activeElement?.tagName || "") || location.pathname === "/new" || performance.now() - lastTouch < 5000) return; clearInterval(t); location.reload(); }, 1000);
  });
}
let lastTouch = 0; for (const n of ["pointerdown", "pointermove", "keydown"]) addEventListener(n, () => (lastTouch = performance.now()), { passive: true });
const checkVer = () => { if (!document.hidden) api("conf").then((c) => { conf = c; if (c.ver !== VER) navigator.serviceWorker?.controller?.postMessage("refresh"); }).catch(() => {}); };
checkVer(); document.addEventListener("visibilitychange", checkVer);
route();
