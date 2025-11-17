/**
 * Scheduler - 任务调度器
 * 
 * 职责：
 * 1. 主循环（24/7 运行）
 * 2. 定时检查待搜索关键词
 * 3. 调度搜索任务（支持多机器人）
 * 4. 统计更新
 */

const KeywordManager = require('../KeywordManager');
const BotSearcher = require('../BotSearcher');

class Scheduler {
    constructor(db, accountPool, options = {}) {
        this.db = db;
        this.accountPool = accountPool;
        
        // 模块
        this.keywordManager = new KeywordManager(db, options.keywordSearchInterval);
        this.botSearcher = new BotSearcher(db, options.botSearcher || {});
        
        // 配置
        this.config = {
            checkInterval: options.checkInterval || 60000,  // 检查间隔（60秒）
            keywordSearchInterval: options.keywordSearchInterval || 86400000,  // 关键词搜索间隔（24小时）
            searchBots: options.searchBots || ['CJSY'],  // ⭐ 搜索机器人列表
            ...options
        };
        
        // 状态
        this.isRunning = false;
        this.stats = {
            totalKeywordsProcessed: 0,
            totalBotsUsed: 0,
            totalChannelsFound: 0,
            errors: 0,
        };
    }

    /**
     * 启动调度器
     */
    async start() {
        console.log('\n🚀 BotSearchCrawler 调度器启动');
        console.log('='.repeat(70));
        
        this.isRunning = true;
        
        while (this.isRunning) {
            try {
                // 1. 查询待搜索关键词
                const keywords = await this.keywordManager.getPendingKeywords();
                
                if (keywords.length === 0) {
                    console.log(`\n⏳ 暂无待搜索关键词，${this.config.checkInterval / 1000}秒后再检查...`);
                    await this.sleep(this.config.checkInterval);
                    continue;
                }
                
                console.log(`\n📋 发现 ${keywords.length} 个待搜索关键词`);
                
                // 2. 遍历每个关键词
                for (const keyword of keywords) {
                    await this.processKeyword(keyword);
                }
                
                // 3. 等待下一轮
                console.log(`\n⏳ 等待 ${this.config.checkInterval / 1000} 秒后继续...`);
                await this.sleep(this.config.checkInterval);
                
            } catch (error) {
                console.error(`\n❌ 调度器错误: ${error.message}`);
                this.stats.errors++;
                
                // 错误后等待一段时间再继续
                await this.sleep(this.config.checkInterval);
            }
        }
        
        console.log('\n🛑 调度器已停止');
    }

    /**
     * 停止调度器
     */
    stop() {
        console.log('\n⏹️  停止调度器...');
        this.isRunning = false;
    }

    /**
     * 处理单个关键词
     */
    async processKeyword(keywordDoc) {
        const startTime = Date.now();
        const keyword = keywordDoc.keyword;
        
        console.log(`\n${'='.repeat(70)}`);
        console.log(`🔍 处理关键词: "${keyword}"`);
        console.log(`${'='.repeat(70)}`);
        
        try {
            // ⭐ 使用配置中的机器人列表（不再从数据库读取）
            const bots = this.config.searchBots;
            
            if (bots.length === 0) {
                console.log(`⚠️  没有配置搜索机器人！`);
                return;
            }
            
            console.log(`🤖 使用机器人: ${bots.map(b => `@${b}`).join(', ')}`);
            
            let totalChannelsFound = 0;
            let newChannelsFound = 0;
            
            // 2. 遍历所有配置的机器人
            for (const botUsername of bots) {
                
                console.log(`\n${'─'.repeat(70)}`);
                console.log(`🤖 使用机器人: @${botUsername}`);
                
                try {
                    // 2.1 获取可用账号
                    const account = this.accountPool.getAvailableAccount();
                    
                    if (!account) {
                        console.error(`❌ 没有可用账号！`);
                        await this.keywordManager.updateBotStats(keywordDoc._id, botUsername, {
                            channelsFound: 0,
                            success: false,
                            error: '没有可用账号',
                        });
                        continue;
                    }
                    
                    console.log(`📱 使用账号: ${account.name}`);
                    
                    // 2.2 搜索频道
                    const result = await this.botSearcher.searchWithBot(
                        account.client,
                        botUsername,
                        keyword
                    );
                    
                    if (!result.success) {
                        console.error(`❌ 搜索失败: ${result.error}`);
                        continue;
                    }
                    
                    // 2.3 保存频道到数据库
                    const saveResult = await this.botSearcher.saveChannelsToDatabase(
                        result.channels,
                        keyword,
                        botUsername
                    );
                    
                    // 2.4 累计统计
                    totalChannelsFound += result.total;
                    newChannelsFound += saveResult.newCount;
                    
                    this.stats.totalBotsUsed++;
                    this.stats.totalChannelsFound += result.total;
                    
                    console.log(`\n✅ @${botUsername} 完成！`);
                    console.log(`   发现: ${result.total} 个频道`);
                    console.log(`   新增: ${saveResult.newCount} 个到数据库`);
                    
                } catch (error) {
                    console.error(`\n❌ 机器人 @${botUsername} 搜索失败: ${error.message}`);
                }
            }
            
            // 3. 更新关键词统计
            const duration = Math.floor((Date.now() - startTime) / 1000);
            
            await this.keywordManager.updateKeywordStats(keywordDoc._id, {
                totalChannelsFound,
                newChannelsFound,
                duration,
            });
            
            this.stats.totalKeywordsProcessed++;
            
            // 4. 总结
            console.log(`\n${'='.repeat(70)}`);
            console.log(`✅ 关键词 "${keyword}" 完成！`);
            console.log(`   🤖 使用机器人: ${bots.length} 个 (${bots.map(b => `@${b}`).join(', ')})`);
            console.log(`   🔗 总发现频道: ${totalChannelsFound} 个`);
            console.log(`   ✅ 新增到数据库: ${newChannelsFound} 个`);
            console.log(`   ⏱️  耗时: ${duration} 秒`);
            console.log(`${'='.repeat(70)}`);
            
        } catch (error) {
            console.error(`\n❌ 处理关键词 "${keyword}" 失败: ${error.message}`);
            this.stats.errors++;
        }
    }

    /**
     * 睡眠函数
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * 打印统计信息
     */
    printStats() {
        console.log(`\n📊 调度器统计`);
        console.log(`${'='.repeat(70)}`);
        console.log(`  关键词处理: ${this.stats.totalKeywordsProcessed} 个`);
        console.log(`  机器人使用: ${this.stats.totalBotsUsed} 次`);
        console.log(`  频道发现: ${this.stats.totalChannelsFound} 个`);
        console.log(`  错误次数: ${this.stats.errors}`);
        console.log(`${'='.repeat(70)}`);
    }
}

module.exports = Scheduler;

