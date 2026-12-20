// Research hub — Dragon Notes
// The URL and key below are public by design. Your data is protected by
// row-level security in the database: only your signed-in account can read it.
const SUPABASE_URL = "https://axwutxtfqjhoyoltjetn.supabase.co";
const SUPABASE_KEY = "sb_publishable_C6kYjrZe1XBeGEN150P55w_UK1kFYp_";
const DEF_TOPICS = ["Speaker recognition", "Audio / speech", "Memory", "AI chat", "MCP"];

{
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => ymd(new Date());
const safeUrl = u => /^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "";
const PR = { high: 0, medium: 1, low: 2 };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";

let user = null, papers = [], notes = [], ideas = [], inbox = [];
let cfg = { daily: 2, monthly: 40, topics: DEF_TOPICS.slice() };
const drafts = {}, confirmDel = {};

function msg(t) { $("#msg").textContent = t || ""; }
function fail(e) { msg("Something went wrong: " + (e?.message || e)); console.error(e); }

/* ---------------- auth ---------------- */
$("#authForm").addEventListener("submit", async e => {
  e.preventDefault(); msg("Signing in…");
  const { error } = await sb.auth.signInWithPassword({ email: $("#aEmail").value.trim(), password: $("#aPass").value });
  msg(error ? (/confirm/i.test(error.message) ? "Please tap the link in your email first, then sign in." : /invalid login/i.test(error.message) ? "Wrong email or password. First time here? Tap \u201cCreate account\u201d below." : error.message) : "");
});
$("#aCreate").addEventListener("click", async () => {
  const email = $("#aEmail").value.trim(), password = $("#aPass").value;
  if (!email || password.length < 8) { msg("Type your email and a password (8+ characters), then tap Create account."); return; }
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) msg(error.message);
  else if (data.session) msg("");
  else msg("Check your email and tap the link. Then come back here and sign in.");
});
$("#aForgot").addEventListener("click", async () => {
  const email = $("#aEmail").value.trim(); if (!email) { msg("Type your email first."); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  msg(error ? error.message : "Check your email for a reset link.");
});
$("#newPassForm").addEventListener("submit", async e => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $("#aNewPass").value });
  msg(error ? error.message : "Password saved."); if (!error) $("#newPassForm").classList.add("hidden");
});
$("#signOut").addEventListener("click", () => sb.auth.signOut());

sb.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") $("#newPassForm").classList.remove("hidden");
  const u = session?.user || null;
  if (u?.id === user?.id) return;
  user = u;
  $("#v-auth").classList.toggle("hidden", !!user);
  $("#tabs").classList.toggle("hidden", !user);
  $("#signOut").classList.toggle("hidden", !user);
  if (user) { $("#who").textContent = user.email; loadAll(); route(); }
  else document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));
});

/* ---------------- routing ---------------- */
const VIEWS = ["today", "library", "inbox", "ideas", "progress", "settings"];
function route() {
  if (!user) return;
  const h = (location.hash || "#today").slice(1), v = VIEWS.includes(h) ? h : "today";
  VIEWS.forEach(x => $("#v-" + x).classList.toggle("hidden", x !== v));
  document.querySelectorAll("#tabs a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + v));
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);

/* ---------------- data ---------------- */
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function loadAll() {
  try {
    msg("Loading…");
    const [p, n, i, b, s] = await Promise.all([
      q(sb.from("rh_papers").select("*").order("created_at", { ascending: false })),
      q(sb.from("rh_notes").select("*").order("created_at")),
      q(sb.from("rh_ideas").select("*").order("created_at", { ascending: false })),
      q(sb.from("rh_inbox").select("*").order("created_at")),
      q(sb.from("rh_settings").select("*").maybeSingle()),
    ]);
    papers = p; notes = n; ideas = i; inbox = b;
    if (s) cfg = { daily: s.daily || 2, monthly: s.monthly || 40, topics: s.topics?.length ? s.topics : DEF_TOPICS.slice() };
    else await q(sb.from("rh_settings").upsert({ user_id: user.id }));
    msg(""); renderTopicInputs(); fillSettings(); renderAll();
  } catch (e) { fail(e); }
}
async function reload(table) {
  try {
    if (table === "rh_papers") papers = await q(sb.from("rh_papers").select("*").order("created_at", { ascending: false }));
    if (table === "rh_notes") notes = await q(sb.from("rh_notes").select("*").order("created_at"));
    if (table === "rh_ideas") ideas = await q(sb.from("rh_ideas").select("*").order("created_at", { ascending: false }));
    if (table === "rh_inbox") inbox = await q(sb.from("rh_inbox").select("*").order("created_at"));
    renderAll();
  } catch (e) { fail(e); }
}
async function run(fn, ...tables) { try { await fn(); for (const t of tables) await reload(t); } catch (e) { fail(e); } }
const updPaper = (id, patch) => q(sb.from("rh_papers").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));

