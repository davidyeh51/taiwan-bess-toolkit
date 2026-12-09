"use strict";

const project = window.TENDER_PROJECT;
const tabs = { overview: "決策總覽", insights: "盡職調查", questions: "投標釋疑", committee: "評選委員", tasks: "行動追蹤", deck: "15 分鐘簡報", sources: "來源" };
const statusOptions = ["待處理", "進行中", "待回覆", "受阻", "已完成"];
const storageKey = "tender-tracker:v1:" + project.id;
const byId = (id) => document.getElementById(id);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch]);
const h = escapeHTML;
const panel = byId("panel");
let view = "overview";
let filter = "";
let priorityOnly = false;
let slideIndex = 0;
let editingId = null;
let actions = {};
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function validActions(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw new Error("找不到可匯入的行動紀錄。");
  const clean = {};
  for (const [id] of project.tasks) {
    if (!Object.hasOwn(candidate, id)) continue;
    const value = candidate[id];
    if (!value || !statusOptions.includes(value.status) || typeof value.owner !== "string" || !value.owner.trim() || value.owner.length > 80 ||
      typeof value.due !== "string" || !datePattern.test(value.due) || Number.isNaN(Date.parse(value.due)) ||
      typeof value.notes !== "string" || value.notes.length > 1600) throw new Error(id + " 的欄位格式有誤。");
    clean[id] = { status: value.status, owner: value.owner, due: value.due, notes: value.notes };
  }
  return clean;
}

function notice(message = "") {
  byId("notice").textContent = message;
}

try {
  actions = validActions(JSON.parse(localStorage.getItem(storageKey) || "{}"));
} catch {
  notice("無法載入此瀏覽器的追蹤紀錄。請由先前匯出的備份還原。");
}

function save(next) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    actions = next;
    return true;
  } catch {
    return false;
  }
}

function source(code) {
  const row = project.sources.find(([id]) => id === code);
  return row ? '<a class="source" href="#sources" data-source="' + h(code) + '">依據　' + h(row[1]) + '</a>' : "";
}

function section(title, copy = "", controls = "") {
  return '<div class="section-head"><div><h2 id="section-title" tabindex="-1">' + h(title) + '</h2>' + (copy ? '<p class="muted">' + h(copy) + '</p>' : "") + '</div>' + controls + '</div>';
}

function action([id, category, title, owner, due, description, ref]) {
  return { id, category, title, description, ref, owner, due, status: "待處理", notes: "", ...actions[id] };
}

const isPriority = (id) => project.priorityQuestions.includes(id);

function questionLinks(ids = []) {
  return ids.length ? '<div class="reference-links">' + ids.map((id) =>
    '<a class="reference-link' + (isPriority(id) ? ' priority-link' : '') + '" href="#question-' + h(id) + '" data-question="' + h(id) +
    '">釋疑 ' + h(id) + '</a>').join("") + '</div>' : "";
}

function priorityPanel() {
  const rows = project.clarifications.filter(([id]) => isPriority(id));
  return '<aside class="priority-panel"><h3>優先向院方釋疑</h3><ol>' +
    rows.map(([id, title]) => '<li><a href="#question-' + h(id) + '" data-question="' + h(id) + '">' + h(title) + '</a></li>').join("") +
    '</ol></aside>';
}

function riskCard([id, level, title, problem, action, ref, locator, questions]) {
  return '<article class="card risk-card" id="risk-' + h(id) + '"><div class="tags"><span class="eyebrow">' + h(id) + '</span><span class="pill" data-risk="' +
    h(level) + '">' + h(level) + '風險</span>' + (questions.some(isPriority) ? '<span class="pill priority">優先釋疑</span>' : "") +
    '</div><h3>' + h(title) + '</h3><p>' + h(problem) + '</p><p><strong>投標前作業</strong>　' + h(action) +
    '</p><p class="muted small">' + h(locator) + '</p>' + source(ref) + questionLinks(questions) + '</article>';
}

function formalView() {
  return '<div class="section-head"><h2>正式公告重點</h2></div><div class="grid">' +
    project.formalNotes.map(([label, body, ref]) => '<article class="card"><h3>' + h(label) + '</h3><p>' + h(body) + '</p>' + source(ref) +
      '</article>').join("") + '</div>';
}

