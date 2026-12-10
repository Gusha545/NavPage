/* ============================================================
   背景音乐
   ============================================================ */
(function () {
  "use strict";

  const Nav = window.Nav;

  let audio;
  let dock;
  let toggleBtn;
  let volumeDock;
  let currentSrc = "";
  let srcToken = 0;
  let warnedAutoplay = false;

  function updateUI() {
    if (!dock) return;
    const playing = !audio.paused && !!audio.src;
    dock.classList.toggle("is-playing", playing);
    toggleBtn.setAttribute("aria-label", playing ? "暂停背景音乐" : "播放背景音乐");
    toggleBtn.title = playing ? "暂停" : "播放";
  }

  function syncEnabledCheckbox() {
    const checkbox = document.getElementById("music-enabled");
    if (checkbox) checkbox.checked = !!Nav.config.music.enabled;
  }

  async function apply() {
    const music = Nav.config.music;
    const token = (srcToken += 1);
    const url = music.src ? await Nav.assets.resolve(music.src) : "";
    if (token !== srcToken) return;

    dock.hidden = !url;
    volumeDock.value = String(music.volume);
    audio.volume = music.volume;
    audio.loop = !!music.loop;

    if (url !== currentSrc) {
      currentSrc = url;
      if (url) {
        audio.src = url;
      } else {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    }

    if (!url) {
      audio.pause();
      updateUI();
      return;
    }

    if (music.enabled) {
      try {
        await audio.play();
      } catch (err) {
        if (!warnedAutoplay) {
          warnedAutoplay = true;
          Nav.toast("浏览器阻止了自动播放，点击右下角按钮开始播放");
        }
      }
    } else {
      audio.pause();
    }
    updateUI();
  }

  function setVolume(value) {
    const volume = Math.min(1, Math.max(0, Number(value) || 0));
    audio.volume = volume;
    Nav.config.music.volume = volume;
    Nav.save();

    const slider = document.getElementById("music-volume");
    const output = document.getElementById("music-volume-val");
    if (slider) slider.value = String(volume);
    if (output) output.textContent = Nav.util.formatPercent(volume);
  }

  function toggle() {
    if (!audio.src) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => {
          if (!Nav.config.music.enabled) {
            Nav.config.music.enabled = true;
            Nav.save();
            syncEnabledCheckbox();
          }
          updateUI();
        })
        .catch(() => Nav.toast("播放失败，请检查音频地址"));
    } else {
      audio.pause();
      Nav.config.music.enabled = false;
      Nav.save();
      syncEnabledCheckbox();
      updateUI();
    }
  }

  function init() {
    audio = document.getElementById("audio");
    dock = document.getElementById("music-dock");
    toggleBtn = document.getElementById("music-toggle");
    volumeDock = document.getElementById("music-volume-dock");

    toggleBtn.addEventListener("click", toggle);
    volumeDock.addEventListener("input", (event) => setVolume(event.target.value));

    audio.addEventListener("play", updateUI);
    audio.addEventListener("pause", updateUI);
    audio.addEventListener("error", () => {
      if (audio.src) Nav.toast("音频加载失败，请检查地址或文件");
      updateUI();
    });
  }

  Nav.music = {
    init,
    apply,
    setVolume,
    toggle,
  };
})();
