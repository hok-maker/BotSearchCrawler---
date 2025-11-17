# BotSearchCrawler 多Worker架构配置指南

**版本:** V1.0  
**日期:** 2025-11-16

---

## 📌 核心概念

### 什么是多Worker架构？

BotSearchCrawler 支持同时运行多个Worker实例，每个Worker：
- **独立处理一部分关键词**（关键词自动分片）
- **优先使用自己的专属账号**
- **账号被限制时可使用共享备用账号池**

### 架构图

```
┌────────────────────────────────────────────────────┐
│                  PM2 进程管理器                     │
├────────────────────────────────────────────────────┤
│  Worker 0                                         │
│  ├─ 专属账号: Account_1                            │
│  ├─ 备用池: Account_3 (共享)                       │
│  └─ 处理: 关键词0, 3, 6, 9... (index % 3 === 0)   │
├────────────────────────────────────────────────────┤
│  Worker 1                                         │
│  ├─ 专属账号: Account_2                            │
│  ├─ 备用池: Account_3 (共享)                       │
│  └─ 处理: 关键词1, 4, 7, 10... (index % 3 === 1)  │
├────────────────────────────────────────────────────┤
│  Worker 2                                         │
│  ├─ 专属账号: (无，启动失败)                       │
│  ├─ 备用池: Account_3 (共享)                       │
│  └─ 处理: 关键词2, 5, 8, 11... (index % 3 === 2)  │
└────────────────────────────────────────────────────┘
```

---

## 🚀 快速开始

### 1. 添加账号并分配Worker

**方式1：交互式添加**

```bash
cd /path/to/BotSearchCrawler
node scripts/add_account_interactive.js
```

根据提示输入账号信息，在Worker分配步骤：
- 输入 `0` - 分配给 Worker 0（专属账号）
- 输入 `1` - 分配给 Worker 1（专属账号）
- 留空（直接回车）- 设为共享账号（所有Worker可用）

**方式2：管理现有账号**

```bash
# 查看当前所有账号的Worker分配
node scripts/manage_worker_assignment.js list

# 分配账号给Worker
node scripts/manage_worker_assignment.js assign +8613800138000 0

# 设为共享账号
node scripts/manage_worker_assignment.js share +8613900139000

# 批量自动分配（推荐）
node scripts/manage_worker_assignment.js auto-assign 3
```

### 2. 配置Worker数量

编辑 `ecosystem.config.js`：

```javascript
// ⭐ 修改这里的数字
const TOTAL_WORKERS = 3;  // 改为你的Worker数量
```

**建议配置：**
- 2个账号 → `TOTAL_WORKERS = 2`
- 3个账号 → `TOTAL_WORKERS = 3`
- 4个账号 → `TOTAL_WORKERS = 4`

### 3. 启动所有Worker

```bash
pm2 start ecosystem.config.js
```

查看运行状态：

```bash
pm2 status
```

你应该看到类似输出：

```
┌─────────────────────┬────┬─────────┬───────┐
│ App name            │ id │ status  │ cpu   │
├─────────────────────┼────┼─────────┼───────┤
│ BotSearchCrawler-W0 │ 0  │ online  │ 15%   │
│ BotSearchCrawler-W1 │ 1  │ online  │ 18%   │
│ BotSearchCrawler-W2 │ 2  │ errored │ 0%    │  ← 没有专属账号，启动失败（正常）
└─────────────────────┴────┴─────────┴───────┘
```

---

## 🎯 账号分配策略

### 策略1：专属账号（推荐）

每个Worker有自己的专属账号，提供最佳性能：

```
Worker 0 → Account_1 (专属)
Worker 1 → Account_2 (专属)
Worker 2 → Account_3 (专属)
```

**添加方式：**
```bash
# Account_1 分配给 Worker 0
node scripts/add_account_interactive.js
# Worker索引：0

# Account_2 分配给 Worker 1
node scripts/add_account_interactive.js
# Worker索引：1

# Account_3 分配给 Worker 2
node scripts/add_account_interactive.js
# Worker索引：2
```

### 策略2：专属 + 共享备用

2个专属账号 + 1个共享备用账号，提供容错能力：

```
Worker 0 → Account_1 (专属) + Account_3 (共享备用)
Worker 1 → Account_2 (专属) + Account_3 (共享备用)
```

