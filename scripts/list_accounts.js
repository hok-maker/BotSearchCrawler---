/**
 * 查看数据库中的所有账户
 * 
 * 使用方法: node scripts/list_accounts.js
 */

require('dotenv').config();
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = '06_DB_crawler';

async function listAccounts() {
    console.log('\n' + '='.repeat(70));
    console.log('📋 数据库账户列表');
    console.log('='.repeat(70) + '\n');
    
    try {
        const client = new MongoClient(MONGODB_URI);
        await client.connect();
        const db = client.db(DB_NAME);
        const collection = db.collection('accounts');
        
        const accounts = await collection.find({}).toArray();
        
        if (accounts.length === 0) {
            console.log('⚠️  数据库中没有账户\n');
        } else {
            console.log(`✅ 找到 ${accounts.length} 个账户:\n`);
            
            accounts.forEach((account, index) => {
                console.log(`[${index + 1}] ${account.name}`);
                console.log(`    📞 手机号: ${account.credentials?.phone}`);
                console.log(`    🏷️  分配给: ${account.assignedTo}`);
                console.log(`    👷 Worker: ${account.isShared ? '共享账号' : `Worker ${account.workerIndex}`}`);
                console.log(`    📊 状态: ${account.status?.isActive ? '✅ 活跃' : '❌ 未激活'}`);
                console.log(`    📈 请求数: ${account.stats?.totalRequests || 0} (成功: ${account.stats?.successfulRequests || 0}, 失败: ${account.stats?.failedRequests || 0})`);
                console.log(`    📝 备注: ${account.meta?.note || '无'}`);
                console.log('');
            });
        }
        
        await client.close();
        console.log('='.repeat(70) + '\n');
        
    } catch (error) {
        console.error('\n❌ 查询失败:', error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    listAccounts().catch(error => {
        console.error('❌ 程序异常:', error);
        process.exit(1);
    });
}

module.exports = { listAccounts };

