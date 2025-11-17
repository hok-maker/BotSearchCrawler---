/**
 * BotSearcher - 机器人搜索模块
 * 
 * 职责：
 * 1. 与搜索机器人交互（发送关键词）
 * 2. 提取频道链接（从消息实体、文本、按钮）
 * 3. 自动翻页（点击"下一页"按钮）
 * 4. 保存频道到数据库
 */

const { Api } = require('telegram');
const { extractAllChannels } = require('./messageParser');

class BotSearcher {
    constructor(db, options = {}) {
        this.db = db;
        this.channelsCollection = db.channels;  // ⭐ 使用 db6 中定义的集合
        
        // 配置
        this.config = {
            maxPages: options.maxPages || 50,           // 最多翻页数
            waitAfterSend: options.waitAfterSend || 3000,      // 发送后等待（毫秒）
            waitAfterClick: options.waitAfterClick || 5000,    // 点击按钮后等待（毫秒）
            waitBetweenPages: options.waitBetweenPages || 3000, // 翻页间隔（毫秒）
        };
    }

    /**
     * 睡眠函数
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * 与搜索机器人交互
     * @param {TelegramClient} client - Telegram 客户端
     * @param {String} botUsername - 机器人用户名
     * @param {String} keyword - 搜索关键词
     * @returns {Object} 搜索结果
     */
    async searchWithBot(client, botUsername, keyword) {
        console.log(`\n🤖 机器人: @${botUsername}`);
        console.log(`🔍 关键词: "${keyword}"`);
        
        try {
            // 1. 获取机器人实体
            const botEntity = await this.getBotEntity(client, botUsername);
            
            // 2. 发送关键词
            console.log(`📤 发送关键词...`);
            await client.sendMessage(botEntity, { message: keyword });
            await this.sleep(this.config.waitAfterSend);
            
            // 3. 提取频道（自动翻页）
            const channels = await this.extractChannelsWithPagination(client, botEntity, keyword);
            
            console.log(`\n✅ 搜索完成！`);
            console.log(`   📄 总页数: ${channels.pageCount}`);
            console.log(`   🔗 总频道数: ${channels.total}`);
            
            return {
                success: true,
                channels: channels.list,
                total: channels.total,
                pageCount: channels.pageCount,
            };
            
        } catch (error) {
            console.error(`❌ 搜索失败: ${error.message}`);
            
            return {
                success: false,
                channels: [],
                total: 0,
                pageCount: 0,
                error: error.message,
            };
        }
    }

    /**
     * 获取机器人实体
     */
    async getBotEntity(client, botUsername) {
        console.log(`🔍 正在查找机器人...`);
        
        try {
            // 尝试直接获取
            const botEntity = await client.getEntity(botUsername);
            console.log(`   ✅ 找到机器人: @${botEntity.username} (ID: ${botEntity.id})`);
            return botEntity;
            
        } catch (error) {
            // 如果失败，尝试通过搜索
            console.log(`   ⚠️  直接获取失败，尝试搜索...`);
            
            const result = await client.invoke(
                new Api.contacts.Search({
                    q: botUsername,
                    limit: 10
                })
            );
            
            if (result.users && result.users.length > 0) {
                const botEntity = result.users[0];
                console.log(`   ✅ 通过搜索找到: @${botEntity.username} (ID: ${botEntity.id})`);
                return botEntity;
            }
            
            throw new Error(
                `无法找到机器人 @${botUsername}\n\n` +
                `💡 解决方法：\n` +
                `1. 在 Telegram 中搜索 @${botUsername}\n` +
                `2. 点击机器人并发送 /start\n` +
                `3. 然后重新运行程序\n`
            );
        }
    }

    /**
     * 提取频道（带自动翻页）
     */
    async extractChannelsWithPagination(client, botEntity, keyword) {
        const allChannels = new Set();
        let pageCount = 0;
        let hasNextPage = true;
        
        while (hasNextPage && pageCount < this.config.maxPages) {
            pageCount++;
            console.log(`\n📄 第 ${pageCount} 页`);
            
            // 1. 获取最新消息
            const messages = await client.getMessages(botEntity, { limit: 1 });
            
            if (!messages || messages.length === 0) {
                console.log('   ⚠️  没有收到消息');
                break;
            }
            
            const msg = messages[0];
            console.log(`   📨 消息ID: ${msg.id}`);
            
            // 2. 提取频道
            const extracted = extractAllChannels(msg);
            const channels = extracted.allChannels;
            
            console.log(`   🔗 本页找到 ${channels.length} 个频道 (实体: ${extracted.entityChannels.length}, 文本: ${extracted.textChannels.length}, 按钮: ${extracted.buttonChannels.length})`);
            
            // 3. 添加到总集合
            let newCount = 0;
            channels.forEach(ch => {
                if (!allChannels.has(ch)) {
                    allChannels.add(ch);
                    newCount++;
                }
            });
            
            if (newCount > 0) {
                console.log(`   ✨ 新增 ${newCount} 个频道`);
            }
            console.log(`   📊 累计: ${allChannels.size} 个频道`);
            
            // 4. 查找并点击"下一页"按钮
            hasNextPage = await this.clickNextPageButton(client, msg, botEntity);
            
            // 5. 安全延迟
            if (hasNextPage) {
                await this.sleep(this.config.waitBetweenPages);
            }
        }
        
        return {
            list: Array.from(allChannels),
            total: allChannels.size,
            pageCount,
        };
    }