/* ---------------- helpers ---------------- */
const isPaper = p => (p.kind || "paper") === "paper";
const readList = () => papers.filter(p => p.status === "Read" && p.read_at);
const countOn = day => readList().filter(p => isPaper(p) && p.read_at === day).length;
const notesOf = id => notes.filter(n => n.paper_id === id);
function streak() { let n = 0, d = new Date(); if (countOn(ymd(d)) < cfg.daily) d.setDate(d.getDate() - 1); while (countOn(ymd(d)) >= cfg.daily) { n++; d.setDate(d.getDate() - 1); } return n; }
function bestStreak() { const days = [...new Set(readList().filter(isPaper).map(p => p.read_at))].filter(k => countOn(k) >= cfg.daily).sort(); let best = 0, run = 0, prev = null; for (const k of days) { const d = new Date(k + "T12:00"); run = prev && (d - prev) / 864e5 < 1.5 ? run + 1 : 1; best = Math.max(best, run); prev = d; } return best; }
const tagsIn = t => [...String(t || "").matchAll(/\[([^\]\n]{1,60})\]/g)].map(m => m[1].trim().toLowerCase());
const noteHtml = t => esc(t).replace(/\[([^\]\n]{1,60})\]/g, '<span class="tag">[$1]</span>');
const prio = p => `<span class="chip ${esc(p || "medium")}">${cap(p || "medium")}</span>`;
const link = (p, label) => { const u = safeUrl(p.url); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(label ?? p.title)}</a>` : esc(label ?? p.title); };

/* ---------------- render ---------------- */
function renderAll() { renderToday(); renderLib(); renderInbox(); renderIdeas(); renderProgress(); }

function renderToday() {
  const n = countOn(today()), d = cfg.daily, left = Math.max(0, d - n);
  const h = new Date().getHours();
  $("#tTitle").textContent = h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
  const month = readList().filter(p => isPaper(p) && p.read_at.slice(0, 7) === today().slice(0, 7)).length;
  const s = streak();
  $("#tSub").textContent = (left ? `${n} of ${d} papers read today. ${left} to go.` : `${n} of ${d} papers read today. Goal done.`) + ` ${month} of ${cfg.monthly} this month.` + (s ? ` ${s}-day streak.` : "");
  const row = (p, btn) => `<div class="item"><div class="grow"><div class="ttl">${link(p)}</div><div class="row" style="margin-top:6px">${prio(p.priority)}${(p.topics || []).slice(0, 2).map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div></div>${btn}</div>`;
  const next = papers.filter(p => p.status === "To read").sort((a, b) => (PR[a.priority] ?? 1) - (PR[b.priority] ?? 1) || new Date(a.created_at) - new Date(b.created_at)).slice(0, 6);
  $("#tNext").innerHTML = next.length ? next.map(p => row(p, `<button class="small" data-act="start" data-id="${p.id}">Start</button>`)).join("") : `<p class="empty">Nothing waiting. Add papers in Library or Inbox.</p>`;
  const now = papers.filter(p => p.status === "Reading");
  $("#tNow").innerHTML = now.length ? now.map(p => row(p, `<button class="small dark" data-act="done" data-id="${p.id}">Done</button>`)).join("") : `<p class="empty">Press Start on a paper.</p>`;
  const done = readList().filter(p => p.read_at === today());
  $("#tDone").innerHTML = done.length ? done.map(p => row(p, "")).join("") : `<p class="empty">None yet.</p>`;
}

function renderTopicInputs() {
  $("#fTopics").innerHTML = cfg.topics.map(t => `<label><input type="checkbox" value="${esc(t)}">${esc(t)}</label>`).join("");
  const cur = $("#fiTopic").value;
  $("#fiTopic").innerHTML = `<option value="">Any topic</option>` + cfg.topics.map(t => `<option ${t === cur ? "selected" : ""}>${esc(t)}</option>`).join("");
}
function matches(p) {
  const qq = $("#q").value.trim().toLowerCase(), tp = $("#fiTopic").value, st = $("#fiStatus").value, pr = $("#fiPrio").value;
  if (tp && !(p.topics || []).includes(tp)) return false; if (st && p.status !== st) return false; if (pr && p.priority !== pr) return false;
  if (!qq) return true;
  const hay = [p.title, p.authors, p.year, (p.topics || []).join(" "), p.status, p.why, notesOf(p.id).map(n => n.text).join(" ")].join(" ").toLowerCase();
  return qq.split(/\s+/).every(w => hay.includes(w));
}
function paperHtml(p, open) {
  const id = p.id, ns = notesOf(id), my = ideas.filter(i => i.paper_id === id);
  return `<details class="paper" data-id="${id}" ${open ? "open" : ""}><summary>
    <div><div class="ttl">${esc(p.title)}</div><div class="soft">${esc([p.authors, p.year, p.kind === "blog" ? "Blog" : ""].filter(Boolean).join(" · "))}${p.status === "Read" && p.read_at ? " · read " + esc(p.read_at) : ""}${ns.length ? " · " + ns.length + (ns.length === 1 ? " note" : " notes") : ""}</div></div>
    <div class="row">${prio(p.priority)}<span class="chip ${esc(p.status.replace(" ", ""))}">${esc(p.status)}</span></div></summary>
    <div class="pbody">
      <div class="card" style="display:grid;gap:12px">
        ${safeUrl(p.url) ? `<p>${link(p, "Open " + (p.kind === "blog" ? "post" : "paper") + " ↗")}</p>` : ""}
        ${p.why ? `<p class="soft">${esc(p.why)}</p>` : ""}
        <div class="form2">
          <label>Status<select data-f="status" data-id="${id}">${["To read", "Reading", "Read"].map(s => `<option ${s === p.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
          <label>Priority<select data-f="priority" data-id="${id}">${["high", "medium", "low"].map(s => `<option value="${s}" ${s === p.priority ? "selected" : ""}>${cap(s)}</option>`).join("")}</select></label>
          <label>Date read<input type="date" data-f="read_at" data-id="${id}" value="${esc(p.read_at || "")}"></label>
          <label>Link<input data-f="url" data-id="${id}" value="${esc(p.url || "")}" placeholder="https://…"></label>
        </div>
        <div class="topics">${cfg.topics.map(t => `<label><input type="checkbox" data-topic="${esc(t)}" data-id="${id}" ${(p.topics || []).includes(t) ? "checked" : ""}>${esc(t)}</label>`).join("")}</div>
        <h3 style="margin-top:8px">Ideas from this paper</h3>
        ${my.map(i => `<div class="soft">• ${esc(i.text)} (${esc(i.status)})</div>`).join("") || `<p class="soft">None yet.</p>`}
        <div class="row" style="flex-wrap:nowrap"><input id="ni-${id}" placeholder="Something to try…" aria-label="New idea"><button class="small" data-act="idea" data-id="${id}" style="flex:none">Add</button></div>
        <div><button class="small" data-act="del" data-id="${id}">${confirmDel[id] ? "Tap again to delete" : "Delete paper"}</button></div>
      </div>
      <div class="card" style="display:grid;gap:10px;align-content:start">
        <h3>Notes and quotes</h3>
        <p class="soft">Put key words in [brackets] to tag them, like [diarization].</p>
        <div class="white">${ns.length ? ns.map(n => `<div class="note">${noteHtml(n.text)}<div class="soft" style="margin-top:4px">${esc(n.kind)}${n.page ? " · p. " + esc(n.page) : ""} · <button class="link" data-act="rmnote" data-id="${n.id}" style="min-height:0;font-size:13px">Remove</button></div></div>`).join("") : `<p class="empty">No notes yet.</p>`}</div>
        <textarea id="nt-${id}" placeholder="A note, or a quote you want to cite…" aria-label="New note"></textarea>
        <div class="row" style="flex-wrap:nowrap"><select id="nk-${id}" style="width:auto" aria-label="Note type"><option>Note</option><option>Quote</option><option>Question</option></select><input id="np-${id}" placeholder="Page" style="width:90px" aria-label="Page"><button class="dark small" data-act="note" data-id="${id}" style="flex:none">Save note</button></div>
      </div>
    </div></details>`;
}
function renderLib() {
  const act = document.activeElement, aid = act && act.id && $("#lib").contains(act) ? act.id : null;
  const openIds = new Set([...document.querySelectorAll("#lib details[open]")].map(d => d.dataset.id));
  const list = papers.filter(matches).sort((a, b) => (a.status === "Read") - (b.status === "Read") || (PR[a.priority] ?? 1) - (PR[b.priority] ?? 1) || new Date(b.created_at) - new Date(a.created_at));
  $("#libCount").textContent = `${papers.length} saved · ${readList().length} read`;
  $("#lib").innerHTML = list.length ? list.map(p => paperHtml(p, openIds.has(p.id))).join("") : `<p class="empty" style="padding:20px 0">${papers.length ? "No matches." : "Your library is empty. Tap + Add paper."}</p>`;
  for (const k in drafts) { const e = document.getElementById(k); if (e) e.value = drafts[k]; }
  if (aid) document.getElementById(aid)?.focus();
}
$("#lib").addEventListener("input", e => { if (/^(nt|np|ni)-/.test(e.target.id)) drafts[e.target.id] = e.target.value; });
["#q", "#fiTopic", "#fiStatus", "#fiPrio"].forEach(s => $(s).addEventListener("input", renderLib));

function renderInbox() {
  const waiting = inbox.filter(x => !x.sorted), ready = inbox.filter(x => x.sorted).sort((a, b) => (PR[a.priority] ?? 1) - (PR[b.priority] ?? 1));
  $("#inCount").textContent = ready.length ? `${ready.length} ready to review` : "Nothing to review";
  $("#inWaiting").textContent = waiting.length ? `${waiting.length} pasted list${waiting.length > 1 ? "s" : ""} waiting. Claude sorts them tomorrow morning.` : "";
  $("#inList").innerHTML = ready.map(s => `<div class="item" style="align-items:flex-start">
    <div style="padding-top:2px">${prio(s.priority)}</div>
    <div class="grow"><div class="ttl">${link(s)}</div>
      <div class="soft">${esc([s.authors, s.year, s.kind === "blog" ? "Blog" : "", s.source === "daily" ? "found by Claude" : ""].filter(Boolean).join(" · "))}</div>
      ${s.reason ? `<p style="margin-top:4px;font-size:15px">${esc(s.reason)}</p>` : ""}
      <div class="row" style="margin-top:6px">${(s.topics || []).map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div></div>
    <div class="row" style="flex:none"><button class="small dark" data-act="inadd" data-id="${s.id}">Add</button><button class="small" data-act="indrop" data-id="${s.id}">Skip</button></div></div>`).join("");
}

function renderIdeas() {
  const card = i => { const p = papers.find(x => x.id === i.paper_id), nx = { Idea: "Trying", Trying: "Done", Done: "Idea" }[i.status];
    return `<div class="idea">${esc(i.text)}${p ? `<div class="from">From ${esc(p.title)}</div>` : ""}
      <div class="row" style="margin-top:8px"><button class="small" data-act="ideanext" data-id="${i.id}">Move to ${nx}</button><button class="small link" data-act="ideadel" data-id="${i.id}">${confirmDel[i.id] ? "Sure?" : "Remove"}</button></div></div>`; };
  [["Idea", "#iIdea"], ["Trying", "#iTrying"], ["Done", "#iDone"]].forEach(([s, el]) => { const l = ideas.filter(i => i.status === s); $(el).innerHTML = l.length ? l.map(card).join("") : `<p class="empty" style="margin-top:10px">Empty</p>`; });
}

function renderProgress() {
  const rp = readList().filter(isPaper);
  $("#pStats").innerHTML = [["Papers read", rp.length], ["Saved", papers.length], ["To read", papers.filter(p => p.status === "To read").length], ["Notes", notes.length], ["Ideas", ideas.length], ["Best streak", bestStreak()]].map(([l, v]) => `<div><b>${v}</b><span>${l}</span></div>`).join("");
  const d = new Date(); d.setDate(d.getDate() - 34); let cells = "";
  for (let i = 0; i < 35; i++) { const k = ymd(d), n = countOn(k); cells += `<i class="${n >= cfg.daily ? "l2" : n ? "l1" : ""}" title="${k}: ${n}">${d.getDate()}</i>`; d.setDate(d.getDate() + 1); }
  $("#pCal").innerHTML = cells;
  const now = new Date(), months = []; for (let i = 5; i >= 0; i--) months.push(new Date(now.getFullYear(), now.getMonth() - i, 1));
  const counts = months.map(m => rp.filter(p => p.read_at.slice(0, 7) === ymd(m).slice(0, 7)).length), max = Math.max(cfg.monthly, ...counts, 1);
  $("#pMonths").innerHTML = months.map((m, i) => `<div class="bar"><span>${m.toLocaleString(undefined, { month: "short", year: "2-digit" })}</span><div class="track"><div class="fill" style="width:${counts[i] / max * 100}%"></div><div class="goal" style="left:${cfg.monthly / max * 100}%"></div></div><b>${counts[i]}</b></div>`).join("");
  $("#pTopics").innerHTML = cfg.topics.map(t => { const all = papers.filter(p => (p.topics || []).includes(t)), r = all.filter(p => p.status === "Read").length;
    return `<div class="bar"><span>${esc(t)}</span><div class="track"><div class="fill" style="width:${all.length ? r / all.length * 100 : 0}%"></div></div><b>${r}/${all.length}</b></div>`; }).join("");
  const tc = {}; notes.forEach(n => tagsIn(n.text).forEach(t => tc[t] = (tc[t] || 0) + 1));
  const tl = Object.entries(tc).sort((a, b) => b[1] - a[1]);
  $("#pTags").innerHTML = tl.length ? tl.map(([t, n]) => `<button class="small" data-act="tag" data-t="${esc(t)}">[${esc(t)}] ${n}</button>`).join("") : `<p class="empty">No tags yet.</p>`;
}

/* ---------------- actions ---------------- */
$("#addToggle").addEventListener("click", () => { $("#addForm").classList.remove("hidden"); $("#fTitle").focus(); });
$("#addCancel").addEventListener("click", () => $("#addForm").classList.add("hidden"));
$("#addForm").addEventListener("submit", e => {
  e.preventDefault(); const st = $("#fStatus").value;
  const row = { title: $("#fTitle").value.trim(), url: $("#fUrl").value.trim(), authors: $("#fAuthors").value.trim(), year: $("#fYear").value.trim(), kind: $("#fKind").value, priority: $("#fPrio").value, status: st, topics: [...document.querySelectorAll("#fTopics input:checked")].map(i => i.value), read_at: st === "Read" ? today() : null };
  if (!row.title) return;
  run(async () => { await q(sb.from("rh_papers").insert(row)); e.target.reset(); $("#fPrio").value = "medium"; $("#addForm").classList.add("hidden"); }, "rh_papers");
});

document.addEventListener("change", e => {
  const t = e.target, id = t.dataset.id; if (!id) return; const p = papers.find(x => x.id === id); if (!p) return;
  if (t.dataset.f) { const f = t.dataset.f, v = t.value || null, patch = { [f]: f === "url" ? (v || "") : v }; if (f === "status" && v === "Read" && !p.read_at) patch.read_at = today(); run(() => updPaper(id, patch), "rh_papers"); }
  else if (t.dataset.topic != null) { const s = new Set(p.topics || []); t.checked ? s.add(t.dataset.topic) : s.delete(t.dataset.topic); run(() => updPaper(id, { topics: [...s] }), "rh_papers"); }
});

document.addEventListener("click", e => {
  const b = e.target.closest("button[data-act]"); if (!b) return; const id = b.dataset.id, act = b.dataset.act;
  if (act === "start") run(() => updPaper(id, { status: "Reading" }), "rh_papers");
  if (act === "done") run(() => updPaper(id, { status: "Read", read_at: today() }), "rh_papers");
  if (act === "note") { const tx = $("#nt-" + id).value.trim(); if (!tx) return;
    const row = { paper_id: id, text: tx, page: $("#np-" + id).value.trim(), kind: $("#nk-" + id).value };
    delete drafts["nt-" + id]; delete drafts["np-" + id];
    run(() => q(sb.from("rh_notes").insert(row)), "rh_notes"); }
  if (act === "rmnote") run(() => q(sb.from("rh_notes").delete().eq("id", id)), "rh_notes");
  if (act === "idea") { const tx = $("#ni-" + id).value.trim(); if (!tx) return; delete drafts["ni-" + id]; run(() => q(sb.from("rh_ideas").insert({ text: tx, paper_id: id })), "rh_ideas"); }
  if (act === "del") { if (!confirmDel[id]) { confirmDel[id] = 1; renderLib(); setTimeout(() => { delete confirmDel[id]; renderLib(); }, 4000); return; }
    run(() => q(sb.from("rh_papers").delete().eq("id", id)), "rh_papers", "rh_notes", "rh_ideas"); }
  if (act === "ideanext") { const i = ideas.find(x => x.id === id); if (i) run(() => q(sb.from("rh_ideas").update({ status: { Idea: "Trying", Trying: "Done", Done: "Idea" }[i.status] }).eq("id", id)), "rh_ideas"); }
  if (act === "ideadel") { if (!confirmDel[id]) { confirmDel[id] = 1; renderIdeas(); setTimeout(() => { delete confirmDel[id]; renderIdeas(); }, 4000); return; }
    run(() => q(sb.from("rh_ideas").delete().eq("id", id)), "rh_ideas"); }
  if (act === "tag") { $("#q").value = "[" + b.dataset.t + "]"; $("#fiTopic").value = $("#fiStatus").value = $("#fiPrio").value = ""; location.hash = "#library"; renderLib(); }
  if (act === "inadd") addFromInbox(inbox.filter(x => x.id === id));
  if (act === "indrop") run(() => q(sb.from("rh_inbox").delete().eq("id", id)), "rh_inbox");
});

$("#ideaForm").addEventListener("submit", e => { e.preventDefault(); const tx = $("#ideaText").value.trim(); if (!tx) return; run(async () => { await q(sb.from("rh_ideas").insert({ text: tx })); $("#ideaText").value = ""; }, "rh_ideas"); });

function addFromInbox(list) {
  if (!list.length) return;
  run(async () => {
    await q(sb.from("rh_papers").insert(list.map(s => ({ title: s.title, url: s.url || "", authors: s.authors || "", year: s.year || "", kind: s.kind === "blog" ? "blog" : "paper", priority: s.priority || "medium", topics: (s.topics || []).filter(t => cfg.topics.includes(t)), why: s.reason || "" }))));
    await q(sb.from("rh_inbox").delete().in("id", list.map(s => s.id)));
    msg(`Added ${list.length} to your library.`);
  }, "rh_papers", "rh_inbox");
}
$("#inAddHigh").addEventListener("click", () => addFromInbox(inbox.filter(s => s.sorted && s.priority === "high")));
$("#inClear").addEventListener("click", () => { const ids = inbox.filter(s => s.sorted).map(s => s.id); if (ids.length) run(() => q(sb.from("rh_inbox").delete().in("id", ids)), "rh_inbox"); });
$("#inSave").addEventListener("click", () => { const raw = $("#inText").value.trim(); if (!raw) return;
  run(async () => { await q(sb.from("rh_inbox").insert({ raw: raw.slice(0, 50000), sorted: false })); $("#inText").value = ""; $("#inMsg").textContent = "Saved. Claude will sort it tomorrow morning."; }, "rh_inbox"); });
$("#inDirect").addEventListener("click", () => {
  const lines = $("#inText").value.split(/\n+/).map(l => l.replace(/^[\s\-*•\d.)]+/, "").trim()).filter(l => l.length > 3); if (!lines.length) return;
  run(async () => { await q(sb.from("rh_papers").insert(lines.map(l => { const url = (l.match(/https?:\/\/\S+/) || [""])[0]; return { title: (l.replace(url, "").trim() || url).slice(0, 300), url }; }))); $("#inText").value = ""; $("#inMsg").textContent = `${lines.length} added to your library.`; }, "rh_papers");
});

function fillSettings() { $("#sDaily").value = cfg.daily; $("#sMonthly").value = cfg.monthly; $("#sTopics").value = cfg.topics.join(", "); }
$("#setForm").addEventListener("submit", e => {
  e.preventDefault(); const topics = $("#sTopics").value.split(",").map(s => s.trim()).filter(Boolean);
  const row = { daily: Math.max(1, +$("#sDaily").value || 2), monthly: Math.max(1, +$("#sMonthly").value || 40), topics: topics.length ? topics : DEF_TOPICS.slice(), updated_at: new Date().toISOString() };
  run(async () => { await q(sb.from("rh_settings").upsert({ user_id: user.id, ...row })); cfg = { ...cfg, ...row }; renderTopicInputs(); renderAll(); $("#setMsg").textContent = "Saved."; });
});
}
