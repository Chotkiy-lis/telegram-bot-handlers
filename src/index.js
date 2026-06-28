const TelegramBot = require('node-telegram-bot-api');
require('dotenv').config();
const { sequelize } = require('./models');
const schedule = require('node-schedule');

// ============================
// 1. ИНИЦИАЛИЗАЦИЯ БОТА
// ============================
const token = process.env.BOT_TOKEN;
if (!token) {
    console.error('❌ ОШИБКА: BOT_TOKEN не найден в .env файле!');
    process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });
console.log('🤖 БОТ ЗАПУСКАЕТСЯ...');

// ============================
// 2. ПОДКЛЮЧЕНИЕ ХЕНДЛЕРОВ
// ============================
const groupHandler = require('./handlers/groupHandler')(bot);
const startHandler = require('./handlers/startHandler')(bot, groupHandler);
const taskHandler = require('./handlers/taskHandler')(bot, groupHandler);
const adminHandler = require('./handlers/adminHandler')(bot, groupHandler);
const scheduleHandler = require('./handlers/scheduleHandler')(bot, groupHandler);
const subjectHandler = require('./handlers/subjectHandler')(bot, groupHandler);
const settingsHandler = require('./handlers/settingsHandler')(bot);

// ============================
// 3. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================
const { User } = require('./models');

async function getUser(telegramId) {
    let user = await User.findOne({ where: { telegramId } });
    if (!user) {
        user = await User.create({
            telegramId,
            firstName: 'Пользователь',
            role: 'user',
            notificationsEnabled: true
        });
    }
    return user;
}

async function isCurator(telegramId, groupId) {
    const user = await User.findOne({ where: { telegramId } });
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.role !== 'curator') return false;
    const groups = await user.getGroups({ where: { id: groupId } });
    return groups.length > 0;
}

// Делаем функции доступными глобально
global.getUser = getUser;
global.isCurator = isCurator;

// ============================
// 4. КОМАНДА /start
// ============================
bot.onText(/\/start/, async (msg) => {
    await startHandler.handleStart(msg);
});