function taskCard(row) {
  const t = action(row);
  const questions = project.actionQuestions[t.id] || [];
  const primary = questions.some(isPriority);
  const risks = project.risks.filter((risk) => risk[8].includes(t.id)).map((risk) => risk[0]);
  return '<article class="card task' + (primary ? ' priority-task' : '') + '"><div><span class="eyebrow">' + h(t.id) + '</span><br><span class="pill" data-status="' + h(t.status) + '">' + h(t.status) +
    '</span></div><div>' + (primary ? '<span class="pill priority">優先釋疑</span>' : "") + '<h3>' + h(t.title) + '</h3><div class="meta muted small"><span>' + h(t.category) + '</span><span>' + h(t.owner) + '</span><time>' + h(t.due) +
    '</time></div><p>' + h(t.description) + '</p>' + (t.notes ? '<p class="history">' + h(t.notes) + '</p>' : "") + source(t.ref) +
    (risks.length ? '<p class="muted small">對應風險　' + h(risks.join("、")) + '</p>' : "") + questionLinks(questions) +
    '</div><button data-edit="' + h(t.id) + '" aria-label="更新 ' + h(t.title) + '">更新</button></article>';
}

function insightCard([id, category, title, body, ref, checkpoint]) {
  return '<article class="card" id="insight-' + h(id) + '"><span class="eyebrow">' + h(category) + '</span><h3>' + h(title) + '</h3><p>' + h(body) +
    '</p><p class="muted small"><strong>投審證據</strong>　' + h(checkpoint) + '</p>' + source(ref) + '</article>';
}

function questionCard([id, title, refs, problem]) {
  const priority = isPriority(id);
  return '<article class="card question-card' + (priority ? ' priority-question' : '') + '" id="question-' + h(id) +
    '" tabindex="-1"><div class="tags"><span class="eyebrow">釋疑 ' + h(id) + '</span>' +
    (priority ? '<span class="pill priority">優先向院方釋疑</span>' : "") + '</div><h3>' + h(title) + '</h3><p>' + h(problem) +
    '</p><p class="muted small">' + h(refs) + '</p></article>';
}

const figures = { decision: "決策證據", backup: "備援容量", finance: "收益情境", journey: "履約時序" };

function slideMarkup(slide, index) {
  const [title, seconds, figure, bullets, , ref] = slide;
  return '<article class="slide"><div class="slide-copy"><p class="eyebrow">' + String(index + 1).padStart(2,"0") + ' / ' + project.slides.length + '　' + seconds +
    ' 秒</p><h3>' + h(title) + '</h3><ul>' + bullets.map((b) => '<li>' + h(b) + '</li>').join("") + '</ul>' + source(ref) + '</div>' +
    (figures[figure] ? '<img src="svg/' + figure + '.svg" alt="' + h(figures[figure]) + '">' : "") + '</article>';
}

function overview() {
  const done = project.tasks.filter((row) => action(row).status === "已完成").length;
  return section("投標決策摘要", project.summary, '<button class="primary" data-tab="tasks">行動進度 ' + done + ' / ' + project.tasks.length + '</button>') +
    '<div class="metrics">' + project.metrics.map(([value, unit, label]) => '<article class="card metric"><strong>' + h(value) + '</strong><span>' + h(unit) + '</span><p class="muted small">' + h(label) + '</p></article>').join("") + '</div>' +
    priorityPanel() +
    '<div class="section-head"><h2>備標里程碑</h2></div><div class="dates">' + project.dates.map(([date, title, type]) => '<article class="card date"><span class="eyebrow">' + h(type) + '</span><h3>' + h(date) + '</h3><p>' + h(title) + '</p></article>').join("") + '</div>' +
    '<div class="section-head"><h2>決策圖解</h2></div><div class="figures">' + Object.entries(figures).filter(([key]) => key !== "decision").map(([key, label]) => '<a href="svg/' + key + '.svg" download><img src="svg/' + key + '.svg" alt=""><strong>' + h(label) + '</strong> <span class="small">下載 SVG</span></a>').join("") + '</div>';
}