**添加方式：**
```bash
# Account_1 分配给 Worker 0
node scripts/add_account_interactive.js
# Worker索引：0

# Account_2 分配给 Worker 1
node scripts/add_account_interactive.js
# Worker索引：1

# Account_3 设为共享账号
node scripts/add_account_interactive.js
# Worker索引：(直接回车)
```

### 策略3：全共享（不推荐）

所有账号都是共享的，所有Worker竞争使用：

```
Worker 0 → Account_1, Account_2, Account_3 (共享)
Worker 1 → Account_1, Account_2, Account_3 (共享)
```

**为什么不推荐？**
- Worker之间会竞争账号
- 可能导致某个Worker长时间无账号可用

---

## ⚙️ 配置选项

### ecosystem.config.js 配置

```javascript
const TOTAL_WORKERS = 2;  // ⭐ Worker总数

const baseConfig = {
  // ... 基础配置 ...
  env: {
    TAG: 'BotSearch',
    
    // 调度器配置
    CHECK_INTERVAL_SECONDS: '60',        // 检查间隔（秒）
    
    // 机器人搜索配置
    MAX_PAGES: '50',                     // 最多翻页数
    WAIT_AFTER_SEND: '3000',            // 发送后等待（毫秒）
    WAIT_AFTER_CLICK: '5000',           // 点击后等待（毫秒）
    WAIT_BETWEEN_PAGES: '3000',         // 翻页间隔（毫秒）
  }
};
```

### 单Worker模式（1个账号）

如果只有1个账号，使用单Worker模式：

```javascript
// ecosystem.config.js 底部，注释掉多Worker配置，取消注释单Worker配置
module.exports = {
  apps: [
    {
      ...baseConfig,
      name: 'BotSearchCrawler',
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      env: {
        ...baseConfig.env,
        // 不设置 WORKER_INDEX 和 TOTAL_WORKERS
      }
    }
  ]
};
```

---

## 📊 工作原理

### 关键词分片

假设数据库有630个待搜索关键词，配置了3个Worker：

```
Worker 0: 处理关键词 0, 3, 6, 9... (index % 3 === 0)  → 210个关键词
Worker 1: 处理关键词 1, 4, 7, 10... (index % 3 === 1) → 210个关键词
Worker 2: 处理关键词 2, 5, 8, 11... (index % 3 === 2) → 210个关键词
```

### 账号轮换机制

**Worker 0的账号使用顺序：**

1. **优先使用专属账号** `Account_1`
2. `Account_1` 被限制 → 使用共享账号 `Account_3`
3. `Account_3` 也被限制 → 等待账号恢复

**关键：Worker 0 永远不会使用 Worker 1 的专属账号 `Account_2`**

### 性能提升

**单Worker vs 多Worker（3个）：**

| 场景 | 单Worker | 3个Worker | 速度提升 |
|------|----------|-----------|---------|
| 630个关键词 | 630轮 × 60秒 = 10.5小时 | 210轮 × 60秒 = 3.5小时 | **3倍** |
| 1000个关键词 | 1000轮 × 60秒 = 16.7小时 | 334轮 × 60秒 = 5.6小时 | **3倍** |

---

## 🛠️ 常见操作

### 查看Worker状态

```bash
# 查看所有Worker
pm2 status

# 查看特定Worker日志
pm2 logs BotSearchCrawler-W0
pm2 logs BotSearchCrawler-W1

# 实时查看所有日志
pm2 logs
```

### 重启特定Worker

```bash
# 重启Worker 0
pm2 restart BotSearchCrawler-W0

# 重启所有Worker
pm2 restart all
```

### 停止Worker

```bash
# 停止Worker 0
pm2 stop BotSearchCrawler-W0

# 停止所有Worker
pm2 stop all

# 删除Worker配置
pm2 delete all
```

### 查看账号分配

```bash
# 查看所有账号的Worker分配情况
node scripts/manage_worker_assignment.js list
```

输出示例：

```
================================================================================
📋 BotSearch 账号 Worker 分配情况
================================================================================

👷 专属账号（按Worker分组）：

Worker 0:
  ✅  Account_1 (+8613800138000) - 优先级: 5

Worker 1:
  ✅  Account_2 (+8613900139000) - 优先级: 5

🔄 共享备用账号（所有Worker可用）：

  ✅  Account_3 (+8614000140000) - 优先级: 3

────────────────────────────────────────────────────────────────────────────────
📊 总计: 3 个账号
   - 专属账号: 2 个
   - 共享账号: 1 个
   - 未分配: 0 个
────────────────────────────────────────────────────────────────────────────────
```

