const $ = (s) => document.querySelector(s);
let S = { tasks: [], habit: [], vapid: "" };
let imp = 2;
let armed = null; // 削除の確定待ち
let snoozeFor = null;

// ---------- 読み込み表示（0.15秒以上かかったときだけ） ----------
let busyN = 0, busyT = 0;
function busy(on) {
  busyN += on ? 1 : -1;
  if (busyN > 0 && !busyT) busyT = setTimeout(() => { $("#bar").classList.add("on"); $("#busy").classList.add("on"); }, 150);
  if (busyN <= 0) { busyN = 0; clearTimeout(busyT); busyT = 0; $("#bar").classList.remove("on"); $("#busy").classList.remove("on"); }
}
const tok = () => localStorage.getItem("k") || "";
async function api(path, body) {
  busy(true);
  try {
    const r = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { authorization: "Bearer " + tok(), "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401) { localStorage.removeItem("k"); await claim(); return api(path, body); }
    return await r.json();
  } finally { busy(false); }
}
async function claim() {
  const r = await fetch("/api/claim", { method: "POST" });
  if (r.ok) localStorage.setItem("k", (await r.json()).token);
}

// ---------- 描画 ----------
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function row(t) {
  const sn = !t.done && t.snoozeUntil > Date.now();
  let acts;
  if (t.done) acts = `<button class="sm" data-a="undo" data-id="${t.id}">復元</button>`;
  else if (snoozeFor === t.id) acts = `<div class="menu"><button class="sm" data-a="sn" data-h="1" data-id="${t.id}">1時間</button><button class="sm" data-a="sn" data-h="3" data-id="${t.id}">3時間</button><button class="sm" data-a="sn" data-h="${hoursToTomorrow()}" data-id="${t.id}">翌日</button></div>`;
  else acts = `<div class="menu"><button class="sm" data-a="snm" data-id="${t.id}">保留</button><button class="sm ${armed === t.id ? "red" : ""}" data-a="del" data-id="${t.id}">${armed === t.id ? "削除を確定" : "削除"}</button></div>`;
  return `<li class="i${t.imp} ${sn ? "sn" : ""} ${t.done ? "d" : ""}">` +
    (t.done ? "" : `<button class="chk" data-a="done" data-id="${t.id}" aria-label="完了"></button>`) +
    `<span class="t">${esc(t.text)}</span>${acts}</li>`;
}
function hoursToTomorrow() {
  const n = new Date(); const t = new Date(n); t.setDate(n.getDate() + 1); t.setHours(8, 0, 0, 0);
  return Math.max(1, Math.round((t - n) / 3600e3));
}
function render() {
  const act = S.tasks.filter((t) => !t.done).sort((a, b) => b.imp - a.imp || a.created - b.created);
  const dn = S.tasks.filter((t) => t.done).sort((a, b) => b.doneAt - a.doneAt).slice(0, 20);
  $("#list").innerHTML = act.map(row).join("");
  $("#done").innerHTML = dn.map(row).join("");
  $("#doneh").hidden = !dn.length;
  const hb = S.habit || [];
  const mx = Math.max(0.01, ...hb);
  $("#habit").innerHTML = hb.map((v) => `<i style="height:${Math.max(3, (v / mx) * 100)}%;opacity:${0.35 + 0.65 * (v / mx)}"></i>`).join("") ;
  if (!$("#hl")) $("#habit").insertAdjacentHTML("afterend", `<div id="hl"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>`);
  $("#ver").textContent = "v" + (S.ver || "");
  const ok = "Notification" in window && "PushManager" in window;
  $("#perm").hidden = !(ok && Notification.permission !== "granted");
}
async function refresh(body) {
  const s = body || (await api("/api/state"));
  if (s && s.tasks) { S = s; render(); }
}

// ---------- 操作 ----------
$("#imp").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  imp = +b.dataset.i;
  document.querySelectorAll("#imp button").forEach((x) => x.classList.toggle("on", x === b));
  b.blur();
});
const half = (s) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
$("#add").addEventListener("submit", async (e) => {
  e.preventDefault();
  const el = $("#text"); const text = half(el.value).trim();
  if (!text) return;
  el.value = "";
  $("#addbtn").blur();
  S.tasks.push({ id: "tmp" + Date.now(), text, imp, created: Date.now(), done: false, snoozeUntil: 0 }); render();
  await refresh(await api("/api/op", { type: "add", text, imp }));
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a]"); if (!b) return;
  b.blur();
  const a = b.dataset.a, id = b.dataset.id;
  if (a === "del") {
    if (armed !== id) { armed = id; render(); return; }
    armed = null; await refresh(await api("/api/op", { type: "del", id })); return;
  }
  armed = null;
  if (a === "snm") { snoozeFor = id; render(); return; }
  snoozeFor = null;
  if (a === "sn") await refresh(await api("/api/op", { type: "snooze", id, hours: +b.dataset.h }));
  else if (a === "done") await refresh(await api("/api/op", { type: "done", id }));
  else if (a === "undo") await refresh(await api("/api/op", { type: "undo", id }));
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-a]")) { if (armed || snoozeFor) { armed = null; snoozeFor = null; render(); } }
}, true);

// ---------- 通知 ----------
const u8 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function subscribe() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && S.vapid) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(S.vapid) });
  if (sub) await api("/api/sub", { sub: sub.toJSON() });
}
$("#perm").addEventListener("click", async (e) => {
  e.currentTarget.blur();
  await Notification.requestPermission();
  await subscribe(); render();
});
$("#pair").addEventListener("click", async (e) => {
  e.currentTarget.blur();
  const url = location.origin + "/#k=" + tok();
  try { await navigator.clipboard.writeText(url); } catch (x) {}
  const b = e.currentTarget; b.textContent = "コピー完了"; setTimeout(() => (b.textContent = "端末追加"), 1500);
});

// ---------- 起動 ----------
async function boot() {
  const m = location.hash.match(/k=([\w-]+)/);
  if (m) { localStorage.setItem("k", m[1]); history.replaceState(null, "", "/"); }
  if (!tok()) await claim();
  const q = new URLSearchParams(location.search).get("n");
  if (q) history.replaceState(null, "", "/");
  if ("serviceWorker" in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("/sw.js");
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && document.activeElement !== $("#text")) location.reload(); });
    try { const c = await caches.open("auth"); await c.put("/t", new Response(tok())); } catch (e) {}
  }
  await refresh(await api("/api/open", { nid: q || "", active: 1 }));
  await subscribe();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) api("/api/open", { active: 1 }).then(refresh); });
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
boot();