// ============================
// 5. ОБРАБОТЧИК НАЖАТИЙ НА КНОПКИ
// ============================
bot.on('callback_query', async (callbackQuery) => {
    const chatId = callbackQuery.message.chat.id;
    const messageId = callbackQuery.message.message_id;
    const data = callbackQuery.data;
    const user = await getUser(chatId);
    
    await bot.answerCallbackQuery(callbackQuery.id);
    console.log(`🔔 Кнопка: ${data} от ${chatId}`);
    
    // ========== ГРУППЫ ==========
    if (data.startsWith('group_select_')) {
        const groupId = parseInt(data.split('_')[2]);
        await groupHandler.handleGroupSelection(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('group_page_')) {
        const page = parseInt(data.split('_')[2]);
        const keyboard = await groupHandler.getGroupsKeyboard(page);
        await bot.editMessageReplyMarkup(keyboard, {
            chat_id: chatId,
            message_id: messageId
        });
        return;
    }
    
    if (data === 'back_to_groups') {
        const keyboard = await groupHandler.getGroupsKeyboard();
        await bot.sendMessage(chatId, '📚 Выберите группу:', { reply_markup: keyboard });
        return;
    }
    
    if (data === 'group_add_request') {
        await groupHandler.handleAddGroupRequest(chatId);
        return;
    }
    
    if (data === 'group_pending_requests') {
        await groupHandler.handlePendingRequests(chatId, user);
        return;
    }
    
    if (data.startsWith('group_request_')) {
        await groupHandler.handleGroupRequestModeration(chatId, data);
        return;
    }
    
    // ========== ЗАДАЧИ ==========
    if (data.startsWith('task_list_')) {
        const groupId = parseInt(data.split('_')[2]);
        await taskHandler.handleTaskList(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('task_add_start_')) {
        const groupId = parseInt(data.split('_')[3]);
        await taskHandler.handleTaskAddStart(chatId, groupId);
        return;
    }
    
    if (data.startsWith('task_subject_')) {
        const parts = data.split('_');
        const subjectId = parseInt(parts[2]);
        const groupId = parseInt(parts[3]);
        await taskHandler.handleTaskSubjectSelect(chatId, subjectId, groupId);
        return;
    }
    
    if (data === 'task_for_self' || data === 'task_for_group') {
        await taskHandler.handleTaskVisibility(chatId, data, user);
        return;
    }
    
    if (data.startsWith('task_complete_')) {
        if (data.includes('_do_')) {
            const taskId = parseInt(data.split('_')[3]);
            await taskHandler.handleTaskCompleteDo(chatId, taskId, user);
        } else {
            const groupId = parseInt(data.split('_')[2]);
            await taskHandler.handleTaskComplete(chatId, groupId, user);
        }
        return;
    }
    
    // ========== ПРЕДМЕТЫ ==========
    if (data.startsWith('manage_subjects_')) {
        const groupId = parseInt(data.split('_')[2]);
        await subjectHandler.handleManageSubjects(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('subject_add_')) {
        const groupId = parseInt(data.split('_')[2]);
        await subjectHandler.handleSubjectAdd(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('subject_delete_')) {
        if (data.includes('_do_')) {
            const subjectId = parseInt(data.split('_')[3]);
            await subjectHandler.handleSubjectDeleteDo(chatId, subjectId);
        } else {
            const groupId = parseInt(data.split('_')[2]);
            await subjectHandler.handleSubjectDelete(chatId, groupId, user);
        }
        return;
    }
    
    // ========== РАСПИСАНИЕ ==========
    if (data.startsWith('schedule_') && !data.includes('_manage_') && !data.includes('_add_') && !data.includes('_delete_') && !data.includes('_day_')) {
        const groupId = parseInt(data.split('_')[2]);
        await scheduleHandler.handleSchedule(chatId, groupId);
        return;
    }
    
    if (data.startsWith('schedule_manage_')) {
        const groupId = parseInt(data.split('_')[2]);
        await scheduleHandler.handleScheduleManage(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('schedule_add_')) {
        const groupId = parseInt(data.split('_')[2]);
        await scheduleHandler.handleScheduleAdd(chatId, groupId);
        return;
    }
    
    if (data.startsWith('schedule_day_')) {
        await scheduleHandler.handleScheduleDay(chatId, data);
        return;
    }
    
    if (data.startsWith('schedule_delete_')) {
        if (data.includes('_do_')) {
            const scheduleId = parseInt(data.split('_')[3]);
            await scheduleHandler.handleScheduleDeleteDo(chatId, scheduleId);
        } else {
            const groupId = parseInt(data.split('_')[2]);
            await scheduleHandler.handleScheduleDelete(chatId, groupId, user);
        }
        return;
    }
    
    // ========== АДМИНИСТРИРОВАНИЕ ==========
    if (data.startsWith('admin_roles_')) {
        const groupId = parseInt(data.split('_')[2]);
        await adminHandler.handleAdminRoles(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('admin_role_user_')) {
        await adminHandler.handleAdminRoleUser(chatId, data);
        return;
    }
    
    if (data.startsWith('admin_role_set_')) {
        await adminHandler.handleAdminRoleSet(chatId, data);
        return;
    }
    
    if (data.startsWith('notify_group_')) {
        const groupId = parseInt(data.split('_')[2]);
        await adminHandler.handleNotifyGroup(chatId, groupId, user);
        return;
    }
    
    // ========== НАСТРОЙКИ ==========
    if (data.startsWith('settings_') && !data.includes('_toggle_')) {
        const groupId = parseInt(data.split('_')[2]);
        await settingsHandler.handleSettings(chatId, groupId, user);
        return;
    }
    
    if (data.startsWith('settings_toggle_')) {
        const groupId = parseInt(data.split('_')[2]);
        await settingsHandler.handleSettingsToggle(chatId, groupId, user);
        return;
    }
    
    // ========== ОТМЕНА ==========
    if (data === 'cancel') {
        groupHandler.cancelAction(chatId);
        await bot.sendMessage(chatId, '✅ Действие отменено');
        const keyboard = await groupHandler.getGroupsKeyboard();
        await bot.sendMessage(chatId, '📚 Выберите группу:', { reply_markup: keyboard });
        return;
    }
    
    if (data !== 'noop') {
        await bot.sendMessage(chatId, '❌ Неизвестная команда');
    }
});

// ============================
// 6. ОБРАБОТЧИК ТЕКСТОВЫХ СООБЩЕНИЙ
// ============================
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;
    
    if (!text || text.startsWith('/')) return;
    
    console.log(`🔔 Текст: "${text}" от ${chatId}`);
    
    try {
        const user = await getUser(chatId);
        
        // ГРУППЫ
        const groupHandled = await groupHandler.handleAddGroupText(chatId, text, user);
        if (groupHandled) return;
        
        // ЗАДАЧИ
        const taskHandled = await taskHandler.handleTaskText(chatId, text, user);
        if (taskHandled) return;
        
        // ПРЕДМЕТЫ
        const subjectHandled = await subjectHandler.handleSubjectText(chatId, text, user);
        if (subjectHandled) return;
        
        // УВЕДОМЛЕНИЯ
        const notifyHandled = await adminHandler.handleNotifyGroupText(chatId, text);
        if (notifyHandled) return;
        
        // РАСПИСАНИЕ
        const scheduleHandled = await scheduleHandler.handleScheduleText(chatId, text);
        if (scheduleHandled) return;
        
        // Если ничего не подошло
        await bot.sendMessage(chatId, '❌ Я не понял. Напишите /start чтобы начать заново.');
        
    } catch (error) {
        console.error('❌ Ошибка в обработчике сообщений:', error);
        await bot.sendMessage(chatId, '❌ Произошла ошибка. Попробуйте снова.');
    }
});

// ============================
// 7. УВЕДОМЛЕНИЯ О ДЕДЛАЙНАХ
// ============================
async function checkDeadlines() {
    console.log('⏰ Проверка дедлайнов...');
    
    try {
        const { Task, User, Subject } = require('./models');
        const { Op } = require('sequelize');
        const moment = require('moment');
        
        const now = moment();
        const weekLater = now.clone().add(7, 'days').toDate();
        const threeDaysLater = now.clone().add(3, 'days').toDate();
        
        // Задачи с дедлайном через 7 дней
        const weekTasks = await Task.findAll({
            where: {
                isCompleted: false,
                deadline: {
                    [Op.between]: [now.toDate(), weekLater]
                }
            },
            include: [{ model: User }, { model: Subject }]
        });
        
        // Группируем по пользователям
        const userTasks = {};
        weekTasks.forEach(task => {
            const userId = task.userId;
            if (!userTasks[userId]) userTasks[userId] = [];
            userTasks[userId].push(task);
        });
        
        // Отправляем уведомления за 7 дней
        for (const [userId, tasks] of Object.entries(userTasks)) {
            const user = await User.findByPk(userId);
            if (!user || !user.notificationsEnabled) continue;
            
            let message = `⏰ *Напоминание о дедлайнах!*\n\n`;
            tasks.forEach(task => {
                const days = moment(task.deadline).diff(moment(), 'days');
                message += `📌 *${task.title}*\n`;
                message += `   📅 ${moment(task.deadline).format('DD.MM.YYYY')} (осталось ${days} дн.)\n`;
                if (task.Subject) message += `   📚 ${task.Subject.name}\n`;
                message += '\n';
            });
            
            await bot.sendMessage(user.telegramId, message, { parse_mode: 'Markdown' });
        }
        
        // Задачи с дедлайном <= 3 дней (срочные)
        const urgentTasks = await Task.findAll({
            where: {
                isCompleted: false,
                deadline: {
                    [Op.between]: [now.toDate(), threeDaysLater]
                }
            },
            include: [{ model: User }, { model: Subject }]
        });
        
        // Группируем по пользователям (исключаем уже уведомлённых за 7 дней)
        const urgentUserTasks = {};
        urgentTasks.forEach(task => {
            const userId = task.userId;
            if (!urgentUserTasks[userId]) urgentUserTasks[userId] = [];
            const alreadyNotified = weekTasks.some(t => t.id === task.id);
            if (!alreadyNotified) {
                urgentUserTasks[userId].push(task);
            }
        });
        
        // Отправляем срочные уведомления
        for (const [userId, tasks] of Object.entries(urgentUserTasks)) {
            const user = await User.findByPk(userId);
            if (!user || !user.notificationsEnabled) continue;
            
            let message = `🚨 *СРОЧНО! Осталось мало времени!*\n\n`;
            tasks.forEach(task => {
                const days = moment(task.deadline).diff(moment(), 'days');
                message += `⚠️ *${task.title}*\n`;
                message += `   📅 ${moment(task.deadline).format('DD.MM.YYYY')} (осталось ${days} дн.)\n`;
                if (task.Subject) message += `   📚 ${task.Subject.name}\n`;
                message += '\n';
            });
            
            await bot.sendMessage(user.telegramId, message, { parse_mode: 'Markdown' });
        }
        
        console.log(`✅ Проверено: ${weekTasks.length} задач (неделя), ${urgentTasks.length} (срочных)`);
        
    } catch (error) {
        console.error('❌ Ошибка проверки дедлайнов:', error);
    }
}

// Запуск планировщика (каждый день в 9:00)
schedule.scheduleJob('0 9 * * *', checkDeadlines);
// Первый запуск через 5 секунд после старта бота
setTimeout(checkDeadlines, 5000);

// ============================
// 8. ЗАПУСК
// ============================
(async () => {
    try {
        await sequelize.authenticate();
        console.log('✅ Подключение к MySQL успешно!');
        
        await sequelize.sync({ alter: true });
        console.log('✅ Таблицы созданы/проверены!');
        
        console.log('🚀 БОТ ГОТОВ К РАБОТЕ!');
        console.log('📋 Напишите /start в Telegram');
        
    } catch (error) {
        console.error('❌ Ошибка подключения к базе данных:', error);
        console.error('❌ Проверьте настройки в файле .env!');
    }
})();