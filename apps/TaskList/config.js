/* 可选配置：与 index.html 放在同一目录。
 *
 * 任务数据保存在浏览器的 localStorage 中，换浏览器或清除站点数据后会丢失，
 * 重要数据请用「已完成」页签的导出功能或自行备份。
 */
window.TASK_LIST_CONFIG = {
    // 提前多少天开始提醒（同时决定倒计时变橙的阈值），桌面版固定为 5
    remindDays: 5,

    // localStorage 的存储键名
    storageKey: 'tasklist.tasks'
};
