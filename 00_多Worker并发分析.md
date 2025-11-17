# BotSearchCrawler 多Worker并发分析

**日期:** 2025-11-16  
**问题:** 多Worker是否会重复处理相同关键词？  
**状态:** ✅ 已修复 (基于ObjectId哈希分片)

---

## 🔍 当前实现分析

### 关键词分片逻辑

```javascript
// KeywordManager.getPendingKeywords()
async getPendingKeywords() {
    // 1. 查询所有待搜索关键词
    let keywords = await this.collection
        .find({ status: 'active', 'schedule.nextSearchAt': { $lte: now } })
        .sort({ priority: 1, 'schedule.nextSearchAt': 1 })
        .toArray();
    
    // 2. 多Worker模式：按索引分片
    if (!isNaN(workerIndex) && totalWorkers > 1) {
        keywords = keywords.filter((kw, index) => 
            index % totalWorkers === workerIndex
        );
    }
    
    return keywords;
}
```

### 调度器主循环

```javascript
// Scheduler.start()
while (this.isRunning) {
    // 1. 查询待搜索关键词
    const keywords = await this.keywordManager.getPendingKeywords();
    
    // 2. 处理每个关键词
    for (const keyword of keywords) {
        await this.processKeyword(keyword);
    }
    
    // 3. 等待60秒
    await this.sleep(60000);
}
```

---

## ⚠️ 潜在并发问题

### 场景1：两个Worker同时启动（✅ 安全）

```
T0: Worker 0查询 → 100个关键词
T0: Worker 1查询 → 100个关键词（相同）

Worker 0: 索引 0, 2, 4, 6... (50个)
Worker 1: 索引 1, 3, 5, 7... (50个)

结果: ✅ 不重复
```

### 场景2：Worker处理速度不同（❌ 可能重复）

```
T0: Worker 0查询 → [k0, k1, k2, k3, k4, k5, k6, k7, k8, k9]
    Worker 0取: k0, k2, k4, k6, k8 (索引0,2,4,6,8)

T0: Worker 1查询 → [k0, k1, k2, k3, k4, k5, k6, k7, k8, k9]
    Worker 1取: k1, k3, k5, k7, k9 (索引1,3,5,7,9)

--- 60秒后 ---

T60: Worker 0处理快，已更新 k0, k2, k4 的 nextSearchAt
T60: Worker 0查询 → [k1, k3, k5, k6, k7, k8, k9]  (7个)
     Worker 0取: k1, k5, k8 (索引0,2,4)

T65: Worker 1处理慢，刚完成 k1, k3
T65: Worker 1查询 → [k5, k6, k7, k8, k9]  (5个，k1,k3已被更新)
     Worker 1取: k6, k8 (索引1,3)

结果: ❌ k8被两个Worker都处理了！
```

### 场景3：关键词被快速处理（❌ 可能重复）

```
假设有100个待搜索关键词

T0: Worker 0查询 → 100个
    Worker 0取: 50个 (索引0,2,4...)
    
T0-T10: Worker 0快速处理了10个关键词
        这10个关键词的 nextSearchAt 被更新

T10: Worker 1查询 → 90个 (已被处理的10个不在列表)
     Worker 1取: 45个 (索引1,3,5...)
     
问题: Worker 1的索引计算基于90个关键词的列表
      但原始是100个关键词
      索引映射发生了错位！

原始100个: [k0, k1, k2, k3, k4, k5, ...]
Worker 0取: k0, k2, k4, k6, k8...

10个被处理后，新列表90个: [k1, k3, k5, k7, k9, k11, ...]
                          ^   ^   ^   ^   ^    ^
                     索引: 0   1   2   3   4    5

Worker 1取索引1,3,5...: k3, k7, k11...

但按原始设计，Worker 1应该取: k1, k3, k5, k7, k9...

结果: ❌ 分片映射错位，可能导致某些关键词被重复处理，某些被遗漏！
```

---

## 🎯 问题根源

**当前实现的根本问题：**

1. **基于数组索引分片** - 依赖查询结果的顺序和数量
2. **查询时机不同步** - 两个Worker可能在不同时刻查询
3. **列表动态变化** - 关键词被处理后会从待搜索列表移除
4. **索引映射失效** - 列表变化导致索引分片映射错位

---

## ✅ 解决方案

### 方案1：基于关键词ID的哈希分片（推荐）⭐

```javascript
async getPendingKeywords() {
    const now = new Date();
    const workerIndex = parseInt(process.env.WORKER_INDEX);
    const totalWorkers = parseInt(process.env.TOTAL_WORKERS) || 1;
    
    // 查询所有待搜索关键词
    let keywords = await this.collection
        .find({
            status: 'active',
            'schedule.nextSearchAt': { $lte: now }
        })
        .sort({ 
            priority: 1,
            'schedule.nextSearchAt': 1
        })
        .toArray();
    
    // 多Worker模式：基于ID哈希分片（⭐ 稳定分片）
    if (!isNaN(workerIndex) && totalWorkers > 1) {
        keywords = keywords.filter(kw => {
            // 使用关键词的ObjectId进行哈希
            const hash = this.hashObjectId(kw._id);
            return (hash % totalWorkers) === workerIndex;
        });
        
        // 限制数量
        keywords = keywords.slice(0, 10);
        
        if (keywords.length > 0) {
            console.log(`👷 Worker ${workerIndex} 分片: 从总数中筛选出 ${keywords.length} 个关键词`);
        }
    } else {
        keywords = keywords.slice(0, 10);
    }
    
    return keywords;
}

/**
 * 将ObjectId转换为数字哈希
 */
hashObjectId(objectId) {
    const idStr = objectId.toString();
    let hash = 0;
    for (let i = 0; i < idStr.length; i++) {
        const char = idStr.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash; // 转换为32位整数
    }
    return Math.abs(hash);
}
```

