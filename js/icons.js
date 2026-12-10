/* ============================================================
   图标：自定义图标 → 网站 favicon → 首字母色块
   ============================================================ */
(function () {
  "use strict";

  const Nav = window.Nav;
  const util = Nav.util;

  function faviconCandidates(target, iconUrl) {
    const list = [];
    if (iconUrl) list.push(iconUrl);
    const host = util.hostOf(target);
    if (host) {
      list.push("https://" + host + "/favicon.ico");
      list.push("https://icons.duckduckgo.com/ip3/" + encodeURIComponent(host) + ".ico");
      list.push("https://www.google.com/s2/favicons?sz=64&domain=" + encodeURIComponent(host));
    }
    return list;
  }

  function build(name, target, iconUrl) {
    const tile = document.createElement("span");
    tile.className = "tile";
    tile.style.setProperty("--hue", util.hueOf(name || target || "?"));

    const letter = document.createElement("span");
    letter.className = "tile-letter";
    letter.textContent = util.initialOf(name || util.hostOf(target) || "?");

    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.loading = "lazy";
    img.draggable = false;

    const candidates = faviconCandidates(target, iconUrl);
    let index = 0;
    let settled = false;

    function next() {
      if (settled) return;
      if (index >= candidates.length) {
        img.remove();
        return;
      }
      img.src = candidates[index];
      index += 1;
    }

    img.addEventListener("load", () => {
      settled = true;
      tile.classList.add("has-img");
    });

    img.addEventListener("error", next);

    tile.appendChild(letter);
    if (candidates.length) {
      tile.appendChild(img);
      next();
    }

    return tile;
  }

  async function engineIcon(engine) {
    const resolved = engine.icon ? await Nav.assets.resolve(engine.icon) : "";
    return build(engine.name, engine.template, resolved);
  }

  Nav.icon = {
    build,
    engineIcon,
  };
})();
