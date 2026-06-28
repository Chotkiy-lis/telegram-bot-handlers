const { User } = require('../models');

module.exports = (bot) => {
    // ============================
    // НАСТРОЙКИ
    // ============================
    async function handleSettings(chatId, groupId, user) {
        const status = user.notificationsEnabled ? '✅ Включены' : '❌ Отключены';
        
        const keyboard = {
            inline_keyboard: [
                [{ text: `🔔 Уведомления: ${status}`, callback_data: `settings_toggle_${groupId}` }],
                [{ text: '🔙 Назад к группе', callback_data: `group_select_${groupId}` }]
            ]
        };
        
        await bot.sendMessage(
            chatId,
            `⚙️ *Настройки*\n\nУведомления о дедлайнах: ${status}\n\nВы можете включить или отключить уведомления:`,
            { reply_markup: keyboard, parse_mode: 'Markdown' }
        );
    }
    
    // ============================
    // ВКЛЮЧИТЬ/ВЫКЛЮЧИТЬ УВЕДОМЛЕНИЯ
    // ============================
    async function handleSettingsToggle(chatId, groupId, user) {
        user.notificationsEnabled = !user.notificationsEnabled;
        await user.save();
        
        const status = user.notificationsEnabled ? '✅ Включены' : '❌ Отключены';
        
        const keyboard = {
            inline_keyboard: [
                [{ text: `🔔 Уведомления: ${status}`, callback_data: `settings_toggle_${groupId}` }],
                [{ text: '🔙 Назад к группе', callback_data: `group_select_${groupId}` }]
            ]
        };
        
        await bot.sendMessage(
            chatId,
            `⚙️ *Настройки обновлены*\n\nУведомления о дедлайнах: ${status}`,
            { reply_markup: keyboard, parse_mode: 'Markdown' }
        );
    }
    
    return {
        handleSettings,
        handleSettingsToggle
    };
};