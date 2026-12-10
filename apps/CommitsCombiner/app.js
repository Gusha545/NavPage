'use strict';

/* ------------------------------------------------------------------ */
/* 常量与状态                                                          */
/* ------------------------------------------------------------------ */

const STORE_KEY = 'commitsCombiner.store.v1';
const ACCOUNTS_KEY = 'commitsCombiner.accounts.v1';

const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAY_FULL = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const GITHUB_CONTRIBUTIONS_API = 'https://github-contributions-api.jogruber.de/v4/';
const LEETCODE_GRAPHQL_URL = 'https://leetcode.cn/graphql/noj-go/';
const ALFA_LEETCODE_API = 'https://alfa-leetcode-api.onrender.com/';

const LEETCODE_CALENDAR_QUERY = `
query userProfileCalendar($userSlug: String!, $year: Int) {
  userCalendar(userSlug: $userSlug, year: $year) {
    streak
    totalActiveDays
    submissionCalendar
    activeYears
    recentStreak
  }
}`;

class PlatformError extends Error {
    constructor(platform, message) {
        super(message);
        this.name = 'PlatformError';
        this.platform = platform;
    }
}

const el = {};

const state = {
    store: null,
    accounts: { github: '', leetcode: '' },
    year: new Date().getFullYear(),
    filter: 'both',
    updating: false,
    loadWarning: null
};

/* ------------------------------------------------------------------ */
/* 本地持久化                                                          */
/* ------------------------------------------------------------------ */

function readLocal(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeLocal(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (error) {
        console.warn('无法写入本地存储', error);
    }
}

function createEmptyStore() {
    return {
        version: 1,
        days: {},
        leetCodeActiveYears: [],
        lastUpdatedUtc: null,
        lastUpdatedYear: null
    };
}

function normalizeStore(raw) {
    if (!raw || typeof raw !== 'object') {
        throw new Error('数据内容为空或格式无效。');
    }

    const days = {};
    const source = raw.days && typeof raw.days === 'object' ? raw.days : {};

    for (const [key, record] of Object.entries(source)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
            throw new Error(`存在无效日期键：${key}`);
        }

        const leetCode = Number(record?.leetCode ?? record?.LeetCode ?? 0);
        const gitHub = Number(record?.gitHub ?? record?.GitHub ?? 0);

        if (!Number.isFinite(leetCode) || !Number.isFinite(gitHub) || leetCode < 0 || gitHub < 0) {
            throw new Error(`存在无效提交次数：${key}`);
        }

        const lc = Math.round(leetCode);
        const gh = Math.round(gitHub);
        if (lc === 0 && gh === 0) {
            continue;
        }

        days[key] = { leetCode: lc, gitHub: gh };
    }

    const activeYears = Array.isArray(raw.leetCodeActiveYears)
        ? [...new Set(raw.leetCodeActiveYears.map(Number).filter((y) => Number.isInteger(y) && y > 0))]
            .sort((a, b) => b - a)
        : [];

    return {
        version: 1,
        days,
        leetCodeActiveYears: activeYears,
        lastUpdatedUtc: typeof raw.lastUpdatedUtc === 'string' ? raw.lastUpdatedUtc : null,
        lastUpdatedYear: Number.isInteger(raw.lastUpdatedYear) ? raw.lastUpdatedYear : null
    };
}

function loadStore() {
    const raw = readLocal(STORE_KEY);
    if (!raw) {
        return createEmptyStore();
    }

    try {
        return normalizeStore(JSON.parse(raw));
    } catch (error) {
        // 与 WPF 版一致：损坏的数据先隔离备份，再使用空数据集。
        writeLocal(`${STORE_KEY}.corrupt.${Date.now()}`, raw);
        state.loadWarning = `本地数据已损坏，原内容已备份并创建了空数据集：${error.message}`;
        return createEmptyStore();
    }
}

function saveStore() {
    writeLocal(STORE_KEY, JSON.stringify(state.store, null, 2));
}

function loadAccounts() {
    const raw = readLocal(ACCOUNTS_KEY);
    if (!raw) {
        return { github: '', leetcode: '' };
    }

    try {
        const parsed = JSON.parse(raw);
        return {
            github: typeof parsed?.github === 'string' ? parsed.github : '',
            leetcode: typeof parsed?.leetcode === 'string' ? parsed.leetcode : ''
        };
    } catch {
        return { github: '', leetcode: '' };
    }
}

function saveAccounts() {
    writeLocal(ACCOUNTS_KEY, JSON.stringify(state.accounts));
}

/* ------------------------------------------------------------------ */
/* 通用工具                                                            */
/* ------------------------------------------------------------------ */

function $(id) {
    return document.getElementById(id);
}

function pad2(value) {
    return String(value).padStart(2, '0');
}

function formatKey(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateKey(key) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!match) {
        return null;
    }
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatCount(value) {
    return new Intl.NumberFormat('zh-CN').format(value);
}

function formatLocalDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ` +
        `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function filterLabel(filter) {
    if (filter === 'leetcode') {
        return '只显示力扣';
    }
    if (filter === 'github') {
        return '只显示 GitHub';
    }
    return '都显示';
}

function includesLeetCode(filter) {
    return filter !== 'github';
}

function includesGitHub(filter) {
    return filter !== 'leetcode';
}

function visibleCount(filter, record) {
    if (!record) {
        return 0;
    }
    return (includesLeetCode(filter) ? record.leetCode : 0) +
        (includesGitHub(filter) ? record.gitHub : 0);
}

/* ------------------------------------------------------------------ */
/* 主页地址解析                                                        */
/* ------------------------------------------------------------------ */

