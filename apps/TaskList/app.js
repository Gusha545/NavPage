(function () {
    'use strict';

    var CONFIG = Object.assign(
        { remindDays: 5, storageKey: 'tasklist.tasks' },
        window.TASK_LIST_CONFIG || {}
    );

    var els = {
        todayText: document.getElementById('todayText'),
        taskName: document.getElementById('taskName'),
        deadline: document.getElementById('deadline'),
        preview: document.getElementById('previewText'),
        addButton: document.getElementById('addButton'),
        formError: document.getElementById('formError'),
        activeCount: document.getElementById('activeCount'),
        completedCount: document.getElementById('completedCount'),
        activeBody: document.getElementById('activeBody'),
        completedBody: document.getElementById('completedBody'),
        panelActive: document.getElementById('panelActive'),
        panelCompleted: document.getElementById('panelCompleted'),
        exportButton: document.getElementById('exportButton'),
        editMask: document.getElementById('editMask'),
        editName: document.getElementById('editName'),
        editDeadline: document.getElementById('editDeadline'),
        editHint: document.getElementById('editHint'),
        editSave: document.getElementById('editSave'),
        editCancel: document.getElementById('editCancel'),
        remindMask: document.getElementById('remindMask'),
        remindLead: document.getElementById('remindLead'),
        remindList: document.getElementById('remindList'),
        remindOk: document.getElementById('remindOk')
    };

    var tasks = loadTasks();
    var editingId = null;

    /* ---------- 日期工具 ---------- */

    function pad2(n) {
        return (n < 10 ? '0' : '') + n;
    }

    function todayStr() {
        var d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function todayMidnight() {
        var d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    function parseDateStr(str) {
        var parts = String(str || '').split('-');
        if (parts.length !== 3) return null;
        var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return isNaN(d.getTime()) ? null : d;
    }

    function diffDays(dateStr) {
        var target = parseDateStr(dateStr);
        if (!target) return NaN;
        return Math.round((target - todayMidnight()) / 86400000);
    }

    function formatToday() {
        var d = new Date();
        var week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()];
        return d.getFullYear() + '年' + pad2(d.getMonth() + 1) + '月' + pad2(d.getDate()) + '日 ' + week;
    }

    function formatDateTime(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
            ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function uid() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return 't' + Date.now() + Math.random().toString(16).slice(2);
    }

    /* ---------- 数据存取 ---------- */

    function loadTasks() {
        try {
            var raw = localStorage.getItem(CONFIG.storageKey);
            if (!raw) return [];
            var list = JSON.parse(raw);
            if (!Array.isArray(list)) return [];
            return list
                .filter(function (t) {
                    return t && typeof t.name === 'string' && typeof t.deadline === 'string';
                })
                .map(function (t) {
                    return {
                        id: t.id || uid(),
                        name: t.name,
                        deadline: t.deadline,
                        completedAt: t.completedAt || null
                    };
                });
        } catch (e) {
            return [];
        }
    }

    function saveTasks() {
        try {
            localStorage.setItem(CONFIG.storageKey, JSON.stringify(tasks));
        } catch (e) {
            alert('保存任务失败：' + e.message);
        }
    }

    function activeTasks() {
        return tasks
            .filter(function (t) { return !t.completedAt; })
            .sort(function (a, b) { return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0; });
    }

    function completedTasks() {
        return tasks
            .filter(function (t) { return !!t.completedAt; })
            .sort(function (a, b) { return new Date(b.completedAt) - new Date(a.completedAt); });
    }

    function findTask(id) {
        for (var i = 0; i < tasks.length; i++) {
            if (tasks[i].id === id) return tasks[i];
        }
        return null;
    }

    /* ---------- 倒计时 ---------- */

    function countdownInfo(deadline) {
        var days = diffDays(deadline);
        if (isNaN(days)) return { text: '', cls: '' };
        if (days < 0) return { text: '已逾期 ' + (-days) + ' 天', cls: 'is-overdue' };
        if (days === 0) return { text: '今天到期', cls: 'is-urgent' };
        return {
            text: '剩余 ' + days + ' 天',
            cls: days <= CONFIG.remindDays ? 'is-urgent' : 'is-normal'
        };
    }

    /* ---------- 渲染 ---------- */

    function emptyRow(colSpan, text) {
        var tr = document.createElement('tr');
        tr.className = 'empty-row';
        var td = document.createElement('td');
        td.colSpan = colSpan;
        td.textContent = text;
        tr.appendChild(td);
        return tr;
    }

    function renderActive() {
        var list = activeTasks();
        els.activeBody.textContent = '';
        if (!list.length) {
            els.activeBody.appendChild(emptyRow(4, '暂无待办任务，添加一个吧'));
            return;
        }

        list.forEach(function (task) {
            var info = countdownInfo(task.deadline);
            var tr = document.createElement('tr');

            var nameTd = document.createElement('td');
            var nameDiv = document.createElement('div');
            nameDiv.className = 'task-name';
            nameDiv.textContent = task.name;
            nameDiv.title = task.name;
            nameTd.appendChild(nameDiv);

            var deadlineTd = document.createElement('td');
            deadlineTd.textContent = task.deadline;

            var countdownTd = document.createElement('td');
            var countdown = document.createElement('span');
            countdown.className = 'countdown ' + info.cls;
            countdown.textContent = info.text;
            countdownTd.appendChild(countdown);

            var actionTd = document.createElement('td');
            var actions = document.createElement('div');
            actions.className = 'row-actions';
            actions.appendChild(actionButton('complete', '完成', 'btn-success', task.id));
            actions.appendChild(actionButton('edit', '编辑', 'btn-ghost', task.id));
            actions.appendChild(actionButton('delete', '删除', 'btn-danger', task.id));
            actionTd.appendChild(actions);

            tr.appendChild(nameTd);
            tr.appendChild(deadlineTd);
            tr.appendChild(countdownTd);
            tr.appendChild(actionTd);
            els.activeBody.appendChild(tr);
        });
    }

    function actionButton(action, label, cls, id) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = cls;
        btn.dataset.action = action;
        btn.dataset.id = id;
        btn.textContent = label;
        return btn;
    }

    function renderCompleted() {
        var list = completedTasks();
        els.completedBody.textContent = '';
        if (!list.length) {
            els.completedBody.appendChild(emptyRow(3, '暂无已完成任务'));
            return;
        }

        list.forEach(function (task) {
            var tr = document.createElement('tr');

            var nameTd = document.createElement('td');
            var nameDiv = document.createElement('div');
            nameDiv.className = 'task-name';
            nameDiv.textContent = task.name;
            nameDiv.title = task.name;
            nameTd.appendChild(nameDiv);

            var deadlineTd = document.createElement('td');
            deadlineTd.textContent = task.deadline;

            var completedTd = document.createElement('td');
            completedTd.className = 'completed-at';
            completedTd.textContent = formatDateTime(task.completedAt);

            tr.appendChild(nameTd);
            tr.appendChild(deadlineTd);
            tr.appendChild(completedTd);
            els.completedBody.appendChild(tr);
        });
    }

    function render() {
        els.todayText.textContent = formatToday();
        els.activeCount.textContent = String(activeTasks().length);
        els.completedCount.textContent = String(completedTasks().length);
        renderActive();
        renderCompleted();
    }

    /* ---------- 表单提示 ---------- */

    function setPreview(text, cls) {
        els.preview.textContent = text;
        els.preview.className = 'preview' + (cls ? ' ' + cls : '');
    }

    function updatePreview() {
        var value = els.deadline.value;
        if (!value) {
            setPreview('请选择日期', '');
            return;
        }
        var days = diffDays(value);
        if (days < 0) {
            setPreview('日期已过', 'is-danger');
        } else if (days === 0) {
            setPreview('今天到期', 'is-warning');
        } else {
            setPreview('剩余 ' + days + ' 天', days <= CONFIG.remindDays ? 'is-warning' : 'is-success');
        }
    }

    function showFormError(message) {
        els.formError.textContent = message;
        els.formError.hidden = false;
    }

    function clearFormError() {
        els.formError.textContent = '';
        els.formError.hidden = true;
    }

    function showEditHint() {
        var value = els.editDeadline.value;
        var hint = els.editHint;
        if (!value) {
            hint.textContent = '请选择截止日期';
            hint.className = 'edit-hint';
            return;
        }
        var days = diffDays(value);
        if (days < 0) {
            hint.textContent = '截止日期已过，无法保存';
            hint.className = 'edit-hint is-danger';
        } else if (days === 0) {
            hint.textContent = '今天到期';
            hint.className = 'edit-hint is-warning';
        } else {
            hint.textContent = '距今还有 ' + days + ' 天';
            hint.className = 'edit-hint' + (days <= CONFIG.remindDays ? ' is-warning' : ' is-success');
        }
    }

    /* ---------- 添加任务 ---------- */

    function addTask() {
        var name = els.taskName.value.trim();

        if (!name) {
            showFormError('请输入任务名称。');
            els.taskName.focus();
            return;
        }

        if (!els.deadline.value) {
            showFormError('请选择截止日期。');
            els.deadline.focus();
            return;
        }

        if (diffDays(els.deadline.value) < 0) {
            showFormError('截止日期不能早于今天。');
            els.deadline.focus();
            return;
        }

        tasks.push({
            id: uid(),
            name: name,
            deadline: els.deadline.value,
            completedAt: null
        });
        saveTasks();
        render();

        clearFormError();
        els.taskName.value = '';
        els.deadline.value = todayStr();
        updatePreview();
        els.taskName.focus();
    }

    /* ---------- 任务操作 ---------- */

    function completeTask(task) {
        task.completedAt = new Date().toISOString();
        saveTasks();
        render();
    }

    function deleteTask(task) {
        if (!confirm('确定要删除任务「' + task.name + '」吗？')) return;
        tasks = tasks.filter(function (t) { return t.id !== task.id; });
        saveTasks();
        render();
    }

    function openEdit(task) {
        editingId = task.id;
        els.editName.value = task.name;
        els.editDeadline.value = task.deadline;
        showEditHint();
        els.editMask.hidden = false;
        els.editName.focus();
        els.editName.select();
    }

    function closeEdit() {
        editingId = null;
        els.editMask.hidden = true;
    }

    function saveEdit() {
        var task = findTask(editingId);
        if (!task) return;

        var name = els.editName.value.trim();
        if (!name) {
            alert('请输入任务名称。');
            els.editName.focus();
            return;
        }
        if (!els.editDeadline.value) {
            alert('请选择截止日期。');
            els.editDeadline.focus();
            return;
        }
        if (diffDays(els.editDeadline.value) < 0) {
            alert('截止日期不能早于今天。');
            els.editDeadline.focus();
            return;
        }

        task.name = name;
        task.deadline = els.editDeadline.value;
        saveTasks();
        closeEdit();
        render();
    }

    /* ---------- 到期提醒 ---------- */

    function showReminder() {
        var urgent = activeTasks().filter(function (task) {
            return diffDays(task.deadline) <= CONFIG.remindDays;
        });
        if (!urgent.length) return;

        els.remindLead.textContent = '以下 ' + urgent.length + ' 个任务将在 ' +
            CONFIG.remindDays + ' 天内到期或已逾期，请及时处理：';

        els.remindList.textContent = '';
        urgent.forEach(function (task) {
            var info = countdownInfo(task.deadline);
            var li = document.createElement('li');
            li.textContent = '• ' + task.name + '（' + info.text + '，截止 ' + task.deadline + '）';
            els.remindList.appendChild(li);
        });

        els.remindMask.hidden = false;
    }

    /* ---------- 导出 CSV ---------- */

    function csvEscape(value) {
        if (!/[",\n\r]/.test(value)) return value;
        return '"' + value.replace(/"/g, '""') + '"';
    }

    function exportCompleted() {
        var list = completedTasks();
        if (!list.length) {
            alert('暂无已完成任务可以导出。');
            return;
        }

        var lines = ['任务名称,截止日期,完成时间'];
        list.forEach(function (task) {
            lines.push([
                csvEscape(task.name),
                csvEscape(task.deadline),
                csvEscape(formatDateTime(task.completedAt))
            ].join(','));
        });

        var stamp = todayStr().replace(/-/g, '');
        var blob = new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], {
            type: 'text/csv;charset=utf-8'
        });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = '已完成任务_' + stamp + '.csv';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    /* ---------- 标签页 ---------- */

    function switchTab(name) {
        Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
            var active = tab.dataset.tab === name;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        els.panelActive.hidden = name !== 'active';
        els.panelCompleted.hidden = name !== 'completed';
    }

    /* ---------- 事件绑定 ---------- */

    els.addButton.addEventListener('click', addTask);

    els.taskName.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') addTask();
    });

    els.taskName.addEventListener('input', clearFormError);

    els.deadline.addEventListener('change', function () {
        clearFormError();
        updatePreview();
    });

    els.activeBody.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button[data-action]') : null;
        if (!btn) return;
        var task = findTask(btn.dataset.id);
        if (!task) return;

        if (btn.dataset.action === 'complete') completeTask(task);
        else if (btn.dataset.action === 'edit') openEdit(task);
        else if (btn.dataset.action === 'delete') deleteTask(task);
    });

    els.editSave.addEventListener('click', saveEdit);
    els.editCancel.addEventListener('click', closeEdit);
    els.editDeadline.addEventListener('change', showEditHint);
    els.editName.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') saveEdit();
    });

    els.remindOk.addEventListener('click', function () {
        els.remindMask.hidden = true;
    });

    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (!els.editMask.hidden) closeEdit();
        if (!els.remindMask.hidden) els.remindMask.hidden = true;
    });

    document.querySelectorAll('.tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
            switchTab(tab.dataset.tab);
        });
    });

    els.exportButton.addEventListener('click', exportCompleted);

    /* ---------- 初始化 ---------- */

    els.deadline.value = todayStr();
    updatePreview();
    render();
    showReminder();

    // 每分钟刷新倒计时（跨天时自动更新）
    setInterval(function () {
        render();
        updatePreview();
    }, 60000);
})();
