// scripts/check_missing_avatars.js
require('dotenv').config();
const { MongoClient } = require('mongodb');
const fs = require('fs').promises;
const path = require('path');
const diskConfig = require('/Volumes/.990Pro/.路径配置/disk_config.js');

// 尽量复用 env.template 的默认值
const MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27017,127.0.0.1:27018/?replicaSet=LocalRS_01';

const DB_NAME = process.env.DB_NAME || '06_DB_crawler';
const AVATAR_DIR = diskConfig.TG_CHANNEL_AVATARS;

async function main() {
  console.log('Mongo URI:', MONGODB_URI);
  console.log('DB_NAME:', DB_NAME);
  console.log('头像目录:', AVATAR_DIR, '\n');

  const client = new MongoClient(MONGODB_URI);
  await client.connect();

  try {
    const db = client.db(DB_NAME);
    const channels = db.collection('channels');

    // 有本地头像文件名（不是 URL）的频道
    const query = {
      avatar: { $exists: true, $ne: null, $not: /^http/ }
    };

    const totalWithLocalAvatar = await channels.countDocuments(query);
    console.log(`有本地头像文件名的频道总数: ${totalWithLocalAvatar}`);

    const cursor = channels.find(query, {
      projection: { username: 1, avatar: 1 }
    });

    let missingCount = 0;
    const missingSamples = [];

    while (await cursor.hasNext()) {
      const doc = await cursor.next();
      const filePath = path.join(AVATAR_DIR, doc.avatar);

      try {
        await fs.access(filePath);
        // 文件存在，跳过
      } catch {
        // 文件不存在
        missingCount++;
        if (missingSamples.length < 20) {
          missingSamples.push({
            username: doc.username,
            avatar: doc.avatar,
            filePath
          });
        }
      }
    }

    console.log(
      `\n数据库中 avatar 为本地文件名但磁盘上找不到文件的频道数量: ${missingCount}`
    );
    console.log('\n前 20 条缺失示例:');
    console.log(missingSamples);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('检查过程中出错:', err);
  process.exit(1);
});