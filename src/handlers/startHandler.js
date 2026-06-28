const { User } = require('../models');

module.exports = (bot, groupHandler) => {
    return {
        handleStart: async (msg) => {
            const chatId = msg.chat.id;
            console.log(`🔔 /start от ${chatId}`);
            
            try {
                await User.findOrCreate({
                    where: { telegramId: chatId },
                    defaults: {
                        firstName: msg.from.first_name || 'Пользователь',
                        username: msg.from.username || null,
                        role: 'user',
                        notificationsEnabled: true
                    }
                });
                
                const keyboard = await groupHandler.getGroupsKeyboard();
                await bot.sendMessage(
                    chatId,
                    '📚 *Добро пожаловать!*\n\nВыберите группу для работы:',
                    { reply_markup: keyboard, parse_mode: 'Markdown' }
                );
            } catch (error) {
                console.error('❌ Ошибка /start:', error);
                await bot.sendMessage(chatId, '❌ Произошла ошибка. Попробуйте позже.');
            }
        }
    };
};