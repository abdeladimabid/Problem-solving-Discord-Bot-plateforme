// ================================================= plan d'action for one student: diagnosis, then actions built for them
// « Give work » asks first: a mise en situation (one or more students), or a plan d'action (one student). The plan is built
// like an assessment: the AI reads the student's debriefs, assessments and practice and explains their lacunes, it
// proposes actions (a challenge of the library, a code to write, a question, a QCM, a mini brief made for them), and
// writes or improves any of them; the teacher decides. Sent, the student answers on their own page and the AI corrects
// at once; the teacher follows each action, and validates the mini brief.
const WK = {
  challenge: { ico: "🎯", label: "Challenge", sub: "A challenge of your library, solved in Discord" },
  code: { ico: "💻", label: "Code this", sub: "A piece of code to write, corrected by the AI" },
  answer: { ico: "✍️", label: "Answer this", sub: "A question answered in a few sentences" },
  mcq: { ico: "☑️", label: "QCM", sub: "A multiple-choice question, corrected at once" },
  brief: { ico: "📦", label: "Mini brief", sub: "A small project made for them, handed in as a link" },
  lesson: { ico: "📘", label: "Part", sub: "A part of a course: its objective and its concepts; the actions after it test it" },
};
const WP_PRIO = { 1: ["p1", "Blocking"], 2: ["p2", "Important"], 3: ["p3", "To consolidate"] };
const WP_STATE = { todo: ["", "To do"], done: ["up", "✓ Done"], partial: ["warn", "Almost"], failed: ["down", "To redo"], submitted: ["blue", "Handed in"], redo: ["warn", "Asked to redo"] };
const WP_LANGS = ["html", "css", "javascript", "php", "sql", "python", "java", "bash"];
const WPS = { plan: null, status: null, url: null, open: new Set(), timer: null, saving: null, lib: null, busy: new Set() };

// ------------------------------------------------------------------ « Give work »: a mise en situation or a plan d'action
async function giveWorkDialog(preStudents = [], rows = []) {
  const students = rows.length ? rows : (await loadStudents()).map((s) => ({ discord_id: s.discord_id, name: s.name || s.discord_id }));
  const one = preStudents.length === 1 ? students.find((s) => s.discord_id === preStudents[0]) || { discord_id: preStudents[0], name: preStudents[0] } : null;
  const plans = await api(`/wplans${one ? `?student=${one.discord_id}` : ""}`).catch(() => []);
  const draft = one ? plans.find((p) => p.status === "draft") : null;
  const pickList = one ? "" : `<label for="gw-s" class="small">For</label><select id="gw-s" style="width:100%">${students.map((s) => `<option value="${esc(s.discord_id)}" ${preStudents[0] === s.discord_id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`;
  openDialog("Give work", `<div class="gw">
      <button class="gw-opt" id="gw-ch"><span class="gw-ico">🧪</span><b>A mise en situation</b><span class="muted small">One of your mises en situation (situations with code, and QCM if you want), for ${one ? esc(one.name) : "one or more students"}. Taken in their browser, followed live.</span><span class="btn">Choose a mise en situation →</span></button>
      <div class="gw-opt gw-plan" role="group"><span class="gw-ico">🧭</span><b>A plan d'action</b><span class="muted small">A series of actions built for ${one ? esc(one.name) : "one student"}: the AI first explains their lacunes and proposes challenges, code to write, questions, a QCM or a mini brief. You choose, edit, then send.</span>
        ${pickList}<button class="btn primary" id="gw-pl">${draft ? "Continue the draft" : "Build the plan"} →</button></div>
    </div>`);
  dlg.classList.add("wide");
  $("#gw-ch", dlg).onclick = (e) => busy(e.currentTarget, () => lazyCall("mesGiveDialog", preStudents, students));
  $("#gw-pl", dlg).onclick = (e) => busy(e.currentTarget, async () => {
    const sid = one ? one.discord_id : $("#gw-s", dlg).value;
    let id = draft?.id;
    if (!id) {
      const mine = one ? null : (await api(`/wplans?student=${sid}`)).find((p) => p.status === "draft");
      id = mine?.id || (await api("/wplans", { method: "POST", body: { student: sid } })).id;
    }
    dlg.close();
    location.hash = `#/wplan/${id}`;
  });
}

// ------------------------------------------------------------------ 👥 a plan d'action for the whole class
// A plan is built on one student's page (their diagnosis helps choose the actions), then « 👥 Send to the whole class »
// gives each student their own copy. Start from a plan already made, or a new draft.
async function classPlanDialog() {
  const [plans, sp, studs] = await Promise.all([api("/wplans").catch(() => []), api("/sprints").catch(() => ({ sprints: [], current: null })), loadStudents()]);
  const all = studs.map((s) => ({ discord_id: s.discord_id, name: s.name || s.discord_id }));
  const withSteps = plans.filter((p) => p.steps > 0).sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)).slice(0, 30);
  const spOpts = (sp.sprints || []).map((x) => `<option value="${x.n}" ${x.n === sp.current ? "selected" : ""}>Sprint ${x.n}${x.title ? ` · ${esc(x.title)}` : ""}${x.n === sp.current ? " (now)" : ""}</option>`).join("");
  openDialog("👥 Give work to the whole class", `<div class="gw">
      <div class="gw-opt" role="group"><span class="gw-ico">🧪</span><b>A mise en situation</b><span class="muted small">One of your mises en situation for all ${all.length} students (code in their browser, followed live), or a new one: written by the AI from a sprint (on what the class didn't reach) or a brief.</span>
        <button class="btn primary" id="cp-mes">Choose a mise en situation →</button>
        <label class="small" for="cp-msp" style="margin-top:6px">or a new one on</label><select id="cp-msp" style="width:100%">${spOpts}</select>
        <button class="btn" id="cp-mnew">＋ Create it on this sprint →</button></div>
      <div class="gw-opt" role="group"><span class="gw-ico">🧭</span><b>A plan d'action</b><span class="muted small">Actions for everyone (mini brief, code, questions, QCM, challenges): each student gets their own copy by DM.</span>
        <label class="small" for="cp-sp">A new plan on</label><select id="cp-sp" style="width:100%">${spOpts}</select>
        <button class="btn primary" id="cp-new">Build it → <span class="muted small">(the AI reads what the class didn't reach)</span></button>
        ${withSteps.length ? `<label class="small" for="cp-from" style="margin-top:6px">or one already made</label><select id="cp-from" style="width:100%">${withSteps.map((p) => `<option value="${p.id}">${esc(p.title)} · ${p.sid === "class" ? "👥 class" : esc(p.name)} · ${p.steps} action${p.steps > 1 ? "s" : ""}</option>`).join("")}</select>
        <button class="btn" id="cp-open">Open it → 👥 Send to the whole class</button>` : ""}</div>
    </div>`);
  dlg.classList.add("wide");
  // a mise en situation: one already made (for everyone), or the wizard on the sprint
  $("#cp-mes", dlg).onclick = (e) => busy(e.currentTarget, () => lazyCall("mesGiveDialog", all.map((s) => s.discord_id), all, { everyone: true }));
  $("#cp-mnew", dlg).onclick = () => { const n = Number($("#cp-msp", dlg).value) || null; dlg.close();
    window.mesOpenNew = n ? { sprint: n, wishes: `Pour toute la classe, sur ce qu'elle n'a pas atteint au sprint ${n}` } : true; location.hash = "#/mises-en-situation"; };
  if ($("#cp-open", dlg)) $("#cp-open", dlg).onclick = (e) => busy(e.currentTarget, async () => {
    const id = $("#cp-from", dlg).value; dlg.close();
    location.hash = `#/wplan/${id}`;
    // once the plan is on screen: the whole class dialog
    setTimeout(async () => { for (let i = 0; i < 30 && String(WPS.plan?.id) !== String(id); i++) await new Promise((r) => setTimeout(r, 100)); if (String(WPS.plan?.id) === String(id)) wpCopyDialog({ all: true }); }, 50);
  });
  $("#cp-new", dlg).onclick = (e) => busy(e.currentTarget, async () => {
    const n = Number($("#cp-sp", dlg).value);
    if (!n) throw new Error("No sprint in the programme yet.");
    // a draft already on this sprint: continued
    const mine = plans.find((p) => p.sid === "class" && p.title === `Plan d'action · Sprint ${n}` && !p.steps);
    const id = mine?.id || (await api("/wplans", { method: "POST", body: { sprint: n } })).id;
    dlg.close(); location.hash = `#/wplan/${id}`;
  });
}

// ------------------------------------------------------------------ the builder
async function viewWorkPlan(id) {
  const r = await api(`/wplans/${id}`);
  Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null });
  if (WPS.lastId !== id) { WPS.open = new Set(); WPS.lastId = id; }
  drawWorkPlan();
}
const wpDraft = () => WPS.plan?.status === "draft";
// a plan for the whole class (built on a sprint, then a copy for each student)
const wpClass = () => WPS.plan?.sid === "class";
const wpFirst = () => (wpClass() ? "the class" : esc(String(WPS.plan?.name || "").split(/\s+/)[0] || "the student"));

