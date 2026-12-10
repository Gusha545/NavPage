/* ============================================================
   设置面板 · accordion 折叠 · 分组编辑 · scattered 吸附
   ============================================================ */
(function () {
  "use strict";
  const Nav = window.Nav;
  const $ = (id) => document.getElementById(id);
  const esc = Nav.util.escapeHTML;

  const TRASH = '<svg class="icon"><use href="#i-trash"></use></svg>';
  const GRIP  = '<svg class="icon"><use href="#i-grip"></use></svg>';
  const UP    = '<svg class="icon"><use href="#i-arrow-up"></use></svg>';
  const DOWN  = '<svg class="icon"><use href="#i-arrow-down"></use></svg>';
  const PENCIL = '<svg class="icon"><use href="#i-edit"></use></svg>';

  let drawer, panel, openBtn, closeBtn;
  let bgFileInput, musicFileInput, iconFileInput, pathFileInput, importFileInput;
  let pendingIcon = null, pendingPath = null, dragId = null;

  /* ---------- accordion 状态 ---------- */
  const ACCORDION_KEY = "navi-drawer-open-sections";
  const SECTION_DEFAULTS = { theme: true, layout: true, scattered: false, groups: true, engines: false, music: false, buttons: true, presets: false, data: false };

  function loadOpenState() {
    try {
      const v = JSON.parse(localStorage.getItem(ACCORDION_KEY) || "null");
      if (Nav.util.isObject(v)) return v;
    } catch (err) {}
    return Nav.util.clone(SECTION_DEFAULTS);
  }

  function saveOpenState(state) {
    try { localStorage.setItem(ACCORDION_KEY, JSON.stringify(state)); } catch (err) {}
  }

  function applyAccordion() {
    const state = loadOpenState();
    panel.querySelectorAll(".section").forEach((sec) => {
      const key = sec.dataset.key;
      sec.dataset.open = state[key] !== false ? "true" : "false";
    });
  }

  /* ---------- 通用控件同步 ---------- */
  function setOutput(id, text) { const el = $(id); if (el) el.textContent = text; }
  function setRange(id, value, formatter) {
    const input = $(id); if (!input) return;
    input.value = String(value);
    setOutput(id + "-val", formatter ? formatter(value) : String(value));
  }

  function syncSegmented() {
    const wrap = $("theme-mode");
    if (!wrap) return;
    wrap.querySelectorAll("button").forEach((b) => b.classList.toggle("is-active", b.dataset.mode === Nav.config.theme.mode));
    const custom = $("custom-bg-field");
    if (custom) custom.hidden = Nav.config.theme.mode !== "custom";
  }

  function bgStatus() {
    const el = $("bg-status"); if (!el) return;
    const src = Nav.config.theme.bgImage;
    if (!src) el.textContent = "未设置背景图片";
    else if (src.indexOf("idb:") === 0) el.textContent = "已使用本地上传的背景图";
    else el.textContent = "已使用网络背景图";
  }
  function musicStatus() {
    const el = $("music-status"); if (!el) return;
    const src = Nav.config.music.src;
    if (!src) el.textContent = "未设置音乐";
    else if (src.indexOf("idb:") === 0) el.textContent = "已使用本地上传的音频";
    else el.textContent = "已使用网络音频";
  }

  function syncEngineSelect() {
    const sel = $("default-engine"); if (!sel) return;
    sel.innerHTML = "";
    Nav.config.search.engines.forEach((e) => {
      const o = document.createElement("option"); o.value = e.id; o.textContent = e.name; sel.appendChild(o);
    });
    sel.value = Nav.config.search.engine;
  }

  function sync() {
    const c = Nav.config;
    syncSegmented();
    $("accent-color").value = c.theme.accent;
    $("custom-bg").value = c.theme.customBg;
    $("texture-select").value = c.theme.texture;
    setRange("texture-opacity", c.theme.textureOpacity, (v) => Nav.util.formatPercent(v));
    $("bg-url").value = c.theme.bgImage && c.theme.bgImage.indexOf("http") === 0 ? c.theme.bgImage : "";
    setRange("bg-blur", c.theme.bgBlur, (v) => String(v));
    setRange("bg-dim", c.theme.bgDim, (v) => Nav.util.formatPercent(v));
    $("bg-fit").value = c.theme.bgFit;
    $("bg-loop").value = c.theme.bgLoop === false ? "once" : "loop";
    setRange("radius", c.theme.radius, (v) => v + "px");
    setRange("motion", c.theme.motion, (v) => Nav.util.formatPercent(v));
    bgStatus();

    $("show-bar").checked = !!c.layout.showBar;
    $("show-buttons").checked = !!c.layout.showButtons;
    $("layout-mode").value = c.layout.mode;
    $("layout-columns").value = String(c.layout.columns);
    setRange("btn-size", c.layout.buttonSize, (v) => v + "px");
    setRange("btn-gap", c.layout.buttonGap, (v) => v + "px");
    $("show-labels").checked = !!c.layout.showLabels;
    $("new-tab").checked = !!c.layout.newTab;
    $("snap-grid").checked = !!c.layout.snapGrid;
    $("snap-draw").checked = !!c.layout.snapDraw;
    setRange("snap-step", c.layout.snapStep, (v) => v + "px");

    syncEngineSelect();
    $("music-enabled").checked = !!c.music.enabled;
    $("music-url").value = c.music.src && c.music.src.indexOf("http") === 0 ? c.music.src : "";
    setRange("music-volume", c.music.volume, (v) => Nav.util.formatPercent(v));
    $("music-loop").checked = !!c.music.loop;
    musicStatus();

    renderPresets();
    renderGroups();
    renderEngines();
    renderButtons();
  }

  /* ---------- 抽屉开关（平滑动画 + 聚焦 trap） ---------- */
  function openDrawer() {
    sync();
    applyAccordion();
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    drawer.inert = false;
    requestAnimationFrame(() => closeBtn && closeBtn.focus());
  }

  function closeDrawer() {
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    drawer.inert = true;
    document.body.style.overflow = "";
  }

  function trapFocus(e) {
    if (e.key !== "Tab" || !drawer.classList.contains("open")) return;
    const focusable = Array.prototype.filter.call(
      panel.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])'),
      (el) => !el.disabled && el.offsetParent !== null
    );
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- accordion 开关 ---------- */
  function bindAccordion() {
    panel.addEventListener("click", (event) => {
      const toggle = event.target.closest(".section-toggle");
      if (!toggle) return;
      const sec = toggle.closest(".section");
      if (!sec) return;
      const key = sec.dataset.key;
      sec.dataset.open = sec.dataset.open === "true" ? "false" : "true";
      const state = loadOpenState();
      state[key] = sec.dataset.open === "true";
      saveOpenState(state);
      if (sec.dataset.open === "true") {
        window.setTimeout(() => sec.querySelector(".section-body").scrollIntoView({ block: "nearest", behavior: "smooth" }), 20);
      }
    });
  }

  /* ---------- 图标挂载 ---------- */
  function mountIcon(box, item, fallback) {
    const token = (box._token || 0) + 1; box._token = token; box.innerHTML = "";
    const pending = item.icon ? Nav.assets.resolve(item.icon) : Promise.resolve("");
    pending.then((url) => {
      if (box._token !== token) return;
      box.appendChild(Nav.icon.build(item.name, item.target || item.template || fallback, url));
    });
  }

  /* ---------- 分组 chips ---------- */
  function getGroupList() {
    const map = new Map();
    Nav.config.buttons.forEach((b) => { const g = b.group || "常用"; map.set(g, (map.get(g) || 0) + 1); });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }

  function renderGroups() {
    const list = $("group-list"); if (!list) return;
    list.innerHTML = "";
    const groups = getGroupList();
    groups.forEach((g) => {
      const row = document.createElement("div");
      row.className = "group-row";
      row.dataset.group = g.name;
      row.innerHTML =
        '<span class="group-dot" style="background: hsl(' + Nav.util.hueOf(g.name) + ' 70% 55%)"></span>' +
        '<input class="text-input group-name" value="' + esc(g.name) + '" aria-label="分组名称">' +
        '<span class="group-count">' + g.count + ' 个</span>' +
        '<button class="icon-btn tiny" type="button" data-action="rename" title="保存重命名">' + PENCIL + '</button>' +
        '<button class="icon-btn tiny" type="button" data-action="delete" title="删除该分组（按钮会归入常用）">' + TRASH + '</button>';
      list.appendChild(row);
    });
    const add = document.createElement("button");
    add.type = "button"; add.className = "add-btn"; add.innerHTML = '<svg class="icon"><use href="#i-plus"></use></svg>新建分组';
    add.addEventListener("click", () => {
      const name = window.prompt("输入新分组名称", "新分组");
      if (!name) return;
      // 直接添加按钮时选一下这个组
      const b = { id: Nav.util.uid("b"), name: "新按钮", target: "", icon: "", group: name, visible: true, x: null, y: null };
      Nav.config.buttons.push(b);
      Nav.save();
      renderGroups(); renderButtons(); Nav.shortcuts.render();
    });
    list.appendChild(add);
  }

  function bindGroups() {
    const list = $("group-list");
    list.addEventListener("click", (event) => {
      const row = event.target.closest(".group-row");
      if (!row) return;
      const name = row.dataset.group;
      if (event.target.closest('[data-action="delete"]')) {
        if (!window.confirm("删除分组「" + name + "」？该分组下的按钮会归入「常用」。")) return;
        Nav.config.buttons.forEach((b) => { if (b.group === name) b.group = "常用"; });
        Nav.save(); renderGroups(); renderButtons(); Nav.shortcuts.render();
      }
    });
    list.addEventListener("change", (event) => {
      const input = event.target.closest(".group-name"); if (!input) return;
      const row = input.closest(".group-row"); if (!row) return;
      const oldName = row.dataset.group; const newName = input.value.trim() || oldName;
      if (newName === oldName) return;
      if (Nav.config.buttons.some((b) => b.group === newName)) { Nav.toast("已存在同名分组"); input.value = oldName; return; }
      Nav.config.buttons.forEach((b) => { if (b.group === oldName) b.group = newName; });
      row.dataset.group = newName;
      Nav.save(); renderGroups(); Nav.shortcuts.render();
    });
  }

  /* ---------- 预设下拉 ---------- */
  function renderPresets() {
    const sel = $("preset-select"); if (!sel) return;
    sel.innerHTML = "";
    const optLocal = document.createElement("option"); optLocal.value = "local"; optLocal.textContent = "当前本地配置";
    sel.appendChild(optLocal);
    const optDefault = document.createElement("option"); optDefault.value = "__default__"; optDefault.textContent = "恢复默认预设（config.default.json）";
    sel.appendChild(optDefault);

    Object.keys(Nav.presets.list).forEach((key) => {
      if (key === "local" || key === "__default__") return;
      const opt = document.createElement("option"); opt.value = key; opt.textContent = Nav.presets.list[key].label || key;
      sel.appendChild(opt);
    });
    sel.value = Nav.presets.activeKey || "local";
  }

  function bindPresets() {
    const sel = $("preset-select"); if (!sel) return;
    sel.addEventListener("change", async (event) => {
      const key = event.target.value;
      const ok = await Nav.applyPreset(key);
      if (!ok) sel.value = Nav.presets.activeKey || "local";
    });
  }

  /* ---------- 引擎编辑 ---------- */
  function engineRow(e) {
    const row = document.createElement("div"); row.className = "editor-row"; row.dataset.id = e.id;
    const uploaded = e.icon.indexOf("idb:") === 0;
    row.innerHTML =
      '<div class="editor-main">' +
        '<span class="editor-icon" data-role="icon"></span>' +
        '<input class="text-input" data-field="name" value="' + esc(e.name) + '" placeholder="名称">' +
        '<button class="icon-btn tiny" type="button" data-action="delete" title="删除">' + TRASH + '</button>' +
      '</div>' +
      '<div class="editor-sub">' +
        '<input class="text-input" data-field="template" value="' + esc(e.template) + '" placeholder="https://example.com/search?q={q}">' +
      '</div>' +
      '<div class="editor-sub">' +
        '<input class="text-input" data-field="icon" value="' + esc(uploaded ? "" : e.icon) + '" placeholder="' + (uploaded ? "已上传本地图标" : "图标 URL（可选）") + '">' +
        '<button class="mini-btn" type="button" data-action="icon">上传</button>' +
      '</div>';
    mountIcon(row.querySelector('[data-role="icon"]'), e);
    return row;
  }
  function renderEngines() {
    const list = $("engine-list"); if (!list) return;
    list.innerHTML = "";
    Nav.config.search.engines.forEach((e) => list.appendChild(engineRow(e)));
    syncEngineSelect();
  }

  function bindEngines() {
    const list = $("engine-list");
    list.addEventListener("change", (event) => {
      const input = event.target.closest("input[data-field]"); if (!input) return;
      const row = input.closest(".editor-row"); const e = Nav.config.search.engines.find((x) => x.id === row.dataset.id); if (!e) return;
      const field = input.dataset.field; const old = e[field]; e[field] = input.value.trim();
      if (field === "icon" && old && old.indexOf("idb:") === 0 && old !== e.icon) Nav.assets.remove(old);
      Nav.save(); mountIcon(row.querySelector('[data-role="icon"]'), e); Nav.search.render();
      if (field === "name") syncEngineSelect();
    });
    list.addEventListener("click", (event) => {
      const row = event.target.closest(".editor-row"); if (!row) return;
      const e = Nav.config.search.engines.find((x) => x.id === row.dataset.id); if (!e) return;
      const action = event.target.closest("[data-action]"); if (!action) return;
      if (action.dataset.action === "delete") {
        if (Nav.config.search.engines.length <= 1) { Nav.toast("至少保留一个搜索引擎"); return; }
        if (e.icon) Nav.assets.remove(e.icon);
        Nav.config.search.engines = Nav.config.search.engines.filter((x) => x.id !== e.id);
        if (Nav.config.search.engine === e.id) Nav.config.search.engine = Nav.config.search.engines[0].id;
        Nav.save(); renderEngines(); Nav.search.render();
      }
      if (action.dataset.action === "icon") { pendingIcon = { type: "engine", id: e.id }; iconFileInput.click(); }
    });
    $("engine-add").addEventListener("click", () => {
      Nav.config.search.engines.push({ id: Nav.util.uid("e"), name: "新搜索引擎", template: "https://www.google.com/search?q={q}", icon: "" });
      Nav.save(); renderEngines(); Nav.search.render();
      const rows = list.querySelectorAll(".editor-row"); const last = rows[rows.length - 1];
      if (last) { const n = last.querySelector('[data-field="name"]'); n.focus(); n.select(); last.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    });
    $("default-engine").addEventListener("change", (event) => { Nav.config.search.engine = event.target.value; Nav.save(); Nav.search.render(); });
  }

  /* ---------- 按钮编辑 ---------- */
  function buttonRow(b) {
    const row = document.createElement("div"); row.className = "editor-row button-row"; row.dataset.id = b.id;
    const uploaded = b.icon.indexOf("idb:") === 0;
    const groups = getGroupList().map((g) => g.name);
    if (b.group && groups.indexOf(b.group) === -1) groups.push(b.group);
    if (!groups.length) groups.push("常用");
    const groupOpts = groups.map((g) => '<option' + (g === b.group ? ' selected' : '') + '>' + esc(g) + '</option>').join("");

    row.innerHTML =
      '<div class="editor-main">' +
        '<button class="drag-handle" type="button" draggable="true" title="拖动排序">' + GRIP + '</button>' +
        '<span class="editor-icon" data-role="icon" data-action="icon" title="点击更换图标"></span>' +
        '<input class="text-input" data-field="name" value="' + esc(b.name) + '" placeholder="名称">' +
        '<label class="vis-toggle" title="显示/隐藏此按钮"><input type="checkbox" data-field="visible"' + (b.visible === false ? '' : ' checked') + '><span class="switch"></span></label>' +
        '<button class="icon-btn tiny" type="button" data-action="up" title="上移">' + UP + '</button>' +
        '<button class="icon-btn tiny" type="button" data-action="down" title="下移">' + DOWN + '</button>' +
        '<button class="icon-btn tiny" type="button" data-action="delete" title="删除">' + TRASH + '</button>' +
      '</div>' +
      '<div class="editor-sub">' +
        '<input class="text-input" data-field="target" value="' + esc(b.target) + '" placeholder="https://example.com 或 ./pages/a.html">' +
        '<button class="mini-btn" type="button" data-action="path" title="选择本地网页或 exe 程序，自动填入路径">选文件/程序</button>' +
      '</div>' +
      '<div class="editor-sub">' +
        '<select class="select group-select" data-field="group" aria-label="分组">' + groupOpts + '</select>' +
        '<input class="text-input" data-field="icon" value="' + esc(uploaded ? "" : b.icon) + '" placeholder="' + (uploaded ? "已上传本地图标，点上传可更换" : "图标 URL（可选）") + '">' +
        '<button class="mini-btn" type="button" data-action="icon">换图标</button>' +
      '</div>';
    mountIcon(row.querySelector('[data-role="icon"]'), b);
    return row;
  }

  function renderButtons() {
    const list = $("button-list"); if (!list) return;
    list.innerHTML = "";
    Nav.config.buttons.forEach((b) => list.appendChild(buttonRow(b)));
  }

  /* 把本地选中的 HTML 文件映射为站点相对路径 */
  async function applyPickedPath(file) {
    const id = pendingPath; pendingPath = null;
    if (!id || !file) return;
    const b = Nav.config.buttons.find((x) => x.id === id); if (!b) return;
    const rel = String(file.webkitRelativePath || file.name || "").replace(/\\/g, "/");
    if (!rel) { Nav.toast("无法读取文件名"); return; }
    const path = "./" + rel.replace(/^\.?\//, "");
    b.target = path;
    if (!b.name || b.name === "新按钮") {
      b.name = rel.split("/").pop().replace(/\.(html?|xhtml)$/i, "");
    }
    Nav.save(); renderButtons(); Nav.shortcuts.render();

    let reachable = false;
    try {
      const res = await fetch(path, { method: "HEAD" });
      reachable = res.ok;
    } catch (err) { reachable = false; }
    Nav.toast(reachable ? "已填入路径：" + path : "已填入 " + path + "，但站点内未找到该文件，请复制到起始页目录下");
  }

  function applyPickedTarget(id, path) {
    if (!id || !path) return;
    const b = Nav.config.buttons.find((x) => x.id === id); if (!b) return;
    const clean = String(path).replace(/\\/g, "/");
    b.target = clean;
    if (!b.name || b.name === "新按钮") {
      const base = clean.split("/").pop() || "";
      b.name = base.replace(/\.(html?|xhtml|exe|bat|cmd|lnk)$/i, "");
    }
    Nav.save(); renderButtons(); Nav.shortcuts.render();
    Nav.toast("已填入路径：" + clean);
  }

  function moveButton(id, delta) {
    const arr = Nav.config.buttons; const i = arr.findIndex((x) => x.id === id); if (i < 0) return;
    const t = i + delta; if (t < 0 || t >= arr.length) return;
    const it = arr.splice(i, 1)[0]; arr.splice(t, 0, it);
    Nav.save(); renderButtons(); Nav.shortcuts.render();
  }

  function bindButtons() {
    const list = $("button-list");

    list.addEventListener("change", (event) => {
      const input = event.target.closest("input[data-field], select[data-field]"); if (!input) return;
      const row = input.closest(".editor-row"); const b = Nav.config.buttons.find((x) => x.id === row.dataset.id); if (!b) return;
      const field = input.dataset.field; const old = b[field];
      if (field === "visible") b[field] = input.checked;
      else b[field] = input.value.trim();
      if (field === "icon" && old && old.indexOf("idb:") === 0 && old !== b.icon) Nav.assets.remove(old);
      Nav.save(); mountIcon(row.querySelector('[data-role="icon"]'), b); Nav.shortcuts.render();
      if (field === "group") renderGroups();
    });

    list.addEventListener("click", (event) => {
      const row = event.target.closest(".editor-row"); if (!row) return;
      const b = Nav.config.buttons.find((x) => x.id === row.dataset.id); if (!b) return;
      const action = event.target.closest("[data-action]"); if (!action) return;
      if (action.dataset.action === "delete") {
        if (b.icon) Nav.assets.remove(b.icon);
        Nav.config.buttons = Nav.config.buttons.filter((x) => x.id !== b.id);
        Nav.save(); renderButtons(); renderGroups(); Nav.shortcuts.render();
      }
      if (action.dataset.action === "up") moveButton(b.id, -1);
      if (action.dataset.action === "down") moveButton(b.id, 1);
      if (action.dataset.action === "icon") { pendingIcon = { type: "button", id: b.id }; iconFileInput.click(); }
      if (action.dataset.action === "path") {
        pendingPath = b.id;
        if (Nav.hasBridge()) {
          window.chrome.webview.postMessage(JSON.stringify({ type: "pickFile", id: b.id }));
          return;
        }
        // 优先用文件系统访问 API 弹出系统文件选择器（Chrome/Edge），否则回退 input
        if (window.showOpenFilePicker) {
          try {
            window.showOpenFilePicker({
              multiple: false,
              types: [{ description: "本地网页", accept: { "text/html": [".html", ".htm", ".xhtml"] } }],
            }).then((handles) => handles && handles[0] && handles[0].getFile())
              .then((file) => { if (file) applyPickedPath(file); })
              .catch(() => {});
          } catch (err) {
            pathFileInput.click();
          }
        } else {
          pathFileInput.click();
        }
      }
    });

    list.addEventListener("dragstart", (event) => {
      const handle = event.target.closest(".drag-handle"); if (!handle) { event.preventDefault(); return; }
      dragId = handle.closest(".editor-row").dataset.id;
      if (event.dataTransfer) { event.dataTransfer.effectAllowed = "move"; try { event.dataTransfer.setData("text/plain", dragId); } catch (err) {} }
    });
    list.addEventListener("dragover", (event) => {
      const row = event.target.closest(".editor-row"); if (!row || !dragId || row.dataset.id === dragId) return;
      event.preventDefault();
      list.querySelectorAll(".editor-row").forEach((c) => c.classList.remove("is-dragover"));
      row.classList.add("is-dragover");
    });
    list.addEventListener("drop", (event) => {
      const row = event.target.closest(".editor-row"); if (!row || !dragId) return;
      event.preventDefault();
      const buttons = Nav.config.buttons;
      const from = buttons.findIndex((x) => x.id === dragId); const to = buttons.findIndex((x) => x.id === row.dataset.id);
      if (from < 0 || to < 0 || from === to) return;
      const item = buttons.splice(from, 1)[0]; buttons.splice(to, 0, item); dragId = null;
      Nav.save(); renderButtons(); Nav.shortcuts.render();
    });
    list.addEventListener("dragend", () => { dragId = null; list.querySelectorAll(".editor-row").forEach((c) => c.classList.remove("is-dragover")); });

    $("button-add").addEventListener("click", () => {
      Nav.config.buttons.push({ id: Nav.util.uid("b"), name: "新按钮", target: "", icon: "", group: "常用", visible: true, x: null, y: null });
      Nav.save(); renderButtons(); renderGroups(); Nav.shortcuts.render();
      const rows = list.querySelectorAll(".editor-row"); const last = rows[rows.length - 1];
      if (last) { const n = last.querySelector('[data-field="name"]'); n.focus(); n.select(); last.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    });
  }

  /* ---------- 主题 ---------- */
  function bindTheme() {
    $("theme-mode").addEventListener("click", (event) => {
      const b = event.target.closest("button[data-mode]"); if (!b) return;
      Nav.config.theme.mode = b.dataset.mode; Nav.save(); Nav.theme.applyWithTransition(); syncSegmented();
    });
    $("accent-color").addEventListener("input", (e) => { Nav.config.theme.accent = e.target.value; Nav.theme.apply(); Nav.save(); });
    $("custom-bg").addEventListener("input", (e) => { Nav.config.theme.customBg = e.target.value; if (Nav.config.theme.mode === "custom") Nav.theme.apply(); Nav.save(); });
    $("texture-select").addEventListener("change", (e) => {
      const tex = e.target.value;
      Nav.config.theme.texture = tex;
      // 之前默认无纹理时强度为 0，切到具体纹理会"毫无反应"：自动给一个可见强度
      if (tex !== "none" && !(Nav.config.theme.textureOpacity > 0.02)) {
        Nav.config.theme.textureOpacity = 0.35;
        const slider = $("texture-opacity");
        if (slider) slider.value = "0.35";
        setOutput("texture-opacity-val", "35%");
      }
      Nav.theme.apply(); Nav.save();
    });
    $("texture-opacity").addEventListener("input", (e) => {
      Nav.config.theme.textureOpacity = Number(e.target.value);
      setOutput("texture-opacity-val", Nav.util.formatPercent(e.target.value)); Nav.theme.apply(); Nav.save();
    });
    $("bg-url").addEventListener("change", (e) => {
      const old = Nav.config.theme.bgImage; const v = e.target.value.trim();
      if (old && old !== v) Nav.assets.remove(old);
      Nav.config.theme.bgImage = v; Nav.theme.apply(); bgStatus(); Nav.save();
    });
    $("bg-upload-btn").addEventListener("click", () => bgFileInput.click());
    $("bg-clear-btn").addEventListener("click", () => {
      const old = Nav.config.theme.bgImage; if (!old) return;
      Nav.assets.remove(old); Nav.config.theme.bgImage = "";
      $("bg-url").value = ""; Nav.theme.apply(); bgStatus(); Nav.save(); Nav.toast("背景图片已清除");
    });
    $("bg-blur").addEventListener("input", (e) => { Nav.config.theme.bgBlur = Number(e.target.value); setOutput("bg-blur-val", e.target.value); Nav.theme.apply(); Nav.save(); });
    $("bg-dim").addEventListener("input", (e) => { Nav.config.theme.bgDim = Number(e.target.value); setOutput("bg-dim-val", Nav.util.formatPercent(e.target.value)); Nav.theme.apply(); Nav.save(); });
    $("bg-fit").addEventListener("change", (e) => { Nav.config.theme.bgFit = e.target.value; Nav.theme.apply(); Nav.save(); });
    $("bg-loop").addEventListener("change", (e) => {
      Nav.config.theme.bgLoop = e.target.value !== "once";
      Nav.theme.apply(); Nav.save();
      Nav.toast(Nav.config.theme.bgLoop ? "GIF 将循环播放" : "GIF 只播放一次");
    });
    $("radius").addEventListener("input", (e) => { Nav.config.theme.radius = Number(e.target.value); setOutput("radius-val", e.target.value + "px"); Nav.theme.apply(); Nav.save(); });
    $("motion").addEventListener("input", (e) => { Nav.config.theme.motion = Number(e.target.value); setOutput("motion-val", Nav.util.formatPercent(e.target.value)); Nav.theme.apply(); Nav.save(); });
  }

  /* ---------- 布局 ---------- */
  function bindLayout() {
    const reload = (fromRender) => { Nav.shortcuts.applyLayout(fromRender === true); };

    $("show-bar").addEventListener("change", (e) => { Nav.config.layout.showBar = e.target.checked; reload(false); Nav.save(); });
    $("show-buttons").addEventListener("change", (e) => { Nav.config.layout.showButtons = e.target.checked; reload(false); Nav.save(); });

    $("layout-mode").addEventListener("change", async (e) => {
      const newMode = e.target.value;
      Nav.config.layout.mode = newMode; Nav.save();
      // FLIP 过渡
      Nav.shortcuts.applyLayout(false);
      // 切到散布且还没有坐标时，给一组均匀分布的默认位置（避免全部重叠在一点）
      if (newMode === "scattered") {
        const list = Nav.config.buttons.filter((b) => b.visible !== false);
        let changed = false;
        const cols = Math.max(1, Math.ceil(Math.sqrt(list.length || 1)));
        list.forEach((b, i) => {
          if (b.x == null || b.y == null) {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const rows = Math.max(1, Math.ceil(list.length / cols));
            b.x = Math.round(((col + 0.5) / cols) * 1000) / 10;
            b.y = Math.round((((row + 0.5) / rows) * 0.7 + 0.15) * 1000) / 10;
            changed = true;
          }
        });
        if (changed) { Nav.save(); Nav.shortcuts.applyLayout(false); }
        Nav.toast("散布模式：直接拖拽任意按钮即可移动，拖拽时会自动吸附");
      }
    });

    $("layout-columns").addEventListener("change", (e) => { Nav.config.layout.columns = e.target.value; reload(false); Nav.save(); });
    $("btn-size").addEventListener("input", (e) => { Nav.config.layout.buttonSize = Number(e.target.value); setOutput("btn-size-val", e.target.value + "px"); reload(false); Nav.save(); });
    $("btn-gap").addEventListener("input", (e) => { Nav.config.layout.buttonGap = Number(e.target.value); setOutput("btn-gap-val", e.target.value + "px"); reload(false); Nav.save(); });
    $("show-labels").addEventListener("change", (e) => { Nav.config.layout.showLabels = e.target.checked; reload(false); Nav.save(); });
    $("new-tab").addEventListener("change", (e) => { Nav.config.layout.newTab = e.target.checked; Nav.shortcuts.render(); Nav.save(); });
  }

  /* ---------- scattered 吸附 ---------- */
  function bindScattered() {
    $("snap-grid").addEventListener("change", (e) => { Nav.config.layout.snapGrid = e.target.checked; Nav.save(); });
    $("snap-draw").addEventListener("change", (e) => { Nav.config.layout.snapDraw = e.target.checked; Nav.save(); });
    $("snap-step").addEventListener("input", (e) => { Nav.config.layout.snapStep = Number(e.target.value); setOutput("snap-step-val", e.target.value + "px"); Nav.save(); });
  }

  /* ---------- 音乐 ---------- */
  function bindMusic() {
    $("music-enabled").addEventListener("change", (e) => {
      if (e.target.checked && !Nav.config.music.src) { e.target.checked = false; Nav.config.music.enabled = false; Nav.toast("请先添加音乐来源"); return; }
      Nav.config.music.enabled = e.target.checked; Nav.save(); Nav.music.apply();
    });
    $("music-url").addEventListener("change", (e) => {
      const old = Nav.config.music.src; const v = e.target.value.trim();
      if (old && old !== v) Nav.assets.remove(old); Nav.config.music.src = v; Nav.save(); musicStatus(); Nav.music.apply();
    });
    $("music-upload-btn").addEventListener("click", () => musicFileInput.click());
    $("music-clear-btn").addEventListener("click", () => {
      const old = Nav.config.music.src; if (!old) return;
      Nav.assets.remove(old); Nav.config.music.src = ""; Nav.config.music.enabled = false;
      $("music-url").value = ""; $("music-enabled").checked = false; Nav.save(); musicStatus(); Nav.music.apply(); Nav.toast("背景音乐已清除");
    });
    $("music-volume").addEventListener("input", (e) => { setOutput("music-volume-val", Nav.util.formatPercent(e.target.value)); Nav.music.setVolume(e.target.value); });
    $("music-loop").addEventListener("change", (e) => { Nav.config.music.loop = e.target.checked; Nav.save(); Nav.music.apply(); });
  }

  /* ---------- 文件 ---------- */
  function bindFiles() {
    bgFileInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0]; event.target.value = ""; if (!file) return;
      if (file.size > 30 * 1024 * 1024) { Nav.toast("图片超过 30MB，建议用链接"); return; }
      try {
        const compressed = await Nav.assets.compressImage(file, 2400, 0.86);
        const ref = await Nav.assets.save(compressed, "bg");
        const old = Nav.config.theme.bgImage; if (old) Nav.assets.remove(old);
        Nav.config.theme.bgImage = ref; Nav.save(); Nav.theme.apply(); bgStatus(); $("bg-url").value = ""; Nav.toast("背景已更新");
      } catch (err) { Nav.toast("背景保存失败"); }
    });
    musicFileInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0]; event.target.value = ""; if (!file) return;
      if (file.size > 40 * 1024 * 1024) { Nav.toast("音频超过 40MB"); return; }
      try {
        const ref = await Nav.assets.save(file, "music");
        const old = Nav.config.music.src; if (old) Nav.assets.remove(old);
        Nav.config.music.src = ref; Nav.save(); musicStatus(); $("music-url").value = ""; Nav.music.apply(); Nav.toast("音乐已更新");
      } catch (err) { Nav.toast("音频保存失败"); }
    });
    iconFileInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0]; event.target.value = ""; if (!file || !pendingIcon) return;
      const target = pendingIcon; pendingIcon = null;
      try {
        const compressed = await Nav.assets.compressImage(file, 192, 0.92);
        const ref = await Nav.assets.save(compressed, "icon");
        if (target.type === "button") {
          const b = Nav.config.buttons.find((x) => x.id === target.id); if (!b) return;
          if (b.icon) Nav.assets.remove(b.icon); b.icon = ref; Nav.save(); renderButtons(); Nav.shortcuts.render();
        } else {
          const e = Nav.config.search.engines.find((x) => x.id === target.id); if (!e) return;
          if (e.icon) Nav.assets.remove(e.icon); e.icon = ref; Nav.save(); renderEngines(); Nav.search.render();
        }
        Nav.toast("图标已更新");
      } catch (err) { Nav.toast("图标保存失败"); }
    });
    pathFileInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0]; event.target.value = "";
      if (file) applyPickedPath(file);
    });
    importFileInput.addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0]; event.target.value = ""; if (!file) return;
      try { await Nav.importConfig(file); Nav.toast("配置已导入"); }
      catch (err) { Nav.toast("导入失败：" + (err && err.message ? err.message : "格式不正确")); }
    });
  }

  /* ---------- 数据操作 ---------- */
  function bindData() {
    $("export-btn").addEventListener("click", async () => {
      const btn = $("export-btn"); btn.disabled = true;
      try { const n = await Nav.exportConfig(); Nav.toast(n > 0 ? "已导出（含 " + n + " 个本地资源）" : "已导出"); }
      catch (err) { Nav.toast("导出失败"); } finally { btn.disabled = false; }
    });
    $("import-btn").addEventListener("click", () => importFileInput.click());
    $("reset-btn").addEventListener("click", () => {
      if (!window.confirm("恢复默认预设（config.default.json）？当前配置将被覆盖。")) return;
      Nav.reset(); Nav.presets.switchTo("local"); Nav.toast("已恢复默认");
      document.dispatchEvent(new CustomEvent("nav:config-reload"));
    });
  }

  /* ---------- init ---------- */
  function init() {
    drawer = $("drawer"); panel = $("drawer-panel");
    openBtn = $("settings-open"); closeBtn = $("drawer-close");
    bgFileInput = $("file-bg"); musicFileInput = $("file-music"); iconFileInput = $("file-icon"); pathFileInput = $("file-path"); importFileInput = $("file-import");

    drawer.inert = true;
    openBtn.addEventListener("click", openDrawer);
    closeBtn.addEventListener("click", closeDrawer);
    $("drawer-backdrop").addEventListener("click", closeDrawer);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("open")) closeDrawer();
      trapFocus(e);
    });

    document.addEventListener("nav:config-reload", () => {
      sync(); Nav.theme.apply(); Nav.search.render(); Nav.shortcuts.render(); Nav.music.apply();
    });

    bindAccordion();
    bindPresets();
    bindGroups();
    bindTheme(); bindLayout(); bindScattered();
    bindEngines(); bindButtons(); bindMusic(); bindFiles(); bindData();

    if (Nav.hasBridge()) {
      window.chrome.webview.addEventListener("message", (event) => {
        let data = event.data;
        if (typeof data === "string") {
          try { data = JSON.parse(data); } catch (err) { return; }
        }
        if (data && data.type === "picked") applyPickedTarget(data.id, data.path);
        if (data && data.type === "toast" && data.text) Nav.toast(data.text);
      });
    }
  }

  Nav.settings = { init, open: openDrawer, close: closeDrawer, sync, isOpen: () => drawer.classList.contains("open") };
})();
