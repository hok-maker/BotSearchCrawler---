/**
 * BotSearchCrawler - PM2 配置文件
 * 关键词搜索爬虫：使用关键词在导航机器人中搜索频道/群组
 * 
 * 🔥 多Worker架构说明：
 * - 每个Worker独立运行，处理不同的关键词分片
 * - Worker会优先使用自己的专属账号，账号被限制后可使用共享备用账号
 * - 配置实例数可以大于账号数（多余的Worker会启动失败）
 * - 配置实例数可以小于账号数（多余的账号作为共享备用池）
 */

// ⭐ 基础配置（所有Worker共享）
const baseConfig = {
  script: './bot.js',
  cwd: __dirname,
  autorestart: true,
  watch: false,
  max_memory_restart: '512M',
  log_date_format: 'YYYY-MM-DD HH:mm:ss',
  
  // 共享环境变量
  env: {
    NODE_ENV: 'production',
    TAG: 'BotSearch',
    
    // 调度器配置
    CHECK_INTERVAL_SECONDS: '60',        // 检查间隔（秒）
    
    // 机器人搜索配置
    MAX_PAGES: '50',                     // 最多翻页数
    WAIT_AFTER_SEND: '3000',            // 发送关键词后等待（毫秒）
    WAIT_AFTER_CLICK: '5000',           // 点击按钮后等待（毫秒）
    WAIT_BETWEEN_PAGES: '3000',         // 翻页间隔（毫秒）
  }
};

// ⭐ 多Worker配置
// 根据实际账号数量配置，建议配置数 = 专属账号数
const TOTAL_WORKERS = 2;  // 总Worker数量，根据你的账号数量调整

// 自动生成Worker配置
const apps = [];
for (let i = 0; i < TOTAL_WORKERS; i++) {
  apps.push({
    ...baseConfig,
    name: `BotSearchCrawler-W${i}`,  // Worker名称: BotSearchCrawler-W0, BotSearchCrawler-W1...
    error_file: `./logs/worker_${i}_error.log`,  // 独立的错误日志
    out_file: `./logs/worker_${i}_out.log`,      // 独立的输出日志
    env: {
      ...baseConfig.env,
      WORKER_INDEX: i.toString(),           // 当前Worker索引
      TOTAL_WORKERS: TOTAL_WORKERS.toString()  // 总Worker数
    }
  });
}

module.exports = { apps };

// 💡 单Worker模式（如果只有1个账号，使用这个配置）
// module.exports = {
//   apps: [
//     {
//       ...baseConfig,
//       name: 'BotSearchCrawler',
//       error_file: './logs/error.log',
//       out_file: './logs/out.log',
//       env: {
//         ...baseConfig.env,
//         // 不设置 WORKER_INDEX 和 TOTAL_WORKERS，自动使用单Worker模式
//       }
//     }
//   ]
// };