function drawWorkPlan() {
  const p = WPS.plan, draft = wpDraft();
  const st = WPS.status;
  const count = Object.keys(WK).map((k) => [k, p.steps.filter((s) => s.kind === k).length]).filter(([, n]) => n);
  view.innerHTML = `
    <div class="page-head"><div><p class="crumb"><a href="#/assignments">Plan d'action</a> › ${esc(p.name)}</p>
        <h1>🧭 ${esc(p.title)}</h1>
        <p class="sub">${wpClass() ? `👥 For the whole class, on sprint ${p.sprint}: the AI reads what the class didn't reach (competencies, objectives, shared lacunes) and proposes actions. Then « 👥 Send to the whole class » gives each student their own copy.`
          : draft ? `A draft for ${esc(p.name)}: understand their lacunes, choose the actions, then send. Nothing is sent before you press Send.`
          : `Sent to <b>${esc(p.name)}</b> ${fmtAgo(p.sent_at)}${p.due_at ? ` · due ${fmtDateTime(p.due_at)}` : ""}. Follow each action below.`}</p></div>
      <div class="actions">${draft ? "" : `<button class="btn primary" id="wp-give">${icon("clipboard")}Give work</button>`}<button class="btn" id="wp-dup" title="The same actions for other students: a plan each">📋 Same plan for others</button>${wpClass() ? `<button class="btn" id="wp-mise" title="A mise en situation for the class on these lacunes (the AI writes it from the sprint)">🧪 A mise en situation on it</button>` : `<button class="btn" id="wp-gaps">🔎 Weak points</button>`}${WPS.url ? `<a class="btn" href="${esc(WPS.url)}" target="_blank" rel="noopener">Their page ↗</a>` : ""}<button class="btn danger" id="wp-del">${draft ? "Delete the draft" : "Delete the plan"}</button></div></div>
    <div class="wp-grid">
      <div class="stack">
        ${draft ? `<section class="panel wp-diag" id="wp-diag">${diagHtml()}</section>`
          : p.diag ? `<section class="panel wp-diag"><details class="wp-fold"><summary><b>✨ The diagnosis</b> <span class="muted small">${p.diag.lacunes.length} lacune(s) · ${esc(p.diag.lacunes.map((l) => l.notion).join(", "))}</span></summary>${diagHtml()}</details></section>` : ""}
        <section class="panel"><div class="panel-head"><h2>Actions <span class="muted">· ${p.steps.length}</span></h2><span class="small muted" id="wp-saved">${draft ? "Saved as you edit" : ""}</span></div>
          ${p.steps.length ? `<ol class="wp-steps">${p.steps.map((s, i) => stepCardHtml(s, i)).join("")}</ol>`
            : `<div class="wp-empty"><p><b>No action yet.</b></p><p class="muted">${p.diag ? "Add the proposed actions above, or one of your own below." : `Diagnose ${wpFirst()} first: the AI proposes actions for their lacunes. Or add your own below.`}</p></div>`}
          ${draft ? `<div class="wp-add"><span class="wp-add-l">Add an action</span>${Object.entries(WK).map(([k, v]) => `<button class="wp-kbtn k-${k}" data-add="${k}" title="${esc(v.sub)}"><span>${v.ico}</span>${esc(v.label)}</button>`).join("")}<button class="wp-kbtn" id="wp-import" title="Paste actions as JSON (a plan written for you, or another plan's actions)"><span>⬆</span>Import</button></div>` : ""}
        </section>
      </div>
      <aside class="stack wp-side">${draft ? sendPanelHtml(count) : progressPanelHtml(st)}</aside>
    </div>`;
  wireWorkPlan();
}

function diagHtml() {
  const p = WPS.plan, d = p.diag, name = wpFirst();
  if (WPS.busy.has("diag")) return `<div class="wp-diag-load"><div class="wp-spin"></div><div><b>${wpClass() ? `The AI reads what the class didn't reach in sprint ${p.sprint}…` : `The AI reads ${name}'s debriefs, assessments and practice…`}</b><p class="muted small">About 20 seconds. It explains their lacunes, then proposes actions.</p></div></div>`;
  if (!d) return `<div class="wp-diag-empty"><div class="wp-diag-ico">🔎</div><div><h2>${wpClass() ? `What the class didn't reach in sprint ${p.sprint}` : `Understand ${name}'s lacunes first`}</h2>
      <p class="muted">${wpClass() ? "The AI reads the sprint's diagnosis (the competencies and objectives not reached, the lacunes shared by the class, the features not done), then explains them and proposes actions for the whole class: a mini brief, code, questions, a QCM, challenges. You keep, change or add what you want." : `The AI reads their debriefs (requirements missed, competencies not validated, oral questions), their assessments (the questions missed and why) and their practice, then explains what they don't master and proposes actions for it.`}</p>
      <label class="wp-f wide wp-wish"><span>What do you want in this plan? <span class="muted">(optional: the AI follows it first)</span></span><textarea id="wp-ask" rows="2" placeholder="e.g. A mini brief: a portfolio page in HTML/CSS with a flex navbar and a CSS Grid gallery, plus 2 questions on Flexbox. 4 hours max.">${esc(WPS.wish || "")}</textarea></label>
      <p class="toolbar" style="margin:12px 0 0"><button class="btn primary" id="wp-diagnose">✨ Diagnose ${name}</button></p></div></div>`;
  const added = new Set(p.steps.map((s) => s.kind + "|" + (s.prompt || s.title)));
  const brief = p.steps.find((s) => s.kind === "brief"), merged = new Set(brief?.merged || []);
  return `<div class="panel-head"><h2>✨ Diagnosis</h2><span class="toolbar" style="margin:0"><span class="muted small">${fmtAgo(d.at)}</span></span></div>
    ${d.summary ? `<p class="wp-sum">${esc(d.summary)}</p>` : ""}
    ${wpDraft() ? `<div class="wp-wishrow"><input type="text" id="wp-ask" value="${esc(WPS.wish ?? d.wish ?? "")}" placeholder="Ask for something else, e.g. a mini brief on forms, no challenge"><button class="btn small" id="wp-diagnose2">✨ Propose again</button></div>` : ""}
    ${d.lacunes.length ? `<h3 class="wp-h">Lacunes <span class="muted small">most urgent first</span></h3><div class="wp-lacs">${d.lacunes.map((l, i) => { const pr = WP_PRIO[l.priority] || WP_PRIO[2];
      return `<article class="wp-lac ${pr[0]}"><header><span class="wp-prio ${pr[0]}">${pr[1]}</span>${l.comps.map((c) => `<span class="tag">${esc(c)}</span>`).join("")}</header>
        <b class="wp-lac-t">${esc(l.notion)}</b><p class="small">${esc(l.why)}</p>
        ${l.evidence.length ? `<ul class="wp-ev">${l.evidence.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
        ${wpDraft() ? `<footer><span class="muted small">✨ An action for it:</span>${["code", "answer", "mcq", "challenge", "brief"].map((k) => `<button class="wp-mini k-${k}" data-mk="${k}" data-lac="${i}" title="${esc(WK[k].sub)}">${WK[k].ico}</button>`).join("")}
          ${brief ? `<button class="wp-into" data-intolac="${i}" title="It becomes a feature of the mini brief">${merged.has(l.notion) ? "✓ In the brief" : "📦 Into the brief"}</button>` : ""}</footer>` : ""}</article>`; }).join("")}</div>` : ""}
    ${d.proposals.length ? `<h3 class="wp-h">Proposed actions <span class="muted small">${wpDraft() ? `<button class="ap-link" id="wp-addall" title="${brief || d.proposals.some((x) => x.kind === "brief") ? "The code and the challenges become features of the mini brief; the questions stay quick checks" : ""}">+ Add them all</button>` : ""}</span></h3>
      ${wpDraft() && brief ? `<p class="small muted" style="margin:-4px 0 10px">📦 <b>Into the brief</b> turns an action into a feature of ${esc(brief.title || "the mini brief")}: the AI writes it into the project's story and tasks.</p>` : ""}
      <div class="wp-props">${d.proposals.map((s, i) => { const isIn = added.has(s.kind + "|" + (s.prompt || s.title));
        return `<div class="wp-prop k-${s.kind}"><span class="wp-kico">${WK[s.kind].ico}</span><div class="wp-prop-b"><b>${esc(s.title)}</b>
          <div class="small muted"><span class="wp-kind">${esc(WK[s.kind].label)}</span>${s.notion ? ` · ${esc(s.notion)}` : ""}</div>${s.why ? `<div class="small">${esc(s.why)}</div>` : ""}</div>
          ${!wpDraft() ? "" : merged.has(s.title) ? `<span class="wp-in">✓ In the brief</span>` : isIn ? `<span class="wp-in">✓ Added</span>`
            : brief && s.kind !== "brief" ? `<span class="wp-pb"><button class="btn small primary" data-into="${i}">📦 Into the brief</button><button class="btn small" data-prop="${i}" title="As its own action">+ Alone</button></span>`
            : `<button class="btn small" data-prop="${i}">+ Add</button>`}</div>`; }).join("")}</div>` : ""}`;
}