    /**
     * 点击"下一页"按钮
     */
    async clickNextPageButton(client, msg, botEntity) {
        if (!msg.replyMarkup || msg.replyMarkup.className !== 'ReplyInlineMarkup') {
            console.log(`   ⚠️  消息没有按钮`);
            return false;
        }
        
        // 查找"下一页"按钮
        for (const row of msg.replyMarkup.rows) {
            for (const button of row.buttons) {
                const buttonText = button.text.toLowerCase();
                const isNextButton = 
                    buttonText.includes('下一页') || 
                    buttonText.includes('next') || 
                    buttonText.includes('➡️') ||
                    buttonText.includes('》') ||
                    buttonText.includes('>');
                
                if (isNextButton && button.className === 'KeyboardButtonCallback') {
                    console.log(`   ⏭️  点击"${button.text}"按钮...`);
                    
                    try {
                        await client.invoke(
                            new Api.messages.GetBotCallbackAnswer({
                                peer: botEntity,
                                msgId: msg.id,
                                data: button.data
                            })
                        );
                        
                        console.log(`   ✅ 按钮点击成功`);
                        await this.sleep(this.config.waitAfterClick);
                        return true;
                        
                    } catch (error) {
                        // 如果是超时错误，继续尝试翻页
                        if (error.message.includes('TIMEOUT') || error.message.includes('BOT_RESPONSE_TIMEOUT')) {
                            console.log(`   ⚠️  机器人响应超时，尝试继续...`);
                            await this.sleep(this.config.waitAfterClick);
                            return true;
                        }
                        
                        console.error(`   ❌ 点击按钮失败: ${error.message}`);
                        return false;
                    }
                }
            }
        }
        
        console.log(`   ✋ 没有找到"下一页"按钮，搜索结束`);
        return false;
    }

    /**
     * 保存频道到数据库
     * @param {Array} channels - 频道用户名列表
     * @param {String} keyword - 搜索关键词
     * @param {String} botUsername - 机器人用户名
     * @returns {Object} 保存结果统计
     */
    async saveChannelsToDatabase(channels, keyword, botUsername) {
        console.log(`\n💾 保存 ${channels.length} 个频道到数据库...`);
        
        let newCount = 0;
        let existingCount = 0;
        
        for (const username of channels) {
            try {
                const result = await this.channelsCollection.updateOne(
                    { username },
                    {
                        $setOnInsert: {
                            username,
                            entityType: 'channel',
                            
                            // === PreviewCrawler 负责的字段（初始化为 null）===
                            name: null,
                            description: null,
                            avatar: null,
                            
                            // ⭐ 统计信息（growth 嵌套在 stats 下）
                            stats: {
                                members: null,
                                memberHistory: [],
                            growth: {
                                    last7Days: 0,
                                    last30Days: 0,
                                    avgDailyGrowth: 0,
                                    growthRate: 0,
                                    isGrowing: false,
                                    lastCalculated: null
                                }
                            },
                            
                            // ⭐ 权重（初始化为 0，而非 null）
                            weight: {
                                value: 0,
                                baseWeight: 0,
                                growthBonus: 0,
                                abnormalPenalty: 0,
                                lastCalculated: null,
                                calculationReason: null
                            },
                            
                            // === NetworkCrawler 负责的字段（初始化为空）===
                            discoveredLinks: [],
                            
                            crawlState: {
                                lastMessageId: null,
                                lastCrawlTime: null,
                                isIndexChannel: null,
                                totalMessagesRead: null
                            },
                            
                            quality: {
                                discoveredChannels: 0,
                                qualityScore: 0,
                                lastCalculated: null
                            },
                            
                            // === 元数据（统一使用 meta）===
                            meta: {
                                firstDiscoveredAt: new Date(),
                                firstDiscoveredFrom: `bot_search_${botUsername}`,
                                isActive: true,
                                lastNetworkCrawl: null,
                                // ⭐ PreviewCrawler 状态跟踪（完整结构）
                                previewCrawl: {
                                    lastChecked: null,
                                    lastSuccess: null,
                                    consecutiveFailures: 0
                                },
                                // BotSearchCrawler 特有字段
                                searchKeyword: keyword,
                                searchBot: botUsername
                            },
                            
                            // === 数据源标记 ===
                            dataSources: {
                                networkCrawler: {
                                    hasData: false,
                                    lastCrawl: null
                                },
                                previewPage: {
                                    hasData: false,
                                    lastCrawl: null,
                                    firstUpdate: null,
                                    hasAvatar: false
                                }
                            },
                            
                            lastChecked: null,
                            
                            createdAt: new Date(),
                        },
                        $set: {
                            updatedAt: new Date()
                        }
                    },
                    { upsert: true }
                );
                
                if (result.upsertedCount > 0) {
                    newCount++;
                } else {
                    existingCount++;
                }
                
            } catch (error) {
                console.error(`   ❌ 保存 @${username} 失败: ${error.message}`);
            }
        }
        
        console.log(`\n💾 保存完成！`);
        console.log(`   ✅ 新增: ${newCount} 个`);
        console.log(`   📋 已存在: ${existingCount} 个`);
        
        return { newCount, existingCount };
    }
}

module.exports = BotSearcher;