function taskView() {
  const rows = project.tasks.filter((row) =>
    (!filter || action(row).status === filter) && (!priorityOnly || (project.actionQuestions[row[0]] || []).some(isPriority)));
  return section("行動追蹤", "日期為建議內部期限。此瀏覽器保存更新，可匯出備份。") +
    '<div class="toolbar"><label for="status-filter">狀態</label><select id="status-filter"><option value="">全部狀態</option>' +
    statusOptions.map((status) => '<option' + (filter === status ? ' selected' : '') + '>' + h(status) + '</option>').join("") +
    '</select><label class="check-label"><input type="checkbox" id="priority-filter"' + (priorityOnly ? ' checked' : '') +
    '>只看優先釋疑行動</label><button data-export>匯出備份</button><button data-restore>匯入備份</button></div><div class="tasks">' +
    (rows.length ? rows.map(taskCard).join("") : '<p class="notice-inline">目前沒有符合此狀態的行動。</p>') + '</div>';
}

function deckView() {
  const count = project.slides.length;
  const slide = project.slides[slideIndex];
  const total = project.slides.reduce((sum, item) => sum + item[1], 0);
  return '<div class="screen-only">' + section("投標決策簡報", count + " 頁 · " + (total / 60) + " 分鐘 · 含講稿", '<button data-print>列印全部／另存 PDF</button>') +
    '<p class="deck-priority"><strong>優先向院方釋疑</strong><button data-slide="3">01 收益估算</button><button data-slide="5">02 備援迴路</button><button data-slide="6">03 驗收方式</button></p>' +
    '<div class="controls"><button data-move="-1"' + (slideIndex === 0 ? ' disabled' : '') + '>上一頁</button><span class="slide-index">' +
    (slideIndex + 1) + ' / ' + count + '</span><button data-move="1"' + (slideIndex === count - 1 ? ' disabled' : '') +
    '>下一頁</button><label for="slide-picker">跳至</label><select id="slide-picker" style="width:auto">' + project.slides.map(([title], i) =>
      '<option value="' + i + '"' + (i === slideIndex ? ' selected' : '') + '>' + (i + 1) + '　' + h(title) + '</option>').join("") + '</select></div>' +
    slideMarkup(slide, slideIndex) + '<details class="notes" open><summary>講稿 · ' + slide[1] + ' 秒</summary><p>' + h(slide[4]) + '</p></details></div>' +
    '<div class="print-only">' + project.slides.map((item, i) => '<section class="print-section">' + slideMarkup(item, i) + '<div class="notes"><strong>講稿</strong><p>' + h(item[4]) + '</p></div></section>').join("") + '</div>';
}

function committeeTable(rows) {
  return '<div class="table-wrap"><table class="committee"><caption class="sr-only">評選委員公開專業背景清單</caption>' +
    '<thead><tr><th scope="col">姓名與職稱</th><th scope="col">學歷或經歷</th><th scope="col">專業領域</th><th scope="col">公開來源</th></tr></thead><tbody>' +
    rows.map(([id, name, role, experience, specialty, evidence, refs]) => '<tr><th scope="row"><span class="small muted">' + h(id) + '</span>　' +
      h(name) + '<p class="small muted">' + h(role) + '</p></th><td>' + h(experience) + '</td><td>' + h(specialty) + '<p class="small muted">' +
      h(evidence) + '</p></td><td>' + refs.map(([label, url]) => '<a class="small" rel="noopener noreferrer" href="' + h(url) + '">' + h(label) + '</a>').join("") + '</td></tr>').join("") +
    '</tbody></table></div>';
}

function sourcesView() {
  return section("文件依據", "條款定位依本案正式公告附件與公開閱覽回覆整理。") + '<div class="grid">' +
    project.sources.map(([id, name, detail, url]) => '<article class="card" id="source-' + h(id) + '"><span class="eyebrow">' + h(id) + '</span><h3>' + h(name) +
      '</h3><p>' + h(detail) + '</p>' + (url ? '<a rel="noopener noreferrer" href="' + h(url) + '">瀏覽公告</a>' : "") + '</article>').join("") + '</div>';
}