function stepCardHtml(s, i) {
  const draft = wpDraft(), open = WPS.open.has(s.id), k = WK[s.kind];
  const st = WPS.status?.steps.find((x) => x.id === s.id);
  const stc = st ? WP_STATE[st.state] || WP_STATE.todo : null;
  const busyS = WPS.busy.has(s.id);
  return `<li class="wp-step k-${s.kind} ${open ? "open" : ""}" data-sid="${esc(s.id)}">
    <header class="wp-sh"><span class="wp-num">${i + 1}</span><span class="wp-kico">${k.ico}</span>
      <button class="wp-st" data-toggle="${esc(s.id)}" aria-expanded="${open}"><span class="wp-kind">${esc(k.label)}</span><b>${esc(s.title || (s.kind === "challenge" ? s.challenge?.title : "") || "Untitled")}</b>${s.notion ? `<span class="wp-notion">${esc(s.notion)}</span>` : ""}</button>
      ${st?.locked ? `<span class="wp-state">🔒 Locked</span>` : stc ? `<span class="wp-state ${stc[0]}">${s.kind === "lesson" && st.state === "done" ? "✓ Studied" : stc[1]}</span>` : ""}
      ${draft ? `<span class="wp-tools"><button class="wp-ib" data-up="${i}" title="Move up" ${i ? "" : "disabled"}>↑</button><button class="wp-ib" data-down="${i}" title="Move down" ${i < WPS.plan.steps.length - 1 ? "" : "disabled"}>↓</button><button class="wp-ib danger" data-rm="${i}" title="Remove">✕</button></span>` : ""}
      <button class="wp-ib" data-toggle="${esc(s.id)}" aria-label="Open">${open ? "▴" : "▾"}</button></header>
    ${open ? `<div class="wp-sb">${busyS ? `<div class="wp-busy"><div class="wp-spin"></div> The AI writes…</div>` : draft ? editorHtml(s) : trackHtml(s, st)}</div>` : !draft ? `<div class="wp-sb wp-peek">${peekHtml(s, st)}</div>` : ""}
  </li>`;
}
const wpField = (s, key, label, o = {}) => {
  const v = esc(s[key] ?? "");
  const tag = o.area ? `<textarea data-f="${key}" rows="${o.rows || 3}" class="${o.mono ? "mono" : ""}" placeholder="${esc(o.ph || "")}" spellcheck="${o.mono ? "false" : "true"}">${v}</textarea>`
    : `<input type="text" data-f="${key}" value="${v}" placeholder="${esc(o.ph || "")}">`;
  return `<label class="wp-f ${o.wide ? "wide" : ""}"><span>${label}</span>${tag}</label>`;
};
function editorHtml(s) {
  const ai = (action, label, title) => `<button class="btn small wp-ai" data-ai="${action}" data-sid="${esc(s.id)}" title="${esc(title)}">✨ ${label}</button>`;
  const PH = { brief: "e.g. A one-page portfolio in HTML/CSS: a flex navbar, a project gallery in CSS Grid, a contact form. 4 hours.", code: "e.g. A JavaScript function that filters an array of products by price", answer: "e.g. Ask the difference between let, const and var", mcq: "e.g. A QCM on the HTTP methods (GET, POST, PUT, DELETE)", challenge: "e.g. An easy challenge on loops" };
  const askBox = `<div class="wp-askbox"><label class="wp-f wide"><span>✨ Tell the AI what you want</span><textarea data-f="ask" rows="2" placeholder="${esc(PH[s.kind])}">${esc(s.ask || "")}</textarea></label>
    <button class="btn small primary" data-ai="make" data-sid="${esc(s.id)}">✨ ${s.kind === "challenge" ? "Find it" : s.prompt || s.brief?.tasks?.length ? "Generate again" : "Generate"}</button></div>`;
  if (s.kind === "lesson") return `<div class="wp-fields">${wpField(s, "title", "Title", { ph: "e.g. Module 02 — Sélection des éléments DOM" })}${wpField(s, "notion", "Level / topic", { ph: "e.g. Niveau 1 — Comprendre le DOM" })}${wpField(s, "why", "Objective (the student sees it)", { ph: "e.g. Savoir récupérer précisément les éléments HTML", wide: true })}
    ${wpField(s, "prompt", "Content <span class='muted'>(« ## » a heading, « - » a concept, « &nbsp;&nbsp;- » one level in, code between backquotes)</span>", { area: true, rows: 14, wide: true, ph: "## 1. Sélecteurs\n- \x60document.getElementById()\x60\n- \x60document.querySelector()\x60" })}</div>
    <p class="small muted">The actions after this part, until the next one, are its questions${WPS.plan.gated ? ": the next part opens when they are all done" : ""}.</p>`;
  const head = askBox + `<div class="wp-fields">${wpField(s, "title", "Title", { ph: "Short title the student sees" })}${wpField(s, "notion", "Notion", { ph: "e.g. Flexbox: justify-content" })}${wpField(s, "why", "Why (the student sees it)", { ph: "What it helps with", wide: true })}</div>`;
  if (s.kind === "challenge") {
    return `${head}<div class="wp-pick"><label class="wp-f wide"><span>Challenge</span><input type="search" data-chq placeholder="Type to filter the library"></label>
      <div class="wp-chl" data-chl>${chListHtml(s, "")}</div></div>
`;
  }
  if (s.kind === "brief") {
    const b = s.brief || { context: "", tasks: [], deliverable: "", hours: 3 };
    return `${head}<div class="wp-fields">
      <label class="wp-f wide"><span>Context <span class="muted">(the cahier des charges: client, objective, pages and content, features, style, responsive, constraints)</span></span><textarea data-bf="context" rows="${Math.min(22, Math.max(8, String(b.context || "").split("\n").length + 2))}" placeholder="🏢 Le client&#10;…&#10;&#10;🎯 Objectif du projet&#10;…&#10;&#10;🗂️ Pages et contenu&#10;- …">${esc(b.context)}</textarea></label>
      <div class="wp-f wide"><span>Objectives <span class="muted">(one clear, verifiable result each)</span></span>
        <ul class="wp-objs">${(b.tasks.length ? b.tasks : [""]).map((t, k) => `<li><input type="text" data-task="${k}" value="${esc(t)}" placeholder="e.g. Refuse the form if the email is invalid"><button class="wp-ib danger" data-trm="${k}" title="Remove">✕</button></li>`).join("")}</ul>
        <button class="ap-link" data-tadd>+ An objective</button></div>
      <label class="wp-f"><span>Deliverable</span><input type="text" data-bf="deliverable" value="${esc(b.deliverable)}" placeholder="The link of the GitHub repo"></label>
      <label class="wp-f"><span>Hours</span><input type="number" data-bf="hours" min="1" max="40" value="${Number(b.hours) || 3}"></label></div>
      ${(s.merged || []).length ? `<div class="wp-merged"><span class="muted small">Folded in:</span>${s.merged.map((m) => `<span class="wp-chip k-brief">${esc(m)}</span>`).join("")}</div>` : ""}
      <div class="wp-feat"><input type="text" data-feat placeholder="Add a feature, e.g. a dark mode button in JavaScript"><button class="btn small" data-featadd="${esc(s.id)}">📦 Add to the brief</button></div>`;
  }
  const lang = s.kind === "code" ? `<label class="wp-f"><span>Language</span><select data-f="lang">${WP_LANGS.map((l) => `<option ${l === (s.lang || "javascript") ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : "";
  let body = `${head}<div class="wp-fields">${wpField(s, "prompt", s.kind === "code" ? "What to code" : "Question", { area: true, rows: 3, wide: true, ph: "Short and direct, like a quiz question" })}${lang}`;
  if (s.kind === "code") body += wpField(s, "starter", "Starter code <span class='muted'>(optional, never the answer)</span>", { area: true, mono: true, rows: 4, wide: true }) + wpField(s, "expected", "Expected answer / key points <span class='muted'>(the AI corrects with it; never shown)</span>", { area: true, mono: true, rows: 5, wide: true });
  if (s.kind === "answer") body += wpField(s, "expected", "Key points expected <span class='muted'>(one per line; never shown)</span>", { area: true, rows: 4, wide: true });
  if (s.kind === "mcq") body += `<div class="wp-f wide"><span>Choices <span class="muted">(tick the right ones)</span></span><div class="wp-ch">${(s.choices.length ? s.choices : ["", "", "", ""]).map((c, k) => `<div class="wp-chr"><input type="checkbox" data-ok="${k}" ${s.answer.includes(k) ? "checked" : ""} aria-label="Right answer"><input type="text" data-c="${k}" value="${esc(c)}" placeholder="Choice ${k + 1}"><button class="wp-ib" data-crm="${k}" title="Remove">✕</button></div>`).join("")}</div><button class="ap-link" data-cadd>+ A choice</button></div>`;
  body += `</div><p class="toolbar">${ai("rephrase", "Improve the wording", "Clear, short, direct; always in French")}${ai("fill", s.kind === "mcq" ? "Write the choices" : s.kind === "code" ? "Write the starter and the answer" : "Write the key points", "From the question")}</p>`;
  return body;
}
function chListHtml(s, q) {
  const lib = (WPS.lib || []).filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.id === s.challenge_id) - (a.id === s.challenge_id));   // the chosen one first
  if (!WPS.lib) return `<p class="muted small">Loading the library…</p>`;
  if (s.challenge_id && s.challenge && !lib.some((c) => c.id === s.challenge_id)) lib.unshift({ id: s.challenge_id, ...s.challenge });
  return lib.slice(0, 60).map((c) => `<label class="wp-cho ${c.id === s.challenge_id ? "on" : ""}"><input type="radio" name="ch-${esc(s.id)}" value="${c.id}" ${c.id === s.challenge_id ? "checked" : ""}><b>${esc(c.title)}</b> ${diffTag(c.difficulty)} <span class="muted small">${esc(KIND[c.kind] || c.kind)}</span></label>`).join("") || `<p class="muted small">No challenge matches.</p>`;
}
function peekHtml(s, st) {
  const n = s.kind === "brief" ? (s.brief?.tasks || []).length : 0, ticks = n ? `<span class="wp-objpeek"><span class="ap-wpbar"><i style="width:${Math.round((100 * (s.checks || []).length) / n)}%"></i></span>${(s.checks || []).length}/${n} objectives ticked</span>` : "";
  if (!s.work && !s.review) return ticks || `<span class="muted small">${st?.locked ? "Locked: the part before isn't passed yet" : s.kind === "challenge" ? (st?.asg === "open" ? "Not solved yet (in Discord)" : "") : s.kind === "lesson" ? "Not studied yet" : "Not answered yet"}</span>`;
  if (s.kind === "lesson") return `<span class="muted small">✓ Studied ${esc(fmtAgo(s.work?.at))}</span>`;
  return ticks + trackHtml(s, st, true);
}
function trackHtml(s, st, short = false) {
  const w = s.work, V = { correct: ["up", "✓ Right"], partial: ["warn", "Almost"], wrong: ["down", "Wrong"], submitted: ["blue", "Handed in"] };
  let h = "";
  if (!short) {
    if (s.kind === "challenge") h += `<p><b>${esc(s.challenge?.title || "")}</b> ${s.challenge ? diffTag(s.challenge.difficulty) : ""} <span class="muted small">· assignment ${esc(st?.asg || "")}</span></p>`;
    else if (s.kind === "brief") {
      const ck = new Set(s.checks || []), n = (s.brief?.tasks || []).length;
      h += `<div class="wp-ctx">${wpCtx(s.brief?.context || "")}</div><div class="wp-h">Objectives ${WPS.plan.status === "draft" ? "" : `<span class="wp-objn">${ck.size}/${n} ticked by ${wpFirst()}${s.checked_at ? ` · ${esc(fmtAgo(s.checked_at))}` : ""}</span>`}</div>
        <ul class="wp-objl ${WPS.plan.status === "draft" ? "" : "ticks"}">${(s.brief?.tasks || []).map((t, k) => WPS.plan.status === "draft" ? `<li>${esc(t)}</li>`
          : `<li class="${ck.has(k) ? "on" : ""}"><button type="button" class="wp-tick" data-tck="${esc(s.id)}" data-k="${k}" data-on="${ck.has(k) ? 0 : 1}" title="${ck.has(k) ? "Done: click to mark it not done" : "Not done: click to mark it done"}" aria-label="${esc(t)}: ${ck.has(k) ? "done" : "not done yet"}">${ck.has(k) ? "✓" : ""}</button>${esc(t)}</li>`).join("")}</ul>
        ${WPS.plan.status === "draft" ? "" : `<p class="small muted" style="margin:-4px 0 8px">Tick what you saw done; ${wpFirst()} sees the same list.</p>`}`;
    }
    else if (s.kind === "lesson") h += `<details class="wp-fold"><summary class="small">Its content</summary><pre class="wp-ans">${esc(s.prompt)}</pre></details>`;
    else h += `<p class="wp-q">${esc(s.prompt)}</p>`;
  }
  if (w) {
    const v = V[w.verdict] || ["", ""];
    const ans = Array.isArray(w.answer) ? w.answer.map((k) => s.choices[k]).join(" · ") : w.answer;
    h += `<div class="wp-work"><div class="wp-work-h"><span class="wp-state ${v[0]}">${v[1]}</span><span class="muted small">${w.tries > 1 ? `${w.tries} tries · ` : ""}${fmtAgo(w.at)}</span></div>
      ${s.kind === "brief" ? `<p><a href="${esc(w.link)}" target="_blank" rel="noopener noreferrer">${esc(w.link)}</a></p>${w.note ? `<p class="small">« ${esc(w.note)} »</p>` : ""}` : ans != null ? `<pre class="wp-ans">${esc(ans)}</pre>` : ""}
      ${w.comment && s.kind !== "brief" ? `<p class="small"><b>The AI:</b> ${esc(w.comment)}</p>` : ""}</div>`;
  }
  if (s.review) h += `<div class="wp-rev ${s.review.ok ? "ok" : "ko"}"><b>${s.review.ok ? "✓ You marked it done" : "✗ You marked it not done (to redo)"}</b>${s.review.comment ? `<p class="wp-revc">${esc(s.review.comment)}</p>` : ""}</div>`;
  // the teacher marks every action done or not, with a comment (an answer, a challenge, a mini brief, or done in class)
  if (!short && WPS.plan.status !== "draft") h += `<div class="wp-revf">
      <textarea data-rvc="${esc(s.id)}" rows="3" maxlength="1000" placeholder="A comment for ${wpFirst()} (optional): what's right, what to fix…">${esc(s.review?.comment || "")}</textarea>
      <div class="wp-revb"><button class="btn small primary" data-rv="${esc(s.id)}" data-ok="1">✓ Done</button><button class="btn small" data-rv="${esc(s.id)}" data-ok="0">✗ Not done</button>${s.review ? `<button class="btn small" data-rvclear="${esc(s.id)}" title="Remove your mark: the action's state comes from ${wpFirst()}'s work again">Remove the mark</button>` : ""}</div></div>`;
  return h;
}
// a brief's context: its parts (a line starting with an emoji) as headings, « - » lines as lists
function wpCtx(text) {
  let out = "", list = false;
  for (const raw of String(text).split("\n")) {
    const l = raw.trim();
    const item = l.match(/^[-•*]\s+(.*)$/);
    if (item) { if (!list) { out += "<ul>"; list = true; } out += `<li>${esc(item[1])}</li>`; continue; }
    if (list) { out += "</ul>"; list = false; }
    if (!l) continue;
    out += /^\p{Extended_Pictographic}/u.test(l) && l.length < 60 ? `<h4>${esc(l)}</h4>` : `<p>${esc(l)}</p>`;
  }
  return out + (list ? "</ul>" : "");
}
function sendPanelHtml(count) {
  const p = WPS.plan;
  const due = p.due_at ? new Date(p.due_at * 1000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return `<section class="panel wp-send"><h2>Send to ${wpFirst()}</h2>
    <label class="wp-f wide"><span>Title</span><input type="text" id="wp-title" value="${esc(p.title)}" maxlength="120"></label>
    <label class="wp-f wide"><span>Message <span class="muted">(at the top of their page)</span></span><textarea id="wp-msg" rows="4" placeholder="e.g. On reprend les bases de Flexbox ensemble : fais les actions dans l'ordre.">${esc(p.message)}</textarea></label>
    <label class="wp-f wide"><span>Due <span class="muted">(optional)</span></span><input type="datetime-local" id="wp-due" value="${due}"></label>
    ${p.steps.some((s) => s.kind === "lesson") ? `<label class="wp-gate"><input type="checkbox" id="wp-gated" ${p.gated ? "checked" : ""}><span><b>🔒 One part at a time</b><span class="muted small">Each part opens only when every question of the part before is right.</span></span></label>` : ""}
    <div class="wp-sumk">${count.length ? count.map(([k, n]) => `<span class="wp-chip k-${k}">${WK[k].ico} ${n} ${esc(WK[k].label)}</span>`).join("") : `<span class="muted small">No action yet</span>`}</div>
    ${wpClass() ? "" : `<button class="btn primary wp-go" id="wp-send" ${p.steps.length ? "" : "disabled"}>🧭 Send the plan</button>`}
    <button class="btn wp-go ${wpClass() ? "primary" : ""}" id="wp-class" ${p.steps.length ? "" : "disabled"} title="This plan for every student of the class: a plan each, sent by DM">👥 Send to the whole class</button>
    <p class="muted small">${wpFirst()} gets a private page by DM. They answer there and the AI corrects at once (they can try again); the challenges are done in Discord (/assignments); the mini brief is handed in as a link that you validate.</p></section>`;
}
function progressPanelHtml(st) {
  const p = WPS.plan, pct = st?.pct ?? 0, r = 46, c = 2 * Math.PI * r;
  const toReview = p.steps.filter((s) => s.kind === "brief" && s.work && !s.review).length;
  return `<section class="panel wp-prog"><h2>${p.status === "done" ? "🎉 Done" : "Progress"}</h2>
    <div class="wp-ring"><svg viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="${r}" class="bg"/><circle cx="55" cy="55" r="${r}" class="fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/></svg>
      <div><b>${pct}%</b><span>${st?.done ?? 0}/${st?.total ?? p.steps.length} action${(st?.total ?? p.steps.length) > 1 ? "s" : ""} done${st?.objTotal ? `<br>${st.objDone}/${st.objTotal} objectives ticked` : ""}</span></div></div>
    ${partsHtml(st)}
    ${toReview ? `<p class="wp-alert">📦 ${toReview} mini brief${toReview > 1 ? "s" : ""} to validate below</p>` : ""}
    <dl class="wp-dl"><dt>Sent</dt><dd>${fmtDateTime(p.sent_at)}</dd>${p.due_at ? `<dt>Due</dt><dd>${fmtDateTime(p.due_at)}${p.status === "sent" && p.due_at < Date.now() / 1000 ? ` <span class="wp-state warn">passed</span>` : ""}</dd>` : ""}${p.done_at ? `<dt>Finished</dt><dd>${fmtDateTime(p.done_at)}</dd>` : ""}</dl>
    ${(p.extensions || []).length ? `<details class="wp-fold small"><summary>⏳ Extended ${p.extensions.length} time${p.extensions.length > 1 ? "s" : ""}</summary><ul class="wp-ext">${p.extensions.slice().reverse().map((x) => `<li>${x.from ? `${esc(fmtDateTime(x.from))} → ` : ""}<b>${esc(fmtDateTime(x.to))}</b> <span class="muted">· ${esc(fmtAgo(x.at))}${x.reopened ? ` · ${x.reopened} challenge(s) reopened` : ""}</span>${x.reason ? `<br><span class="muted">${esc(x.reason)}</span>` : ""}</li>`).join("")}</ul></details>` : ""}
    ${p.status === "sent" ? `<button class="btn small" id="wp-extend" title="More time for this plan: a new due date, its challenges pushed back">⏳ Extend the time</button>` : ""}
    ${WPS.url ? `<button class="btn small" id="wp-copy">Copy their link</button>` : ""}
    ${p.message ? `<blockquote class="ap-note"><p>${esc(p.message)}</p></blockquote>` : ""}
    <label class="wp-f wide" style="margin-top:12px"><span>Feedback <span class="muted">(your word on the plan · goes to the « Feedback » column of Suivi Formateur)</span></span>
      <textarea id="wp-fb" rows="3" placeholder="e.g. Bon travail sur Flexbox, Git reste à revoir.">${esc(p.feedback || "")}</textarea></label>
    <p class="small muted" id="wp-fbs" style="margin:2px 0 0"></p></section>${guidePanelHtml()}${asksPanelHtml()}`;
}
/** A course in parts: where the student is in it (passed, open, locked). */
function partsHtml(st) {
  const parts = (st?.parts || []).filter((x) => x.lesson >= 0 || st.parts.length > 1);
  if (!parts.some((x) => x.lesson >= 0)) return "";
  const ICO = { done: "✓", open: "▶", locked: "🔒" };
  return `<div class="wp-h">Parts${WPS.plan.gated ? ` <span class="muted small">one at a time</span>` : ""}</div><ol class="wp-parts">${parts.map((x) => `<li class="${x.state}"><span class="wp-pi">${ICO[x.state]}</span><span class="wp-pt">${esc(x.title)}</span><span class="muted small">${x.done}/${x.total}</span></li>`).join("")}</ol>`;
}
/** 📚 Their guide (on their page, "Mes notions"): each lacune explained, with resources; French, darija or English. */
function guidePanelHtml() {
  const g = WPS.guide, url = WPS.url ? `${WPS.url}#notions` : "";
  const st = !g ? `<p class="small muted">Made when they first open it.</p>`
    : g.state === "making" ? `<p class="small"><span class="wp-state blue">Being made…</span> it takes about a minute.</p>`
    : g.state === "failed" ? `<p class="small gh-warn">❌ ${esc(g.error || "It couldn't be made.")}</p>`
    : `<p class="small muted" style="margin:0 0 6px">${g.notions.length} notion${g.notions.length > 1 ? "s" : ""} explained · ${g.resources} resource${g.resources === 1 ? "" : "s"} · made ${esc(fmtAgo(g.at))}${g.langs.length ? ` · read in ${g.langs.map((l) => ({ ary: "darija", en: "English" })[l] || l).join(", ")}` : ""}</p>
      <ul class="wp-gnot">${g.notions.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;
  return `<section class="panel wp-guide"><div class="panel-head"><h2>📚 Their guide</h2>${url ? `<a class="btn small" href="${esc(url)}" target="_blank" rel="noopener">See it ↗</a>` : ""}</div>
    <p class="small muted" style="margin-top:-4px">On their page, <b>Mes notions</b>: each lacune explained for them, an example, the traps, a self-test and real resources (found by a web search, never made up). In French, darija or English.</p>
    ${st}<button class="btn small" id="wp-guide-go">${g && g.state === "ready" ? "↻ Make it again" : "✨ Make it now"}</button></section>`;
}
const WP_ASK = { waiting: ["warn", "Waiting"], helping: ["blue", "You're on it"], done: ["up", "Answered"], cancelled: ["", "Cancelled"] };
/** The student's questions from their page: they are in the Help queue, answered there. */
function asksPanelHtml() {
  const a = WPS.asks || [];
  if (!a.length) return "";
  const open = a.filter((x) => x.status === "waiting" || x.status === "helping").length;
  return `<section class="panel wp-asks"><div class="panel-head"><h2>✋ Their questions</h2>${open ? `<a class="btn small primary" href="#/hands">Answer (${open})</a>` : ""}</div>
    ${a.map((x) => `<div class="wp-ask"><div class="wp-ask-h"><span class="wp-state ${WP_ASK[x.status]?.[0] || ""}">${WP_ASK[x.status]?.[1] || esc(x.status)}</span><span class="muted small">${esc(fmtAgo(x.at))}${x.stepTitle ? ` · ${esc(x.stepTitle)}` : ""}</span></div>
      <p>${esc(x.question)}</p>${x.reply ? `<p class="small muted"><b>You:</b> ${esc(x.reply)}</p>` : ""}</div>`).join("")}
    <p class="small muted" style="margin:6px 0 0">Their questions go to the <a href="#/hands">Help queue</a>; your answer reaches them on this page and by DM.</p></section>`;
}

// ------------------------------------------------------------------ wiring
function wpStep(id) { return WPS.plan.steps.find((s) => s.id === id); }
function wpSaveSoon() {
  if (!wpDraft()) return;
  const el = $("#wp-saved"); if (el) el.textContent = "Saving…";
  clearTimeout(WPS.timer);
  WPS.timer = setTimeout(wpSaveNow, 700);
}
async function wpSaveNow() {
  clearTimeout(WPS.timer);
  const p = WPS.plan;
  const body = { steps: p.steps, title: $("#wp-title")?.value ?? p.title, message: $("#wp-msg")?.value ?? p.message, due_at: wpDueValue(), gated: !!p.gated };
  try {
    WPS.saving = api(`/wplans/${p.id}`, { method: "PUT", body });
    const r = await WPS.saving;
    // keep what was typed meanwhile; take the challenges' names from the server
    for (const s of r.plan.steps) { const mine = wpStep(s.id); if (mine && s.kind === "challenge") mine.challenge = s.challenge; }
    const el = $("#wp-saved"); if (el) el.textContent = "✓ Saved";
  } catch (e) { const el = $("#wp-saved"); if (el) el.textContent = e.message; }
  finally { WPS.saving = null; }
}
function wpDueValue() { const v = $("#wp-due")?.value; return v ? Math.floor(new Date(v).getTime() / 1000) : null; }
function wpNewStep(kind, extra = {}) {
  return { id: Math.random().toString(36).slice(2, 8), kind, title: "", notion: "", why: "", prompt: "", lang: kind === "code" ? "javascript" : "", starter: "", expected: "", choices: kind === "mcq" ? ["", "", "", ""] : [], answer: [], challenge_id: null, brief: kind === "brief" ? { context: "", tasks: [], deliverable: "Le lien du dépôt GitHub", hours: 3 } : null, ...extra };
}
async function wpLib() { if (!WPS.lib) { WPS.lib = (await loadChallenges()).filter((c) => (c.status || "active") === "active"); } return WPS.lib; }

async function wpStepAi(s, action, notion) {
  WPS.busy.add(s.id); WPS.open.add(s.id); drawWorkPlan();
  try {
    if (WPS.saving) await WPS.saving;
    const r = await api(`/wplans/${WPS.plan.id}/ai`, { method: "POST", body: { action, step: s, kind: s.kind, notion: notion ?? s.notion } });
    const k = WPS.plan.steps.findIndex((x) => x.id === s.id);
    if (k >= 0) WPS.plan.steps[k] = { ...r.step, id: s.id };
    toast(action === "rephrase" ? "Wording improved" : "Written by the AI: check it and edit what you want");
  } catch (e) { toast(e.message, true); }
  WPS.busy.delete(s.id); drawWorkPlan(); wpSaveSoon();
}

// folds actions (or a feature the teacher typed) into the mini brief: features of the same project, not separate exercises
async function wpIntegrate(adds, wish = "") {
  const p = WPS.plan;
  let brief = p.steps.find((s) => s.kind === "brief");
  if (!brief) { brief = wpNewStep("brief"); p.steps.push(brief); }
  WPS.busy.add(brief.id); WPS.open.add(brief.id); drawWorkPlan();
  try {
    if (WPS.saving) await WPS.saving;
    const r = await api(`/wplans/${p.id}/ai`, { method: "POST", body: { action: "integrate", step: brief, adds, ask: wish } });
    const k = p.steps.findIndex((x) => x.id === brief.id);
    if (k >= 0) p.steps[k] = { ...r.step, id: brief.id };
    toast(adds.length > 1 ? `${adds.length} actions folded into the mini brief` : "Folded into the mini brief: check its tasks");
  } catch (e) { toast(e.message, true); }
  WPS.busy.delete(brief.id); drawWorkPlan(); wpSaveSoon();
}

function wireWorkPlan() {
  const p = WPS.plan, draft = wpDraft();
  if ($("#wp-guide-go")) $("#wp-guide-go").onclick = (e) => busy(e.currentTarget, async () => {
    const r = await api(`/wplans/${p.id}/guide`, { method: "POST", body: {} });
    Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null }); drawWorkPlan();
    toast(r.guide?.state === "ready" ? "Their guide is ready" : "The guide couldn't be made", r.guide?.state !== "ready");
  });
  $("#wp-dup").onclick = (e) => busy(e.currentTarget, wpCopyDialog);
  if ($("#wp-give")) $("#wp-give").onclick = (e) => busy(e.currentTarget, () => giveWorkDialog([p.sid]));
  if ($("#wp-gaps")) $("#wp-gaps").onclick = (e) => busy(e.currentTarget, () => gapsDialog({ discord_id: p.sid, name: p.name }));
  // 👥 the class: a mise en situation on the same lacunes (the wizard, from the sprint, with them as wishes)
  if ($("#wp-mise")) $("#wp-mise").onclick = () => {
    const lac = (p.diag?.lacunes || []).map((l) => l.notion);
    window.mesOpenNew = { sprint: p.sprint, wishes: lac.length ? `Sur les lacunes de la classe : ${lac.join(" ; ")}` : `Sur les objectifs non atteints du sprint ${p.sprint}` };
    location.hash = "#/mises-en-situation";
  };
  $("#wp-del").onclick = () => confirmDialog(draft ? "Delete this draft?" : `Delete ${p.name}'s plan?`, draft ? "Its diagnosis and actions are lost." : "Their page stops working and its open challenges are cancelled. What they did stays in their history.", "Delete",
    async () => { await api(`/wplans/${p.id}`, { method: "DELETE", confirmed: true }); toast("Plan deleted"); location.hash = "#/assignments"; }, true);
  $$("[data-toggle]").forEach((b) => b.onclick = () => { const id = b.dataset.toggle; WPS.open.has(id) ? WPS.open.delete(id) : WPS.open.add(id); drawWorkPlan(); });
  if ($("#wp-copy")) $("#wp-copy").onclick = () => { navigator.clipboard?.writeText(WPS.url); toast("Link copied"); };
  if ($("#wp-extend")) $("#wp-extend").onclick = () => wpExtendDialog();
  // the teacher's feedback on the plan: saved as they type (then in the sheet, 2 minutes later)
  if ($("#wp-fb")) {
    let t = null;
    $("#wp-fb").addEventListener("input", () => {
      clearTimeout(t); $("#wp-fbs").textContent = "…";
      t = setTimeout(async () => {
        try { const r = await api(`/wplans/${WPS.plan.id}`, { method: "PUT", body: { feedback: $("#wp-fb").value } }); WPS.plan.feedback = r.plan.feedback; $("#wp-fbs").textContent = "Saved ✓ · in the sheet within a few minutes"; }
        catch (e) { $("#wp-fbs").textContent = e.message; }
      }, 800);
    });
  }
  // the diagnosis
  if ($("#wp-ask")) $("#wp-ask").addEventListener("input", (e) => { WPS.wish = e.target.value; });
  const diagnose = async () => {
    WPS.wish = $("#wp-ask")?.value ?? WPS.wish ?? "";
    WPS.busy.add("diag"); $("#wp-diag").innerHTML = diagHtml();
    try { if (WPS.saving) await WPS.saving; const r = await api(`/wplans/${p.id}/diagnose`, { method: "POST", body: { ask: WPS.wish } }); WPS.plan.diag = r.plan.diag; }
    catch (e) { toast(e.message, true); }
    WPS.busy.delete("diag"); drawWorkPlan();
  };
  if ($("#wp-diagnose")) $("#wp-diagnose").onclick = diagnose;
  if ($("#wp-diagnose2")) $("#wp-diagnose2").onclick = diagnose;
  $$("[data-into]").forEach((b) => b.onclick = () => wpIntegrate([p.diag.proposals[Number(b.dataset.into)]]));
  $$("[data-intolac]").forEach((b) => b.onclick = () => { const l = p.diag.lacunes[Number(b.dataset.intolac)]; wpIntegrate([{ title: l.notion, notion: l.notion, why: l.why, kind: "notion" }]); });
  $$("[data-featadd]").forEach((b) => b.onclick = () => {
    const inp = $("[data-feat]", b.closest(".wp-step")), v = inp.value.trim();
    if (!v) { inp.focus(); return toast("Write the feature to add first", true); }
    wpIntegrate([{ title: v, kind: "feature" }], v);
  });
  $$("[data-prop]").forEach((b) => b.onclick = () => { const s = { ...p.diag.proposals[Number(b.dataset.prop)], id: Math.random().toString(36).slice(2, 8) }; p.steps.push(s); drawWorkPlan(); wpSaveSoon(); });
  if ($("#wp-addall")) $("#wp-addall").onclick = () => {
    const have = new Set(p.steps.map((s) => s.kind + "|" + (s.prompt || s.title)));
    const merged = new Set(p.steps.find((s) => s.kind === "brief")?.merged || []);
    const todo = p.diag.proposals.filter((s) => !have.has(s.kind + "|" + (s.prompt || s.title)) && !merged.has(s.title));
    const briefIn = p.steps.some((s) => s.kind === "brief"), briefProp = todo.find((s) => s.kind === "brief");
    // with a mini brief: the code and the challenges become its features; the questions stay quick checks
    if (!briefIn && briefProp) p.steps.push({ ...briefProp, id: Math.random().toString(36).slice(2, 8) });
    const fold = briefIn || briefProp ? todo.filter((s) => s.kind === "code" || s.kind === "challenge") : [];
    for (const s of todo) if (s !== briefProp && !fold.includes(s)) p.steps.push({ ...s, id: Math.random().toString(36).slice(2, 8) });
    drawWorkPlan(); wpSaveSoon();
    if (fold.length) wpIntegrate(fold); else toast("Every proposed action is in the plan: open one to edit it");
  };
  $$("[data-mk]").forEach((b) => b.onclick = () => {
    const l = p.diag.lacunes[Number(b.dataset.lac)];
    const s = wpNewStep(b.dataset.mk, { notion: l.notion, title: l.notion });
    p.steps.push(s);
    if (b.dataset.mk === "challenge") wpLib().catch(() => {});
    wpStepAi(s, "make", l.notion);
  });
  if (!draft) {
    $$("[data-rv]").forEach((b) => b.onclick = () => busy(b, async () => {
      const c = $(`[data-rvc="${CSS.escape(b.dataset.rv)}"]`)?.value || "";
      const r = await api(`/wplans/${p.id}/review`, { method: "POST", body: { step: b.dataset.rv, ok: b.dataset.ok === "1", comment: c } });
      Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null }); drawWorkPlan(); toast(b.dataset.ok === "1" ? "Marked done" : `Marked not done: ${p.name} will see it's to redo`);
    }));
    $$("[data-rvclear]").forEach((b) => b.onclick = () => busy(b, async () => {
      const r = await api(`/wplans/${p.id}/review`, { method: "POST", body: { step: b.dataset.rvclear, clear: true } });
      Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null }); drawWorkPlan(); toast("Mark removed");
    }));
    $$("[data-tck]").forEach((b) => b.onclick = () => busy(b, async () => {
      const r = await api(`/wplans/${p.id}/check`, { method: "POST", body: { step: b.dataset.tck, i: Number(b.dataset.k), on: b.dataset.on === "1" } });
      Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null }); drawWorkPlan();
    }));
    return;
  }
  // the actions
  $("#wp-import").onclick = wpImportDialog;
  $$("[data-add]").forEach((b) => b.onclick = () => { const s = wpNewStep(b.dataset.add); p.steps.push(s); WPS.open.add(s.id); if (s.kind === "challenge") wpLib().then(drawWorkPlan).catch(() => {}); drawWorkPlan(); wpSaveSoon();
    setTimeout(() => $(`.wp-step[data-sid="${s.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50); });
  $$("[data-up]").forEach((b) => b.onclick = () => { const i = Number(b.dataset.up); [p.steps[i - 1], p.steps[i]] = [p.steps[i], p.steps[i - 1]]; drawWorkPlan(); wpSaveSoon(); });
  $$("[data-down]").forEach((b) => b.onclick = () => { const i = Number(b.dataset.down); [p.steps[i + 1], p.steps[i]] = [p.steps[i], p.steps[i + 1]]; drawWorkPlan(); wpSaveSoon(); });
  $$("[data-rm]").forEach((b) => b.onclick = () => { p.steps.splice(Number(b.dataset.rm), 1); drawWorkPlan(); wpSaveSoon(); });
  $$("[data-ai]").forEach((b) => b.onclick = () => { const s = wpStep(b.dataset.sid); if (s.kind === "challenge") wpLib().catch(() => {}); wpStepAi(s, b.dataset.ai); });
  for (const card of $$(".wp-step.open")) {
    const s = wpStep(card.dataset.sid);
    if (!s) continue;
    $$("[data-f]", card).forEach((el) => el.addEventListener("input", () => { s[el.dataset.f] = el.value; if (el.dataset.f === "title") $(".wp-st b", card).textContent = el.value || "Untitled"; wpSaveSoon(); }));
    $$("[data-bf]", card).forEach((el) => el.addEventListener("input", () => {
      s.brief = s.brief || { context: "", tasks: [], deliverable: "", hours: 3 };
      const k = el.dataset.bf; s.brief[k] = k === "hours" ? Number(el.value) || 3 : el.value; wpSaveSoon();
    }));
    // the brief's objectives: one line each
    const tasksNow = () => $$("[data-task]", card).map((i) => i.value.trim()).filter(Boolean);
    $$("[data-task]", card).forEach((el) => {
      el.addEventListener("input", () => { s.brief.tasks = tasksNow(); wpSaveSoon(); });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); s.brief.tasks = tasksNow(); s.brief.tasks.splice(Number(el.dataset.task) + 1, 0, ""); WPS.focusTask = Number(el.dataset.task) + 1; drawWorkPlan(); } });
    });
    $$("[data-trm]", card).forEach((el) => el.onclick = () => { s.brief.tasks = tasksNow().filter((_, k) => k !== Number(el.dataset.trm)); drawWorkPlan(); wpSaveSoon(); });
    if ($("[data-tadd]", card)) $("[data-tadd]", card).onclick = () => { s.brief.tasks = [...tasksNow(), ""]; WPS.focusTask = s.brief.tasks.length - 1; drawWorkPlan(); };
    if (WPS.focusTask != null && $(`[data-task="${WPS.focusTask}"]`, card)) { $(`[data-task="${WPS.focusTask}"]`, card).focus(); WPS.focusTask = null; }
    $$("[data-c]", card).forEach((el) => el.addEventListener("input", () => { s.choices[Number(el.dataset.c)] = el.value; wpSaveSoon(); }));
    $$("[data-ok]", card).forEach((el) => el.addEventListener("change", () => { const k = Number(el.dataset.ok); s.answer = el.checked ? [...new Set([...s.answer, k])].sort() : s.answer.filter((x) => x !== k); wpSaveSoon(); }));
    $$("[data-crm]", card).forEach((el) => el.onclick = () => { const k = Number(el.dataset.crm); s.choices.splice(k, 1); s.answer = s.answer.filter((x) => x !== k).map((x) => (x > k ? x - 1 : x)); drawWorkPlan(); wpSaveSoon(); });
    if ($("[data-cadd]", card)) $("[data-cadd]", card).onclick = () => { if (s.choices.length < 6) s.choices.push(""); drawWorkPlan(); };
    const chq = $("[data-chq]", card);
    if (chq) {
      wpLib().then(() => { $("[data-chl]", card).innerHTML = chListHtml(s, chq.value); wireCh(); }).catch((e) => ($("[data-chl]", card).innerHTML = `<p class="act-err">${esc(e.message)}</p>`));
      const wireCh = () => $$("[data-chl] input", card).forEach((r) => r.onchange = () => {
        const c = WPS.lib.find((x) => x.id === Number(r.value));
        s.challenge_id = c.id; s.challenge = { title: c.title, difficulty: c.difficulty, kind: c.kind }; if (!s.title) s.title = c.title;
        $$(".wp-cho", card).forEach((l) => l.classList.toggle("on", l.contains(r))); $(".wp-st b", card).textContent = s.title; wpSaveSoon();
      });
      chq.oninput = () => { $("[data-chl]", card).innerHTML = chListHtml(s, chq.value); wireCh(); };
    }
  }
  ["#wp-title", "#wp-msg", "#wp-due"].forEach((sel) => { const el = $(sel); if (el) el.addEventListener("input", () => { p.title = $("#wp-title").value; p.message = $("#wp-msg").value; p.due_at = wpDueValue(); wpSaveSoon(); }); });
  if ($("#wp-gated")) $("#wp-gated").onchange = (e) => { p.gated = e.target.checked; wpSaveSoon(); };
  if ($("#wp-class")) $("#wp-class").onclick = (e) => busy(e.currentTarget, () => wpCopyDialog({ all: true }));
  if ($("#wp-send")) $("#wp-send").onclick = (e) => busy(e.currentTarget, async () => {
    const go = await new Promise((res) => {
      openDialog(`Send the plan to ${p.name}?`, `<p>${p.steps.length} action${p.steps.length > 1 ? "s" : ""}. ${wpFirst()} gets their page by DM. The actions can't be changed afterwards (you can still validate and comment).</p>`,
        [{ label: "Cancel", action: async () => { dlg.close(); res(false); } }, { label: "🧭 Send", primary: true, action: async () => { dlg.close(); res(true); } }]);
      dlg.addEventListener("close", () => res(false), { once: true });
    });
    if (!go) return;
    clearTimeout(WPS.timer); if (WPS.saving) await WPS.saving;
    const r = await api(`/wplans/${p.id}/send`, { method: "POST", body: { edits: { steps: p.steps, title: $("#wp-title").value, message: $("#wp-msg").value, due_at: wpDueValue(), gated: !!p.gated } } });
    Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null });
    toast(r.dm ? `Sent: ${p.name} got their page by DM` : `Sent, but the DM couldn't go (closed DMs?): copy their link`, !r.dm);
    drawWorkPlan();
  });
}

