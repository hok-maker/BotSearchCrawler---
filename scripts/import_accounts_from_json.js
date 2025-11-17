/**
 * 从JSON文件批量导入账户数据
 * 
 * 使用方法: node scripts/import_accounts_from_json.js <json文件路径>
 * 示例: node scripts/import_accounts_from_json.js ../06_DB_crawler.accounts.json
 */

require('dotenv').config();
const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = '06_DB_crawler';

/**
 * 从JSON文件导入账户
 */
async function importAccountsFromJson(jsonFilePath) {
    console.log('\n' + '='.repeat(70));
    console.log('📥 批量导入账户数据');
    console.log('='.repeat(70) + '\n');
    
    try {
        // 1. 读取JSON文件
        if (!fs.existsSync(jsonFilePath)) {
            throw new Error(`文件不存在: ${jsonFilePath}`);
        }
        
        console.log(`📂 读取文件: ${jsonFilePath}`);
        const fileContent = fs.readFileSync(jsonFilePath, 'utf8');
        const accounts = JSON.parse(fileContent);
        
        if (!Array.isArray(accounts) || accounts.length === 0) {
            throw new Error('JSON文件格式错误或没有账户数据');
        }
        
        console.log(`✅ 找到 ${accounts.length} 个账户\n`);
        
        // 2. 连接数据库
        console.log('🔌 连接数据库...');
        const client = new MongoClient(MONGODB_URI);
        await client.connect();
        const db = client.db(DB_NAME);
        const collection = db.collection('accounts');
        
        console.log('✅ 数据库连接成功\n');
        
        // 3. 处理每个账户
        let successCount = 0;
        let skipCount = 0;
        let errorCount = 0;
        
        for (let i = 0; i < accounts.length; i++) {
            const account = accounts[i];
            const accountName = account.name || `账户${i + 1}`;
            const phone = account.credentials?.phone || '未知';
            
            console.log(`[${i + 1}/${accounts.length}] 处理账户: ${accountName} (${phone})`);
            
            try {
                // 检查是否已存在（通过手机号）
                const existing = await collection.findOne({
                    'credentials.phone': phone
                });
                
                if (existing) {
                    console.log(`   ⚠️  账户已存在，跳过`);
                    skipCount++;
                    continue;
                }
                
                // 清理MongoDB的 _id 和 $date 字段，重新生成
                const cleanAccount = {
                    name: account.name,
                    assignedTo: account.assignedTo,
                    workerIndex: account.workerIndex,
                    isShared: account.isShared,
                    credentials: account.credentials,
                    status: {
                        ...account.status,
                        cooldownUntil: account.status.cooldownUntil?.$date 
                            ? new Date(account.status.cooldownUntil.$date) 
                            : null,
                        lastUsedAt: account.status.lastUsedAt?.$date 
                            ? new Date(account.status.lastUsedAt.$date) 
                            : null
                    },
                    stats: account.stats,
                    floodWaitHistory: account.floodWaitHistory || [],
                    meta: {
                        ...account.meta,
                        addedAt: account.meta.addedAt?.$date 
                            ? new Date(account.meta.addedAt.$date) 
                            : new Date(),
                        addedBy: account.meta.addedBy || 'json_import'
                    },
                    createdAt: account.createdAt?.$date 
                        ? new Date(account.createdAt.$date) 
                        : new Date(),
                    updatedAt: account.updatedAt?.$date 
                        ? new Date(account.updatedAt.$date) 
                        : new Date()
                };
                
                // 插入账户
                await collection.insertOne(cleanAccount);
                console.log(`   ✅ 导入成功`);
                successCount++;
                
            } catch (error) {
                console.error(`   ❌ 导入失败: ${error.message}`);
                errorCount++;
            }
        }
        
        // 4. 关闭数据库连接
        await client.close();
        
        // 5. 输出统计信息
        console.log('\n' + '='.repeat(70));
        console.log('📊 导入完成统计');
        console.log('='.repeat(70));
        console.log(`✅ 成功导入: ${successCount} 个账户`);
        console.log(`⚠️  跳过重复: ${skipCount} 个账户`);
        console.log(`❌ 导入失败: ${errorCount} 个账户`);
        console.log(`📝 总计处理: ${accounts.length} 个账户`);
        console.log('='.repeat(70) + '\n');
        
        if (successCount > 0) {
            console.log('💡 提示: 账户已成功导入数据库，现在可以启动爬虫程序使用这些账户了\n');
        }
        
    } catch (error) {
        console.error('\n❌ 导入失败:', error.message);
        console.error('\n请检查：');
        console.error('  1. JSON文件格式是否正确');
        console.error('  2. MongoDB 是否正在运行');
        console.error('  3. 数据库连接配置是否正确\n');
        
        if (error.stack) {
            console.error('\n详细错误信息:');
            console.error(error.stack);
        }
        
        process.exit(1);
    }
}

/**
 * 主函数
 */
async function main() {
    const args = process.argv.slice(2);
    
    if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
        console.log(`
📥 账户数据批量导入工具

使用方法:
  node scripts/import_accounts_from_json.js <json文件路径>

示例:
  node scripts/import_accounts_from_json.js ../06_DB_crawler.accounts.json
  node scripts/import_accounts_from_json.js /path/to/accounts.json

说明:
  - JSON文件应该是MongoDB导出的格式（数组）
  - 重复的账户（相同手机号）会自动跳过
  - 支持MongoDB的 $date 和 $oid 格式自动转换
        `);
        return;
    }
    
    const jsonFilePath = path.resolve(args[0]);
    await importAccountsFromJson(jsonFilePath);
}

// 如果直接运行此脚本
if (require.main === module) {
    main().catch(error => {
        console.error('❌ 程序异常:', error);
        process.exit(1);
    });
}

module.exports = {
    importAccountsFromJson
};

