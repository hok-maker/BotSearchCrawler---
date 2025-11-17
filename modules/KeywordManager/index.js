/**
 * KeywordManager - 关键词管理模块
 * 
 * 职责：
 * 1. 查询需要搜索的关键词
 * 2. 更新关键词搜索统计
 * 3. 更新机器人统计
 * 4. 计算下次搜索时间
 */

class KeywordManager {
    constructor(db, searchInterval) {
        this.db = db;
        this.collection = db.searchKeywords;  // ⭐ 使用 db6 中定义的集合
        this.searchInterval = searchInterval || 86400000;  // 默认24小时
    }

    /**
     * 查询需要搜索的关键词（支持多Worker分片）
     * @returns {Array} 待搜索的关键词列表
     */
    async getPendingKeywords() {
        const now = new Date();
        
        try {
            // 读取Worker配置
            const workerIndex = parseInt(process.env.WORKER_INDEX);
            const totalWorkers = parseInt(process.env.TOTAL_WORKERS) || 1;
            
            // 查询所有待搜索关键词
            let keywords = await this.collection
                .find({
                    status: 'active',
                    'schedule.nextSearchAt': { $lte: now }
                })
                .sort({ 
                    priority: 1,                    // 优先级 1 最高
                    'schedule.nextSearchAt': 1      // ⭐ 相同优先级下，最早到期的优先
                })
                .toArray();
            
            // 多Worker模式：基于ObjectId哈希分片（⭐ 稳定分片，避免重复处理）
            if (!isNaN(workerIndex) && totalWorkers > 1) {
                keywords = keywords.filter(kw => {
                    // 使用关键词的ObjectId进行哈希
                    const hash = this.hashObjectId(kw._id);
                    return (hash % totalWorkers) === workerIndex;
                });
                
                // 限制每个Worker每次处理的数量
                keywords = keywords.slice(0, 10);
                
                if (keywords.length > 0) {
                    console.log(`👷 Worker ${workerIndex} 分片 (哈希): 从总数中筛选出 ${keywords.length} 个关键词`);
                }
            } else {
                // 单Worker模式：限制数量
                keywords = keywords.slice(0, 10);
            }
            
            return keywords;
        } catch (error) {
            console.error('❌ 查询待搜索关键词失败:', error);
            throw error;
        }
    }

    /**
     * 将ObjectId转换为数字哈希
     * @param {ObjectId} objectId - MongoDB ObjectId
     * @returns {Number} 哈希值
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

    /**
     * 更新关键词搜索统计
     * @param {String} keywordId - 关键词ID
     * @param {Object} searchResult - 搜索结果
     */
    async updateKeywordStats(keywordId, searchResult) {
        const {
            totalChannelsFound = 0,
            newChannelsFound = 0,
            duration = 0,  // 秒
        } = searchResult;

        try {
            const keyword = await this.collection.findOne({ _id: keywordId });
            
            if (!keyword) {
                throw new Error(`关键词 ${keywordId} 不存在`);
            }

            // ⭐ 使用配置的搜索间隔
            const nextSearchAt = new Date(Date.now() + this.searchInterval);

            // 更新统计
            await this.collection.updateOne(
                { _id: keywordId },
                {
                    $set: {
                        'schedule.lastSearchAt': new Date(),
                        'schedule.nextSearchAt': nextSearchAt,
                        'stats.newChannelsLastRun': newChannelsFound,
                        'stats.lastRunDuration': duration,
                        updatedAt: new Date(),
                    },
                    $inc: {
                        'stats.totalSearches': 1,
                        'stats.totalChannelsFound': totalChannelsFound,
                    }
                }
            );

            console.log(`✅ 关键词 "${keyword.keyword}" 统计已更新`);
            console.log(`   下次搜索时间: ${nextSearchAt.toLocaleString('zh-CN')}`);

        } catch (error) {
            console.error(`❌ 更新关键词统计失败:`, error);
            throw error;
        }
    }

    // ⭐ 已移除 updateBotStats 方法 - 机器人配置现在在 .env 中
    // ⭐ 已移除 getEnabledBots 方法 - 不再需要从数据库获取机器人列表

    /**
     * 添加关键词
     * @param {String} keyword - 关键词
     * @param {Object} options - 选项
     * @returns {Object} 创建的关键词文档
     */
    async addKeyword(keyword, options = {}) {
        const {
            source = 'manual',
            priority = 5,
        } = options;

        try {
            // 检查关键词是否已存在
            const existing = await this.collection.findOne({ keyword });
            
            if (existing) {
                console.log(`⚠️  关键词 "${keyword}" 已存在`);
                return existing;
            }

            // ⭐ 简化文档结构 - 不再存储机器人列表
            const doc = {
                keyword,
                source,
                status: 'active',
                priority,
                
                schedule: {
                    lastSearchAt: null,
                    nextSearchAt: new Date(),  // 立即搜索
                },
                
                stats: {
                    totalSearches: 0,
                    totalChannelsFound: 0,
                    newChannelsLastRun: 0,
                    lastRunDuration: 0,
                },
                
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const result = await this.collection.insertOne(doc);
            doc._id = result.insertedId;

            console.log(`✅ 关键词 "${keyword}" 已添加`);
            console.log(`   将使用 .env 中配置的所有搜索机器人`);

            return doc;

        } catch (error) {
            console.error('❌ 添加关键词失败:', error);
            throw error;
        }
    }

    /**
     * 禁用关键词
     * @param {String} keyword - 关键词
     */
    async disableKeyword(keyword) {
        try {
            await this.collection.updateOne(
                { keyword },
                {
                    $set: {
                        status: 'paused',
                        updatedAt: new Date(),
                    }
                }
            );

            console.log(`✅ 关键词 "${keyword}" 已禁用`);

        } catch (error) {
            console.error('❌ 禁用关键词失败:', error);
            throw error;
        }
    }

    /**
     * 启用关键词
     * @param {String} keyword - 关键词
     */
    async enableKeyword(keyword) {
        try {
            await this.collection.updateOne(
                { keyword },
                {
                    $set: {
                        status: 'active',
                        'schedule.nextSearchAt': new Date(),  // 立即搜索
                        updatedAt: new Date(),
                    }
                }
            );

            console.log(`✅ 关键词 "${keyword}" 已启用`);

        } catch (error) {
            console.error('❌ 启用关键词失败:', error);
            throw error;
        }
    }

    /**
     * 获取所有关键词统计
     */
    async getAllKeywords() {
        try {
            const keywords = await this.collection
                .find({})
                .sort({ priority: 1, createdAt: -1 })
                .toArray();

            return keywords;

        } catch (error) {
            console.error('❌ 获取关键词列表失败:', error);
            throw error;
        }
    }
}

module.exports = KeywordManager;