// ------------------------------------------------------------------ ⏳ more time for a sent plan
const wpLocal = (t) => new Date(t * 1000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
function wpExtendDialog() {
  const p = WPS.plan, t0 = Math.floor(Date.now() / 1000), base = Math.max(p.due_at || 0, t0);
  const pick = (d) => wpLocal(base + d * 86400);
  openDialog("⏳ Extend the plan's time", `<p class="muted small">${p.due_at ? `Due now: <b>${esc(fmtDateTime(p.due_at))}</b>${p.due_at < t0 ? " (passed)" : ""}.` : "No due date yet."} The plan's challenges get the new date: the open ones are pushed back, the ones missed in time are open again.</p>
    <div class="wp-sumk" style="margin:8px 0">${[3, 7, 14].map((d) => `<button type="button" class="btn small" data-ext="${d}">+${d} days</button>`).join("")}</div>
    <label class="wp-f wide"><span>New due date</span><input type="datetime-local" id="wp-ext-to" value="${pick(7)}" min="${wpLocal(base + 60)}"></label>
    <label class="wp-f wide"><span>Why <span class="muted">(optional · in their DM)</span></span><textarea id="wp-ext-why" rows="2" maxlength="500" placeholder="e.g. Tu as été absent cette semaine : prends le temps de finir le mini-projet."></textarea></label>
    <label class="small"><input type="checkbox" id="wp-ext-dm" checked> Tell ${wpFirst()} by DM</label>`,
    [{ label: "Cancel", action: async () => dlg.close() },
     { label: "⏳ Extend", primary: true, action: async () => {
        const v = $("#wp-ext-to").value, to = v ? Math.floor(new Date(v).getTime() / 1000) : 0;
        const r = await api(`/wplans/${p.id}/extend`, { method: "POST", body: { due_at: to, reason: $("#wp-ext-why").value, notify: $("#wp-ext-dm").checked } });
        dlg.close();
        Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null });
        toast(`Extended to ${fmtDateTime(r.plan.due_at)}${r.reopened ? ` · ${r.reopened} challenge(s) reopened` : ""}${r.dm === false ? " · the DM couldn't go" : ""}`, r.dm === false);
        drawWorkPlan();
      } }]);
  $$("[data-ext]", dlg).forEach((b) => (b.onclick = () => { $("#wp-ext-to").value = pick(Number(b.dataset.ext)); }));
}

