/* ============================================================
   入口：初始化 / 外部 config.json 加载 / 分组 chips / 快捷键 / 入口动画
   ============================================================ */
(function () {
  "use strict";

  const Nav = window.Nav;

  function isTyping(target) {
    if (!target) return false;
    const tag = (target.tagName || "").toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
  }

  function bindShortcuts() {
    document.addEventListener("keydown", (event) => {
      const typing = isTyping(event.target);
      const drawerOpen = Nav.settings && Nav.settings.isOpen && Nav.settings.isOpen();

      if (event.key === "Escape") { Nav.search.closeMenu(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (drawerOpen) return; event.preventDefault(); Nav.search.focus(); return;
      }
      if (event.key === "/" && !typing && !drawerOpen && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault(); Nav.search.focus();
      }
      if (event.key.toLowerCase() === "e" && !typing && !drawerOpen && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        if (Nav.settings.isOpen()) Nav.settings.close(); else Nav.settings.open();
      }
    });
  }

  function bindPersistence() {
    document.addEventListener("nav:storage-error", (event) => {
      Nav.toast(event.detail && event.detail.message ? event.detail.message : "配置保存失败");
    });
    window.addEventListener("beforeunload", () => Nav.saveNow());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") Nav.saveNow();
    });
  }

  /* ---------- 分组 chips ---------- */
  function renderGroupChips() {
    const wrap = document.getElementById("group-chips");
    if (!wrap) return;
    wrap.innerHTML = "";
    const filters = Nav.shortcuts.getFilters();
    const current = Nav.shortcuts.getCurrentFilter();

    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = "chip" + (current == null ? " is-active" : "");
    allChip.textContent = "全部";
    allChip.addEventListener("click", () => { Nav.shortcuts.setFilter(null); renderGroupChips(); });
    wrap.appendChild(allChip);

    filters.forEach((name) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (current === name ? " is-active" : "");
      b.textContent = name;
      b.dataset.group = name;
      b.style.setProperty("--chip-hue", Nav.util.hueOf(name) + "");
      b.addEventListener("click", () => { Nav.shortcuts.setFilter(name); renderGroupChips(); });
      wrap.appendChild(b);
    });
  }

  /* ---------- scattered 网格 overlay ---------- */
  function bindScatteredOverlay() {
    const overlay = document.getElementById("grid-overlay");
    if (!overlay) return;
    const update = () => {
      const scattered = Nav.config.layout.mode === "scattered";
      overlay.hidden = !scattered;
      if (!scattered) return;
      const step = Nav.config.layout.snapStep || 16;
      overlay.style.setProperty("--grid-step", step + "px");
      overlay.style.backgroundImage =
        "linear-gradient(to right, currentColor 1px, transparent 1px)," +
        "linear-gradient(to bottom, currentColor 1px, transparent 1px)";
      overlay.style.backgroundSize = step + "px " + step + "px";
      overlay.style.color = Nav.config.theme.accent;
    };
    document.addEventListener("nav:config-reload", update);
    update();
  }

  /* ---------- 默认预设：内联 js/default-preset.js 兜底，http 下再尝试 config.default.json ---------- */
  async function loadDefaultPreset() {
    let data = window.NAV_DEFAULT_PRESET || null;
    try {
      const resp = await fetch("./config.default.json", { cache: "no-store" });
      if (resp.ok) {
        const json = await resp.json();
        if (json && typeof json === "object") data = json;
      }
    } catch (err) {}
    if (!data || !Nav.setDefaults(data)) return;
    if (!localStorage.getItem("navi-config-v1")) {
      Nav.config = Nav.util.clone(Nav.defaults);
      Nav.saveNow();
    }
  }

  /* ---------- 外部 config.json ---------- */
  async function tryLoadExternal() {
    try {
      const resp = await fetch("./config.json", { cache: "no-store" });
      if (!resp.ok) return;
      const data = await resp.json();
      if (!data || typeof data !== "object") return;
      Nav.presets.register("config.json", "./config.json", (data.__label || "config.json 预设"));
      const raw = localStorage.getItem("navi-config-v1");
      if (!raw) {
        Nav.config = Nav.util.merge(Nav.defaults, data);
        Nav.presets.switchTo("config.json");
        Nav.saveNow();
      }
    } catch (err) { /* 没有 config.json 或损坏——静默 */ }
  }

  /* ---------- 预设切换（设置面板与顶部下拉共用） ---------- */
  async function applyPreset(key) {
    let ok = true;
    if (key === "__default__") {
      if (!window.confirm("确定恢复默认预设？当前配置会被覆盖。")) return false;
      Nav.reset();
      Nav.presets.switchTo("local");
      Nav.toast("已恢复默认预设");
    } else if (!key || key === "local") {
      Nav.presets.switchTo("local");
    } else {
      try {
        const cfg = await Nav.presets.loadExternal(key);
        Nav.config = cfg;
        Nav.presets.switchTo(key);
        Nav.saveNow();
        const label = (Nav.presets.list[key] && Nav.presets.list[key].label) || key;
        Nav.toast("已切换到预设：" + label);
      } catch (err) {
        Nav.presets.unregister(key);
        Nav.toast("预设文件无效，已移除");
        ok = false;
      }
    }
    document.dispatchEvent(new CustomEvent("nav:config-reload"));
    return ok;
  }
  Nav.applyPreset = applyPreset;

  /* ---------- 顶部快速切换预设 ---------- */
  function renderQuickPresets() {
    const sel = document.getElementById("preset-quick");
    if (!sel) return;
    sel.innerHTML = "";
    const local = document.createElement("option");
    local.value = "local"; local.textContent = "当前配置";
    sel.appendChild(local);

    const def = document.createElement("option");
    def.value = "__default__"; def.textContent = "默认预设";
    sel.appendChild(def);

    Object.keys(Nav.presets.list).forEach((key) => {
      const o = document.createElement("option");
      o.value = key;
      o.textContent = Nav.presets.list[key].label || key;
      sel.appendChild(o);
    });
    sel.value = Nav.presets.activeKey || "local";
  }

  function bindQuickPresets() {
    const sel = document.getElementById("preset-quick");
    if (!sel) return;
    sel.addEventListener("change", async (e) => {
      const ok = await applyPreset(e.target.value);
      if (!ok) sel.value = Nav.presets.activeKey || "local";
    });
    document.addEventListener("nav:config-reload", renderQuickPresets);
    renderQuickPresets();
  }

  async function start() {
    await loadDefaultPreset();
    await tryLoadExternal();

    Nav.search.init();
    Nav.shortcuts.init();
    Nav.music.init();
    Nav.settings.init();

    Nav.theme.apply();
    Nav.search.render();
    Nav.shortcuts.render();
    Nav.music.apply();

    renderGroupChips();
    bindScatteredOverlay();
    bindQuickPresets();

    document.addEventListener("nav:config-reload", renderGroupChips);

    bindShortcuts();
    bindPersistence();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
