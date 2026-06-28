const { Subject, SubjectRequest, Group, User } = require('../models');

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
    // УПРАВЛЕНИЕ ПРЕДМЕТАМИ
    // ============================
    async function handleManageSubjects(chatId, groupId, user) {
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        if (!isCuratorOrAdmin) {
            await bot.sendMessage(chatId, '⛔ Только куратор или администратор');
            return;
        }
        
        const subjects = await Subject.findAll({ where: { groupId } });
        let message = '📚 *Предметы группы:*\n\n';
        if (subjects.length === 0) {
            message += '📭 Нет предметов\n';
        } else {
            subjects.forEach((s, i) => {
                message += `${i+1}. ${s.name}\n`;
            });
        }
        
        const keyboard = {
            inline_keyboard: [
                [{ text: '➕ Добавить предмет', callback_data: `subject_add_${groupId}` }],
                [{ text: '🗑️ Удалить предмет', callback_data: `subject_delete_${groupId}` }],
                [{ text: '🔙 Назад к группе', callback_data: `group_select_${groupId}` }]
            ]
        };
        
        await bot.sendMessage(chatId, message, { reply_markup: keyboard, parse_mode: 'Markdown' });
    }
    
    // ============================
    // ДОБАВЛЕНИЕ ПРЕДМЕТА
    // ============================
    async function handleSubjectAdd(chatId, groupId, user) {
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        
        if (isCuratorOrAdmin) {
            tempData[chatId] = { step: 'subject_add_direct', groupId };
            await bot.sendMessage(chatId, '✏️ Введите название нового предмета (будет добавлен сразу):');
        } else {
            tempData[chatId] = { step: 'subject_request', groupId };
            await bot.sendMessage(chatId, '✏️ Введите название предмета для отправки заявки:');
        }
    }
    
    // ============================
    // ОБРАБОТКА ТЕКСТА ДЛЯ ПРЕДМЕТА
    // ============================
    async function handleSubjectText(chatId, text, user) {
        if (tempData[chatId] && tempData[chatId].step === 'subject_add_direct') {
            const groupId = tempData[chatId].groupId;
            
            await Subject.create({
                name: text,
                groupId: groupId
            });
            
            delete tempData[chatId];
            await bot.sendMessage(chatId, `✅ Предмет *"${text}"* добавлен!`, { parse_mode: 'Markdown' });
            
            // Показываем обновлённый список
            await handleManageSubjects(chatId, groupId, user);
            return true;
        }
        
        if (tempData[chatId] && tempData[chatId].step === 'subject_request') {
            const groupId = tempData[chatId].groupId;
            
            await SubjectRequest.create({
                name: text,
                description: '',
                status: 'pending',
                userId: user.id,
                groupId: groupId
            });
            
            delete tempData[chatId];
            await bot.sendMessage(
                chatId,
                `✅ Заявка на добавление предмета *"${text}"* отправлена на модерацию!`,
                { parse_mode: 'Markdown' }
            );
            
            // Уведомляем кураторов и админов
            const group = await Group.findByPk(groupId);
            const curators = await User.findAll({
                where: { role: 'curator' },
                include: [{ model: Group, where: { id: groupId } }]
            });
            const admins = await User.findAll({ where: { role: 'admin' } });
            
            const allManagers = [...curators, ...admins];
            for (const manager of allManagers) {
                await bot.sendMessage(
                    manager.telegramId,
                    `📢 *Новая заявка на добавление предмета!*\n\nГруппа: *${group.name}*\nПредмет: *${text}*\nОт: ${user.firstName || user.username}`,
                    { parse_mode: 'Markdown' }
                );
            }
            return true;
        }
        return false;
    }
    
    // ============================
    // УДАЛЕНИЕ ПРЕДМЕТА
    // ============================
    async function handleSubjectDelete(chatId, groupId, user) {
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        if (!isCuratorOrAdmin) {
            await bot.sendMessage(chatId, '⛔ Только куратор или администратор');
            return;
        }
        
        const subjects = await Subject.findAll({ where: { groupId } });
        
        if (subjects.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет предметов для удаления');
            return;
        }
        
        const keyboard = { inline_keyboard: [] };
        subjects.forEach(s => {
            keyboard.inline_keyboard.push([
                { text: `🗑️ ${s.name}`, callback_data: `subject_delete_do_${s.id}` }
            ]);
        });
        keyboard.inline_keyboard.push([
            { text: '❌ Отмена', callback_data: `manage_subjects_${groupId}` }
        ]);
        
        await bot.sendMessage(chatId, 'Выберите предмет для удаления:', { reply_markup: keyboard });
    }
    
    // ============================
    // УДАЛИТЬ ПРЕДМЕТ
    // ============================
    async function handleSubjectDeleteDo(chatId, subjectId) {
        const subject = await Subject.findByPk(subjectId);
        
        if (!subject) {
            await bot.sendMessage(chatId, '❌ Предмет не найден');
            return;
        }
        
        const groupId = subject.groupId;
        await subject.destroy();
        
        await bot.sendMessage(chatId, `✅ Предмет *"${subject.name}"* удалён`, { parse_mode: 'Markdown' });
    }
    
    return {
        handleManageSubjects,
        handleSubjectAdd,
        handleSubjectText,
        handleSubjectDelete,
        handleSubjectDeleteDo
    };
};