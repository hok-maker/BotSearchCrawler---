# BotSearchCrawler - 快速开始指南

**版本:** 1.0.0  
**更新日期:** 2025-10-27

---

## 🎯 功能简介

**BotSearchCrawler** 是一个自动化的机器人搜索爬虫，用于：
- 使用关键词在 Telegram 导航机器人中搜索频道/群组
- 支持多个搜索机器人（数据互补，接近完美收录）
- 自动翻页、提取链接、保存到数据库
- 每天自动搜索一次（可配置）

---

## 📋 前置条件

1. ✅ 已完成账号分配（TAG=BotSearch 的账号）
2. ✅ 数据库已配置（searchKeywords 集合）
3. ✅ PM2 已安装

---

## 🚀 快速开始（3步）

### 1. 添加关键词

```bash
cd /Volumes/.990Pro_macbook/Cursor工作区/996007工作区/BotSearchCrawler

# 添加关键词"珠海"，使用 CJSY 和 tgchannelsbot 机器人
node scripts/add_keyword.js "珠海" "CJSY,tgchannelsbot"

# 添加关键词"深圳"，只使用 CJSY 机器人
node scripts/add_keyword.js "深圳" "CJSY"

# 添加关键词"北京"（默认使用 CJSY）
node scripts/add_keyword.js "北京"
```

### 2. 启动爬虫

```bash
# 方式1: 使用 PM2 启动（推荐）
cd /Volumes/.990Pro_macbook/Cursor工作区/996007工作区
pm2 start ecosystem.config.js --only BotSearchCrawler

# 方式2: 直接运行（测试用）
cd BotSearchCrawler
node bot.js
```

### 3. 查看状态

```bash
# 查看爬虫状态
pm2 status BotSearchCrawler

# 查看实时日志
pm2 logs BotSearchCrawler

# 查看统计（重启时显示）
pm2 restart BotSearchCrawler
```

---

## 📊 工作流程

```
1. 添加关键词 "珠海"
   ↓
2. BotSearchCrawler 检测到新关键词
   ↓
3. 遍历所有启用的机器人：
   ├─ 向 @CJSY 发送 "珠海"
   │  ├─ 提取频道链接（自动翻页）
   │  ├─ 保存到 channels 集合
   │  └─ 更新机器人统计
   │
   └─ 向 @tgchannelsbot 发送 "珠海"
      ├─ 提取频道链接
      ├─ 保存到 channels 集合
      └─ 更新机器人统计
   ↓
4. 更新关键词统计
   └─ 下次搜索时间 = 现在 + 24小时
   ↓
5. 等待60秒后继续检查
```

---

## 🤖 支持的机器人

### 当前支持

| 机器人 | 用户名 | 说明 | 推荐 |
|--------|--------|------|------|
| CJSY | `@CJSY` | 综合导航机器人 | ⭐⭐⭐⭐⭐ |
| tgchannelsbot | `@tgchannelsbot` | 频道搜索机器人 | ⭐⭐⭐⭐ |

### 如何添加新机器人

1. 在 Telegram 中搜索并启动机器人
2. 发送一次消息确保可以交互
3. 添加关键词时指定机器人名称

```bash
node scripts/add_keyword.js "关键词" "CJSY,tgchannelsbot,新机器人名"
```

---

## ⚙️ 配置说明

### 环境变量（.env）

```bash
# MongoDB 配置
MONGODB_URI=mongodb://127.0.0.1:27017,127.0.0.1:27018/?replicaSet=LocalRS_01
DB_NAME_SCHEDULE=06_DB_crawler

# 调度器配置
CHECK_INTERVAL_SECONDS=60        # 检查待搜索关键词的间隔（秒）

# 机器人搜索配置
MAX_PAGES=50                     # 最多翻页数
WAIT_AFTER_SEND=3000            # 发送关键词后等待（毫秒）
WAIT_AFTER_CLICK=5000           # 点击按钮后等待（毫秒）
WAIT_BETWEEN_PAGES=3000         # 翻页间隔（毫秒）
```

### PM2 配置（ecosystem.config.js）

```javascript
{
  name: 'BotSearchCrawler',
  script: './bot.js',
  cwd: './BotSearchCrawler',
  env: {
    TAG: 'BotSearch',
    CHECK_INTERVAL_SECONDS: '60',
    MAX_PAGES: '50',
    // ...
  }
}
```

---

## 📂 数据结构

### searchKeywords 集合

```javascript
{
  keyword: "珠海",              // 搜索关键词
  status: "active",            // 状态
  priority: 1,                 // 优先级（1最高）
  
  schedule: {
    interval: 86400000,        // 搜索间隔（24小时）
    nextSearchAt: Date,        // 下次搜索时间
  },
  
  bots: [
    {
      username: "CJSY",
      enabled: true,
      stats: {
        totalSearches: 5,
        channelsFound: 23,
        avgChannelsPerSearch: 4.6,
      }
    },
    {
      username: "tgchannelsbot",
      enabled: true,
      stats: { /* ... */ }
    }
  ],
  
  stats: {
    totalSearches: 10,         // 总搜索次数
    totalChannelsFound: 45,    // 总发现频道数
  }
}
```

