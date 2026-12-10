/* ============================================================
   配置存储 / 资源存储 / 导入导出 / 预设注册
   ============================================================ */
(function () {
  "use strict";

  const Nav = (window.Nav = window.Nav || {});

  const LS_KEY = "navi-config-v1";
  const LS_PRESETS = "navi-presets";
  const LS_ACTIVE = "navi-active-preset";
  const DB_NAME = "navi-assets";
  const DB_STORE = "files";

  const DEFAULTS = {
    version: 1,
    theme: {
      mode: "dark",
      accent: "#ffa200",
      customBg: "#1a1b17",
      texture: "none",
      textureOpacity: 0.35,
      bgImage: "",
      bgBlur: 0,
      bgDim: 0.15,
      bgFit: "cover",
      bgLoop: true,
      radius: 18,
      motion: 1,
    },
    layout: {
      showBar: true,
      showButtons: true,
      mode: "grid",
      columns: "auto",
      buttonSize: 64,
      buttonGap: 16,
      showLabels: true,
      newTab: true,
      snapGrid: false,
      snapStep: 16,
      snapDraw: true,
    },
    search: {
      engine: "google",
      engines: [
        { id: "google", name: "Google", template: "https://www.google.com/search?q={q}", icon: "" },
        { id: "bing", name: "Bing", template: "https://www.bing.com/search?q={q}", icon: "" },
        { id: "baidu", name: "百度", template: "https://www.baidu.com/s?wd={q}", icon: "" },
        { id: "ddg", name: "DuckDuckGo", template: "https://duckduckgo.com/?q={q}", icon: "" },
      ],
    },
    music: {
      src: "",
      volume: 0.4,
      loop: true,
      enabled: false,
    },
    buttons: [
      { id: "b-github", name: "GitHub", target: "https://github.com", icon: "", group: "常用" },
      { id: "b-bilibili", name: "哔哩哔哩", target: "https://www.bilibili.com", icon: "", group: "常用" },
      { id: "b-zhihu", name: "知乎", target: "https://www.zhihu.com", icon: "", group: "常用" },
      { id: "b-juejin", name: "掘金", target: "https://juejin.cn", icon: "", group: "常用" },
      { id: "b-sspai", name: "少数派", target: "https://sspai.com", icon: "", group: "常用" },
      { id: "b-feishu", name: "飞书", target: "https://www.feishu.cn", icon: "", group: "常用" },
    ],
  };

  const TEXTURES = ["none", "noise", "grid", "dots", "stripes", "aurora", "mesh", "pulse"];
  const LAYOUT_MODES = ["grid", "centered-stack", "dense-row", "scattered"];
  const BG_FITS = ["cover", "contain", "tile"];
  const COLUMNS = ["auto", "3", "4", "5", "6"];

  /* ---------- 工具 ---------- */
  const util = {
    uid(prefix) {
      return (
        (prefix || "id") +
        "_" +
        Date.now().toString(36) +
        Math.random().toString(36).slice(2, 6)
      );
    },
    clone(v) { return JSON.parse(JSON.stringify(v)); },
    isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); },

    merge(defaults, saved) {
      if (Array.isArray(defaults)) return Array.isArray(saved) ? saved : util.clone(defaults);
      if (util.isObject(defaults)) {
        const out = {};
        const src = util.isObject(saved) ? saved : {};
        Object.keys(defaults).forEach((k) => { out[k] = util.merge(defaults[k], src[k]); });
        Object.keys(src).forEach((k) => { if (!(k in out)) out[k] = src[k]; });
        return out;
      }
      return saved === undefined ? defaults : saved;
    },

    escapeHTML(v) {
      return String(v == null ? "" : v)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    },

    hostOf(target) {
      if (!target) return "";
      const raw = String(target).trim();
      try {
        let c = raw;
        if (!/^[a-z][\w+.-]*:/i.test(c)) {
          if (/^[\w-]+(\.[\w-]+)+/.test(c)) c = "https://" + c;
          else return "";
        }
        const u = new URL(c);
        if (u.protocol !== "http:" && u.protocol !== "https:") return "";
        return u.hostname;
      } catch (err) { return ""; }
    },

    initialOf(text) {
      const v = String(text || "?").trim();
      const m = v.match(/[\u4e00-\u9fa5a-zA-Z0-9]/);
      return (m ? m[0] : "?").toUpperCase();
    },

    hueOf(text) {
      let hash = 0;
      const v = String(text || "");
      for (let i = 0; i < v.length; i += 1) hash = (hash * 31 + v.charCodeAt(i)) % 360;
      return hash;
    },

    formatPercent(v) { return Math.round(Number(v || 0) * 100) + "%"; },

    clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, Number(v))); },
  };

  Nav.util = util;

  /* ---------- normalize ---------- */
  function normalizeConfig(raw) {
    const cfg = util.merge(DEFAULTS, raw);

    if (Array.isArray(cfg.buttons)) {
      cfg.buttons = cfg.buttons
        .filter((b) => util.isObject(b))
        .map((b) => ({
          id: String(b.id || util.uid("b")),
          name: String(b.name || "未命名"),
          target: String(b.target || ""),
          icon: typeof b.icon === "string" ? b.icon : "",
          group: String(b.group || "常用"),
          visible: b.visible !== false,
          x: b.x == null ? null : util.clamp(b.x, 0, 100),
          y: b.y == null ? null : util.clamp(b.y, 0, 100),
        }));
    } else {
      cfg.buttons = util.clone(DEFAULTS.buttons);
    }

    if (Array.isArray(cfg.search.engines)) {
      cfg.search.engines = cfg.search.engines
        .filter((e) => util.isObject(e))
        .map((e) => ({
          id: String(e.id || util.uid("e")),
          name: String(e.name || "搜索引擎"),
          template: String(e.template || "https://www.google.com/search?q={q}"),
          icon: typeof e.icon === "string" ? e.icon : "",
        }));
    } else {
      cfg.search.engines = util.clone(DEFAULTS.search.engines);
    }
    if (!cfg.search.engines.length) cfg.search.engines = util.clone(DEFAULTS.search.engines);

    const hasCur = cfg.search.engines.some((e) => e.id === cfg.search.engine);
    if (!hasCur) cfg.search.engine = cfg.search.engines[0].id;

    if (["light", "dark", "custom"].indexOf(cfg.theme.mode) === -1) cfg.theme.mode = "dark";
    if (TEXTURES.indexOf(cfg.theme.texture) === -1) cfg.theme.texture = "none";
    if (BG_FITS.indexOf(cfg.theme.bgFit) === -1) cfg.theme.bgFit = "cover";
    if (LAYOUT_MODES.indexOf(cfg.layout.mode) === -1) cfg.layout.mode = "grid";
    if (COLUMNS.indexOf(String(cfg.layout.columns)) === -1) cfg.layout.columns = "auto";

    cfg.theme.textureOpacity = util.clamp(cfg.theme.textureOpacity, 0, 1);
    cfg.theme.bgLoop = cfg.theme.bgLoop !== false;
    cfg.theme.bgBlur = util.clamp(cfg.theme.bgBlur, 0, 30);
    cfg.theme.bgDim = util.clamp(cfg.theme.bgDim, 0, 0.9);
    cfg.layout.buttonSize = util.clamp(cfg.layout.buttonSize, 48, 96);
    cfg.layout.buttonGap = util.clamp(cfg.layout.buttonGap, 4, 40);
    cfg.layout.snapStep = util.clamp(cfg.layout.snapStep, 4, 64);
    const vol = Number(cfg.music.volume);
    cfg.music.volume = Number.isFinite(vol) ? util.clamp(vol, 0, 1) : DEFAULTS.music.volume;

    cfg.layout.snapGrid = !!cfg.layout.snapGrid;
    cfg.layout.snapDraw = cfg.layout.snapDraw !== false;
    cfg.layout.showLabels = cfg.layout.showLabels !== false;
    cfg.layout.newTab = cfg.layout.newTab !== false;

    return cfg;
  }

  /* ---------- localStorage 主配置 ---------- */
  function loadRaw() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) { return null; }
  }

  function load() {
    return normalizeConfig(loadRaw());
  }

  let saveTimer = 0;
  let lastErr = null;

  function persist() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(Nav.config));
      lastErr = null;
    } catch (err) {
      if (lastErr !== String(err)) {
        lastErr = String(err);
        document.dispatchEvent(new CustomEvent("nav:storage-error", {
          detail: { message: "配置保存失败，可能是浏览器存储空间不足。" },
        }));
      }
    }
  }

  Nav.defaults = DEFAULTS;
  Nav.config = load();

  /* 用外部 config.default.json 替换默认配置（含 __assets 图标资源导入） */
  Nav.setDefaults = function (data) {
    if (!util.isObject(data)) return false;
    const incoming = util.clone(data);
    const assets = util.isObject(incoming.__assets) ? incoming.__assets : {};
    delete incoming.__assets;
    delete incoming.__label;
    const normalized = normalizeConfig(incoming);
    Object.keys(DEFAULTS).forEach(function (k) { delete DEFAULTS[k]; });
    Object.assign(DEFAULTS, util.clone(normalized));
    Object.keys(assets).forEach(function (id) {
      try {
        const blob = dataURLToBlob(assets[id]);
        if (blob) idbPut(id, blob);
      } catch (err) {}
    });
    return true;
  };

  Nav.save = function () {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(persist, 160);
  };
  Nav.saveNow = persist;
  Nav.reset = function () { Nav.config = normalizeConfig(null); persist(); };

  /* ---------- 预设注册 ---------- */
  function loadPresetList() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_PRESETS) || "{}");
      return util.isObject(raw) ? raw : {};
    } catch (err) { return {}; }
  }

  function savePresetList(map) {
    try { localStorage.setItem(LS_PRESETS, JSON.stringify(map)); } catch (err) {}
  }

  function loadActivePreset() {
    try { return localStorage.getItem(LS_ACTIVE) || "local"; } catch (err) { return "local"; }
  }

  function setActivePreset(key) {
    try { localStorage.setItem(LS_ACTIVE, key || "local"); } catch (err) {}
  }

  Nav.presets = {
    list: loadPresetList(),
    activeKey: loadActivePreset(),

    register(key, path, label) {
      if (!key || !path) return;
      Nav.presets.list[key] = { path, label: label || path, loadedAt: Date.now() };
      savePresetList(Nav.presets.list);
    },

    unregister(key) {
      delete Nav.presets.list[key];
      savePresetList(Nav.presets.list);
      if (Nav.presets.activeKey === key) { Nav.presets.activeKey = "local"; setActivePreset("local"); }
    },

    async loadExternal(path) {
      try {
        const resp = await fetch(path, { cache: "no-store" });
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();
        if (!data || typeof data !== "object") throw new Error("not json object");
        Nav.presets.register(path, path, data && data.__label ? data.__label : path);
        return normalizeConfig(data);
      } catch (err) {
        if (Nav.presets.list[path]) Nav.presets.unregister(path);
        throw err;
      }
    },

    switchTo(key) {
      Nav.presets.activeKey = key || "local";
      setActivePreset(Nav.presets.activeKey);
    },
  };

  /* ---------- IndexedDB 资源 ---------- */
  let dbPromise = null;
  const urlCache = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) { reject(new Error("no idb")); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function idbPut(id, blob) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }));
  }
  function idbGet(id) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    }));
  }
  function idbDelete(id) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    })).catch(() => {});
  }

  function fileToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ""));
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }
  function dataURLToBlob(dataURL) {
    const parts = String(dataURL).split(",");
    const meta = parts[0];
    const body = parts[1] || "";
    const mime = (meta.match(/data:([^;]+)/) || [])[1] || "application/octet-stream";
    if (/;base64$/.test(meta)) {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  }
  function compressImage(file, maxSize, quality) {
    const t = file.type || "";
    if (!t.startsWith("image/") || /svg|gif/i.test(t)) return Promise.resolve(file);
    return new Promise((resolve) => {
      const u = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(u);
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) { resolve(file); return; }
        ctx.drawImage(img, 0, 0, w, h);
        c.toBlob((b) => resolve(b || file), "image/webp", typeof quality === "number" ? quality : 0.9);
      };
      img.onerror = () => { URL.revokeObjectURL(u); resolve(file); };
      img.src = u;
    });
  }

  /* 改写 GIF 的 NETSCAPE2.0 循环块：loop=true 无限循环，loop=false 播放一次 */
  function gifLoop(file, loop) {
    return file.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      if (bytes.length < 14) return file;
      const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2]);
      if (sig !== "GIF") return file;

      const packed = bytes[10];
      const gctSize = packed & 0x80 ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
      const dataStart = 13 + gctSize;

      let netscapeAt = -1;
      let q = dataStart;
      while (q < bytes.length) {
        const b = bytes[q];
        if (b === 0x3B || b === 0x2C) break; // trailer / image descriptor
        if (b !== 0x21) { q += 1; continue; }
        if (bytes[q + 1] === 0xFF) {
          const size = bytes[q + 2] || 0;
          let app = "";
          for (let i = 0; i < size; i += 1) app += String.fromCharCode(bytes[q + 3 + i]);
          if (app.indexOf("NETSCAPE") === 0) { netscapeAt = q; break; }
        }
        q += 2;
        while (q < bytes.length) {
          const len = bytes[q];
          q += 1;
          if (len === 0) break;
          q += len;
        }
      }

      if (netscapeAt >= 0) {
        if (loop) {
          const out = new Uint8Array(bytes);
          out[netscapeAt + 16] = 0;
          out[netscapeAt + 17] = 0;
          return new Blob([out], { type: "image/gif" });
        }
        // 移除 19 字节循环块，浏览器即只播放一次
        const out = new Uint8Array(bytes.length - 19);
        out.set(bytes.subarray(0, netscapeAt), 0);
        out.set(bytes.subarray(netscapeAt + 19), netscapeAt);
        return new Blob([out], { type: "image/gif" });
      }

      if (!loop) return file; // 原本就没有循环块 = 播放一次

      // 没有循环块时插入一个无限循环块
      const ext = new Uint8Array([
        0x21, 0xFF, 0x0B, 0x4E, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50,
        0x45, 0x32, 0x2E, 0x30, 0x03, 0x01, 0x00, 0x00, 0x00,
      ]);
      const out = new Uint8Array(bytes.length + ext.length);
      out.set(bytes.subarray(0, dataStart), 0);
      out.set(ext, dataStart);
      out.set(bytes.subarray(dataStart), dataStart + ext.length);
      return new Blob([out], { type: "image/gif" });
    });
  }

  async function saveAsset(blob, prefix) {
    const id = util.uid(prefix || "asset");
    await idbPut(id, blob);
    return "idb:" + id;
  }
  async function resolveAsset(ref) {
    if (!ref) return "";
    if (String(ref).indexOf("idb:") !== 0) return ref;
    const id = String(ref).slice(4);
    if (urlCache.has(id)) return urlCache.get(id);
    try {
      const blob = await idbGet(id);
      if (!blob) return "";
      const u = URL.createObjectURL(blob);
      urlCache.set(id, u);
      return u;
    } catch (err) { return ""; }
  }
  function removeAsset(ref) {
    if (!ref || String(ref).indexOf("idb:") !== 0) return;
    const id = String(ref).slice(4);
    if (urlCache.has(id)) { URL.revokeObjectURL(urlCache.get(id)); urlCache.delete(id); }
    idbDelete(id);
  }

  function getAsset(ref) {
    return ref && String(ref).indexOf("idb:") === 0 ? idbGet(String(ref).slice(4)) : Promise.resolve(null);
  }

  Nav.assets = { save: saveAsset, resolve: resolveAsset, get: getAsset, remove: removeAsset, compressImage, gifLoop, fileToDataURL, dataURLToBlob };

  /* ---------- 导入导出 ---------- */
  function collectRefs(cfg) {
    const refs = new Set();
    const add = (ref) => { if (typeof ref === "string" && ref.indexOf("idb:") === 0) refs.add(ref); };
    add(cfg.theme.bgImage); add(cfg.music.src);
    cfg.search.engines.forEach((e) => add(e.icon));
    cfg.buttons.forEach((b) => add(b.icon));
    return refs;
  }

  Nav.exportConfig = async function () {
    const cfg = util.clone(Nav.config);
    const assets = {};
    const refs = Array.from(collectRefs(cfg));
    for (let i = 0; i < refs.length; i += 1) {
      try {
        const blob = await idbGet(refs[i].slice(4));
        if (blob) assets[refs[i].slice(4)] = await fileToDataURL(blob);
      } catch (err) {}
    }
    const payload = Object.assign({}, cfg, { __assets: assets, __label: "导出预设 " + new Date().toLocaleString() });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    link.href = url; link.download = "start-page-config-" + stamp + ".json";
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    return refs.length;
  };

  Nav.importConfig = async function (file) {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || typeof data !== "object") throw new Error("配置文件格式不正确");
    const assets = data.__assets && typeof data.__assets === "object" ? data.__assets : {};
    delete data.__assets;
    const keys = Object.keys(assets);
    for (let i = 0; i < keys.length; i += 1) {
      try { await idbPut(keys[i], dataURLToBlob(assets[keys[i]])); } catch (err) {}
    }
    urlCache.forEach((u) => URL.revokeObjectURL(u)); urlCache.clear();
    Nav.config = normalizeConfig(data);
    Nav.saveNow();
    document.dispatchEvent(new CustomEvent("nav:config-reload"));
  };

  /* ---------- 通用 UI ---------- */
  let toastTimer = 0;
  Nav.toast = function (msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove("show"), 2400);
  };

  /* ---------- 本地程序启动（仅 NavLauncher 客户端） ---------- */
  const LOCAL_APP_RE = /\.(exe|bat|cmd|lnk)(\?|#|$)/i;
  Nav.isLocalApp = function (target) {
    return LOCAL_APP_RE.test(String(target || "").trim());
  };
  Nav.hasBridge = function () {
    return !!(window.chrome && window.chrome.webview);
  };
  Nav.launchLocal = function (path) {
    const p = String(path || "").trim();
    if (!p) return;
    if (!Nav.hasBridge()) {
      Nav.toast("启动本地程序需要在 NavLauncher 客户端中打开");
      return;
    }
    window.chrome.webview.postMessage(JSON.stringify({ type: "launch", path: p }));
  };

  const LOCAL_PAGE_RE = /\.(html?|xhtml)(\?|#|$)/i;
  Nav.isLocalPage = function (target) {
    const t = String(target || "").trim();
    return LOCAL_PAGE_RE.test(t) && !/^https?:\/\//i.test(t);
  };
  Nav.openLocalPage = function (path) {
    const p = String(path || "").trim();
    if (!p) return;
    if (!Nav.hasBridge()) {
      Nav.toast("打开本地网页需要在 NavLauncher 客户端中");
      return;
    }
    window.chrome.webview.postMessage(JSON.stringify({ type: "openPage", path: p }));
  };
})();
