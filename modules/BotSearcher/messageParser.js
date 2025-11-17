/**
 * MessageParser - 消息解析模块
 * 
 * 职责：从机器人消息中提取频道链接
 * 来源：
 * 1. 消息实体（entities）- 隐藏链接（最重要）
 * 2. 消息文本 - @username 和 t.me/ 链接
 * 3. 按钮 - URL 按钮中的链接
 */

/**
 * 从消息实体中提取频道链接（⭐⭐⭐ 最重要！）
 * Telegram 消息中的隐藏链接存储在 entities 中
 * 例如：显示 "珠海🔥【客】"，实际链接到 t.me/xxx
 */
function extractChannelsFromEntities(message) {
    const channels = new Set();
    
    if (!message.entities || message.entities.length === 0) {
        return Array.from(channels);
    }
    
    // 遍历所有消息实体
    for (const entity of message.entities) {
        // MessageEntityTextUrl: 隐藏链接（⭐ 主要来源）
        if (entity.className === 'MessageEntityTextUrl' && entity.url) {
            const urlMatch = entity.url.match(/t\.me\/([a-zA-Z0-9_]+)/);
            if (urlMatch) {
                const username = urlMatch[1].toLowerCase();
                if (isValidUsername(username)) {
                    channels.add(username);
                }
            }
        }
        
        // MessageEntityUrl: 纯链接（显示的就是链接）
        else if (entity.className === 'MessageEntityUrl') {
            const text = message.message.substring(entity.offset, entity.offset + entity.length);
            const urlMatch = text.match(/t\.me\/([a-zA-Z0-9_]+)/);
            if (urlMatch) {
                const username = urlMatch[1].toLowerCase();
                if (isValidUsername(username)) {
                    channels.add(username);
                }
            }
        }
        
        // MessageEntityMention: @username
        else if (entity.className === 'MessageEntityMention') {
            const mention = message.message.substring(entity.offset, entity.offset + entity.length);
            const username = mention.replace('@', '').toLowerCase();
            if (isValidUsername(username)) {
                channels.add(username);
            }
        }
    }
    
    return Array.from(channels);
}

/**
 * 从消息文本中提取频道用户名
 */
function extractChannelsFromText(text) {
    const channels = new Set();
    
    // 匹配 @username 格式
    const atRegex = /@(\w+)/g;
    let match;
    while ((match = atRegex.exec(text)) !== null) {
        const username = match[1].toLowerCase();
        if (isValidUsername(username)) {
            channels.add(username);
        }
    }
    
    // 匹配 t.me/username 格式
    const linkRegex = /t\.me\/(\w+)/g;
    while ((match = linkRegex.exec(text)) !== null) {
        const username = match[1].toLowerCase();
        if (isValidUsername(username)) {
            channels.add(username);
        }
    }
    
    return Array.from(channels);
}

/**
 * 从按钮中提取频道链接
 * @cjsy 机器人的频道链接在按钮的 URL 中
 */
function extractChannelsFromButtons(replyMarkup) {
    const channels = new Set();
    
    if (!replyMarkup || replyMarkup.className !== 'ReplyInlineMarkup') {
        return Array.from(channels);
    }
    
    for (const row of replyMarkup.rows) {
        for (const button of row.buttons) {
            // 检查按钮类型
            if (button.className === 'KeyboardButtonUrl' && button.url) {
                // URL 按钮，提取链接
                const urlMatch = button.url.match(/t\.me\/([a-zA-Z0-9_]+)/);
                if (urlMatch) {
                    const username = urlMatch[1].toLowerCase();
                    if (isValidUsername(username)) {
                        channels.add(username);
                    }
                }
            } else if (button.text) {
                // 从按钮文本提取 @username
                const textMatch = button.text.match(/@([a-zA-Z0-9_]+)/);
                if (textMatch) {
                    const username = textMatch[1].toLowerCase();
                    if (isValidUsername(username)) {
                        channels.add(username);
                    }
                }
            }
        }
    }
    
    return Array.from(channels);
}

/**
 * 验证用户名是否有效
 * 过滤掉机器人和常见的搜索机器人
 */
function isValidUsername(username) {
    if (!username) return false;
    
    // 过滤常见的搜索机器人
    const blacklist = [
        'cjsy',
        'cjsycnbot',
        'tgchannelsbot',
        'zh_cn_bot',
    ];
    
    if (blacklist.includes(username.toLowerCase())) {
        return false;
    }
    
    // 过滤掉所有包含 bot 的用户名（通常是机器人）
    if (username.toLowerCase().includes('bot')) {
        return false;
    }
    
    return true;
}

/**
 * 从消息中提取所有频道（综合三个来源）
 */
function extractAllChannels(message) {
    const entityChannels = extractChannelsFromEntities(message);  // ⭐ 最重要！隐藏链接
    const textChannels = extractChannelsFromText(message.message); // 文本中的 @username
    const buttonChannels = message.replyMarkup ? extractChannelsFromButtons(message.replyMarkup) : []; // 按钮链接
    
    // 合并去重
    const allChannels = [...new Set([...entityChannels, ...textChannels, ...buttonChannels])];
    
    return {
        allChannels,
        entityChannels,
        textChannels,
        buttonChannels,
    };
}

module.exports = {
    extractChannelsFromEntities,
    extractChannelsFromText,
    extractChannelsFromButtons,
    extractAllChannels,
    isValidUsername,
};

