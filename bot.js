/**
 * BotSearchCrawler - 机器人搜索爬虫
 * 使用关键词在导航机器人中搜索频道/群组
 */

const { MTProtoManager } = require('./lifecycleManager/MTProto');
const { connectDB6, db6 } = require('./db/db6_crawler');
const Scheduler = require('./modules/Scheduler');
require("dotenv").config();

// 全局变量
global.mtproto = null;
global.db6_crawler = null;
global.scheduler = null;

/**
 * 初始化系统
 */
async function initialize() {
    console.log('\n' + '='.repeat(70));
    console.log('🤖 BotSearchCrawler - 机器人搜索爬虫');
    console.log('='.repeat(70));
    
    // 显示Worker信息
    const workerIndex = parseInt(process.env.WORKER_INDEX);
    const totalWorkers = parseInt(process.env.TOTAL_WORKERS) || 1;
    
    if (!isNaN(workerIndex) && totalWorkers > 1) {
        console.log(`👷 多Worker模式: Worker ${workerIndex} / 共 ${totalWorkers} 个`);
    } else {
        console.log(`📦 单Worker模式`);
    }
    console.log('='.repeat(70) + '\n');

    try {
        // 1. 连接数据库
        console.log('🔧 连接数据库...');
        await connectDB6();
        global.db6_crawler = db6;
        console.log('✅ 数据库连接成功\n');

        // 2. 初始化账号池（TAG=BotSearch）
        console.log('🔧 初始化账号池 (TAG=BotSearch)...');
        const mtproto = new MTProtoManager();
        await mtproto.loadAccountsFromDatabase(db6);
        
        if (mtproto.accounts.length === 0) {
            throw new Error('没有可用账号！请确保已添加 TAG=BotSearch 的账号');
        }
        
        await mtproto.initializeAll();
        global.mtproto = mtproto;
        console.log(`✅ 加载 ${mtproto.accounts.length} 个账号\n`);

        // 3. 解析搜索机器人列表
        const searchBotsStr = process.env.SEARCH_BOTS || 'CJSY';
        const searchBots = searchBotsStr
            .split(',')
            .map(s => s.trim())
            .filter(s => s.length > 0);
        
        if (searchBots.length === 0) {
            throw new Error('未配置搜索机器人！请在 .env 中设置 SEARCH_BOTS');
        }

        // 4. 创建调度器
        console.log('🔧 初始化调度器...\n');
        
        const schedulerConfig = {
            checkInterval: parseInt(process.env.CHECK_INTERVAL_SECONDS || '60') * 1000,  // 检查间隔（秒）
            keywordSearchInterval: parseInt(process.env.KEYWORD_SEARCH_INTERVAL_HOURS || '24') * 60 * 60 * 1000,  // 关键词搜索间隔（小时）
            searchBots: searchBots,  // ⭐ 搜索机器人列表
            botSearcher: {
                maxPages: parseInt(process.env.MAX_PAGES || '50'),            // 最多翻页数
                waitAfterSend: parseInt(process.env.WAIT_AFTER_SEND || '3000'),        // 发送后等待（毫秒）
                waitAfterClick: parseInt(process.env.WAIT_AFTER_CLICK || '5000'),      // 点击按钮后等待（毫秒）
                waitBetweenPages: parseInt(process.env.WAIT_BETWEEN_PAGES || '3000'),  // 翻页间隔（毫秒）
            }
        };

        console.log('⚙️  调度器配置：');
        console.log(`   🤖 搜索机器人: ${searchBots.length} 个`);
        console.log(`      ${searchBots.map(b => `@${b}`).join(', ')}`);
        console.log(`   ⏱️  检查间隔: ${process.env.CHECK_INTERVAL_SECONDS || '60'} 秒`);
        console.log(`   🔄 关键词搜索间隔: ${process.env.KEYWORD_SEARCH_INTERVAL_HOURS || '24'} 小时`);
        console.log(`   📄 最多翻页数: ${process.env.MAX_PAGES || '50'}`);
        console.log(`   ⏳ 发送后等待: ${process.env.WAIT_AFTER_SEND || '3000'} 毫秒`);
        console.log(`   ⏳ 点击后等待: ${process.env.WAIT_AFTER_CLICK || '5000'} 毫秒`);
        console.log(`   ⏳ 翻页间隔: ${process.env.WAIT_BETWEEN_PAGES || '3000'} 毫秒\n`);

        const scheduler = new Scheduler(global.db6_crawler, global.mtproto, schedulerConfig);
        global.scheduler = scheduler;

        // 4. 启动调度器（持续运行，不会退出）
        await scheduler.start();

    } catch (error) {
        console.error('\n❌ 系统启动失败:', error);
        console.error(error.stack);
        await cleanup();
        process.exit(1);
    }
}

/**
 * 清理资源
 */
async function cleanup() {
    console.log('\n🧹 清理资源...');

    try {
        // 停止调度器
        if (global.scheduler) {
            global.scheduler.stop();
            global.scheduler.printStats();
        }

        // 断开所有账号
        if (global.mtproto) {
            await global.mtproto.disconnectAll();
        }

        console.log('✅ 清理完成\n');
    } catch (error) {
        console.error('清理资源时出错:', error.message);
    }
}

// 处理退出信号
process.once("SIGINT", async () => {
    console.log('\n\n⚠️  收到退出信号 (SIGINT)...');
    await cleanup();
    process.exit(0);
});

process.once("SIGTERM", async () => {
    console.log('\n\n⚠️  收到退出信号 (SIGTERM)...');
    await cleanup();
    process.exit(0);
});

// ########################  启动程序  ########################
if (require.main === module) {
    initialize().catch(async (error) => {
        console.error('❌ 程序异常:', error);
        await cleanup();
        process.exit(1);
    });
}

module.exports = {
    initialize,
    cleanup
};