function parseGitHubHomepage(value) {
    let text = String(value || '').trim();
    if (!text) {
        return '';
    }
    text = text.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    text = text.replace(/^github\.com\//i, '');
    text = text.replace(/^@/, '');
    return text.split(/[/?#]/)[0].trim();
}

function parseLeetCodeHomepage(value) {
    let text = String(value || '').trim();
    if (!text) {
        return '';
    }
    text = text.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    text = text.replace(/^(leetcode\.cn|leetcode\.com)(\/u)?\//i, '');
    text = text.replace(/^u\//i, '');
    text = text.replace(/^@/, '');
    return text.split(/[/?#]/)[0].trim();
}

function currentAccounts() {
    return {
        github: parseGitHubHomepage(el.githubInput.value),
        leetcode: parseLeetCodeHomepage(el.leetcodeInput.value)
    };
}

/* ------------------------------------------------------------------ */
/* 年度布局（对应 WPF 的 CalendarLayoutBuilder）                        */
/* ------------------------------------------------------------------ */

function buildLayout(year, store, filter) {
    const yearDays = [];

    for (const [key, record] of Object.entries(store.days)) {
        const date = parseDateKey(key);
        if (!date || date.getFullYear() !== year) {
            continue;
        }
        yearDays.push({
            key,
            date,
            record,
            visible: visibleCount(filter, record)
        });
    }

    const activeTotals = yearDays
        .map((day) => day.visible)
        .filter((value) => value > 0)
        .sort((a, b) => a - b);

    const thresholds = [];
    for (let index = 0; index < 4; index += 1) {
        const percentile = (index + 1) * 0.25;
        let thresholdIndex = Math.floor(percentile * activeTotals.length) - 1;
        thresholdIndex = Math.max(0, Math.min(thresholdIndex, Math.max(0, activeTotals.length - 1)));
        thresholds.push(activeTotals.length === 0 ? 0 : activeTotals[thresholdIndex]);
    }

    const levelOf = (visible) => {
        if (visible <= 0 || activeTotals.length === 0) {
            return 0;
        }
        for (let index = 0; index < thresholds.length; index += 1) {
            if (visible <= thresholds[index]) {
                return index + 1;
            }
        }
        return 4;
    };

    const byKey = new Map(yearDays.map((day) => [day.key, day]));

    const months = [];
    for (let month = 1; month <= 12; month += 1) {
        const daysInMonth = new Date(year, month, 0).getDate();
        const leading = new Date(year, month - 1, 1).getDay();
        const slots = leading + daysInMonth;
        const weekCount = Math.ceil(slots / 7);
        const weeks = [];

        for (let week = 0; week < weekCount; week += 1) {
            const cells = [];
            for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
                const slot = week * 7 + dayOfWeek;
                const dayNumber = slot - leading + 1;

                if (dayNumber < 1 || dayNumber > daysInMonth) {
                    cells.push({ isPlaceholder: true });
                    continue;
                }

                const date = new Date(year, month - 1, dayNumber);
                const key = formatKey(date);
                const day = byKey.get(key);
                const record = day ? day.record : null;
                const visible = day ? day.visible : 0;

                cells.push({
                    isPlaceholder: false,
                    key,
                    date,
                    leetCode: record ? record.leetCode : 0,
                    gitHub: record ? record.gitHub : 0,
                    visible,
                    level: levelOf(visible)
                });
            }
            weeks.push({ days: cells });
        }

        months.push({ month, label: `${month}月`, weeks });
    }

    let totalVisible = 0;
    let totalLeetCode = 0;
    let totalGitHub = 0;
    let activeDays = 0;
    let maxVisibleDayTotal = 0;
    let bestDay = null;

    for (const day of yearDays) {
        totalVisible += day.visible;
        totalLeetCode += day.record.leetCode;
        totalGitHub += day.record.gitHub;
        if (day.visible > 0) {
            activeDays += 1;
        }
        if (day.visible > maxVisibleDayTotal) {
            maxVisibleDayTotal = day.visible;
        }
        if (day.visible > 0 && (!bestDay || day.visible > bestDay.count)) {
            bestDay = { date: day.date, count: day.visible };
        }
    }

    return {
        year,
        filter,
        totalVisible,
        totalLeetCode,
        totalGitHub,
        activeDays,
        maxVisibleDayTotal,
        bestDay,
        months
    };
}

/* ------------------------------------------------------------------ */
/* 渲染：概览与日历                                                    */
/* ------------------------------------------------------------------ */

function renderAll() {
    const year = state.year;
    const filter = state.filter;
    const layout = buildLayout(year, state.store, filter);

    el.yearSelect.value = String(year);
    el.yearChip.textContent = `${year} 年`;
    el.analysisChip.textContent = `${year} 年 · ${filterLabel(filter)}`;

    el.totalValue.textContent = formatCount(layout.totalVisible);
    el.leetcodeValue.textContent = formatCount(layout.totalLeetCode);
    el.githubValue.textContent = formatCount(layout.totalGitHub);
    el.activeDaysValue.textContent = formatCount(layout.activeDays);

    el.totalHint.textContent = `${filterLabel(filter)} · ${year} 年`;
    el.activeDaysHint.textContent = filter === 'both'
        ? '有任一平台提交'
        : `${filterLabel(filter)}有提交`;

    const hasAnyRecord = layout.totalLeetCode + layout.totalGitHub > 0;
    if (layout.totalVisible === 0) {
        el.emptyBanner.hidden = false;
        el.emptyBannerText.textContent = hasAnyRecord
            ? '当前显示模式下没有记录，切换到「都显示」即可看到该年的全部数据。'
            : '该年份还没有记录。输入主页后点击右上角「更新」获取提交记录。';
    } else {
        el.emptyBanner.hidden = true;
    }

    const bestDaySuffix = layout.bestDay
        ? `（${layout.bestDay.date.getMonth() + 1}月${layout.bestDay.date.getDate()}日）`
        : '';

    el.calendarFootNote.textContent = layout.maxVisibleDayTotal > 0
        ? `全年最高单日 ${formatCount(layout.maxVisibleDayTotal)} 次${bestDaySuffix} · 色块按全年相对比例`
        : hasAnyRecord
            ? '当前显示模式下暂无提交数据'
            : '该年暂无提交数据';

    el.calendarRangeText.textContent = `${year}.01.01 – ${year}.12.31`;

    if (state.store.lastUpdatedUtc) {
        const local = formatLocalDateTime(state.store.lastUpdatedUtc);
        el.lastUpdated.textContent = local
            ? `最后更新：${local}${state.store.lastUpdatedYear ? ` · ${state.store.lastUpdatedYear} 年` : ''}`
            : '尚未更新';
    } else {
        el.lastUpdated.textContent = '尚未更新';
    }

    renderAccountHints();
    renderCalendar(layout);
    renderCharts(layout, hasAnyRecord);
}

function renderAccountHints() {
    const accounts = currentAccounts();

    el.leetcodeHint.textContent = accounts.leetcode
        ? `LeetCode · @${accounts.leetcode}`
        : '未设置主页';

    el.githubHint.textContent = accounts.github
        ? `GitHub · @${accounts.github}`
        : '未设置主页';
}

function renderCalendar(layout) {
    const parts = [];

    for (const month of layout.months) {
        parts.push('<div class="month">');
        parts.push(`<div class="month-label">${month.label}</div>`);
        parts.push('<div class="month-weeks">');

        for (const week of month.weeks) {
            parts.push('<div class="week">');
            for (const day of week.days) {
                if (day.isPlaceholder) {
                    parts.push('<div class="day-cell is-empty"></div>');
                    continue;
                }

                const label = `${day.date.getFullYear()}年${day.date.getMonth() + 1}月${day.date.getDate()}日，` +
                    `力扣 ${day.leetCode} 次，GitHub ${day.gitHub} 次`;
                parts.push(
                    `<div class="day-cell level-${day.level}" data-date="${day.key}" ` +
                    `role="img" aria-label="${label}"></div>`
                );
            }
            parts.push('</div>');
        }

        parts.push('</div></div>');
    }

    el.monthsPanel.innerHTML = parts.join('');
}

function dayTooltipHTML(key) {
    const date = parseDateKey(key);
    const record = state.store.days[key] || { leetCode: 0, gitHub: 0 };
    const total = record.leetCode + record.gitHub;

    return [
        `<div class="tt-title">${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_FULL[date.getDay()]}</div>`,
        '<div class="tt-divider"></div>',
        `<div class="tt-row"><span class="tt-label"><i class="dot" style="background:#F59E0B"></i>力扣</span><span class="tt-value">${formatCount(record.leetCode)} 次</span></div>`,
        `<div class="tt-row"><span class="tt-label"><i class="dot" style="background:#24292F"></i>GitHub</span><span class="tt-value">${formatCount(record.gitHub)} 次</span></div>`,
        `<div class="tt-row tt-total"><span class="tt-label">合计</span><span class="tt-value">${formatCount(total)} 次</span></div>`
    ].join('');
}

/* ------------------------------------------------------------------ */
/* 渲染：数据分析图表                                                  */
/* ------------------------------------------------------------------ */

function createSvg(width, height) {
    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img">`;
}

function topRoundedPath(x, y, width, height, radius) {
    if (height <= 0 || width <= 0) {
        return '';
    }
    const r = Math.min(radius, width / 2, height);
    return `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} ` +
        `L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} ` +
        `L${x + width},${y + height} Z`;
}

function niceCeil(value) {
    if (value <= 4) {
        return 4;
    }
    const power = Math.pow(10, Math.floor(Math.log10(value)));
    const normalized = value / power;
    const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
    return step * power;
}

function aggregateMonthly(layout, includeLC, includeGH) {
    return layout.months.map((month) => {
        let leetCode = 0;
        let gitHub = 0;

        for (const week of month.weeks) {
            for (const cell of week.days) {
                if (cell.isPlaceholder) {
                    continue;
                }
                if (includeLC) {
                    leetCode += cell.leetCode;
                }
                if (includeGH) {
                    gitHub += cell.gitHub;
                }
            }
        }

        return { month: month.month, leetCode, gitHub, total: leetCode + gitHub };
    });
}

function aggregateWeekdays(layout) {
    const counts = [0, 0, 0, 0, 0, 0, 0];

    for (const month of layout.months) {
        for (const week of month.weeks) {
            for (const cell of week.days) {
                if (cell.isPlaceholder) {
                    continue;
                }
                counts[cell.date.getDay()] += cell.visible;
            }
        }
    }

    return counts;
}

function monthlyChartHTML(data, includeLC, includeGH) {
    const maxTotal = Math.max(...data.map((item) => item.total), 0);
    if (maxTotal === 0) {
        return '<div class="chart-empty">暂无数据</div>';
    }

    const width = 380;
    const height = 200;
    const left = 30;
    const right = 8;
    const top = 12;
    const bottom = 26;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;

    const scaleMax = niceCeil(maxTotal);
    const slot = plotWidth / 12;
    const barWidth = Math.min(20, slot * 0.56);
    const baseline = top + plotHeight;

    const svg = [createSvg(width, height)];

    for (let index = 0; index <= 4; index += 1) {
        const value = (scaleMax * index) / 4;
        const y = baseline - (index / 4) * plotHeight;
        svg.push(`<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="#EEF0F3" stroke-width="1" />`);
        svg.push(`<text x="${left - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#98A2B3">${formatCount(Math.round(value))}</text>`);
    }

    data.forEach((item, index) => {
        const x = left + slot * index + (slot - barWidth) / 2;
        const lcHeight = (item.leetCode / scaleMax) * plotHeight;
        const ghHeight = (item.gitHub / scaleMax) * plotHeight;

        if (includeLC && lcHeight > 0) {
            const lcY = baseline - lcHeight;
            if (includeGH && ghHeight > 0) {
                svg.push(`<rect class="bar" x="${x.toFixed(1)}" y="${lcY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(lcHeight - 1, 0.8).toFixed(1)}" fill="#F59E0B" />`);
            } else {
                svg.push(`<path class="bar" d="${topRoundedPath(x, lcY, barWidth, lcHeight, 2)}" fill="#F59E0B" />`);
            }
        }

        if (includeGH && ghHeight > 0) {
            const ghY = baseline - lcHeight - ghHeight;
            svg.push(`<path class="bar" d="${topRoundedPath(x, ghY, barWidth, ghHeight, 2)}" fill="#24292F" />`);
        }

        svg.push(`<text x="${(left + slot * index + slot / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="9" fill="#98A2B3">${item.month}月</text>`);
        svg.push(
            `<rect class="hit" x="${(left + slot * index).toFixed(1)}" y="${top}" width="${slot.toFixed(1)}" height="${plotHeight}" ` +
            `data-chart="month" data-month="${item.month}" data-lc="${item.leetCode}" data-gh="${item.gitHub}" />`
        );
    });

    svg.push('</svg>');

    const legend = [
        includeLC ? '<span><i style="background:#F59E0B"></i>力扣</span>' : '',
        includeGH ? '<span><i style="background:#24292F"></i>GitHub</span>' : ''
    ].join('');

    return `<div class="chart-legend">${legend}</div>` + svg.join('');
}

function platformChartHTML(totalLeetCode, totalGitHub, includeLC, includeGH) {
    const parts = [];
    if (includeLC && totalLeetCode > 0) {
        parts.push({ name: '力扣', value: totalLeetCode, color: '#F59E0B' });
    }
    if (includeGH && totalGitHub > 0) {
        parts.push({ name: 'GitHub', value: totalGitHub, color: '#24292F' });
    }

    const total = parts.reduce((sum, part) => sum + part.value, 0);
    if (total === 0) {
        return '<div class="chart-empty">暂无数据</div>';
    }

    const cx = 110;
    const cy = 96;
    const radius = 58;
    const strokeWidth = 18;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const segments = parts.map((part) => {
        const length = (part.value / total) * circumference;
        const dash = Math.max(length - 2.5, 0.8);
        const circle =
            `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${part.color}" stroke-width="${strokeWidth}" ` +
            `stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}" ` +
            `stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" ` +
            `style="cursor:pointer" data-chart="platform" data-name="${part.name}" data-value="${part.value}" data-total="${total}" />`;
        offset += length;
        return circle;
    });

    const legend = parts.map((part) => {
        const percent = ((part.value / total) * 100).toFixed(part.value / total === 1 ? 0 : 1);
        return `<div class="donut-row"><i class="dot" style="background:${part.color}"></i>` +
            `<span class="name">${part.name}</span>` +
            `<span class="value">${formatCount(part.value)}</span>` +
            `<span class="pct">${percent}%</span></div>`;
    }).join('');

    return [
        '<div class="donut-wrap">',
        createSvg(220, 196),
        segments.join(''),
        `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="26" font-weight="600" fill="#101828">${formatCount(total)}</text>`,
        `<text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="10" fill="#98A2B3">次提交</text>`,
        '</svg>',
        `<div class="donut-legend">${legend}</div>`,
        '</div>'
    ].join('');
}

function weekdayChartHTML(counts) {
    const maxValue = Math.max(...counts, 0);
    if (maxValue === 0) {
        return '<div class="chart-empty">暂无数据</div>';
    }

    const width = 380;
    const height = 200;
    const left = 28;
    const right = 8;
    const top = 12;
    const bottom = 26;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const scaleMax = niceCeil(maxValue);
    const slot = plotWidth / 7;
    const barWidth = Math.min(26, slot * 0.5);
    const baseline = top + plotHeight;

    const svg = [createSvg(width, height)];

    for (let index = 0; index <= 4; index += 1) {
        const value = (scaleMax * index) / 4;
        const y = baseline - (index / 4) * plotHeight;
        svg.push(`<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="#EEF0F3" stroke-width="1" />`);
        svg.push(`<text x="${left - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#98A2B3">${formatCount(Math.round(value))}</text>`);
    }

    counts.forEach((count, index) => {
        const x = left + slot * index + (slot - barWidth) / 2;
        const barHeight = (count / scaleMax) * plotHeight;

        if (barHeight > 0) {
            svg.push(`<path class="bar" d="${topRoundedPath(x, baseline - barHeight, barWidth, barHeight, 3)}" fill="#15803D" />`);
        }

        svg.push(`<text x="${(left + slot * index + slot / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#98A2B3">${WEEKDAY_SHORT[index]}</text>`);
        svg.push(
            `<rect class="hit" x="${(left + slot * index).toFixed(1)}" y="${top}" width="${slot.toFixed(1)}" height="${plotHeight}" ` +
            `data-chart="weekday" data-wd="${index}" data-count="${count}" />`
        );
    });

    svg.push('</svg>');
    return svg.join('');
}

function renderCharts(layout, hasAnyRecord) {
    const includeLC = includesLeetCode(state.filter);
    const includeGH = includesGitHub(state.filter);

    const monthly = aggregateMonthly(layout, includeLC, includeGH);
    const weekdays = aggregateWeekdays(layout);

    el.monthlyChart.innerHTML = monthlyChartHTML(monthly, includeLC, includeGH);
    el.platformChart.innerHTML = platformChartHTML(layout.totalLeetCode, layout.totalGitHub, includeLC, includeGH);
    el.weekdayChart.innerHTML = weekdayChartHTML(weekdays);

    if (!hasAnyRecord || layout.totalVisible === 0) {
        el.insights.innerHTML = '<span class="insight">当前范围暂无提交数据，暂时无法生成分析。</span>';
        return;
    }

    const busiestMonth = monthly.reduce((best, item) => (item.total > best.total ? item : best), monthly[0]);
    const busiestWeekday = weekdays.reduce((bestIndex, value, index, array) => (value > array[bestIndex] ? index : bestIndex), 0);
    const average = layout.activeDays > 0 ? (layout.totalVisible / layout.activeDays).toFixed(1) : '0';

    el.insights.innerHTML = [
        `<span class="insight"><i class="dot"></i>最活跃月份 <b>${busiestMonth.month} 月（${formatCount(busiestMonth.total)} 次）</b></span>`,
        `<span class="insight"><i class="dot"></i>最活跃星期 <b>星期${WEEKDAY_SHORT[busiestWeekday]}（${formatCount(weekdays[busiestWeekday])} 次）</b></span>`,
        `<span class="insight"><i class="dot"></i>活跃日均 <b>${average} 次</b></span>`
    ].join('');
}

/* ------------------------------------------------------------------ */
/* 浮层与状态                                                          */
/* ------------------------------------------------------------------ */

function showTooltip(html, x, y) {
    el.tooltip.innerHTML = html;
    el.tooltip.hidden = false;
    positionTooltip(x, y);
}

function positionTooltip(x, y) {
    const rect = el.tooltip.getBoundingClientRect();
    let left = x + 14;
    let top = y + 14;

    if (left + rect.width > window.innerWidth - 8) {
        left = x - rect.width - 14;
    }
    if (top + rect.height > window.innerHeight - 8) {
        top = y - rect.height - 14;
    }

    el.tooltip.style.left = `${Math.max(8, left)}px`;
    el.tooltip.style.top = `${Math.max(8, top)}px`;
}

function hideTooltip() {
    el.tooltip.hidden = true;
}

let toastTimer = 0;

function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        el.toast.hidden = true;
    }, 8000);
}

function setStatus(text, tone) {
    el.statusText.textContent = text;
    el.statusText.className = `status ${tone || 'muted'}`;
}

function setBusy(busy) {
    state.updating = busy;
    el.updateButton.disabled = busy;
    el.updateButton.textContent = busy ? '更新中…' : '更新';
    el.yearSelect.disabled = busy;
    el.githubInput.disabled = busy;
    el.leetcodeInput.disabled = busy;
    document.querySelectorAll('.segmented input').forEach((input) => {
        input.disabled = busy;
    });
    el.updateProgress.hidden = !busy;
}

/* ------------------------------------------------------------------ */
/* 数据获取（浏览器端）                                                */
/* ------------------------------------------------------------------ */

async function fetchWithTimeout(url, options, timeoutMs = 35000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function fetchGitHubYear(username, year) {
    const url = `${GITHUB_CONTRIBUTIONS_API}${encodeURIComponent(username)}?y=${year}`;
    let response;

    try {
        response = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
    } catch {
        throw new PlatformError('GitHub', '无法访问 GitHub 贡献接口，请检查网络后重试。');
    }

    let document = null;
    try {
        document = await response.json();
    } catch {
        document = null;
    }

    if (!response.ok) {
        const reason = document && typeof document.error === 'string'
            ? document.error
            : `HTTP ${response.status}`;
        throw new PlatformError('GitHub', `GitHub 请求失败：${reason}`);
    }

    const list = Array.isArray(document?.contributions) ? document.contributions : [];
    if (list.length === 0) {
        throw new PlatformError('GitHub', `没有获取到 ${year} 年的 GitHub 提交记录。`);
    }

    const counts = new Map();
    for (const item of list) {
        if (!item || typeof item.date !== 'string' || !item.date.startsWith(`${year}-`)) {
            continue;
        }
        const count = Number(item.count) || 0;
        if (count > 0) {
            counts.set(item.date, Math.max(counts.get(item.date) || 0, count));
        }
    }

    return { counts, activeYears: [] };
}

function parseSubmissionCalendar(raw, year) {
    let source = raw;

    if (typeof source === 'string') {
        if (!source.trim()) {
            return new Map();
        }
        try {
            source = JSON.parse(source);
        } catch {
            throw new PlatformError('力扣', '力扣提交日历格式无效。');
        }
    }

    if (!source || typeof source !== 'object') {
        throw new PlatformError('力扣', '力扣提交日历格式无效。');
    }

    const counts = new Map();
    for (const [timestamp, rawCount] of Object.entries(source)) {
        const seconds = Number(timestamp);
        const count = Number(rawCount);

        if (!Number.isFinite(seconds) || !Number.isFinite(count) || count <= 0) {
            continue;
        }

        const date = new Date(seconds * 1000);
        if (Number.isNaN(date.getTime())) {
            continue;
        }

        // 与 WPF 版一致：时间戳按 UTC 日期归档。
        const key = date.toISOString().slice(0, 10);
        if (Number(key.slice(0, 4)) !== year) {
            continue;
        }

        counts.set(key, Math.max(counts.get(key) || 0, Math.round(count)));
    }

    return counts;
}

function parseActiveYears(raw) {
    if (!Array.isArray(raw)) {
        return [];
    }
    return [...new Set(raw.map(Number).filter((year) => Number.isInteger(year) && year > 0))]
        .sort((a, b) => b - a);
}

function parseLeetCodeBody(body, year, ok, status) {
    let document;
    try {
        document = JSON.parse(body);
    } catch {
        throw new PlatformError('力扣', `力扣接口返回了无法解析的内容（HTTP ${status}）。`);
    }

    if (!ok) {
        const message = document?.errors?.[0]?.message;
        throw new PlatformError('力扣', `力扣接口请求失败：HTTP ${status}${message ? ` · ${message}` : ''}`);
    }

    if (Array.isArray(document?.errors) && document.errors.length > 0) {
        throw new PlatformError('力扣', `力扣返回错误：${document.errors[0]?.message || '未知错误'}`);
    }

    const calendar = document?.data?.userCalendar;
    if (!calendar) {
        throw new PlatformError('力扣', '力扣没有返回该年份的提交日历，账号可能不存在。');
    }

    return {
        counts: parseSubmissionCalendar(calendar.submissionCalendar, year),
        activeYears: parseActiveYears(calendar.activeYears)
    };
}

async function postLeetCodeGraphQL(url, username, year) {
    const payload = JSON.stringify({
        query: LEETCODE_CALENDAR_QUERY,
        variables: { userSlug: username, year },
        operationName: 'userProfileCalendar'
    });

    let response;
    let body;

    try {
        response = await fetchWithTimeout(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'x-operation-name': 'userProfileCalendar'
            },
            body: payload
        });
        body = await response.text();
    } catch {
        throw new PlatformError('力扣', '无法连接力扣数据接口。');
    }

    return parseLeetCodeBody(body, year, response.ok, response.status);
}

function configuredLeetCodeApi() {
    const value = window.COMMITS_COMBINER_CONFIG && window.COMMITS_COMBINER_CONFIG.leetcodeApiUrl;
    return typeof value === 'string' ? value.trim() : '';
}

function isLocalPage() {
    return ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
}

async function fetchLeetCodeAlfa(username, year) {
    const url = `${ALFA_LEETCODE_API}${encodeURIComponent(username)}/calendar`;
    let response;

    try {
        response = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
    } catch {
        throw new PlatformError('力扣', '力扣备用接口暂时不可用。');
    }

    const text = await response.text();
    let document;
    try {
        document = JSON.parse(text);
    } catch {
        throw new PlatformError('力扣', `力扣备用接口返回了无法解析的内容（HTTP ${response.status}）。`);
    }

    if (!response.ok) {
        throw new PlatformError('力扣', `力扣备用接口请求失败：HTTP ${response.status}`);
    }

    if (Array.isArray(document?.errors) && document.errors.length > 0) {
        throw new PlatformError('力扣', `力扣备用接口返回错误：${document.errors[0]?.message || '账号不存在'}`);
    }

    const calendar = document?.userCalendar || document;
    const submissionCalendar = calendar?.submissionCalendar;
    if (!submissionCalendar) {
        throw new PlatformError('力扣', '力扣备用接口没有返回提交日历。');
    }

    const counts = parseSubmissionCalendar(submissionCalendar, year);
    if (counts.size === 0) {
        throw new PlatformError('力扣', `未能获取 ${year} 年的力扣记录（备用接口仅提供近一年数据）。`);
    }

    return { counts, activeYears: parseActiveYears(calendar.activeYears) };
}

async function fetchLeetCodeYear(username, year) {
    const errors = [];
    const configuredApi = configuredLeetCodeApi();

    if (configuredApi) {
        // 纯静态托管时，使用自己在 config.js 中配置的跨域转发服务。
        try {
            return await postLeetCodeGraphQL(configuredApi, username, year);
        } catch (error) {
            errors.push(error instanceof PlatformError ? error.message : '自定义代理请求失败。');
        }
    } else if (isLocalPage()) {
        // 通过同目录 serve.py 启动时，直接走同源代理，避免浏览器跨域拦截。
        try {
            return await postLeetCodeGraphQL('/api/leetcode', username, year);
        } catch (error) {
            errors.push('本地代理接口失败：' + (error && error.message ? error.message : error));
        }
    }

    try {
        return await postLeetCodeGraphQL(LEETCODE_GRAPHQL_URL, username, year);
    } catch {
        errors.push('浏览器跨域限制阻止了直接访问 leetcode.cn 接口。');
    }

    try {
        return await fetchLeetCodeAlfa(username, year);
    } catch (error) {
        errors.push(error instanceof PlatformError ? error.message : '备用接口失败。');
    }

    throw new PlatformError(
        '力扣',
        `${errors.join(' ')} 静态页面无法直连 leetcode.cn：请在项目目录运行 python serve.py 后打开页面，` +
        '或在 config.js 中配置 leetcodeApiUrl；也可以导入 JSON 数据。'
    );
}

/* ------------------------------------------------------------------ */
/* 合并与更新                                                          */
/* ------------------------------------------------------------------ */

function mergeYear(current, year, leetCodeCounts, gitHubCounts, activeYears) {
    const next = {
        version: 1,
        days: {},
        leetCodeActiveYears: [...current.leetCodeActiveYears],
        lastUpdatedUtc: current.lastUpdatedUtc,
        lastUpdatedYear: current.lastUpdatedYear
    };

    for (const [key, record] of Object.entries(current.days)) {
        next.days[key] = { leetCode: record.leetCode, gitHub: record.gitHub };
    }

    const touched = new Set();

    const mergePlatform = (counts, isLeetCode) => {
        for (const [key, raw] of counts || []) {
            const date = parseDateKey(key);
            if (!date || date.getFullYear() !== year || raw <= 0) {
                continue;
            }

            touched.add(key);
            if (!next.days[key]) {
                next.days[key] = { leetCode: 0, gitHub: 0 };
            }

            if (isLeetCode) {
                next.days[key].leetCode = Math.max(next.days[key].leetCode, raw);
            } else {
                next.days[key].gitHub = Math.max(next.days[key].gitHub, raw);
            }
        }
    };

    mergePlatform(leetCodeCounts, true);
    mergePlatform(gitHubCounts, false);

    let newDays = 0;
    let updatedDays = 0;

    for (const key of touched) {
        const previous = current.days[key];
        const previousTotal = previous ? previous.leetCode + previous.gitHub : 0;
        const currentRecord = next.days[key];
        const currentTotal = currentRecord.leetCode + currentRecord.gitHub;

        if (!previous) {
            newDays += 1;
        } else if (currentTotal > previousTotal) {
            updatedDays += 1;
        }
    }

    next.leetCodeActiveYears = [...new Set([
        ...next.leetCodeActiveYears,
        ...(activeYears || [])
    ].filter((value) => value > 0))].sort((a, b) => b - a);

    next.lastUpdatedUtc = new Date().toISOString();
    next.lastUpdatedYear = year;

    return { store: next, newDays, updatedDays };
}

async function handleUpdate() {
    if (state.updating) {
        return;
    }

    const accounts = currentAccounts();
    if (!accounts.github && !accounts.leetcode) {
        setStatus('请先输入 GitHub 或力扣主页', 'danger');
        el.githubInput.focus();
        return;
    }

    const year = state.year;
    setBusy(true);
    setStatus(`正在更新 ${year} 年…`, 'muted');

    try {
        const tasks = [];
        if (accounts.github) {
            tasks.push(fetchGitHubYear(accounts.github, year).then((data) => ({ kind: 'github', data })));
        }
        if (accounts.leetcode) {
            tasks.push(fetchLeetCodeYear(accounts.leetcode, year).then((data) => ({ kind: 'leetcode', data })));
        }

        // 两个平台都成功后才合并与保存；任一失败都不写入任何记录。
        const results = await Promise.all(tasks);

        let leetCodeCounts = new Map();
        let gitHubCounts = new Map();
        let activeYears = [];

        for (const item of results) {
            if (item.kind === 'leetcode') {
                leetCodeCounts = item.data.counts;
                activeYears = item.data.activeYears;
            } else {
                gitHubCounts = item.data.counts;
            }
        }

        const merged = mergeYear(state.store, year, leetCodeCounts, gitHubCounts, activeYears);
        state.store = merged.store;
        saveStore();

        setBusy(false);
        populateYears(year);
        renderAll();

        const summary = merged.newDays === 0 && merged.updatedDays === 0
            ? '没有新的提交记录'
            : `新增 ${merged.newDays} 天记录${merged.updatedDays > 0 ? `，更新 ${merged.updatedDays} 天` : ''}`;
        setStatus(`更新成功 · ${year} 年${summary}`, 'accent');
    } catch (error) {
        setBusy(false);
        const detail = error instanceof PlatformError
            ? `${error.platform}：${error.message}`
            : (error?.message || String(error));
        setStatus('更新失败 · 未写入任何记录', 'danger');
        showToast(`更新失败：${detail} 本次没有写入任何记录，已保存的数据保持不变。`);
    }
}

/* ------------------------------------------------------------------ */
/* 年份列表                                                            */
/* ------------------------------------------------------------------ */

function yearsWithRecords() {
    const years = new Set();
    for (const key of Object.keys(state.store.days)) {
        const year = Number(key.slice(0, 4));
        if (Number.isInteger(year)) {
            years.add(year);
        }
    }
    return [...years].sort((a, b) => b - a);
}

function populateYears(preferredYear) {
    const currentYear = new Date().getFullYear();
    const years = new Set();

    for (let year = currentYear - 5; year <= currentYear; year += 1) {
        years.add(year);
    }
    for (const year of yearsWithRecords()) {
        years.add(year);
    }
    for (const year of state.store.leetCodeActiveYears) {
        years.add(year);
    }

    let selected = preferredYear ?? yearsWithRecords()[0] ?? state.store.leetCodeActiveYears[0] ?? currentYear;
    if (!Number.isInteger(selected) || selected <= 0) {
        selected = currentYear;
    }
    years.add(selected);

    const sorted = [...years].sort((a, b) => b - a);
    el.yearSelect.innerHTML = sorted
        .map((year) => `<option value="${year}">${year} 年</option>`)
        .join('');
    el.yearSelect.value = String(selected);
    state.year = selected;
}

/* ------------------------------------------------------------------ */
/* 导入 / 导出                                                         */
/* ------------------------------------------------------------------ */

function exportStore() {
    const blob = new Blob([JSON.stringify(state.store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'commits.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importStore(file) {
    const text = await file.text();
    let raw;
    try {
        raw = JSON.parse(text);
    } catch {
        throw new Error('所选择的文件不是有效的 JSON。');
    }

    const store = normalizeStore(raw);
    state.store = store;
    saveStore();
    populateYears(null);
    renderAll();
}

/* ------------------------------------------------------------------ */
/* 事件绑定与初始化                                                    */
/* ------------------------------------------------------------------ */

function bindEvents() {
    el.yearSelect.addEventListener('change', () => {
        state.year = Number(el.yearSelect.value);
        renderAll();
        setStatus(`已切换到 ${state.year} 年`, 'muted');
    });

    document.querySelectorAll('.segmented input').forEach((input) => {
        input.addEventListener('change', () => {
            if (!input.checked) {
                return;
            }
            state.filter = input.value;
            renderAll();
        });
    });

    el.updateButton.addEventListener('click', handleUpdate);

    el.githubInput.addEventListener('input', () => {
        state.accounts.github = el.githubInput.value;
        saveAccounts();
        renderAccountHints();
    });

    el.leetcodeInput.addEventListener('input', () => {
        state.accounts.leetcode = el.leetcodeInput.value;
        saveAccounts();
        renderAccountHints();
    });

    // 日历悬浮提示
    el.monthsPanel.addEventListener('mouseover', (event) => {
        const cell = event.target.closest('.day-cell[data-date]');
        if (!cell) {
            hideTooltip();
            return;
        }
        showTooltip(dayTooltipHTML(cell.dataset.date), event.clientX, event.clientY);
    });

    el.monthsPanel.addEventListener('mousemove', (event) => {
        if (!el.tooltip.hidden && event.target.closest('.day-cell[data-date]')) {
            positionTooltip(event.clientX, event.clientY);
        }
    });

    el.monthsPanel.addEventListener('mouseleave', hideTooltip);

    // 图表悬浮提示
    el.charts.addEventListener('mouseover', (event) => {
        const node = event.target.closest('[data-chart]');
        if (!node) {
            hideTooltip();
            return;
        }

        const kind = node.dataset.chart;
        let html = '';

        if (kind === 'month') {
            const month = Number(node.dataset.month);
            const leetCode = Number(node.dataset.lc);
            const gitHub = Number(node.dataset.gh);
            html = [
                `<div class="tt-title">${month} 月</div>`,
                '<div class="tt-divider"></div>',
                `<div class="tt-row"><span class="tt-label"><i class="dot" style="background:#F59E0B"></i>力扣</span><span class="tt-value">${formatCount(leetCode)} 次</span></div>`,
                `<div class="tt-row"><span class="tt-label"><i class="dot" style="background:#24292F"></i>GitHub</span><span class="tt-value">${formatCount(gitHub)} 次</span></div>`,
                `<div class="tt-row tt-total"><span class="tt-label">合计</span><span class="tt-value">${formatCount(leetCode + gitHub)} 次</span></div>`
            ].join('');
        } else if (kind === 'weekday') {
            const weekday = Number(node.dataset.wd);
            html = [
                `<div class="tt-title">星期${WEEKDAY_SHORT[weekday]}</div>`,
                '<div class="tt-divider"></div>',
                `<div class="tt-row"><span class="tt-label">提交次数</span><span class="tt-value">${formatCount(Number(node.dataset.count))} 次</span></div>`
            ].join('');
        } else if (kind === 'platform') {
            const total = Number(node.dataset.total) || 0;
            const value = Number(node.dataset.value) || 0;
            const percent = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0';
            html = [
                `<div class="tt-title">${node.dataset.name}</div>`,
                '<div class="tt-divider"></div>',
                `<div class="tt-row"><span class="tt-label">提交次数</span><span class="tt-value">${formatCount(value)} 次</span></div>`,
                `<div class="tt-row"><span class="tt-label">占比</span><span class="tt-value">${percent}%</span></div>`
            ].join('');
        }

        if (html) {
            showTooltip(html, event.clientX, event.clientY);
        }
    });

    el.charts.addEventListener('mousemove', (event) => {
        if (!el.tooltip.hidden && event.target.closest('[data-chart]')) {
            positionTooltip(event.clientX, event.clientY);
        }
    });

    el.charts.addEventListener('mouseleave', hideTooltip);

    el.exportButton.addEventListener('click', exportStore);

    el.importButton.addEventListener('click', () => {
        el.importFile.click();
    });

    el.importFile.addEventListener('change', async () => {
        const file = el.importFile.files && el.importFile.files[0];
        if (!file) {
            return;
        }

        try {
            await importStore(file);
            setStatus(`已导入 ${formatCount(Object.keys(state.store.days).length)} 天记录`, 'accent');
        } catch (error) {
            setStatus('导入失败', 'danger');
            showToast(`导入失败：${error.message}`);
        } finally {
            el.importFile.value = '';
        }
    });

    window.addEventListener('scroll', hideTooltip, true);
    window.addEventListener('resize', hideTooltip);
}

function init() {
    el.yearSelect = $('yearSelect');
    el.yearChip = $('yearChip');
    el.analysisChip = $('analysisChip');
    el.updateButton = $('updateButton');
    el.updateProgress = $('updateProgress');
    el.githubInput = $('githubInput');
    el.leetcodeInput = $('leetcodeInput');
    el.totalValue = $('totalValue');
    el.totalHint = $('totalHint');
    el.leetcodeValue = $('leetcodeValue');
    el.leetcodeHint = $('leetcodeHint');
    el.githubValue = $('githubValue');
    el.githubHint = $('githubHint');
    el.activeDaysValue = $('activeDaysValue');
    el.activeDaysHint = $('activeDaysHint');
    el.emptyBanner = $('emptyBanner');
    el.emptyBannerText = $('emptyBannerText');
    el.weekdayLabels = $('weekdayLabels');
    el.monthsPanel = $('monthsPanel');
    el.calendarFootNote = $('calendarFootNote');
    el.calendarRangeText = $('calendarRangeText');
    el.charts = $('charts');
    el.monthlyChart = $('monthlyChart');
    el.platformChart = $('platformChart');
    el.weekdayChart = $('weekdayChart');
    el.insights = $('insights');
    el.statusText = $('statusText');
    el.lastUpdated = $('lastUpdated');
    el.exportButton = $('exportButton');
    el.importButton = $('importButton');
    el.importFile = $('importFile');
    el.tooltip = $('tooltip');
    el.toast = $('toast');

    el.weekdayLabels.innerHTML = WEEKDAY_SHORT
        .map((label) => `<span>${label}</span>`)
        .join('');

    state.store = loadStore();
    state.accounts = loadAccounts();
    el.githubInput.value = state.accounts.github;
    el.leetcodeInput.value = state.accounts.leetcode;

    populateYears(null);
    bindEvents();
    renderAll();

    if (state.loadWarning) {
        setStatus('本地数据文件损坏，已创建空数据集', 'danger');
        showToast(state.loadWarning);
    } else if (yearsWithRecords().length === 0) {
        setStatus('就绪 · 输入主页后点击「更新」获取提交记录', 'muted');
    } else {
        setStatus('已加载本地记录', 'muted');
    }
}

document.addEventListener('DOMContentLoaded', init);