// ------------------------------------------------------------------ the same plan for other students, actions from JSON
// the same plan for others: chosen ones, or the whole class (o.all: everyone ticked, sent now, this plan too)
async function wpCopyDialog(o = {}) {
  const p = WPS.plan;
  if (!p.steps.length) return toast("Add at least one action first.", true);
  if (wpDraft()) { clearTimeout(WPS.timer); if (WPS.saving) await WPS.saving; await wpSaveNow(); }
  const rows = (await loadStudents()).filter((s) => s.discord_id !== p.sid);
  const low = (s) => s.niveau && (s.niveau.lv === "faible" || s.niveau.lv === "critique");
  openDialog(o.all ? "Send this plan to the whole class" : "Same plan for other students", `<p class="muted small">${p.steps.length} action(s), with the same title, message and due date. Each student gets their own plan: their answers, progress and guide are theirs.${o.all && wpDraft() && !wpClass() ? ` ${esc(p.name)} gets this one.` : ""} Untick the ones who shouldn't have it.</p>
    <div class="wpc-bar"><input type="search" id="wpc-q" placeholder="Search a student"><button class="btn small" id="wpc-all">Everyone</button><button class="btn small" id="wpc-low">Faible & Critique</button><button class="btn small" id="wpc-none">None</button></div>
    <div class="wpc-list">${rows.map((s) => `<label class="wpc-row" data-n="${esc(String(s.name || s.discord_id).toLowerCase())}"><input type="checkbox" value="${esc(s.discord_id)}" ${low(s) ? "data-low" : ""} ${o.all ? "checked" : ""}><b>${esc(s.name || s.discord_id)}</b>${s.team ? `<span class="muted small">${esc(s.team)}</span>` : ""}${nivPill(s.niveau)}</label>`).join("") || `<p class="muted">No other student.</p>`}</div>
    <p class="small" id="wpc-n">0 selected</p>
    <label class="wp-f wide"><span>Then</span><select id="wpc-send"><option value="0" ${o.all ? "" : "selected"}>Keep them as drafts: you check, then send each one</option><option value="1" ${o.all ? "selected" : ""}>Send them now: each gets their page by DM</option></select></label>`,
  [{ label: o.all ? "👥 Send to them" : "📋 Copy", primary: true, action: async () => {
    const students = $$(".wpc-row input:checked", dlg).map((i) => i.value);
    if (!students.length && !(o.all && wpDraft() && !wpClass())) throw new Error("Choose at least one student.");
    const send = $("#wpc-send", dlg).value === "1";
    // every student ticked: a plan for the whole class (kept out of the Suivi Formateur sheet's plans d'action)
    const all = rows.length > 0 && students.length >= rows.length;
    // the whole class: this draft goes too (to its student), with what was just typed
    if (o.all && send && wpDraft() && !wpClass()) {
      const r0 = await api(`/wplans/${p.id}/send`, { method: "POST", body: { edits: { steps: p.steps, title: $("#wp-title")?.value ?? p.title, message: $("#wp-msg")?.value ?? p.message, due_at: wpDueValue(), gated: !!p.gated } } });
      Object.assign(WPS, { plan: r0.plan, status: r0.status, url: r0.url });
      if (!students.length) { dlg.close(); toast(`Sent to ${p.name}`); location.hash = "#/assignments"; return; }
    }
    // by groups of 10 (each one: a plan, a DM, a guide written by the AI): a whole class never in one go
    const r = { made: [] };
    for (let i = 0; i < students.length; i += 10) {
      if (students.length > 10) $("#wpc-n", dlg).textContent = `Sending… ${i}/${students.length}`;
      r.made.push(...(await api(`/wplans/${p.id}/copy`, { method: "POST", body: { students: students.slice(i, i + 10), send, all } })).made);
    }
    dlg.close();
    const noDm = send ? r.made.filter((c) => !c.dm).length : 0;
    toast(send ? `Sent to ${r.made.length} student(s)${noDm ? ` · ${noDm} DM(s) couldn't go: copy their link from their plan` : ""}` : `${r.made.length} draft(s) made: open each one below to send it`, noDm > 0);
    location.hash = "#/assignments";
  } }]);
  const count = () => { $("#wpc-n", dlg).textContent = `${$$(".wpc-row input:checked", dlg).length} selected`; };
  $$(".wpc-row input", dlg).forEach((i) => i.onchange = count);
  $("#wpc-q", dlg).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$(".wpc-row", dlg).forEach((l) => { l.hidden = !!q && !l.dataset.n.includes(q); }); };
  $("#wpc-all", dlg).onclick = () => { $$(".wpc-row input", dlg).forEach((i) => { i.checked = true; }); count(); };
  count();
  $("#wpc-low", dlg).onclick = () => { $$(".wpc-row input[data-low]", dlg).forEach((i) => { i.checked = true; }); count(); };
  $("#wpc-none", dlg).onclick = () => { $$(".wpc-row input", dlg).forEach((i) => { i.checked = false; }); count(); };
}

