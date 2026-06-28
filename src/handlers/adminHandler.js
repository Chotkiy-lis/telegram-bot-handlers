const { User, Group } = require('../models');

async function isCurator(telegramId, groupId) {
    const user = await User.findOne({ where: { telegramId } });
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.role !== 'curator') return false;
    const groups = await user.getGroups({ where: { id: groupId } });
    return groups.length > 0;
}

module.exports = (bot, groupHandler) => {
    const tempData = groupHandler.tempData;
    
    // ============================
    // УПРАВЛЕНИЕ РОЛЯМИ
    // ============================
    async function handleAdminRoles(chatId, groupId, user) {
        if (user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только администратор');
            return;
        }
        
        const group = await Group.findByPk(groupId, {
            include: [{ model: User }]
        });
        
        if (!group) {
            await bot.sendMessage(chatId, '❌ Группа не найдена');
            return;
        }
        
        const keyboard = { inline_keyboard: [] };
        group.Users.forEach(u => {
            keyboard.inline_keyboard.push([
                { text: `${u.firstName || u.username} (${u.role})`,
                    callback_data: `admin_role_user_${u.id}_${groupId}` }
            ]);
        });
        
        await bot.sendMessage(chatId, `👥 *Пользователи группы "${group.name}":*`, {
            reply_markup: keyboard,
            parse_mode: 'Markdown'
        });
    }
    
    // ============================
    // ВЫБОР РОЛИ ДЛЯ ПОЛЬЗОВАТЕЛЯ
    // ============================
    async function handleAdminRoleUser(chatId, data) {
        const parts = data.split('_');
        const targetUserId = parseInt(parts[3]);
        const groupId = parseInt(parts[4]);
        
        const targetUser = await User.findByPk(targetUserId);
        
        const keyboard = {
            inline_keyboard: [
                [{ text: '👤 Участник', callback_data: `admin_role_set_${targetUserId}_${groupId}_user` }],
                [{ text: '🎯 Куратор', callback_data: `admin_role_set_${targetUserId}_${groupId}_curator` }],
                [{ text: '👑 Админ', callback_data: `admin_role_set_${targetUserId}_${groupId}_admin` }],
                [{ text: '🔙 Назад', callback_data: `admin_roles_${groupId}` }]
            ]
        };
        
        await bot.sendMessage(
            chatId,
            `Выберите роль для *${targetUser.firstName || targetUser.username}*:`,
            { reply_markup: keyboard, parse_mode: 'Markdown' }
        );
    }
    
    // ============================
    // НАЗНАЧЕНИЕ РОЛИ
    // ============================
    async function handleAdminRoleSet(chatId, data) {
        const parts = data.split('_');
        const targetUserId = parseInt(parts[3]);
        const groupId = parseInt(parts[4]);
        const role = parts[5];
        
        const targetUser = await User.findByPk(targetUserId);
        const group = await Group.findByPk(groupId);
        
        const { sequelize } = require('../models');
        const [userGroup, created] = await sequelize.models.UserGroups.findOrCreate({
            where: { UserId: targetUserId, GroupId: groupId },
            defaults: { role: role }
        });
        if (!created) {
            userGroup.role = role;
            await userGroup.save();
        }
        
        await bot.sendMessage(
            chatId,
            `✅ Роль *"${role}"* назначена для *${targetUser.firstName || targetUser.username}* в группе *"${group.name}"*`,
            { parse_mode: 'Markdown' }
        );
    }
    
    // ============================
    // ОТПРАВКА УВЕДОМЛЕНИЯ ГРУППЕ
    // ============================
    async function handleNotifyGroup(chatId, groupId, user) {
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        if (!isCuratorOrAdmin) {
            await bot.sendMessage(chatId, '⛔ Только куратор или администратор');
            return;
        }
        
        tempData[chatId] = { step: 'notify_group', groupId };
        await bot.sendMessage(
            chatId,
            '✏️ Введите сообщение для отправки всей группе:',
            { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
        );
    }
    
    // ============================
    // ОБРАБОТКА ТЕКСТА УВЕДОМЛЕНИЯ
    // ============================
    async function handleNotifyGroupText(chatId, text) {
        const data = tempData[chatId];
        if (!data || data.step !== 'notify_group') return false;
        
        const groupId = data.groupId;
        const group = await Group.findByPk(groupId);
        
        await bot.sendMessage(chatId, '⏳ Отправка уведомлений...');
        
        const users = await User.findAll({
            include: [{ model: Group, where: { id: groupId } }]
        });
        
        let sentCount = 0;
        for (const u of users) {
            if (u.telegramId === chatId) continue;
            try {
                await bot.sendMessage(
                    u.telegramId,
                    `📢 *Уведомление от куратора группы "${group.name}"*\n\n${text}`,
                    { parse_mode: 'Markdown' }
                );
                sentCount++;
            } catch (error) {
                console.error(`Не удалось отправить ${u.telegramId}:`, error.message);
            }
        }
        
        delete tempData[chatId];
        await bot.sendMessage(
            chatId,
            `✅ Уведомление отправлено ${sentCount} участникам группы *"${group.name}"*`,
            { parse_mode: 'Markdown' }
        );
        return true;
    }
    
    return {
        handleAdminRoles,
        handleAdminRoleUser,
        handleAdminRoleSet,
        handleNotifyGroup,
        handleNotifyGroupText
    };
};