(function () {
    'use strict';

    var ZONES = ['waiting', 'hang', 'top', 'elite', 'npc', 'lame'];
    var items = new Map();   // id -> { id, name, url, marked }
    var zones = {};          // zone -> [id]
    var seq = 1;
    var dragId = null;

    ZONES.forEach(function (z) { zones[z] = []; });

    var fileInput = document.getElementById('fileInput');
    var pickButton = document.getElementById('pickButton');
    var waitingArea = document.querySelector('.waiting');
    var zoneEls = Array.prototype.slice.call(document.querySelectorAll('[data-zone]'));

    /* ---------- 数据操作 ---------- */

    function addFiles(fileList) {
        var added = false;
        Array.prototype.forEach.call(fileList, function (file) {
            if (!file.type || file.type.indexOf('image/') !== 0) return;
            var id = 'img-' + (seq++);
            items.set(id, {
                id: id,
                name: file.name,
                url: URL.createObjectURL(file),
                marked: false
            });
            zones.waiting.push(id);
            added = true;
        });
        if (added) render();
    }

    function zoneOf(id) {
        for (var i = 0; i < ZONES.length; i++) {
            if (zones[ZONES[i]].indexOf(id) !== -1) return ZONES[i];
        }
        return null;
    }

    function moveTo(id, zone) {
        var from = zoneOf(id);
        if (!from) return;
        zones[from] = zones[from].filter(function (x) { return x !== id; });
        zones[zone].push(id);
        render();
    }

    function removeItem(id) {
        var item = items.get(id);
        if (!item) return;
        URL.revokeObjectURL(item.url);
        items.delete(id);
        ZONES.forEach(function (z) {
            zones[z] = zones[z].filter(function (x) { return x !== id; });
        });
        if (dragId === id) dragId = null;
        render();
    }

    function toggleMark(id) {
        var item = items.get(id);
        if (!item) return;
        item.marked = !item.marked;
        render();
    }

    /* ---------- 渲染 ---------- */

    function createCard(item) {
        var card = document.createElement('div');
        card.className = 'rank-item' + (item.marked ? ' marked' : '');
        card.draggable = true;
        card.dataset.id = item.id;
        card.title = item.name;

        var img = document.createElement('img');
        img.src = item.url;
        img.alt = item.name;
        img.draggable = false;
        card.appendChild(img);

        return card;
    }

    function render() {
        zoneEls.forEach(function (el) {
            var zone = el.dataset.zone;
            var frag = document.createDocumentFragment();
            zones[zone].forEach(function (id) {
                var item = items.get(id);
                if (item) frag.appendChild(createCard(item));
            });
            el.textContent = '';
            el.appendChild(frag);
        });
    }

    /* ---------- 事件 ---------- */

    // 选择图片
    pickButton.addEventListener('click', function () { fileInput.click(); });

    fileInput.addEventListener('change', function () {
        addFiles(fileInput.files);
        fileInput.value = '';
    });

    // 卡片拖拽开始
    document.addEventListener('dragstart', function (e) {
        var card = e.target.closest ? e.target.closest('.rank-item') : null;
        if (!card) return;
        dragId = card.dataset.id;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragId);
        card.classList.add('dragging');
    });

    document.addEventListener('dragend', function (e) {
        var card = e.target.closest ? e.target.closest('.rank-item') : null;
        if (card) card.classList.remove('dragging');
        dragId = null;
        Array.prototype.forEach.call(document.querySelectorAll('.drag-over'), function (el) {
            el.classList.remove('drag-over');
        });
    });

    function hasFiles(e) {
        var types = e.dataTransfer && e.dataTransfer.types;
        return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
    }

    // 拖入高亮
    document.addEventListener('dragover', function (e) {
        var zoneEl = e.target.closest ? e.target.closest('.drop-zone') : null;
        if (!zoneEl) {
            // 整个待分类区（含标题栏）都允许放入图片文件
            if (hasFiles(e) && e.target.closest && e.target.closest('.waiting')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                waitingArea.classList.add('drag-over');
            }
            return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = (dragId || hasFiles(e)) ? (hasFiles(e) ? 'copy' : 'move') : 'none';
        zoneEl.classList.add('drag-over');
        if (zoneEl === document.getElementById('waitingZone')) {
            waitingArea.classList.add('drag-over');
        }
    });

    document.addEventListener('dragleave', function (e) {
        var zoneEl = e.target.closest ? e.target.closest('.drop-zone') : null;
        if (!zoneEl) {
            if (!waitingArea.contains(e.relatedTarget)) waitingArea.classList.remove('drag-over');
            return;
        }
        if (zoneEl.contains(e.relatedTarget)) return;
        zoneEl.classList.remove('drag-over');
        if (zoneEl === document.getElementById('waitingZone')) {
            waitingArea.classList.remove('drag-over');
        }
    });

    // 放置
    document.addEventListener('drop', function (e) {
        var zoneEl = e.target.closest ? e.target.closest('.drop-zone') : null;

        if (!zoneEl) {
            if (hasFiles(e) && e.target.closest && e.target.closest('.waiting')) {
                e.preventDefault();
                waitingArea.classList.remove('drag-over');
                addFiles(e.dataTransfer.files);
            }
            return;
        }
        e.preventDefault();

        Array.prototype.forEach.call(document.querySelectorAll('.drag-over'), function (el) {
            el.classList.remove('drag-over');
        });
        waitingArea.classList.remove('drag-over');

        if (hasFiles(e)) {
            // 图片文件只允许放入待分类区，保持与 WPF 版一致
            if (zoneEl === document.getElementById('waitingZone')) {
                addFiles(e.dataTransfer.files);
            }
            return;
        }

        var id = dragId || e.dataTransfer.getData('text/plain');
        if (id && items.has(id)) moveTo(id, zoneEl.dataset.zone);
        dragId = null;
    });

    // 右键移除
    document.addEventListener('contextmenu', function (e) {
        var card = e.target.closest ? e.target.closest('.rank-item') : null;
        if (!card) return;
        e.preventDefault();
        removeItem(card.dataset.id);
    });

    // 中键标记
    document.addEventListener('mousedown', function (e) {
        if (e.button !== 1) return;
        var card = e.target.closest ? e.target.closest('.rank-item') : null;
        if (!card) return;
        e.preventDefault();
        toggleMark(card.dataset.id);
    });

    document.addEventListener('auxclick', function (e) {
        if (e.button !== 1) return;
        if (e.target.closest && e.target.closest('.rank-item')) e.preventDefault();
    });

    // 阻止浏览器把文件拖进页面时直接打开图片
    window.addEventListener('dragover', function (e) {
        if (hasFiles(e)) e.preventDefault();
    });

    window.addEventListener('drop', function (e) {
        if (hasFiles(e)) e.preventDefault();
    });

    // 点击空白处取消拖拽残留高亮
    window.addEventListener('mouseup', function () {
        if (dragId) return;
        Array.prototype.forEach.call(document.querySelectorAll('.drag-over'), function (el) {
            el.classList.remove('drag-over');
        });
    });

    render();
})();
