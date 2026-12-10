/* ============================================================
   搜索栏与搜索引擎切换
   ============================================================ */
(function () {
  "use strict";

  const Nav = window.Nav;

  let form;
  let input;
  let trigger;
  let triggerIcon;
  let triggerName;
  let menu;
  let iconToken = 0;

  function getEngines() {
    return Nav.config.search.engines;
  }

  function currentEngine() {
    const engines = getEngines();
    return engines.find((item) => item.id === Nav.config.search.engine) || engines[0];
  }

  function isUrl(text) {
    const value = text.trim();
    if (!value) return false;
    if (/\s/.test(value)) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) return true;
    if (/^(\.{1,2}\/|\/)/.test(value)) return true;
    if (/\.html?(\?|#|$)/i.test(value)) return true;
    if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?([/?#]|$)/i.test(value)) return true;
    return /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(value);
  }

  function toHref(value) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return value;
    if (/^(\.{1,2}\/|\/)/.test(value)) return value;
    if (/\.html?(\?|#|$)/i.test(value)) return "./" + value.replace(/^\.\//, "");
    if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?([/?#]|$)/.test(value)) return "http://" + value;
    return "https://" + value;
  }

  function searchUrl(engine, query) {
    const encoded = encodeURIComponent(query);
    const template = engine && engine.template ? engine.template : "";
    if (template.indexOf("{q}") !== -1) return template.replace(/\{q\}/g, encoded);
    if (!template) return "https://www.google.com/search?q=" + encoded;
    return template + (template.indexOf("?") !== -1 ? "&" : "?") + "q=" + encoded;
  }

  function mountIcon(container, engine, token) {
    container.innerHTML = "";
    Nav.icon.engineIcon(engine).then((tile) => {
      if (token !== iconToken) return;
      container.appendChild(tile);
    });
  }

  function render() {
    if (!trigger) return;
    const engine = currentEngine();
    iconToken += 1;
    const token = iconToken;

    triggerName.textContent = engine.name;
    mountIcon(triggerIcon, engine, token);

    menu.innerHTML = "";
    getEngines().forEach((item) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "engine-option" + (item.id === engine.id ? " is-active" : "");
      option.dataset.id = item.id;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", item.id === engine.id ? "true" : "false");

      const iconBox = document.createElement("span");
      iconBox.className = "engine-trigger-icon";

      const name = document.createElement("span");
      name.className = "engine-option-name";
      name.textContent = item.name;

      const check = document.createElement("span");
      check.innerHTML = '<svg class="icon check"><use href="#i-check"></use></svg>';

      option.appendChild(iconBox);
      option.appendChild(name);
      option.appendChild(check);
      menu.appendChild(option);

      Nav.icon.engineIcon(item).then((tile) => iconBox.appendChild(tile));
    });
  }

  function openMenu() {
    // 菜单锚定在搜索框正下方（不是整个 search-wrap，避免被提示文字顶偏）
    if (menu && form) {
      const wrapEl = document.getElementById("search-wrap");
      if (wrapEl) {
        const wr = wrapEl.getBoundingClientRect();
        const fr = form.getBoundingClientRect();
        menu.style.top = Math.round(fr.bottom - wr.top + 8) + "px";
        menu.style.right = "0px";
      }
    }
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
  }

  function closeMenu() {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  }

  function chooseEngine(id) {
    if (!getEngines().some((item) => item.id === id)) return;
    Nav.config.search.engine = id;
    Nav.save();
    render();
    closeMenu();
    input.focus();
  }

  function submit() {
    const value = input.value.trim();
    if (!value) {
      input.focus();
      return;
    }
    if (isUrl(value)) {
      window.location.href = toHref(value);
      return;
    }
    window.location.href = searchUrl(currentEngine(), value);
  }

  function init() {
    form = document.getElementById("search-form");
    input = document.getElementById("search-input");
    trigger = document.getElementById("engine-trigger");
    triggerIcon = document.getElementById("engine-trigger-icon");
    triggerName = document.getElementById("engine-trigger-name");
    menu = document.getElementById("engine-menu");

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit();
    });

    trigger.addEventListener("click", (event) => {
      event.stopPropagation();
      if (menu.hidden) openMenu();
      else closeMenu();
    });

    menu.addEventListener("click", (event) => {
      const option = event.target.closest(".engine-option");
      if (option) chooseEngine(option.dataset.id);
    });

    document.addEventListener("click", (event) => {
      if (!menu.hidden && !event.target.closest("#search-wrap")) closeMenu();
    });
  }

  function focusInput() {
    if (!input) return;
    input.focus();
    input.select();
  }

  Nav.search = {
    init,
    render,
    focus: focusInput,
    closeMenu,
    getEngines,
    currentEngine,
  };
})();