### channels 集合（保存结果）

```javascript
{
  username: "example_channel",
  discoveredFrom: "bot_search",
  meta: {
    firstDiscoveredFrom: "bot_search_CJSY",
    searchKeyword: "珠海",
    searchBot: "CJSY",
  }
}
```

---

## 🛠️ 常用命令

### 添加关键词

```bash
# 添加单个关键词
node scripts/add_keyword.js "珠海" "CJSY,tgchannelsbot"

# 添加高优先级关键词
node scripts/add_keyword.js "深圳" "CJSY" 1  # 优先级 1（最高）
```

### PM2 管理

```bash
# 启动
pm2 start ecosystem.config.js --only BotSearchCrawler

# 停止
pm2 stop BotSearchCrawler

# 重启
pm2 restart BotSearchCrawler

# 查看日志
pm2 logs BotSearchCrawler

# 查看详细信息
pm2 show BotSearchCrawler
```

### 数据库查询

```bash
mongosh

use 06_DB_crawler

# 查看所有关键词
db.searchKeywords.find().pretty()

# 查看待搜索的关键词
db.searchKeywords.find({
  status: 'active',
  'schedule.nextSearchAt': { $lte: new Date() }
})

# 查看机器人统计
db.searchKeywords.find({}, { 
  keyword: 1, 
  'bots.username': 1, 
  'bots.stats.channelsFound': 1 
})

# 查看搜索到的频道
db.channels.find({ 
  discoveredFrom: 'bot_search' 
}).count()
```

---

## 🎯 使用场景

### 场景1: 收录本地服务

```bash
# 添加地区关键词
node scripts/add_keyword.js "珠海" "CJSY"
node scripts/add_keyword.js "深圳" "CJSY"
node scripts/add_keyword.js "广州" "CJSY"
```

### 场景2: 收录特定主题

```bash
# 添加主题关键词
node scripts/add_keyword.js "科技" "CJSY,tgchannelsbot"
node scripts/add_keyword.js "新闻" "CJSY,tgchannelsbot"
node scripts/add_keyword.js "教育" "CJSY,tgchannelsbot"
```

### 场景3: 多机器人互补

```bash
# 同时使用多个机器人，数据更全面
node scripts/add_keyword.js "金融" "CJSY,tgchannelsbot,zh_CN_bot"
```

---

## 🐛 故障排除

### 问题1: 没有可用账号

**错误:** `没有可用账号！请确保已添加 TAG=BotSearch 的账号`

**解决:**
```bash
# 1. 检查账号分配
mongosh
use 06_DB_crawler
db.accounts.find({ assignedTo: 'BotSearch' })

# 2. 如果没有，运行分配脚本
cd /Volumes/.990Pro_macbook/Cursor工作区/996007工作区/NetworkCrawler
node scripts/assign_accounts.js
```

### 问题2: 找不到机器人

**错误:** `无法找到机器人 @CJSY`

**解决:**
1. 在 Telegram 中搜索 `@CJSY`
2. 点击机器人并发送 `/start`
3. 重新运行程序

### 问题3: BOT_RESPONSE_TIMEOUT

**错误:** `机器人响应超时`

**解决:** 这是正常现象，爬虫会自动继续。如果频繁超时，可以增加等待时间：

```bash
# 修改 .env 或 ecosystem.config.js
WAIT_AFTER_CLICK=8000  # 从 5000 增加到 8000
```

---

## 📈 性能优化建议

1. **调整检查间隔:** 默认60秒，可以根据关键词数量调整
   ```bash
   CHECK_INTERVAL_SECONDS=30  # 更频繁检查
   ```

2. **调整翻页数:** 如果机器人返回结果较少，可以减少翻页数
   ```bash
   MAX_PAGES=20  # 减少到20页
   ```

3. **关键词优先级:** 重要关键词设置更高优先级
   ```bash
   node scripts/add_keyword.js "重要关键词" "CJSY" 1  # 优先级 1
   ```

---

## 📝 最佳实践

1. ✅ **多机器人策略** - 同时使用多个机器人，数据互补
2. ✅ **每天搜索一次** - 频道信息变化不快，避免浪费资源
3. ✅ **关键词分类** - 按地区、主题分类，便于管理
4. ✅ **定期检查统计** - 评估机器人质量，禁用低质量机器人
5. ✅ **结合 NetworkCrawler** - 机器人搜索发现频道，网络爬虫深度挖掘

---

**版本:** 1.0.0  
**最后更新:** 2025-10-27  
**作者:** AI Assistant