function wpImportDialog() {
  const p = WPS.plan;
  openDialog("Import actions", `<p class="muted small">Paste the actions as JSON: a list of actions, or an object with a title, a message and its steps. They're added after the actions already here (80 at most), and you can edit each one.</p>
    <p class="muted small">A course: parts ("kind": "lesson"), each followed by its questions; "gated": true opens them one at a time.</p>
    <p class="toolbar" style="margin:0 0 8px"><label class="btn small">📂 Choose a .json file<input type="file" id="wpi-f" accept=".json,application/json" hidden></label></p>
    <textarea id="wpi-t" rows="12" style="width:100%;font:13px/1.5 var(--mono)" placeholder='{"steps": [{"kind": "code", "title": "…", "notion": "…", "prompt": "…"}]}'></textarea>`,
  [{ label: "⬆ Import", primary: true, action: async () => {
    let x;
    try { x = JSON.parse($("#wpi-t", dlg).value); } catch { throw new Error("This isn't valid JSON."); }
    const list = Array.isArray(x) ? x : Array.isArray(x?.steps) ? x.steps : [];
    if (!list.length) throw new Error("No action found: paste a list of actions, or {\"steps\": [...]}.");
    clearTimeout(WPS.timer); if (WPS.saving) await WPS.saving;
    const before = p.steps.length;
    // new actions: never the ids, work or review of where they came from
    const steps = [...p.steps, ...list.map(({ id, work, review, asg_id, checks, checked_at, ...s }) => s)];
    if (steps.length > 80) throw new Error(`${steps.length} actions: 80 at most in a plan.`);
    const body = { steps, title: (!Array.isArray(x) && x.title) || $("#wp-title")?.value || p.title, message: (!Array.isArray(x) && x.message) || ($("#wp-msg")?.value ?? p.message), due_at: wpDueValue(),
      gated: !Array.isArray(x) && "gated" in x ? !!x.gated : !!p.gated };
    const r = await api(`/wplans/${p.id}`, { method: "PUT", body });
    Object.assign(WPS, { plan: r.plan, status: r.status, url: r.url, asks: r.asks || [], guide: r.guide || null });
    dlg.close(); drawWorkPlan();
    const n = r.plan.steps.length - before;
    toast(n ? `${n} action(s) imported: open each one to check it` : "No action could be read: each one needs a kind (code, answer, mcq, challenge, brief, lesson)", !n);
  } }]);
  dlg.classList.add("wide");
  $("#wpi-f", dlg).onchange = async (e) => { const f = e.target.files[0]; if (f) $("#wpi-t", dlg).value = await f.text(); };
}

