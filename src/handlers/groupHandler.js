const { Group, Subject, GroupRequest, User } = require('../models');
const { PAGE_SIZE } = require('../utils/constants');

module.exports = (bot) => {
    const tempData = {};
    
    // ============================
    // КЛАВИАТУРА С ГРУППАМИ (с пагинацией)
    // ============================
    async function getGroupsKeyboard(page = 0) {
        const groups = await Group.findAll({
            where: { isActive: true },
            offset: page * PAGE_SIZE,
            limit: PAGE_SIZE
        });
        const total = await Group.count({ where: { isActive: true } });
        const totalPages = Math.ceil(total / PAGE_SIZE);
        
        const keyboard = { inline_keyboard: [] };
        
        if (groups.length === 0) {
            keyboard.inline_keyboard.push([
                { text: '📭 Нет групп. Создайте первую!', callback_data: 'noop' }
            ]);
        } else {
            groups.forEach(group => {
                keyboard.inline_keyboard.push([
                    { text: `📚 ${group.name}`, callback_data: `group_select_${group.id}` }
                ]);
            });
        }
        
        // Пагинация
        const navRow = [];
        if (page > 0) navRow.push({ text: '◀️ Назад', callback_data: `group_page_${page - 1}` });
        navRow.push({ text: `${page + 1}/${totalPages || 1}`, callback_data: 'noop' });
        if (page < totalPages - 1) navRow.push({ text: 'Вперед ▶️', callback_data: `group_page_${page + 1}` });
        if (navRow.length > 0) keyboard.inline_keyboard.push(navRow);
        
        keyboard.inline_keyboard.push([
            { text: '➕ Добавить группу', callback_data: 'group_add_request' },
            { text: '⏳ Ожидают добавление', callback_data: 'group_pending_requests' }
        ]);
        
        return keyboard;
    }
    
    // ============================
    // ВЫБОР ГРУППЫ
    // ============================
    async function handleGroupSelection(chatId, groupId, user) {
        const group = await Group.findByPk(groupId, {
            include: [{ model: Subject }]
        });
        
        if (!group) {
            await bot.sendMessage(chatId, '❌ Группа не найдена');
            return;
        }
        
        const keyboard = {
            inline_keyboard: [
                [{ text: '📋 Список задач', callback_data: `task_list_${groupId}` }],
                [{ text: '🖼️ Задачи картинкой', callback_data: `task_image_${groupId}` }],
                [{ text: '➕ Добавить задачу', callback_data: `task_add_start_${groupId}` }],
                [{ text: '✅ Отметить выполненное', callback_data: `task_complete_${groupId}` }],
                [{ text: '📅 Расписание', callback_data: `schedule_${groupId}` }],
                [{ text: '⚙️ Настройки', callback_data: `settings_${groupId}` }],
                [{ text: '🔙 Назад к группам', callback_data: 'back_to_groups' }]
            ]
        };
        
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        if (isCuratorOrAdmin) {
            keyboard.inline_keyboard.splice(4, 0, [
                { text: '📢 Отправить уведомление группе', callback_data: `notify_group_${groupId}` }
            ]);
            keyboard.inline_keyboard.splice(5, 0, [
                { text: '📚 Управление предметами', callback_data: `manage_subjects_${groupId}` }
            ]);
            keyboard.inline_keyboard.splice(6, 0, [
                { text: '📅 Управление расписанием', callback_data: `schedule_manage_${groupId}` }
            ]);
        }
        
        if (user.role === 'admin') {
            keyboard.inline_keyboard.splice(7, 0, [
                { text: '👑 Управление ролями', callback_data: `admin_roles_${groupId}` }
            ]);
        }
        
        const subjectsText = group.Subjects.length > 0
            ? group.Subjects.map(s => s.name).join(', ')
            : 'нет предметов';
        
        await bot.sendMessage(
            chatId,
            `📚 *Группа: ${group.name}*\n${group.description || ''}\n\n📖 Предметы: ${subjectsText}`,
            { reply_markup: keyboard, parse_mode: 'Markdown' }
        );
    }
    
    // ============================
    // ДОБАВЛЕНИЕ ГРУППЫ
    // ============================
    async function handleAddGroupRequest(chatId) {
        tempData[chatId] = { step: 'group_name' };
        await bot.sendMessage(
            chatId,
            '✏️ Введите название новой группы:',
            { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
        );
    }
    
    async function handleAddGroupText(chatId, text, user) {
        if (tempData[chatId] && tempData[chatId].step === 'group_name') {
            tempData[chatId].name = text;
            tempData[chatId].step = 'group_description';
            await bot.sendMessage(
                chatId,
                '✏️ Введите описание группы (или "-" для пропуска):',
                { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return true;
        }
        
        if (tempData[chatId] && tempData[chatId].step === 'group_description') {
            const description = text === '-' ? '' : text;
            const groupName = tempData[chatId].name;
            
            await GroupRequest.create({
                name: groupName,
                description: description,
                userId: user.id,
                status: 'pending'
            });
            
            delete tempData[chatId];
            
            await bot.sendMessage(
                chatId,
                `✅ Заявка на создание группы *"${groupName}"* отправлена!`,
                { parse_mode: 'Markdown' }
            );
            
            const admins = await User.findAll({ where: { role: 'admin' } });
            for (const admin of admins) {
                await bot.sendMessage(
                    admin.telegramId,
                    `📢 Новая заявка на создание группы *"${groupName}"*!`
                );
            }
            return true;
        }
        return false;
    }
    
    // ============================
    // ОЖИДАЮЩИЕ ЗАЯВКИ
    // ============================
    async function handlePendingRequests(chatId, user) {
        if (user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только администратор');
            return;
        }
        
        const requests = await GroupRequest.findAll({
            where: { status: 'pending' },
            include: [{ model: User }]
        });
        
        if (requests.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет заявок');
            return;
        }
        
        for (const req of requests) {
            const keyboard = {
                inline_keyboard: [
                    [
                        { text: '✅ Принять', callback_data: `group_request_approve_${req.id}` },
                        { text: '❌ Отклонить', callback_data: `group_request_reject_${req.id}` }
                    ]
                ]
            };
            await bot.sendMessage(
                chatId,
                `📝 *Заявка #${req.id}*\nНазвание: *${req.name}*\nОт: ${req.User.firstName || 'пользователь'}`,
                { reply_markup: keyboard, parse_mode: 'Markdown' }
            );
        }
    }
    
    // ============================
    // МОДЕРАЦИЯ ЗАЯВКИ
    // ============================
    async function handleGroupRequestModeration(chatId, data) {
        const parts = data.split('_');
        const action = parts[2];
        const requestId = parseInt(parts[3]);
        
        const request = await GroupRequest.findByPk(requestId, {
            include: [{ model: User }]
        });
        
        if (!request) {
            await bot.sendMessage(chatId, '❌ Заявка не найдена');
            return;
        }
        
        if (action === 'approve') {
            const group = await Group.create({
                name: request.name,
                description: request.description,
                isActive: true
            });
            
            await request.User.addGroup(group, { through: { role: 'curator' } });
            
            request.status = 'approved';
            await request.save();
            
            await bot.sendMessage(chatId, `✅ Группа "${request.name}" создана!`);
            await bot.sendMessage(
                request.User.telegramId,
                `✅ Ваша заявка на создание группы "${request.name}" одобрена!`
            );
        } else {
            request.status = 'rejected';
            await request.save();
            await bot.sendMessage(chatId, `❌ Заявка "${request.name}" отклонена`);
            await bot.sendMessage(
                request.User.telegramId,
                `❌ Ваша заявка на создание группы "${request.name}" отклонена`
            );
        }
    }
    
    // ============================
    // ОТМЕНА ДЕЙСТВИЯ
    // ============================
    function cancelAction(chatId) {
        delete tempData[chatId];
    }
    
    function getTempData(chatId) {
        return tempData[chatId];
    }
    
    return {
        getGroupsKeyboard,
        handleGroupSelection,
        handleAddGroupRequest,
        handleAddGroupText,
        handlePendingRequests,
        handleGroupRequestModeration,
        cancelAction,
        getTempData,
        tempData
    };
};

// Вспомогательная функция (будет доступна глобально)
async function isCurator(telegramId, groupId) {
    const { User } = require('../models');
    const user = await User.findOne({ where: { telegramId } });
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.role !== 'curator') return false;
    const groups = await user.getGroups({ where: { id: groupId } });
    return groups.length > 0;
}