/* ============================================================
   快捷导航：5 种布局 / FLIP 过渡 / scattered 拖拽 + 网格吸附 / 分组过滤
   ============================================================ */
(function () {
  "use strict";

  const Nav = window.Nav;
  const util = Nav.util;
  const CLASSES = ["grid", "centered-stack", "dense-row", "scattered"];

  let stage, searchWrap, wrap;
  let resizeTimer = 0;

  let filterGroup = null; // null = 全部
  let visibleButtons = []; // 本次渲染要显示的
  const renderedMap = new Map(); // id → element，用来做 FLIP

  /* ---------- 工具 ---------- */
  function toHref(target) {
    const t = String(target || "").trim();
    if (!t) return "#";
    if (Nav.isLocalApp(t)) return "exe:" + t;
    if (Nav.isLocalPage(t) && (Nav.hasBridge() || /^[a-zA-Z]:[\\/]/.test(t))) return "#";
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) return t;
    if (/^(\.{1,2}\/|\/)/.test(t)) return t;
    if (/\.html?(\?|#|$)/i.test(t)) return "./" + t.replace(/^\.\//, "");
    if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?([/?#]|$)/.test(t)) return "http://" + t;
    if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(t)) return "https://" + t;
    return t;
  }

  function buildShortcut(button, index) {
    const a = document.createElement("a");
    a.className = "shortcut";
    a.dataset.id = button.id;
    if (button.group) a.dataset.group = button.group;
    a.style.setProperty("--i", index);

    const href = toHref(button.target);
    a.href = href;
    a.draggable = false;
    a.title = button.name + (button.target ? "\n" + button.target : "");
    if (Nav.config.layout.newTab) { a.target = "_blank"; a.rel = "noopener noreferrer"; }

    if (Nav.isLocalApp(button.target)) {
      a.href = "#";
      a.removeAttribute("target");
      a.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        Nav.launchLocal(button.target);
      });
    } else if (Nav.isLocalPage(button.target) && Nav.hasBridge()) {
      a.href = "#";
      a.removeAttribute("target");
      a.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        Nav.openLocalPage(button.target);
      });
    } else if (Nav.isLocalPage(button.target) && /^[a-zA-Z]:[\\/]/.test(button.target)) {
      a.addEventListener("click", (event) => {
        event.preventDefault();
        Nav.toast("绝对路径需要在 NavLauncher 客户端中打开");
      });
    }

    const label = document.createElement("span");
    label.className = "shortcut-label";
    label.textContent = button.name || Nav.util.hostOf(button.target) || "未命名";

    const iconUrl = button.icon ? button.icon : "";
    const tile = Nav.icon.build(button.name, button.target, iconUrl);
    a.appendChild(tile);
    a.appendChild(label);
    return a;
  }

  /* ---------- 渲染 ---------- */
  async function render() {
    const buttons = Nav.config.buttons.filter((b) => b.visible !== false && (!filterGroup || b.group === filterGroup));
    visibleButtons = buttons;
    wrap.innerHTML = "";
    renderedMap.clear();

    const built = await Promise.all(buttons.map(async (button, i) => {
      let resolved = "";
      if (button.icon) resolved = await Nav.assets.resolve(button.icon);
      return buildShortcut(Object.assign({}, button, { icon: resolved }), i);
    }));

    built.forEach((el) => {
      wrap.appendChild(el);
      renderedMap.set(el.dataset.id, el);
    });
    applyLayout(true);
  }

  /* ---------- 布局：计算位置 ---------- */
  function applyLayout(fromRender) {
    const layout = Nav.config.layout;
    const hasBtns = visibleButtons.length > 0;

    searchWrap.style.display = layout.showBar ? "" : "none";
    wrap.style.display = layout.showButtons && hasBtns ? "" : "none";
    stage.classList.toggle("no-labels", !layout.showLabels);
    stage.style.setProperty("--btn-size", layout.buttonSize + "px");
    stage.style.setProperty("--btn-gap", layout.buttonGap + "px");

    if (wrap.style.display === "none") { stage.dataset.mode = "grid"; return; }

    const mode = layout.mode;
    wrap.dataset.mode = mode;
    stage.dataset.mode = mode;

    const useFlip = !fromRender && renderedMap.size > 0 && Nav.config.theme.motion > 0;
    const oldRects = useFlip ? snapshotRects() : null;

    wrap.style.gridTemplateColumns = "";
    wrap.style.gridTemplateRows = "";
    wrap.style.gridAutoFlow = "";
    wrap.style.gridAutoColumns = "";
    wrap.style.position = "";
    wrap.style.width = "";
    wrap.style.inset = "";
    wrap.style.justifyContent = "";

    clearAbsolute();

    if (mode === "grid") {
      const cols = computeGridColumns();
      wrap.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
    } else if (mode === "centered-stack") {
      // 每行列数同样生效：自动 = 单列竖排，指定数字 = 多列居中
      const count = wrap.children.length || 1;
      const explicit = layout.columns === "auto" ? 0 : parseInt(layout.columns, 10);
      const cols = explicit ? Math.min(explicit, count) : 1;
      wrap.style.gridTemplateColumns = "repeat(" + cols + ", " + layout.buttonSize + "px)";
      wrap.style.justifyContent = "center";
    } else if (mode === "dense-row") {
      // 紧凑横排：数字表示行数（默认 1 行铺满），列数由按钮数量自动换算
      const count = wrap.children.length || 1;
      const explicit = layout.columns === "auto" ? 0 : parseInt(layout.columns, 10);
      if (!explicit) {
        wrap.style.gridTemplateColumns = "repeat(auto-fit, " + layout.buttonSize + "px)";
      } else {
        const rows = Math.min(explicit, count);
        wrap.style.gridTemplateRows = "repeat(" + rows + ", auto)";
        wrap.style.gridAutoFlow = "column";
        wrap.style.gridAutoColumns = layout.buttonSize + "px";
      }
      wrap.style.justifyContent = "center";
    } else if (mode === "scattered") {
      wrap.style.position = "absolute";
      wrap.style.inset = "0";
      wrap.style.width = "100%";
      positionScattered();
    }

    if (useFlip) flipAnimate(oldRects);
  }

  function computeGridColumns() {
    const layout = Nav.config.layout;
    const count = wrap.children.length;
    if (!count) return 1;
    const size = layout.buttonSize;
    const gap = layout.buttonGap;
    const stageW = stage.clientWidth || window.innerWidth;
    const available = Math.max(240, Math.min(880, stageW - 36));
    if (layout.columns !== "auto") {
      let c = parseInt(layout.columns, 10) || 1;
      return Math.min(c, count);
    }
    const maxFit = Math.max(1, Math.floor((available + gap) / (size + gap)));
    return Math.min(count, Math.max(1, maxFit));
  }

  function snapshotRects() {
    const map = new Map();
    renderedMap.forEach((el, id) => { map.set(id, el.getBoundingClientRect()); });
    return map;
  }

  function flipAnimate(oldRects) {
    const motion = Math.min(1.6, Math.max(0.2, Number(Nav.config.theme.motion) || 1));
    const duration = Math.round(420 * motion);
    renderedMap.forEach((el, id) => {
      const old = oldRects.get(id);
      if (!old) return;
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      // 先结束所有在跑的动画（CSS 入场动画优先级高于内联样式，会盖掉补偿位移）
      if (typeof el.getAnimations === "function") {
        el.getAnimations().forEach((a) => { try { a.finish(); } catch (err) {} });
      }
      // 用 Web Animations 做 FLIP：动画结束自动回到默认 transform，不留残留
      el.animate(
        [
          { transform: "translate(" + dx + "px," + dy + "px)" },
          { transform: "translate(0,0)" },
        ],
        { duration, easing: "cubic-bezier(.22,1,.36,1)", fill: "none" }
      );
    });
  }

  /* ---------- 各布局位置计算 ---------- */
  function positionScattered() {
    const box = stage.getBoundingClientRect();
    const W = stage.clientWidth || box.width;
    const H = stage.clientHeight || box.height;
    if (W <= 0 || H <= 0) return;
    const count = wrap.children.length;
    const cols = Math.max(1, Math.ceil(Math.sqrt(count)));

    Array.prototype.forEach.call(wrap.children, (el, i) => {
      const button = visibleButtons[i];
      const elW = el.offsetWidth || Nav.config.layout.buttonSize;
      const elH = el.offsetHeight || Nav.config.layout.buttonSize;
      let cx, cy;
      if (button && typeof button.x === "number" && typeof button.y === "number") {
        cx = (button.x / 100) * W;
        cy = (button.y / 100) * H;
      } else {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const rows = Math.max(1, Math.ceil(count / cols));
        cx = W * ((col + 0.5) / cols);
        cy = H * ((row + 0.5) / rows) * 0.7 + H * 0.15;
      }
      // 保证完整落在容器内
      cx = util.clamp(cx, elW / 2 + 4, W - elW / 2 - 4);
      cy = util.clamp(cy, elH / 2 + 4, H - elH / 2 - 4);

      el.style.position = "absolute";
      el.style.left = Math.round(cx - elW / 2) + "px";
      el.style.top = Math.round(cy - elH / 2) + "px";
      el.style.transform = "";
      el.style.setProperty("--x", (cx / W) * 100);
      el.style.setProperty("--y", (cy / H) * 100);
    });
  }

  function clearAbsolute() {
    Array.prototype.forEach.call(wrap.children, (el) => {
      el.style.position = "";
      el.style.left = ""; el.style.top = "";
      el.style.transform = "";
      el.style.setProperty("--x", "");
      el.style.setProperty("--y", "");
    });
  }

  /* ---------- 拖拽（任何布局都能拖；一拖即自动切入散布） ---------- */
  let dragState = null;
  const DRAG_THRESHOLD = 4;

  /** 把当前所有按钮的真实位置换算成百分比记录，再切到散布：视觉零跳动 */
  function enterScatterFromCurrent() {
    const sr = stage.getBoundingClientRect();
    if (sr.width <= 0 || sr.height <= 0) return;
    Array.prototype.forEach.call(wrap.children, (el, i) => {
      const button = visibleButtons[i];
      if (!button) return;
      const r = el.getBoundingClientRect();
      button.x = Math.round(((r.left - sr.left + r.width / 2) / sr.width) * 1000) / 10;
      button.y = Math.round(((r.top - sr.top + r.height / 2) / sr.height) * 1000) / 10;
    });
    Nav.config.layout.mode = "scattered";
    const sel = document.getElementById("layout-mode");
    if (sel) sel.value = "scattered";
    Nav.save();
    applyLayout(true); // 就地定位，不播 FLIP
    drawGrid();
  }

  function startDrag(event, el, button) {
    const point = event.touches ? event.touches[0] : event;
    dragState = {
      el, button,
      startClientX: point.clientX,
      startClientY: point.clientY,
      elRect: el.getBoundingClientRect(),
      started: false,
      moved: false,
    };
    document.addEventListener("mousemove", onDragMove);
    document.addEventListener("mouseup", onDragEnd);
    document.addEventListener("touchmove", onDragMove, { passive: false });
    document.addEventListener("touchend", onDragEnd);
  }

  function onDragMove(event) {
    if (!dragState) return;
    const point = event.touches ? event.touches[0] : event;
    const dx0 = point.clientX - dragState.startClientX;
    const dy0 = point.clientY - dragState.startClientY;

    // 未越阈值：仍视为点击，不做任何事（保留链接跳转）
    if (!dragState.started) {
      if (Math.abs(dx0) < DRAG_THRESHOLD && Math.abs(dy0) < DRAG_THRESHOLD) return;
      dragState.started = true;
      document.body.classList.add("is-dragging");
      if (Nav.config.layout.mode !== "scattered") {
        enterScatterFromCurrent();
        // 注意：不重算 elRect，始终用按下时的抓取偏移，避免切换瞬间的位置偏差被带进拖拽
      } else {
        drawGrid();
      }
    }
    event.preventDefault();

    const st = dragState;
    const sr = stage.getBoundingClientRect();
    const elW = st.el.offsetWidth;
    const elH = st.el.offsetHeight;

    // 抓取偏移：按下点相对元素左上角，保证不瞬移
    const grabX = st.startClientX - st.elRect.left;
    const grabY = st.startClientY - st.elRect.top;

    let left = point.clientX - grabX - sr.left;
    let top = point.clientY - grabY - sr.top;

    const maxL = Math.max(0, sr.width - elW);
    const maxT = Math.max(0, sr.height - elH);
    left = util.clamp(left, 0, maxL);
    top = util.clamp(top, 0, maxT);

    // 网格吸附（左上角对齐网格点）
    if (Nav.config.layout.snapGrid) {
      const step = Math.max(4, Number(Nav.config.layout.snapStep) || 16);
      left = util.clamp(Math.round(left / step) * step, 0, maxL);
      top = util.clamp(Math.round(top / step) * step, 0, maxT);
    }

    st.el.style.position = "absolute";
    st.el.style.left = left + "px";
    st.el.style.top = top + "px";
    st.el.style.transform = "";
    st._left = left; st._top = top;
    st._sw = sr.width; st._sh = sr.height;
    st.moved = true;
  }

  function onDragEnd() {
    if (!dragState) return;
    const st = dragState;
    dragState = null;
    document.removeEventListener("mousemove", onDragMove);
    document.removeEventListener("mouseup", onDragEnd);
    document.removeEventListener("touchmove", onDragMove);
    document.removeEventListener("touchend", onDragEnd);
    document.body.classList.remove("is-dragging");
    eraseGrid();

    if (st.moved && typeof st._left === "number") {
      const elW = st.el.offsetWidth;
      const elH = st.el.offsetHeight;
      st.button.x = Math.round((((st._left + elW / 2) / st._sw) * 100) * 10) / 10;
      st.button.y = Math.round((((st._top + elH / 2) / st._sh) * 100) * 10) / 10;
      Nav.save();
      // 拖拽结束后吞掉紧随的 click，避免误跳转
      suppressClick = true;
      window.setTimeout(() => { suppressClick = false; }, 300);
    }
  }

  /* ---------- 网格显示（scattered 模式拖拽期间） ---------- */
  let gridLayer = null;
  function drawGrid() {
    if (!Nav.config.layout.snapDraw || !Nav.config.layout.snapGrid) return;
    eraseGrid();
    const step = Math.max(4, Number(Nav.config.layout.snapStep) || 16);
    const stageRect = stage.getBoundingClientRect();
    const linesV = Math.ceil(stageRect.width / step);
    const linesH = Math.ceil(stageRect.height / step);
    let html = '<svg width="' + Math.ceil(stageRect.width) + '" height="' + Math.ceil(stageRect.height) + '" style="position:absolute;inset:0;pointer-events:none;z-index:1;">';
    html += '<g stroke="currentColor" stroke-width="1" opacity="0.14">';
    for (let i = 0; i <= linesV; i++) html += '<line x1="' + i * step + '" y1="0" x2="' + i * step + '" y2="' + Math.ceil(stageRect.height) + '"/>';
    for (let j = 0; j <= linesH; j++) html += '<line x1="0" y1="' + j * step + '" x2="' + Math.ceil(stageRect.width) + '" y2="' + j * step + '"/>';
    html += '</g></svg>';
    gridLayer = document.createElement("div");
    gridLayer.className = "drag-grid";
    gridLayer.style.position = "absolute";
    gridLayer.style.inset = "0";
    gridLayer.style.color = "var(--accent)";
    gridLayer.innerHTML = html;
    stage.style.position = stage.style.position || "relative";
    stage.appendChild(gridLayer);
  }
  function eraseGrid() {
    if (gridLayer && gridLayer.parentNode) gridLayer.parentNode.removeChild(gridLayer);
    gridLayer = null;
  }

  /* ---------- 拖拽事件绑定（任何布局下都可拖） ---------- */
  let suppressClick = false;

  function blockNextClick(event) {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function bindStageDrag() {
    document.addEventListener("click", blockNextClick, true);

    const onDown = (event) => {
      if (event.button != null && event.button !== 0) return;
      if (event.touches && event.touches.length !== 1) return;
      const a = event.target.closest(".shortcut");
      if (!a) return;
      const button = visibleButtons.find((b) => b.id === a.dataset.id);
      if (button) startDrag(event, a, button);
    };

    wrap.addEventListener("mousedown", onDown);
    wrap.addEventListener("touchstart", onDown, { passive: true });
  }

  /* ---------- 对外 API ---------- */
  function setFilter(group) {
    filterGroup = group || null;
    render();
  }

  function getFilters() {
    const set = new Set();
    Nav.config.buttons.forEach((b) => { if (b.group) set.add(b.group); });
    return Array.from(set);
  }

  function getCurrentFilter() { return filterGroup; }

  /* ---------- init ---------- */
  function init() {
    stage = document.getElementById("stage");
    searchWrap = document.getElementById("search-wrap");
    wrap = document.getElementById("shortcuts");
    bindStageDrag();

    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        applyLayout(false);
      }, 120);
    });
    window.addEventListener("orientationchange", () => {
      window.setTimeout(() => applyLayout(false), 260);
    });
  }

  Nav.shortcuts = { init, render, applyLayout, setFilter, getFilters, getCurrentFilter };
})();