---

## 🔧 故障排查

### Worker无法启动

**现象：** `pm2 status` 显示 `errored`

**原因：** Worker没有专属账号

**解决方案：**

方案1（推荐）：为该Worker分配专属账号
```bash
node scripts/manage_worker_assignment.js assign +8613800138000 2
pm2 restart BotSearchCrawler-W2
```

方案2：减少Worker数量
```javascript
// ecosystem.config.js
const TOTAL_WORKERS = 2;  // 从3改为2
```

然后重启：
```bash
pm2 delete all
pm2 start ecosystem.config.js
```

### Worker竞争共享账号

**现象：** 日志显示 "没有可用账号"

**原因：** 所有账号都是共享的，Worker之间竞争

**解决方案：** 为每个Worker分配专属账号
```bash
node scripts/manage_worker_assignment.js auto-assign 3
pm2 restart all
```

### 账号频繁被限制

**现象：** Worker日志频繁出现 FloodWait

**原因：** 搜索过于频繁

**解决方案：**

1. 增加等待时间（ecosystem.config.js）：
```javascript
env: {
  WAIT_AFTER_SEND: '5000',    // 从3秒改为5秒
  WAIT_AFTER_CLICK: '8000',   // 从5秒改为8秒
  WAIT_BETWEEN_PAGES: '5000', // 从3秒改为5秒
}
```

2. 增加共享备用账号
3. 降低Worker数量

---

## 📈 扩展指南

### 添加新Worker

**步骤：**

1. 添加新账号并分配Worker索引
```bash
node scripts/add_account_interactive.js
# Worker索引：3  ← 新Worker编号
```

2. 修改配置
```javascript
// ecosystem.config.js
const TOTAL_WORKERS = 4;  // 从3改为4
```

3. 重启所有Worker
```bash
pm2 delete all
pm2 start ecosystem.config.js
```

### 从单Worker迁移到多Worker

**步骤：**

1. 停止当前单Worker
```bash
pm2 stop BotSearchCrawler
pm2 delete BotSearchCrawler
```

2. 添加更多账号
```bash
node scripts/add_account_interactive.js
# Worker索引：0

node scripts/add_account_interactive.js
# Worker索引：1
```

3. 修改 ecosystem.config.js 启用多Worker配置

4. 启动多Worker
```bash
pm2 start ecosystem.config.js
```

---

## 💡 最佳实践

### 1. 账号配置

- ✅ **每个Worker至少1个专属账号**
- ✅ **额外配置1-2个共享备用账号**
- ✅ **优先级：专属账号 > 共享账号**
- ❌ **避免所有账号都是共享的**

### 2. Worker数量

- ✅ **Worker数量 = 专属账号数量**
- ✅ **从2个Worker开始，逐步增加**
- ❌ **避免Worker数量 > 账号数量的2倍**

### 3. 监控和维护

- ✅ **定期查看 `pm2 status` 和 `pm2 logs`**
- ✅ **监控账号冷却状态**
- ✅ **根据FloodWait频率调整等待时间**

### 4. 性能优化

- ✅ **账号被限制频繁 → 增加等待时间**
- ✅ **处理速度慢 → 增加Worker数量**
- ✅ **账号多 → 配置更多Worker**

---

## 📝 配置检查清单

在启动多Worker之前，确认：

- [ ] 已添加账号并分配Worker索引
- [ ] 每个Worker至少有1个专属账号
- [ ] `ecosystem.config.js` 中的 `TOTAL_WORKERS` 已正确设置
- [ ] 已运行 `node scripts/manage_worker_assignment.js list` 确认分配
- [ ] 已测试单个Worker能正常运行
- [ ] 已配置共享备用账号（可选但推荐）

---

## 🆘 获取帮助

**查看日志：**
```bash
pm2 logs BotSearchCrawler-W0 --lines 100
```

**查看账号状态：**
```bash
node scripts/manage_worker_assignment.js list
```

**重置Worker配置：**
```bash
pm2 delete all
pm2 start ecosystem.config.js
```

---

**版本:** V1.0  
**最后更新:** 2025-11-16  
**适用于:** BotSearchCrawler V2.0+

