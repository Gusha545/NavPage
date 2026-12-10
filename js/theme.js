/* ============================================================
   主题：浅色 / 深色 / 自定义 + 纹理（整屏、深浅、非对称）
   ============================================================ */
(function () {
  "use strict";

  const Nav = window.Nav;
  const root = document.documentElement;

  function hexToRgb(hex) {
    let v = String(hex || "").replace("#", "");
    if (v.length === 3) v = v.split("").map((c) => c + c).join("");
    if (v.length !== 6) v = "f4f1ea";
    return { r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16), b: parseInt(v.slice(4, 6), 16) };
  }
  function rgbToHex(c) {
    const p = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
    return "#" + p(c.r) + p(c.g) + p(c.b);
  }
  function mix(a, b, t) {
    const x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
  }
  function rgba(hex, a) {
    const c = hexToRgb(hex);
    return "rgba(" + c.r + "," + c.g + "," + c.b + "," + a + ")";
  }
  function luminance(hex) {
    const c = hexToRgb(hex);
    const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function setCustomVars(bgHex) {
    const dark = luminance(bgHex) < 0.42;
    const text = dark ? "#f3f2ec" : "#1a1b17";
    const textDim = mix(text, bgHex, dark ? 0.46 : 0.44);
    const surfaceBase = mix(bgHex, dark ? "#000000" : "#ffffff", dark ? 0.06 : 0.82);
    const tileBase = mix(bgHex, dark ? "#ffffff" : "#ffffff", dark ? 0.06 : 0.62);
    root.style.setProperty("--bg", bgHex);
    root.style.setProperty("--text", text);
    root.style.setProperty("--text-dim", textDim);
    root.style.setProperty("--surface", rgba(surfaceBase, dark ? 0.62 : 0.62));
    root.style.setProperty("--surface-strong", rgba(mix(bgHex, "#ffffff", dark ? 0.13 : 0.9), dark ? 0.92 : 0.9));
    root.style.setProperty("--tile", rgba(tileBase, dark ? 0.55 : 0.5));
    root.style.setProperty("--tile-hover", rgba(mix(bgHex, "#ffffff", dark ? 0.2 : 0.95), dark ? 0.88 : 0.92));
    root.style.setProperty("--icon-bg", dark ? mix(bgHex, "#ffffff", 0.07) : "#ffffff");
    root.style.setProperty("--border", rgba(dark ? "#ffffff" : "#101210", dark ? 0.1 : 0.09));
    root.style.setProperty("--border-strong", rgba(dark ? "#ffffff" : "#101210", dark ? 0.18 : 0.17));
    root.style.setProperty("--shadow-lg", dark ? "0 34px 80px -30px rgba(0,0,0,.85)" : "0 30px 70px -34px rgba(38,42,30,.38)");
    root.style.setProperty("--shadow-sm", dark ? "0 10px 24px -16px rgba(0,0,0,.7)" : "0 10px 24px -16px rgba(38,42,30,.3)");
    root.style.setProperty("--texture-line", rgba(dark ? "#ffffff" : "#101210", dark ? 0.1 : 0.1));
  }
  function clearCustomVars() {
    ["--bg", "--text", "--text-dim", "--surface", "--surface-strong", "--tile", "--tile-hover",
      "--icon-bg", "--border", "--border-strong", "--shadow-lg", "--shadow-sm", "--texture-line"]
      .forEach((k) => root.style.removeProperty(k));
  }

  let bgToken = 0;
  let bgUrlCache = { key: "", url: "" };

  /* 背景图 URL：GIF 按 bgLoop 改写循环块；结果按 引用+模式 缓存，避免滑块拖动时反复拷贝 */
  async function buildBgUrl(ref, loop) {
    if (!ref) return { url: "", isGif: false };
    if (String(ref).indexOf("idb:") !== 0) {
      return { url: ref, isGif: /\.gif(\?|#|$)/i.test(ref) || /^data:image\/gif/i.test(ref) };
    }
    const key = ref + "|" + (loop ? "loop" : "once");
    if (bgUrlCache.key === key && bgUrlCache.value) return bgUrlCache.value;
    let blob = await Nav.assets.get(ref);
    if (!blob) return { url: "", isGif: false };
    const isGif = /gif/i.test(blob.type || "");
    if (isGif) {
      try { blob = await Nav.assets.gifLoop(blob, loop); } catch (err) {}
    }
    const url = URL.createObjectURL(blob);
    if (bgUrlCache.url) URL.revokeObjectURL(bgUrlCache.url);
    bgUrlCache = { key, url, value: { url, isGif } };
    return bgUrlCache.value;
  }

  async function applyBackground(theme) {
    const photo = document.getElementById("bg-photo");
    if (!photo) return;
    const token = (bgToken += 1);
    const info = theme.bgImage ? await buildBgUrl(theme.bgImage, theme.bgLoop !== false) : { url: "", isGif: false };
    if (token !== bgToken) return;
    const url = info.url;

    if (!url) {
      photo.dataset.src = "";
      photo.removeAttribute("src");
      photo.style.backgroundImage = "";
      photo.style.filter = "none";
      document.body.classList.remove("has-photo");
      return;
    }

    if (theme.bgFit === "tile") {
      // 平铺只能走 background-image
      photo.removeAttribute("src");
      photo.style.backgroundImage = 'url("' + url + '")';
      photo.style.backgroundSize = "auto";
      photo.style.backgroundRepeat = "repeat";
    } else {
      photo.style.backgroundImage = "";
      photo.style.backgroundRepeat = "no-repeat";
      photo.style.objectFit = theme.bgFit === "contain" ? "contain" : "cover";
      // img 的 data-src 用来触发淡入
      photo.dataset.src = url;
      photo.src = url;
    }

    // GIF 背景禁用 filter：合成层会让动图只播放一次
    const blur = Number(theme.bgBlur) || 0;
    photo.style.filter = (!info.isGif && blur > 0) ? "blur(" + blur + "px)" : "none";

    if (theme.bgFit === "tile") photo.dataset.src = url;
    document.body.classList.add("has-photo");
  }

  function apply() {
    const t = Nav.config.theme;
    const mode = t.mode === "dark" ? "dark" : t.mode === "custom" ? "custom" : "light";
    root.dataset.mode = mode;
    document.body.dataset.texture = t.texture || "none";
    root.style.setProperty("--accent", t.accent || "#ffa200");
    root.style.setProperty("--accent-ink", luminance(t.accent || "#ffa200") > 0.56 ? "#101210" : "#ffffff");
    root.style.setProperty("--radius", (Number(t.radius) || 18) + "px");
    root.style.setProperty("--motion", String(t.motion == null ? 1 : t.motion));
    root.style.setProperty("--texture-opacity", String(t.textureOpacity == null ? 0.35 : t.textureOpacity));
    root.style.setProperty("--bg-blur", (Number(t.bgBlur) || 0) + "px");
    root.style.setProperty("--bg-dim", String(t.bgDim == null ? 0.15 : t.bgDim));
    if (mode === "custom") { setCustomVars(t.customBg || "#f4f1ea"); root.style.colorScheme = luminance(t.customBg || "#f4f1ea") < 0.42 ? "dark" : "light"; }
    else { clearCustomVars(); root.style.colorScheme = mode === "dark" ? "dark" : "light"; }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const bg = mode === "custom" ? t.customBg : mode === "dark" ? "#0f1110" : "#f5f3ed";
      meta.setAttribute("content", bg);
    }
    applyBackground(t);
  }

  function applyWithTransition() {
    if (typeof document.startViewTransition === "function" && Nav.config.theme.motion > 0) {
      try { document.startViewTransition(apply); } catch (err) { apply(); }
    } else { apply(); }
  }

  Nav.theme = { apply, applyWithTransition, luminance, mix };
})();