const normalize = (value) => String(value).normalize("NFKC").toLowerCase().replace(/(?<=\d),(?=\d)/g, "");
function search() {
  const query = byId("query").value.trim();
  const keys = normalize(query).split(/\s+/).filter(Boolean);
  const matches = (...values) => {
    const index = normalize(values.flat(Infinity).join(" "));
    return keys.every((term) => index.includes(term));
  };
  const committeeRows = project.committee.filter((r) => matches(r));
  const items = [
    ...project.insights.filter((r) => matches(r)).map(insightCard),
    ...project.risks.filter((r) => matches(r, r[7].some(isPriority) ? "優先釋疑" : "")).map(riskCard),
    ...project.clarifications.filter((r) => matches(r, isPriority(r[0]) ? "優先釋疑" : "")).map(questionCard),
    ...project.tasks.filter((r) => matches(Object.values(action(r)))).map(taskCard),
    ...project.slides.flatMap((r, i) => matches(r) ? ['<article class="card"><span class="eyebrow">簡報第 ' + (i + 1) +
      ' 頁</span><h3>' + h(r[0]) + '</h3><p>' + h(r[3].join("　")) + '</p><button data-slide="' + i + '">開啟簡報</button></article>'] : []),
    ...project.sources.filter((r) => matches(r)).map(([id, title, desc]) => '<article class="card"><h3>' + h(title) + '</h3><p>' + h(desc) + '</p>' + source(id) + '</article>')
  ];
  return section("搜尋結果", '「' + query + '」共 ' + (items.length + committeeRows.length) + ' 筆') +
    (committeeRows.length ? committeeTable(committeeRows) : "") +
    (items.length ? '<div class="tasks">' + items.join("") + '</div>' : "") +
    (committeeRows.length || items.length ? "" : '<p class="notice-inline">找不到符合項目。請調整關鍵字。</p>');
}

const views = {
  overview,
  insights: () => section("正式公告版盡職調查", "以正式公告、契約及需求說明書為準。") + priorityPanel() + formalView() +
    '<div class="section-head"><h2>九項履約與報價風險</h2></div><div class="grid">' + project.risks.map(riskCard).join("") + '</div>' +
    '<div class="section-head"><h2>投審分析</h2></div><div class="grid">' + project.insights.map(insightCard).join("") + '</div>',
  questions: () => section("投標釋疑", "先請院方釋明 01–03。每項均附招標文件條款。") +
    '<div class="question-priority">' + project.clarifications.filter(([id]) => isPriority(id)).map(questionCard).join("") +
    '</div><div class="section-head"><h2>其餘待確認事項</h2></div><div class="grid">' +
    project.clarifications.filter(([id]) => !isPriority(id)).map(questionCard).join("") + '</div>',
  committee: () => section("評選委員", "依據本案委員名單整理，共九位。公開專長、職掌及具名經歷附來源。", '<a class="button" href="committee.csv" download>下載委員清單 CSV</a>') + committeeTable(project.committee),
  tasks: taskView, deck: deckView, sources: sourcesView, search
};

function render(focus = false) {
  const active = byId("tabs").querySelector('[aria-current]');
  if (active) active.removeAttribute("aria-current");
  byId("tabs").querySelector('[data-tab="' + (view === "search" ? "overview" : view) + '"]').setAttribute("aria-current", "true");
  byId("workspace").dataset.view = view;
  panel.innerHTML = views[view]();
  if (focus) byId("section-title")?.focus({ preventScroll: true });
}

function selectView(next, focus = true) {
  if (!Object.hasOwn(tabs, next)) return;
  view = next;
  if (location.hash !== "#" + next) history.replaceState(null, "", "#" + next);
  render(focus);
}

function moveSlide(delta) {
  const next = Math.min(project.slides.length - 1, Math.max(0, slideIndex + delta));
  if (next !== slideIndex) {
    slideIndex = next;
    render();
    panel.querySelector('[data-move="' + delta + '"]:not(:disabled)')?.focus();
  }
}

function edit(id) {
  const row = project.tasks.find(([key]) => id === key);
  if (!row) return;
  const t = action(row);
  editingId = id;
  byId("edit-title").textContent = t.title;
  byId("state").value = t.status;
  byId("owner").value = t.owner;
  byId("due").value = t.due;
  byId("notes").value = t.notes;
  byId("edit-error").textContent = "";
  byId("editor").showModal();
}

