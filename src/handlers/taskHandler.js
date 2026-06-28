const { Task, Subject } = require('../models');
const { Op } = require('sequelize');
const moment = require('moment');
const { getTaskIcon, getTaskStatusText, formatDateTime, getDateFromString } = require('../utils/helpers');

// Вспомогательная функция
async function isCurator(telegramId, groupId) {
    const { User } = require('../models');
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
    // СПИСОК ЗАДАЧ
    // ============================
    async function handleTaskList(chatId, groupId, user) {
        await bot.sendMessage(chatId, '⏳ Запрос выполняется...');
        
        const tasks = await Task.findAll({
            where: {
                groupId,
                isCompleted: false,
                [Op.or]: [
                    { userId: user.id },
                    { isGroupTask: true }
                ]
            },
            include: [{ model: Subject }],
            order: [['deadline', 'ASC']]
        });
        
        if (tasks.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет активных задач');
            return;
        }
        
        let message = '📋 *Список задач (от ближайших):*\n\n';
        tasks.forEach((task, i) => {
            const days = moment(task.deadline).diff(moment(), 'days');
            const icon = getTaskIcon(days);
            const statusText = getTaskStatusText(days);
            
            message += `${icon} ${i+1}. *${task.title}*\n`;
            message += `   📅 ${formatDateTime(task.deadline)} (${statusText})\n`;
            if (task.Subject) message += `   📚 ${task.Subject.name}\n`;
            if (task.isGroupTask) message += `   👥 Для всей группы\n`;
            message += '\n';
        });
        
        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
    }
    
    // ============================
    // ДОБАВЛЕНИЕ ЗАДАЧИ - ВЫБОР ПРЕДМЕТА
    // ============================
    async function handleTaskAddStart(chatId, groupId) {
        tempData[chatId] = { step: 'task_subject_select', groupId };
        
        const subjects = await Subject.findAll({ where: { groupId } });
        const keyboard = { inline_keyboard: [] };
        
        if (subjects.length === 0) {
            keyboard.inline_keyboard.push([
                { text: '➕ Создать предмет', callback_data: `subject_add_${groupId}` }
            ]);
            keyboard.inline_keyboard.push([
                { text: '❌ Отмена', callback_data: 'cancel' }
            ]);
            await bot.sendMessage(
                chatId,
                '📭 В группе нет предметов. Сначала создайте предмет:',
                { reply_markup: keyboard }
            );
            return;
        }
        
        subjects.forEach(subject => {
            keyboard.inline_keyboard.push([
                { text: `📚 ${subject.name}`, callback_data: `task_subject_${subject.id}_${groupId}` }
            ]);
        });
        keyboard.inline_keyboard.push([
            { text: '➕ Создать предмет', callback_data: `subject_add_${groupId}` },
            { text: '❌ Отмена', callback_data: 'cancel' }
        ]);
        
        await bot.sendMessage(chatId, '📚 Выберите предмет для задачи:', { reply_markup: keyboard });
    }
    
    // ============================
    // ВЫБОР ПРЕДМЕТА ДЛЯ ЗАДАЧИ
    // ============================
    async function handleTaskSubjectSelect(chatId, subjectId, groupId) {
        if (!tempData[chatId]) tempData[chatId] = {};
        tempData[chatId].subjectId = subjectId;
        tempData[chatId].step = 'task_title';
        tempData[chatId].groupId = groupId;
        
        await bot.sendMessage(
            chatId,
            '✏️ Введите *название* задачи:',
            { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
        );
    }
    
    // ============================
    // ОБРАБОТКА ТЕКСТА ДЛЯ ЗАДАЧИ
    // ============================
    async function handleTaskText(chatId, text, user) {
        // Шаг 1: Название
        if (tempData[chatId] && tempData[chatId].step === 'task_title') {
            tempData[chatId].title = text;
            tempData[chatId].step = 'task_description';
            await bot.sendMessage(
                chatId,
                '✏️ Введите описание задачи (или "-" для пропуска):',
                { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return true;
        }
        
        // Шаг 2: Описание
        if (tempData[chatId] && tempData[chatId].step === 'task_description') {
            tempData[chatId].description = text === '-' ? '' : text;
            tempData[chatId].step = 'task_deadline';
            await bot.sendMessage(
                chatId,
                '✏️ Введите *дедлайн* в формате:\n`ДД.ММ.ГГГГ ЧЧ:ММ`\n\nНапример: `25.12.2026 18:00`',
                { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return true;
        }
        
        // Шаг 3: Дедлайн
        if (tempData[chatId] && tempData[chatId].step === 'task_deadline') {
            const deadline = getDateFromString(text);
            if (!deadline) {
                await bot.sendMessage(
                    chatId,
                    '❌ Неверный формат даты. Попробуйте снова:\n`ДД.ММ.ГГГГ ЧЧ:ММ`',
                    { parse_mode: 'Markdown' }
                );
                return true;
            }
            
            tempData[chatId].deadline = deadline;
            tempData[chatId].step = 'task_visibility';
            
            const canCreateGroupTask = user.role === 'admin' ||
                await isCurator(chatId, tempData[chatId].groupId);
            
            const keyboard = { inline_keyboard: [] };
            keyboard.inline_keyboard.push([
                { text: '👤 Только для себя', callback_data: 'task_for_self' }
            ]);
            if (canCreateGroupTask) {
                keyboard.inline_keyboard.push([
                    { text: '👥 Для всей группы', callback_data: 'task_for_group' }
                ]);
            }
            keyboard.inline_keyboard.push([
                { text: '❌ Отмена', callback_data: 'cancel' }
            ]);
            
            await bot.sendMessage(
                chatId,
                '🔰 Для кого добавить задачу?',
                { reply_markup: keyboard }
            );
            return true;
        }
        return false;
    }
    
    // ============================
    // ВЫБОР "ДЛЯ СЕБЯ / ДЛЯ ГРУППЫ"
    // ============================
    async function handleTaskVisibility(chatId, data, user) {
        const isGroupTask = data === 'task_for_group';
        const taskData = tempData[chatId];
        
        if (!taskData || taskData.step !== 'task_visibility') {
            await bot.sendMessage(chatId, '❌ Начните создание задачи сначала');
            return;
        }
        
        if (isGroupTask) {
            const isCuratorOrAdmin = user.role === 'admin' ||
                await isCurator(chatId, taskData.groupId);
            if (!isCuratorOrAdmin) {
                await bot.sendMessage(chatId, '⛔ Только куратор или администратор может создавать задачи для всей группы');
                return;
            }
        }
        
        try {
            const task = await Task.create({
                title: taskData.title,
                description: taskData.description || '',
                deadline: taskData.deadline,
                subjectId: taskData.subjectId,
                groupId: taskData.groupId,
                userId: user.id,
                isGroupTask: isGroupTask,
                createdBy: user.id
            });
            
            delete tempData[chatId];
            
            await bot.sendMessage(
                chatId,
                `✅ Задача *"${task.title}"* создана!\n\n${isGroupTask ? '👥 Задача для всей группы' : '👤 Только для вас'}`,
                { parse_mode: 'Markdown' }
            );
        } catch (error) {
            console.error('❌ Ошибка создания задачи:', error);
            await bot.sendMessage(chatId, '❌ Ошибка при создании задачи');
        }
    }
    
    // ============================
    // ОТМЕТКА ЗАДАЧИ КАК ВЫПОЛНЕННОЙ
    // ============================
    async function handleTaskComplete(chatId, groupId, user) {
        const tasks = await Task.findAll({
            where: {
                groupId,
                isCompleted: false,
                [Op.or]: [
                    { userId: user.id },
                    { isGroupTask: true }
                ]
            },
            include: [{ model: Subject }],
            order: [['deadline', 'ASC']]
        });
        
        if (tasks.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет активных задач для отметки');
            return;
        }
        
        const keyboard = { inline_keyboard: [] };
        tasks.forEach(task => {
            const days = moment(task.deadline).diff(moment(), 'days');
            const daysText = days > 0 ? `${days} дн.` : 'сегодня';
            keyboard.inline_keyboard.push([
                { text: `✅ ${task.title} (${daysText})`, callback_data: `task_complete_do_${task.id}` }
            ]);
        });
        keyboard.inline_keyboard.push([
            { text: '❌ Отмена', callback_data: 'cancel' }
        ]);
        
        await bot.sendMessage(chatId, '✅ Выберите задачу, которую выполнили:', { reply_markup: keyboard });
    }
    
    // ============================
    // ВЫПОЛНИТЬ ЗАДАЧУ
    // ============================
    async function handleTaskCompleteDo(chatId, taskId, user) {
        const task = await Task.findByPk(taskId);
        
        if (!task) {
            await bot.sendMessage(chatId, '❌ Задача не найдена');
            return;
        }
        
        if (task.userId !== user.id && !task.isGroupTask) {
            await bot.sendMessage(chatId, '⛔ Вы не можете отметить эту задачу');
            return;
        }
        
        task.isCompleted = true;
        await task.save();
        
        await bot.sendMessage(chatId, `✅ Задача *"${task.title}"* выполнена! 🎉`, { parse_mode: 'Markdown' });
    }
    
    return {
        handleTaskList,
        handleTaskAddStart,
        handleTaskSubjectSelect,
        handleTaskText,
        handleTaskVisibility,
        handleTaskComplete,
        handleTaskCompleteDo
    };
};