// ------------------------------------------------------------------ on the Plan d'action page: each student's plans
function wpCardLine(plans) {
  if (!plans.length) return "";
  return `<div class="ap-wp">${plans.slice(0, 2).map((p) => `<a href="#/wplan/${p.id}" class="ap-wpl ${p.status}"><span>🧭</span><b>${p.status === "draft" ? "Draft plan" : p.status === "done" ? "Plan done" : "Plan d'action"}</b>
    ${p.status === "draft" ? `<span class="muted small">${p.steps} action(s)</span>` : `<span class="ap-wpbar"><i style="width:${p.pct}%"></i></span><span class="small">${p.done}/${p.steps}</span>`}${p.toReview ? `<span class="wp-state blue">📦 to validate</span>` : ""}</a>`).join("")}</div>`;
}
function wpListHtml(plans) {
  if (!plans.length) return "";
  return `<section class="panel"><div class="panel-head"><h2>🧭 Plans d'action</h2><span class="muted small">${plans.length}</span></div>
    <div class="wp-list">${plans.map((p) => `<a class="wp-row" href="#/wplan/${p.id}">${avatar(p.name, p.sid)}<span class="wp-row-w"><b>${esc(p.name)}</b><span class="muted small">${esc(p.title)}</span></span>
      <span class="wp-row-k">${p.kinds.map((k) => WK[k]?.ico || "").join("")}</span>
      ${p.status === "draft" ? `<span class="wp-state">Draft</span>` : `<span class="ap-wpbar wide"><i style="width:${p.pct}%"></i></span><span class="small">${p.done}/${p.steps}</span>`}
      ${p.toReview ? `<span class="wp-state blue">📦 ${p.toReview} to validate</span>` : p.status === "done" ? `<span class="wp-state up">✓ Done</span>` : p.status === "sent" ? `<span class="muted small">${p.due_at ? `due ${fmtDate(p.due_at)}` : `sent ${fmtAgo(p.sent_at)}`}</span>` : `<span class="muted small">${fmtAgo(p.updated_at)}</span>`}</a>`).join("")}</div></section>`;
}

Object.assign(routes, { wplan: (id) => viewWorkPlan(id) });