function backup() {
  const file = new Blob([JSON.stringify({ schema: 1, project: project.id, actions }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = project.id + "-actions.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

byId("restore-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size > 200000) throw new Error("備份檔案太大。");
    const payload = JSON.parse(await file.text());
    if (payload.schema !== 1 || payload.project !== project.id) throw new Error("備份與目前標案不符。");
    const imported = validActions(payload.actions);
    if (!Object.keys(imported).length) throw new Error("備份沒有可匯入的紀錄。");
    if (!confirm("將合併匯入的紀錄。同一行動以備份的版本覆蓋，是否繼續？")) return;
    if (!save({ ...actions, ...imported })) throw new Error("瀏覽器無法儲存。");
    render();
    notice("已匯入 " + Object.keys(imported).length + " 筆行動紀錄。");
  } catch (error) {
    notice("匯入失敗。" + error.message);
  }
});

byId("edit-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const update = { status: byId("state").value, owner: byId("owner").value.trim(), due: byId("due").value, notes: byId("notes").value.trim() };
  try {
    const next = validActions({ ...actions, [editingId]: update });
    if (!save(next)) throw new Error("瀏覽器無法儲存這筆更新。");
    byId("editor").close();
    render();
    panel.querySelector('[data-edit="' + editingId + '"]')?.focus();
  } catch (error) {
    byId("edit-error").textContent = error.message;
  }
});

byId("cancel").addEventListener("click", () => byId("editor").close());
byId("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!byId("query").value.trim()) return selectView("overview");
  view = "search";
  render(true);
});
byId("query").addEventListener("input", () => {
  if (!byId("query").value.trim() && view === "search") selectView("overview", false);
});
panel.addEventListener("change", (e) => {
  if (e.target.id === "priority-filter") {
    priorityOnly = e.target.checked;
    render();
    byId("priority-filter").focus();
  }
  if (e.target.id === "status-filter") {
    filter = e.target.value;
    render();
    byId("status-filter").focus();
  }
  if (e.target.id === "slide-picker") {
    slideIndex = Number(e.target.value);
    render();
    byId("slide-picker").focus();
  }
});
document.addEventListener("click", (e) => {
  const trigger = e.target.closest("button,a[data-source],a[data-question]");
  if (!trigger) return;
  if (trigger.dataset.tab) selectView(trigger.dataset.tab);
  if (trigger.dataset.source) {
    e.preventDefault();
    selectView("sources");
    byId("source-" + trigger.dataset.source)?.scrollIntoView({ block:"center" });
  }
  if (trigger.dataset.question) {
    e.preventDefault();
    history.pushState(null, "", "#question-" + trigger.dataset.question);
    showRoute();
  }
  if (trigger.dataset.edit) edit(trigger.dataset.edit);
  if (trigger.dataset.slide) {
    slideIndex = Number(trigger.dataset.slide);
    selectView("deck");
  }
  if (trigger.dataset.move) moveSlide(Number(trigger.dataset.move));
  if (trigger.hasAttribute("data-print")) window.print();
  if (trigger.hasAttribute("data-export")) backup();
  if (trigger.hasAttribute("data-restore")) byId("restore-file").click();
});
document.addEventListener("keydown", (e) => {
  if (view !== "deck" || e.target.matches("input,select,textarea") || byId("editor").open) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    moveSlide(e.key === "ArrowLeft" ? -1 : 1);
  }
});
function showRoute() {
  const hash = location.hash.slice(1);
  if (/^question-\d{2}$/.test(hash) && project.clarifications.some(([id]) => hash === "question-" + id)) {
    view = "questions";
    render();
    const card = byId(hash);
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "center" });
  } else {
    selectView(Object.hasOwn(tabs, hash) ? hash : "overview", false);
  }
}

window.addEventListener("hashchange", showRoute);
window.addEventListener("storage", (e) => {
  if (e.key !== storageKey) return;
  try {
    actions = validActions(JSON.parse(e.newValue || "{}"));
    render();
  } catch {
    notice("其他分頁的紀錄格式有誤。");
  }
});
byId("session").textContent = project.reference;
byId("overview-hero").innerHTML = '<div class="hero-heading"><div><p class="eyebrow">高雄榮民總醫院　' + h(project.reference) + '</p><h1>' + h(project.name) +
  '</h1><p class="muted">正式公告版盡調、報價風險與 15 分鐘決策簡報</p></div><div class="tags"><span class="pill">' + h(project.verdict) +
  '</span><span class="pill date-chip">招標基準　' + h(project.asOf) + '</span></div></div><div class="hero-body"><p class="callout">' + h(project.thesis) +
  '</p><div class="hero-figure"><img src="svg/decision.svg" alt="投標決策所需的資格、工程與商務證據"></div></div>';
byId("tabs").innerHTML = Object.entries(tabs).map(([key, label]) => '<button data-tab="' + key + '">' + h(label) + '</button>').join("");
byId("workspace").hidden = false;
showRoute();