**优势：**
- ✅ 分片结果稳定：同一个关键词永远被同一个Worker处理
- ✅ 不受列表顺序影响
- ✅ 不受列表数量变化影响
- ✅ 完全避免重复处理

---

### 方案2：数据库级别分片查询

```javascript
async getPendingKeywords() {
    const now = new Date();
    const workerIndex = parseInt(process.env.WORKER_INDEX);
    const totalWorkers = parseInt(process.env.TOTAL_WORKERS) || 1;
    
    const query = {
        status: 'active',
        'schedule.nextSearchAt': { $lte: now }
    };
    
    // ⭐ 数据库级别分片
    if (!isNaN(workerIndex) && totalWorkers > 1) {
        // 使用 MongoDB 的 $mod 操作符
        query.$expr = {
            $eq: [
                { $mod: [{ $toLong: "$_id" }, totalWorkers] },
                workerIndex
            ]
        };
    }
    
    const keywords = await this.collection
        .find(query)
        .sort({ priority: 1, 'schedule.nextSearchAt': 1 })
        .limit(10)
        .toArray();
    
    return keywords;
}
```

**优势：**
- ✅ 数据库直接过滤，减少数据传输
- ✅ 分片逻辑在查询阶段，效率更高
- ✅ 完全避免重复处理

---

### 方案3：加锁机制（复杂度高，不推荐）

在关键词文档中添加 `lockedBy` 字段，处理前先锁定：

```javascript
// 尝试锁定关键词
const result = await this.collection.findOneAndUpdate(
    {
        _id: keywordId,
        lockedBy: null  // 未被锁定
    },
    {
        $set: {
            lockedBy: `Worker_${workerIndex}`,
            lockedAt: new Date()
        }
    }
);

if (!result.value) {
    // 锁定失败，已被其他Worker处理
    return null;
}

// 处理关键词...

// 处理完成后释放锁
await this.collection.updateOne(
    { _id: keywordId },
    {
        $set: { lockedBy: null }
    }
);
```

**缺点：**
- ❌ 实现复杂
- ❌ 需要处理锁超时
- ❌ 需要处理Worker崩溃后的死锁

---

## 📊 方案对比

| 方案 | 实现难度 | 性能 | 稳定性 | 推荐度 |
|------|---------|------|--------|--------|
| **哈希分片** | 低 | 高 | 高 | ⭐⭐⭐⭐⭐ |
| **数据库分片** | 中 | 很高 | 高 | ⭐⭐⭐⭐ |
| **加锁机制** | 高 | 中 | 中 | ⭐⭐ |
| **当前方案（索引分片）** | 低 | 高 | ❌ 低 | ⭐ |

---

## 🎯 推荐实施方案

**方案1：基于ObjectId哈希分片**

**优势：**
1. 实现简单，只需修改 `getPendingKeywords()` 方法
2. 性能影响最小（哈希计算非常快）
3. 100%避免重复处理
4. 无需修改数据库结构

**实施步骤：**
1. 修改 `KeywordManager/index.js` 的 `getPendingKeywords()` 方法
2. 添加 `hashObjectId()` 辅助方法
3. 测试验证

---

## 📝 当前状态评估

**问题严重程度：🟡 中等**

**实际影响：**
- 在2个Worker正常运行时，大部分情况下不会重复（两个Worker同步启动）
- 但如果一个Worker重启，或处理速度差异大，可能出现重复
- 重复处理不会导致错误，但会浪费资源和API配额

**建议：**
- ✅ 立即实施方案1（基于ObjectId哈希分片）
- ✅ 简单、高效、100%解决问题

---

**结论：** 当前实现在特定场景下**会出现重复处理**，建议采用基于ObjectId哈希分片方案彻底解决。

---

## ✅ 修复实施记录

**修复日期:** 2025-11-16  
**修复方案:** 基于ObjectId哈希分片

**修改文件:**
- `modules/KeywordManager/index.js`

**核心改动:**

```javascript
// 原实现（基于数组索引，不稳定）
keywords = keywords.filter((kw, index) => 
    index % totalWorkers === workerIndex
);

// 新实现（基于ObjectId哈希，稳定分片）
keywords = keywords.filter(kw => {
    const hash = this.hashObjectId(kw._id);
    return (hash % totalWorkers) === workerIndex;
});

// 新增哈希方法
hashObjectId(objectId) {
    const idStr = objectId.toString();
    let hash = 0;
    for (let i = 0; i < idStr.length; i++) {
        hash = ((hash << 5) - hash) + idStr.charCodeAt(i);
        hash = hash & hash;
    }
    return Math.abs(hash);
}
```

**修复效果:**
- ✅ 100%避免重复处理
- ✅ 同一关键词永远由同一Worker处理
- ✅ 不受查询时机和列表变化影响
- ✅ 性能无影响（哈希计算极快）

**重启要求:**
- 需要重启所有Worker实例以应用修复

