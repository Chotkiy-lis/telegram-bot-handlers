const { Schedule } = require('../models');
const { DAYS, DAYS_SHORT } = require('../utils/constants');
const { isValidTime } = require('../utils/helpers');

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
    // ПОКАЗАТЬ РАСПИСАНИЕ
    // ============================
    async function handleSchedule(chatId, groupId) {
        const schedules = await Schedule.findAll({
            where: { groupId },
            order: [['dayOfWeek', 'ASC'], ['startTime', 'ASC']]
        });
        
        if (schedules.length === 0) {
            await bot.sendMessage(chatId, '📅 *Расписание*\n\n📭 Расписание пока не добавлено', {
                parse_mode: 'Markdown'
            });
            return;
        }
        
        let message = '📅 *Расписание занятий*\n\n';
        
        const grouped = {};
        schedules.forEach(s => {
            const dayName = DAYS[s.dayOfWeek];
            if (!grouped[dayName]) grouped[dayName] = [];
            grouped[dayName].push(s);
        });
        
        for (const [day, items] of Object.entries(grouped)) {
            message += `*${day}:*\n`;
            items.forEach(s => {
                message += `   ${s.startTime} - ${s.endTime} | ${s.subjectName}`;
                if (s.teacher) message += ` | 👨‍🏫 ${s.teacher}`;
                if (s.room) message += ` | 🏫 ${s.room}`;
                message += '\n';
            });
            message += '\n';
        }
        
        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
    }
    
    // ============================
    // УПРАВЛЕНИЕ РАСПИСАНИЕМ
    // ============================
    async function handleScheduleManage(chatId, groupId, user) {
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        if (!isCuratorOrAdmin) {
            await bot.sendMessage(chatId, '⛔ Только куратор или администратор');
            return;
        }
        
        const keyboard = {
            inline_keyboard: [
                [{ text: '➕ Добавить занятие', callback_data: `schedule_add_${groupId}` }],
                [{ text: '🗑️ Удалить занятие', callback_data: `schedule_delete_${groupId}` }],
                [{ text: '🔙 Назад к группе', callback_data: `group_select_${groupId}` }]
            ]
        };
        
        await bot.sendMessage(chatId, '📅 *Управление расписанием*\n\nВыберите действие:', {
            reply_markup: keyboard,
            parse_mode: 'Markdown'
        });
    }
    
    // ============================
    // ДОБАВЛЕНИЕ ЗАНЯТИЯ
    // ============================
    async function handleScheduleAdd(chatId, groupId) {
        tempData[chatId] = { step: 'schedule_day', groupId };
        
        const keyboard = {
            inline_keyboard: [
                [{ text: 'Понедельник', callback_data: `schedule_day_1_${groupId}` }],
                [{ text: 'Вторник', callback_data: `schedule_day_2_${groupId}` }],
                [{ text: 'Среда', callback_data: `schedule_day_3_${groupId}` }],
                [{ text: 'Четверг', callback_data: `schedule_day_4_${groupId}` }],
                [{ text: 'Пятница', callback_data: `schedule_day_5_${groupId}` }],
                [{ text: 'Суббота', callback_data: `schedule_day_6_${groupId}` }],
                [{ text: 'Воскресенье', callback_data: `schedule_day_0_${groupId}` }],
                [{ text: '❌ Отмена', callback_data: 'cancel' }]
            ]
        };
        
        await bot.sendMessage(chatId, '📅 Выберите день недели:', { reply_markup: keyboard });
    }
    
    // ============================
    // ВЫБОР ДНЯ ДЛЯ РАСПИСАНИЯ
    // ============================
    async function handleScheduleDay(chatId, data) {
        const parts = data.split('_');
        const day = parseInt(parts[2]);
        const groupId = parseInt(parts[3]);
        
        if (!tempData[chatId]) tempData[chatId] = {};
        tempData[chatId].dayOfWeek = day;
        tempData[chatId].step = 'schedule_start_time';
        
        await bot.sendMessage(
            chatId,
            '✏️ Введите время начала занятия (например: `09:00`):',
            { parse_mode: 'Markdown' }
        );
    }
    
    // ============================
    // ОБРАБОТКА ТЕКСТА ДЛЯ РАСПИСАНИЯ
    // ============================
    async function handleScheduleText(chatId, text) {
        const data = tempData[chatId];
        if (!data) return false;
        
        if (data.step === 'schedule_start_time') {
            if (!isValidTime(text)) {
                await bot.sendMessage(
                    chatId,
                    '❌ Неверный формат времени. Используйте `ЧЧ:ММ`\nНапример: `09:00`',
                    { parse_mode: 'Markdown' }
                );
                return true;
            }
            data.startTime = text;
            data.step = 'schedule_end_time';
            await bot.sendMessage(
                chatId,
                '✏️ Введите время окончания занятия (например: `10:30`):',
                { parse_mode: 'Markdown' }
            );
            return true;
        }
        
        if (data.step === 'schedule_end_time') {
            if (!isValidTime(text)) {
                await bot.sendMessage(
                    chatId,
                    '❌ Неверный формат времени. Используйте `ЧЧ:ММ`\nНапример: `10:30`',
                    { parse_mode: 'Markdown' }
                );
                return true;
            }
            data.endTime = text;
            data.step = 'schedule_subject';
            await bot.sendMessage(chatId, '✏️ Введите название предмета:');
            return true;
        }
        
        if (data.step === 'schedule_subject') {
            data.subjectName = text;
            data.step = 'schedule_teacher';
            await bot.sendMessage(chatId, '✏️ Введите имя преподавателя (или "-" для пропуска):');
            return true;
        }
        
        if (data.step === 'schedule_teacher') {
            data.teacher = text === '-' ? null : text;
            data.step = 'schedule_room';
            await bot.sendMessage(chatId, '✏️ Введите номер аудитории (или "-" для пропуска):');
            return true;
        }
        
        if (data.step === 'schedule_room') {
            const room = text === '-' ? null : text;
            
            await Schedule.create({
                dayOfWeek: data.dayOfWeek,
                startTime: data.startTime,
                endTime: data.endTime,
                subjectName: data.subjectName,
                teacher: data.teacher,
                room: room,
                groupId: data.groupId
            });
            
            delete tempData[chatId];
            await bot.sendMessage(chatId, '✅ Занятие добавлено в расписание!', { parse_mode: 'Markdown' });
            return true;
        }
        
        return false;
    }
    
    // ============================
    // УДАЛЕНИЕ ЗАНЯТИЯ
    // ============================
    async function handleScheduleDelete(chatId, groupId, user) {
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);
        if (!isCuratorOrAdmin) {
            await bot.sendMessage(chatId, '⛔ Только куратор или администратор');
            return;
        }
        
        const schedules = await Schedule.findAll({ where: { groupId } });
        
        if (schedules.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет занятий для удаления');
            return;
        }
        
        const keyboard = { inline_keyboard: [] };
        schedules.forEach(s => {
            keyboard.inline_keyboard.push([
                { text: `🗑️ ${DAYS_SHORT[s.dayOfWeek]} ${s.startTime}-${s.endTime} ${s.subjectName}`,
                    callback_data: `schedule_delete_do_${s.id}` }
            ]);
        });
        keyboard.inline_keyboard.push([
            { text: '❌ Отмена', callback_data: `schedule_manage_${groupId}` }
        ]);
        
        await bot.sendMessage(chatId, 'Выберите занятие для удаления:', { reply_markup: keyboard });
    }
    
    // ============================
    // УДАЛИТЬ ЗАНЯТИЕ
    // ============================
    async function handleScheduleDeleteDo(chatId, scheduleId) {
        const scheduleItem = await Schedule.findByPk(scheduleId);
        
        if (!scheduleItem) {
            await bot.sendMessage(chatId, '❌ Занятие не найдено');
            return;
        }
        
        await scheduleItem.destroy();
        await bot.sendMessage(chatId, '✅ Занятие удалено!', { parse_mode: 'Markdown' });
    }
    
    return {
        handleSchedule,
        handleScheduleManage,
        handleScheduleAdd,
        handleScheduleDay,
        handleScheduleText,
        handleScheduleDelete,
        handleScheduleDeleteDo
    };
};