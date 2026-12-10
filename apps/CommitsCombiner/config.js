/* 可选配置：部署到 GitHub Pages 等纯静态环境时使用。
 *
 * 浏览器的同源策略会拦截页面直接访问 leetcode.cn 的接口，
 * 这与 WPF 桌面程序不同。若要把力扣数据也接入静态页面，
 * 需要有一个允许跨域的转发服务，并把地址填在下面。
 *
 * 本地预览时无需配置：在项目目录运行 `python serve.py`，
 * 页面会自动通过同目录服务内置的 /api/leetcode 转发请求。
 */
window.COMMITS_COMBINER_CONFIG = {
    // 示例：'https://your-worker.example.com/leetcode'
    leetcodeApiUrl: ''
};
