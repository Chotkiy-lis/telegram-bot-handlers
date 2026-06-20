const TelegramBot = require('node-telegram-bot-api');
const { Sequelize, DataTypes, Op } = require('sequelize');
const schedule = require('node-schedule');
const moment = require('moment');

// ============================================================
// 1. ПОДКЛЮЧЕНИЕ К БАЗЕ ДАННЫХ
// ============================================================
// !!! ЗАМЕНИТЕ 'ВАШ_ПАРОЛЬ' НА ВАШ ПАРОЛЬ ОТ MySQL !!!
const sequelize = new Sequelize('telegram_bot', 'root', 'password123', {
    host: 'localhost',
    dialect: 'mysql',
    logging: false
});

// ============================================================
// 2. МОДЕЛИ
// ============================================================
const User = sequelize.define('User', {
    telegramId: { type: DataTypes.BIGINT, allowNull: false, unique: true },
    username: DataTypes.STRING,
    firstName: DataTypes.STRING,
    lastName: DataTypes.STRING,
    role: { type: DataTypes.ENUM('user', 'curator', 'admin'), defaultValue: 'user' },
    notificationsEnabled: { type: DataTypes.BOOLEAN, defaultValue: true }
});

const Group = sequelize.define('Group', {
    name: { type: DataTypes.STRING, allowNull: false, unique: true },
    description: DataTypes.TEXT,
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true }
});

const Subject = sequelize.define('Subject', {
    name: { type: DataTypes.STRING, allowNull: false },
    description: DataTypes.TEXT
});

const Task = sequelize.define('Task', {
    title: { type: DataTypes.STRING, allowNull: false },
    description: DataTypes.TEXT,
    deadline: { type: DataTypes.DATE, allowNull: false },
    isCompleted: { type: DataTypes.BOOLEAN, defaultValue: false },
    isGroupTask: { type: DataTypes.BOOLEAN, defaultValue: false },
    createdBy: { type: DataTypes.INTEGER, allowNull: false }
});

const GroupRequest = sequelize.define('GroupRequest', {
    name: { type: DataTypes.STRING, allowNull: false },
    description: DataTypes.TEXT,
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), defaultValue: 'pending' }
});

const SubjectRequest = sequelize.define('SubjectRequest', {
    name: { type: DataTypes.STRING, allowNull: false },
    description: DataTypes.TEXT,
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), defaultValue: 'pending' },
    groupId: { type: DataTypes.INTEGER, allowNull: false }
});

const Schedule = sequelize.define('Schedule', {
    dayOfWeek: { type: DataTypes.INTEGER, allowNull: false },
    startTime: { type: DataTypes.STRING, allowNull: false },
    endTime: { type: DataTypes.STRING, allowNull: false },
    subjectName: { type: DataTypes.STRING, allowNull: false },
    teacher: DataTypes.STRING,
    room: DataTypes.STRING,
    groupId: { type: DataTypes.INTEGER, allowNull: false }
});

// ============================================================
// 3. СВЯЗИ
// ============================================================
User.belongsToMany(Group, { through: 'UserGroups' });
Group.belongsToMany(User, { through: 'UserGroups' });

User.hasMany(Task, { foreignKey: 'userId' });
Task.belongsTo(User);

Group.hasMany(Task, { foreignKey: 'groupId' });
Task.belongsTo(Group);

Group.hasMany(Subject, { foreignKey: 'groupId' });
Subject.belongsTo(Group);

Subject.hasMany(Task, { foreignKey: 'subjectId' });
Task.belongsTo(Subject);

User.hasMany(GroupRequest, { foreignKey: 'userId' });
GroupRequest.belongsTo(User);

User.hasMany(SubjectRequest, { foreignKey: 'userId' });
SubjectRequest.belongsTo(User);

Group.hasMany(Schedule, { foreignKey: 'groupId' });
Schedule.belongsTo(Group);

// ============================================================
// 4. БОТ
// ============================================================
// !!! ЗАМЕНИТЕ 'СЮДА_ВАШ_ТОКЕН' НА РЕАЛЬНЫЙ ТОКЕН ОТ @BotFather !!!
const token = '8619386659:AAEvoChEfz_uye8oWy3xi9zrSGNHlFAaCA4';
const bot = new TelegramBot(token, { polling: true });

console.log('🤖 БОТ ЗАПУСКАЕТСЯ...');
console.log('⏳ Ожидание подключения к базе данных...');

const tempData = {};

// ============================================================
// 5. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================
async function getUser(telegramId) {
    let user = await User.findOne({ where: { telegramId } });
    if (!user) {
        user = await User.create({
            telegramId,
            firstName: 'Пользователь',
            role: 'user',
            notificationsEnabled: true
        });
        console.log(`✅ Новый пользователь: ${telegramId}`);
    }
    return user;
}

async function isAdmin(telegramId) {
    const user = await getUser(telegramId);
    return user.role === 'admin';
}

async function isCurator(telegramId, groupId) {
    const user = await getUser(telegramId);
    if (user.role === 'admin') return true;
    if (user.role !== 'curator') return false;
    const groups = await user.getGroups({ where: { id: groupId } });
    return groups.length > 0;
}

// ============================================================
// 6. ГЕНЕРАЦИЯ КАРТИНКИ (опционально)
// ============================================================
let createCanvas = null;
try {
    const canvas = require('canvas');
    createCanvas = canvas.createCanvas;
    console.log('✅ Модуль canvas загружен');
} catch (error) {
    console.log('⚠️ Модуль canvas не установлен (не страшно)');
}

async function generateTasksImage(tasks, groupName) {
    if (!createCanvas) return null;
    try {
        const width = 800;
        const height = Math.max(400, tasks.length * 60 + 100);
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d');

        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#1a1a2e');
        gradient.addColorStop(1, '#16213e');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        ctx.fillStyle = '#e94560';
        ctx.font = 'bold 28px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`📋 Задачи: ${groupName}`, 400, 50);

        let y = 90;
        tasks.forEach((task, index) => {
            const days = moment(task.deadline).diff(moment(), 'days');
            let color = '#4ecca3';
            if (days < 0) color = '#ff6b6b';
            else if (days <= 3) color = '#ffd93d';
            else if (days <= 7) color = '#ff9a76';

            ctx.fillStyle = 'rgba(255,255,255,0.05)';
            ctx.beginPath();
            ctx.roundRect(20, y - 10, 760, 50, 10);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.font = '16px Arial';
            ctx.textAlign = 'left';
            ctx.fillText(`${index + 1}. ${task.title}`, 30, y + 20);

            ctx.fillStyle = color;
            ctx.font = '14px Arial';
            ctx.textAlign = 'right';
            const dateStr = moment(task.deadline).format('DD.MM.YYYY');
            const daysStr = days < 0 ? 'Просрочено!' : days === 0 ? 'Сегодня!' : `${days} дн.`;
            ctx.fillText(`${dateStr} (${daysStr})`, 770, y + 20);

            if (task.Subject) {
                ctx.fillStyle = '#a8d8ea';
                ctx.font = '12px Arial';
                ctx.textAlign = 'left';
                ctx.fillText(`📚 ${task.Subject.name}`, 30, y + 40);
            }

            if (task.isGroupTask) {
                ctx.fillStyle = '#f9ca24';
                ctx.font = '12px Arial';
                ctx.textAlign = 'left';
                ctx.fillText('👥 Групповая', 200, y + 40);
            }

            y += 60;
        });

        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Всего задач: ${tasks.length} | ${moment().format('DD.MM.YYYY HH:mm')}`, 400, height - 20);

        return canvas.toBuffer();
    } catch (error) {
        console.error('Ошибка генерации изображения:', error);
        return null;
    }
}

try {
    const canvas = require('canvas');
    if (canvas.CanvasRenderingContext2D && !canvas.CanvasRenderingContext2D.prototype.roundRect) {
        canvas.CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
            if (w < 2 * r) r = w / 2;
            if (h < 2 * r) r = h / 2;
            this.moveTo(x + r, y);
            this.lineTo(x + w - r, y);
            this.quadraticCurveTo(x + w, y, x + w, y + r);
            this.lineTo(x + w, y + h - r);
            this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            this.lineTo(x + r, y + h);
            this.quadraticCurveTo(x, y + h, x, y + h - r);
            this.lineTo(x, y + r);
            this.quadraticCurveTo(x, y, x + r, y);
            this.closePath();
            return this;
        };
    }
} catch (error) {}

// ============================================================
// 7. КЛАВИАТУРА С ГРУППАМИ
// ============================================================
async function getGroupsKeyboard(page = 0) {
    const pageSize = 5;
    const groups = await Group.findAll({
        where: { isActive: true },
        offset: page * pageSize,
        limit: pageSize
    });
    const total = await Group.count({ where: { isActive: true } });
    const totalPages = Math.ceil(total / pageSize);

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

// ============================================================
// 8. ОБРАБОТЧИК /start
// ============================================================
bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;
    console.log(`🔔 /start от ${chatId}`);

    try {
        await getUser(chatId);
        const keyboard = await getGroupsKeyboard();
        await bot.sendMessage(
            chatId,
            '📚 *Добро пожаловать!*\n\nВыберите группу для работы:',
            { reply_markup: keyboard, parse_mode: 'Markdown' }
        );
    } catch (error) {
        console.error('❌ Ошибка /start:', error);
        await bot.sendMessage(chatId, '❌ Произошла ошибка. Проверьте подключение к базе данных.');
    }
});

// ============================================================
// 9. ОБРАБОТЧИК callback_query (ГЛАВНЫЙ)
// ============================================================
bot.on('callback_query', async (callbackQuery) => {
    const chatId = callbackQuery.message.chat.id;
    const messageId = callbackQuery.message.message_id;
    const data = callbackQuery.data;
    const user = await getUser(chatId);

    await bot.answerCallbackQuery(callbackQuery.id);
    console.log(`🔔 Кнопка: ${data} от ${chatId}`);

    // ============================================================
    // ВЫБОР ГРУППЫ - ОСНОВНАЯ ФУНКЦИЯ
    // ============================================================
    if (data.startsWith('group_select_')) {
        const groupId = parseInt(data.split('_')[2]);
        console.log(`📂 Выбор группы: ID=${groupId}`);
        
        try {
            const group = await Group.findByPk(groupId, { include: [{ model: Subject }] });

            if (!group) {
                await bot.sendMessage(chatId, '❌ Группа не найдена');
                return;
            }

            console.log(`✅ Группа найдена: ${group.name}`);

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

            const subjectsText = group.Subjects.length > 0 ? group.Subjects.map(s => s.name).join(', ') : 'нет предметов';

            await bot.sendMessage(
                chatId,
                `📚 *Группа: ${group.name}*\n${group.description || ''}\n\n📖 Предметы: ${subjectsText}`,
                { reply_markup: keyboard, parse_mode: 'Markdown' }
            );
            console.log(`✅ Меню для группы "${group.name}" отправлено`);
        } catch (error) {
            console.error('❌ Ошибка выбора группы:', error);
            await bot.sendMessage(chatId, '❌ Ошибка при открытии группы');
        }
        return;
    }

    // ============================================================
    // ПАГИНАЦИЯ
    // ============================================================
    if (data.startsWith('group_page_')) {
        const page = parseInt(data.split('_')[2]);
        const keyboard = await getGroupsKeyboard(page);
        await bot.editMessageReplyMarkup(keyboard, { chat_id: chatId, message_id: messageId });
        return;
    }

    // ============================================================
    // НАЗАД К ГРУППАМ
    // ============================================================
    if (data === 'back_to_groups') {
        const keyboard = await getGroupsKeyboard();
        await bot.sendMessage(chatId, '📚 Выберите группу:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ОТМЕНА
    // ============================================================
    if (data === 'cancel') {
        delete tempData[chatId];
        await bot.sendMessage(chatId, '✅ Действие отменено');
        const keyboard = await getGroupsKeyboard();
        await bot.sendMessage(chatId, '📚 Выберите группу:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ДОБАВЛЕНИЕ ГРУППЫ
    // ============================================================
    if (data === 'group_add_request') {
        tempData[chatId] = { step: 'group_name' };
        await bot.sendMessage(
            chatId,
            '✏️ Введите название новой группы:',
            { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
        );
        return;
    }

    // ============================================================
    // ОЖИДАЮЩИЕ ЗАЯВКИ
    // ============================================================
    if (data === 'group_pending_requests') {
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
        return;
    }

    // ============================================================
    // МОДЕРАЦИЯ ЗАЯВКИ
    // ============================================================
    if (data.startsWith('group_request_')) {
        if (user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только администратор');
            return;
        }

        const parts = data.split('_');
        const action = parts[2];
        const requestId = parseInt(parts[3]);

        const request = await GroupRequest.findByPk(requestId, { include: [{ model: User }] });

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
        return;
    }

    // ============================================================
    // СПИСОК ЗАДАЧ
    // ============================================================
    if (data.startsWith('task_list_')) {
        const groupId = parseInt(data.split('_')[2]);
        await bot.sendMessage(chatId, '⏳ Запрос выполняется...');

        const tasks = await Task.findAll({
            where: {
                groupId,
                isCompleted: false,
                [Op.or]: [{ userId: user.id }, { isGroupTask: true }]
            },
            include: [{ model: Subject }],
            order: [['deadline', 'ASC']]
        });

        if (tasks.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет задач');
            return;
        }

        let message = '📋 *Список задач (от ближайших):*\n\n';
        tasks.forEach((task, i) => {
            const days = moment(task.deadline).diff(moment(), 'days');
            let icon;
            if (days < 0) icon = '🔴';
            else if (days <= 3) icon = '🟡';
            else if (days <= 7) icon = '🟠';
            else icon = '🟢';
            message += `${icon} ${i+1}. *${task.title}*\n`;
            message += `   📅 ${moment(task.deadline).format('DD.MM.YYYY HH:mm')} (${days} дн.)\n`;
            if (task.Subject) message += `   📚 ${task.Subject.name}\n`;
            message += '\n';
        });

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // ЗАДАЧИ КАРТИНКОЙ
    // ============================================================
    if (data.startsWith('task_image_')) {
        const groupId = parseInt(data.split('_')[2]);
        const group = await Group.findByPk(groupId);

        if (!createCanvas) {
            await bot.sendMessage(chatId, '❌ Функция недоступна. Установите canvas: npm install canvas');
            return;
        }

        await bot.sendMessage(chatId, '⏳ Генерация изображения...');

        const tasks = await Task.findAll({
            where: {
                groupId,
                isCompleted: false,
                [Op.or]: [{ userId: user.id }, { isGroupTask: true }]
            },
            include: [{ model: Subject }],
            order: [['deadline', 'ASC']]
        });

        if (tasks.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет задач');
            return;
        }

        try {
            const imageBuffer = await generateTasksImage(tasks, group.name);
            if (imageBuffer) {
                await bot.sendPhoto(chatId, imageBuffer, {
                    caption: `📋 Список задач группы ${group.name}`,
                    parse_mode: 'Markdown'
                });
            }
        } catch (error) {
            console.error('Ошибка:', error);
            await bot.sendMessage(chatId, '❌ Ошибка при создании изображения');
        }
        return;
    }

    // ============================================================
    // ДОБАВЛЕНИЕ ЗАДАЧИ
    // ============================================================
    if (data.startsWith('task_add_start_')) {
        const groupId = parseInt(data.split('_')[3]);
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
            await bot.sendMessage(chatId, '📭 Нет предметов. Создайте:', { reply_markup: keyboard });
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

        await bot.sendMessage(chatId, '📚 Выберите предмет:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ВЫБОР ПРЕДМЕТА ДЛЯ ЗАДАЧИ
    // ============================================================
    if (data.startsWith('task_subject_')) {
        const parts = data.split('_');
        const subjectId = parseInt(parts[2]);
        const groupId = parseInt(parts[3]);

        if (!tempData[chatId]) tempData[chatId] = {};
        tempData[chatId].subjectId = subjectId;
        tempData[chatId].step = 'task_title';
        tempData[chatId].groupId = groupId;

        await bot.sendMessage(
            chatId,
            '✏️ Введите *название* задачи:',
            { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
        );
        return;
    }

    // ============================================================
    // ДОБАВЛЕНИЕ ПРЕДМЕТА
    // ============================================================
    if (data.startsWith('subject_add_')) {
        const groupId = parseInt(data.split('_')[2]);
        const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, groupId);

        if (isCuratorOrAdmin) {
            tempData[chatId] = { step: 'subject_add_direct', groupId };
            await bot.sendMessage(chatId, '✏️ Введите название предмета:');
        } else {
            tempData[chatId] = { step: 'subject_request', groupId };
            await bot.sendMessage(chatId, '✏️ Введите название предмета для заявки:');
        }
        return;
    }

    // ============================================================
    // ДЛЯ СЕБЯ / ДЛЯ ГРУППЫ
    // ============================================================
    if (data === 'task_for_self' || data === 'task_for_group') {
        if (!tempData[chatId] || tempData[chatId].step !== 'task_visibility') {
            await bot.sendMessage(chatId, '❌ Начните сначала');
            return;
        }

        const isGroupTask = data === 'task_for_group';
        const taskData = tempData[chatId];

        if (isGroupTask) {
            const isCuratorOrAdmin = user.role === 'admin' || await isCurator(chatId, taskData.groupId);
            if (!isCuratorOrAdmin) {
                await bot.sendMessage(chatId, '⛔ Только куратор');
                return;
            }
        }

        try {
            await Task.create({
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
            await bot.sendMessage(chatId, `✅ Задача *"${taskData.title}"* создана!`, { parse_mode: 'Markdown' });
        } catch (error) {
            console.error('Ошибка:', error);
            await bot.sendMessage(chatId, '❌ Ошибка');
        }
        return;
    }

    // ============================================================
    // ОТМЕТКА ВЫПОЛНЕННОЙ
    // ============================================================
    if (data.startsWith('task_complete_')) {
        const groupId = parseInt(data.split('_')[2]);

        const tasks = await Task.findAll({
            where: {
                groupId,
                isCompleted: false,
                [Op.or]: [{ userId: user.id }, { isGroupTask: true }]
            },
            order: [['deadline', 'ASC']]
        });

        if (tasks.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет задач');
            return;
        }

        const keyboard = { inline_keyboard: [] };
        tasks.forEach(task => {
            keyboard.inline_keyboard.push([
                { text: `✅ ${task.title}`, callback_data: `task_complete_do_${task.id}` }
            ]);
        });
        keyboard.inline_keyboard.push([
            { text: '❌ Отмена', callback_data: 'cancel' }
        ]);

        await bot.sendMessage(chatId, '✅ Выберите задачу:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ВЫПОЛНИТЬ ЗАДАЧУ
    // ============================================================
    if (data.startsWith('task_complete_do_')) {
        const taskId = parseInt(data.split('_')[3]);
        const task = await Task.findByPk(taskId);

        if (!task) {
            await bot.sendMessage(chatId, '❌ Задача не найдена');
            return;
        }

        if (task.userId !== user.id && !task.isGroupTask) {
            await bot.sendMessage(chatId, '⛔ Не ваша задача');
            return;
        }

        task.isCompleted = true;
        await task.save();

        await bot.sendMessage(chatId, `✅ Задача *"${task.title}"* выполнена! 🎉`, { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // УПРАВЛЕНИЕ РОЛЯМИ
    // ============================================================
    if (data.startsWith('admin_roles_')) {
        if (user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только администратор');
            return;
        }

        const groupId = parseInt(data.split('_')[2]);
        const group = await Group.findByPk(groupId, { include: [{ model: User }] });

        if (!group) {
            await bot.sendMessage(chatId, '❌ Группа не найдена');
            return;
        }

        const keyboard = { inline_keyboard: [] };
        group.Users.forEach(u => {
            keyboard.inline_keyboard.push([
                { text: `${u.firstName || u.username} (${u.role})`, callback_data: `admin_role_user_${u.id}_${groupId}` }
            ]);
        });

        await bot.sendMessage(chatId, `👥 Пользователи группы:`, { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ВЫБОР РОЛИ
    // ============================================================
    if (data.startsWith('admin_role_user_')) {
        if (user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только администратор');
            return;
        }

        const parts = data.split('_');
        const targetUserId = parseInt(parts[3]);
        const groupId = parseInt(parts[4]);

        const keyboard = {
            inline_keyboard: [
                [{ text: '👤 Участник', callback_data: `admin_role_set_${targetUserId}_${groupId}_user` }],
                [{ text: '🎯 Куратор', callback_data: `admin_role_set_${targetUserId}_${groupId}_curator` }],
                [{ text: '👑 Админ', callback_data: `admin_role_set_${targetUserId}_${groupId}_admin` }]
            ]
        };

        await bot.sendMessage(chatId, 'Выберите роль:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // НАЗНАЧЕНИЕ РОЛИ
    // ============================================================
    if (data.startsWith('admin_role_set_')) {
        if (user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только администратор');
            return;
        }

        const parts = data.split('_');
        const targetUserId = parseInt(parts[3]);
        const groupId = parseInt(parts[4]);
        const role = parts[5];

        const targetUser = await User.findByPk(targetUserId);
        const group = await Group.findByPk(groupId);

        const [userGroup, created] = await sequelize.models.UserGroups.findOrCreate({
            where: { UserId: targetUserId, GroupId: groupId },
            defaults: { role: role }
        });
        if (!created) {
            userGroup.role = role;
            await userGroup.save();
        }

        await bot.sendMessage(chatId, `✅ Роль *"${role}"* назначена!`, { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // ОТПРАВИТЬ УВЕДОМЛЕНИЕ ГРУППЕ
    // ============================================================
    if (data.startsWith('notify_group_')) {
        const groupId = parseInt(data.split('_')[2]);

        if (!(await isCurator(chatId, groupId)) && user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только куратор');
            return;
        }

        tempData[chatId] = { step: 'notify_group', groupId };
        await bot.sendMessage(chatId, '✏️ Введите сообщение для группы:');
        return;
    }

    // ============================================================
    // УПРАВЛЕНИЕ ПРЕДМЕТАМИ
    // ============================================================
    if (data.startsWith('manage_subjects_')) {
        const groupId = parseInt(data.split('_')[2]);

        if (!(await isCurator(chatId, groupId)) && user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только куратор');
            return;
        }

        const subjects = await Subject.findAll({ where: { groupId } });
        let message = '📚 *Предметы:*\n\n';
        subjects.forEach((s, i) => {
            message += `${i+1}. ${s.name}\n`;
        });
        if (subjects.length === 0) message += '📭 Нет предметов\n';

        const keyboard = {
            inline_keyboard: [
                [{ text: '➕ Добавить предмет', callback_data: `subject_add_${groupId}` }],
                [{ text: '🗑️ Удалить предмет', callback_data: `subject_delete_${groupId}` }],
                [{ text: '🔙 Назад', callback_data: `group_select_${groupId}` }]
            ]
        };

        await bot.sendMessage(chatId, message, { reply_markup: keyboard, parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // УДАЛЕНИЕ ПРЕДМЕТА
    // ============================================================
    if (data.startsWith('subject_delete_')) {
        const groupId = parseInt(data.split('_')[2]);

        if (!(await isCurator(chatId, groupId)) && user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только куратор');
            return;
        }

        const subjects = await Subject.findAll({ where: { groupId } });

        if (subjects.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет предметов');
            return;
        }

        const keyboard = { inline_keyboard: [] };
        subjects.forEach(s => {
            keyboard.inline_keyboard.push([
                { text: `🗑️ ${s.name}`, callback_data: `subject_delete_do_${s.id}` }
            ]);
        });

        await bot.sendMessage(chatId, 'Выберите предмет для удаления:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // УДАЛИТЬ ПРЕДМЕТ
    // ============================================================
    if (data.startsWith('subject_delete_do_')) {
        const subjectId = parseInt(data.split('_')[3]);
        const subject = await Subject.findByPk(subjectId);

        if (!subject) {
            await bot.sendMessage(chatId, '❌ Предмет не найден');
            return;
        }

        const groupId = subject.groupId;
        await subject.destroy();

        await bot.sendMessage(chatId, `✅ Предмет удалён!`, { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // РАСПИСАНИЕ (ПОКАЗАТЬ)
    // ============================================================
    if (data.startsWith('schedule_')) {
        const groupId = parseInt(data.split('_')[2]);
        const group = await Group.findByPk(groupId);
        const schedules = await Schedule.findAll({ where: { groupId } });

        if (schedules.length === 0) {
            await bot.sendMessage(chatId, `📅 Расписание пока не добавлено`);
            return;
        }

        const days = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
        let message = `📅 *Расписание*\n\n`;

        const grouped = {};
        schedules.forEach(s => {
            const dayName = days[s.dayOfWeek];
            if (!grouped[dayName]) grouped[dayName] = [];
            grouped[dayName].push(s);
        });

        for (const [day, items] of Object.entries(grouped)) {
            message += `*${day}:*\n`;
            items.forEach(s => {
                message += `   ${s.startTime} - ${s.endTime} | ${s.subjectName}\n`;
            });
            message += '\n';
        }

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // УПРАВЛЕНИЕ РАСПИСАНИЕМ
    // ============================================================
    if (data.startsWith('schedule_manage_')) {
        const groupId = parseInt(data.split('_')[2]);

        if (!(await isCurator(chatId, groupId)) && user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только куратор');
            return;
        }

        const keyboard = {
            inline_keyboard: [
                [{ text: '➕ Добавить занятие', callback_data: `schedule_add_${groupId}` }],
                [{ text: '🗑️ Удалить занятие', callback_data: `schedule_delete_${groupId}` }],
                [{ text: '🔙 Назад', callback_data: `group_select_${groupId}` }]
            ]
        };

        await bot.sendMessage(chatId, '📅 Управление расписанием:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ДОБАВЛЕНИЕ ЗАНЯТИЯ
    // ============================================================
    if (data.startsWith('schedule_add_')) {
        const groupId = parseInt(data.split('_')[2]);

        if (!(await isCurator(chatId, groupId)) && user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только куратор');
            return;
        }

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

        await bot.sendMessage(chatId, '📅 Выберите день:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // ВЫБОР ДНЯ ДЛЯ РАСПИСАНИЯ
    // ============================================================
    if (data.startsWith('schedule_day_')) {
        const parts = data.split('_');
        const day = parseInt(parts[2]);
        const groupId = parseInt(parts[3]);

        if (!tempData[chatId]) tempData[chatId] = {};
        tempData[chatId].dayOfWeek = day;
        tempData[chatId].step = 'schedule_start_time';

        await bot.sendMessage(chatId, '✏️ Введите время начала (например: `09:00`):', { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // УДАЛЕНИЕ ЗАНЯТИЯ
    // ============================================================
    if (data.startsWith('schedule_delete_')) {
        const groupId = parseInt(data.split('_')[2]);

        if (!(await isCurator(chatId, groupId)) && user.role !== 'admin') {
            await bot.sendMessage(chatId, '⛔ Только куратор');
            return;
        }

        const schedules = await Schedule.findAll({ where: { groupId } });

        if (schedules.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет занятий');
            return;
        }

        const keyboard = { inline_keyboard: [] };
        const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
        schedules.forEach(s => {
            keyboard.inline_keyboard.push([
                { text: `🗑️ ${days[s.dayOfWeek]} ${s.startTime}-${s.endTime} ${s.subjectName}`, callback_data: `schedule_delete_do_${s.id}` }
            ]);
        });

        await bot.sendMessage(chatId, 'Выберите занятие для удаления:', { reply_markup: keyboard });
        return;
    }

    // ============================================================
    // УДАЛИТЬ ЗАНЯТИЕ
    // ============================================================
    if (data.startsWith('schedule_delete_do_')) {
        const scheduleId = parseInt(data.split('_')[3]);
        const scheduleItem = await Schedule.findByPk(scheduleId);

        if (!scheduleItem) {
            await bot.sendMessage(chatId, '❌ Занятие не найдено');
            return;
        }

        await scheduleItem.destroy();
        await bot.sendMessage(chatId, '✅ Занятие удалено!', { parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // НАСТРОЙКИ
    // ============================================================
    if (data.startsWith('settings_')) {
        const groupId = parseInt(data.split('_')[2]);
        const userData = await getUser(chatId);
        const status = userData.notificationsEnabled ? '✅ Включены' : '❌ Отключены';

        const keyboard = {
            inline_keyboard: [
                [{ text: `🔔 Уведомления: ${status}`, callback_data: `settings_toggle_${groupId}` }],
                [{ text: '🔙 Назад', callback_data: `group_select_${groupId}` }]
            ]
        };

        await bot.sendMessage(chatId, `⚙️ *Настройки*\n\nУведомления: ${status}`, { reply_markup: keyboard, parse_mode: 'Markdown' });
        return;
    }

    // ============================================================
    // ВКЛЮЧИТЬ/ВЫКЛЮЧИТЬ УВЕДОМЛЕНИЯ
    // ============================================================
    if (data.startsWith('settings_toggle_')) {
        const groupId = parseInt(data.split('_')[2]);
        const userData = await getUser(chatId);

        userData.notificationsEnabled = !userData.notificationsEnabled;
        await userData.save();

        const status = userData.notificationsEnabled ? '✅ Включены' : '❌ Отключены';

        const keyboard = {
            inline_keyboard: [
                [{ text: `🔔 Уведомления: ${status}`, callback_data: `settings_toggle_${groupId}` }],
                [{ text: '🔙 Назад', callback_data: `group_select_${groupId}` }]
            ]
        };

        await bot.sendMessage(chatId, `⚙️ Обновлено: ${status}`, { reply_markup: keyboard, parse_mode: 'Markdown' });
        return;
    }

    if (data !== 'noop') {
        await bot.sendMessage(chatId, '❌ Неизвестная команда');
    }
});

// ============================================================
// 10. ОБРАБОТЧИК ТЕКСТОВЫХ СООБЩЕНИЙ
// ============================================================
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;

    if (!text || text.startsWith('/')) return;

    console.log(`🔔 Текст: "${text}" от ${chatId}`);

    try {
        const user = await getUser(chatId);

        // ============================================================
        // 10.1. СОЗДАНИЕ ГРУППЫ - НАЗВАНИЕ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'group_name') {
            tempData[chatId].name = text;
            tempData[chatId].step = 'group_description';
            await bot.sendMessage(
                chatId,
                '✏️ Введите описание группы (или "-" для пропуска):',
                { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return;
        }

        // ============================================================
        // 10.2. СОЗДАНИЕ ГРУППЫ - ОПИСАНИЕ
        // ============================================================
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
                await bot.sendMessage(admin.telegramId, `📢 Заявка на группу "${groupName}"`);
            }
            return;
        }

        // ============================================================
        // 10.3. ДОБАВЛЕНИЕ ЗАДАЧИ - НАЗВАНИЕ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'task_title') {
            tempData[chatId].title = text;
            tempData[chatId].step = 'task_description';
            await bot.sendMessage(
                chatId,
                '✏️ Введите описание (или "-"):',
                { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return;
        }

        // ============================================================
        // 10.4. ДОБАВЛЕНИЕ ЗАДАЧИ - ОПИСАНИЕ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'task_description') {
            tempData[chatId].description = text === '-' ? '' : text;
            tempData[chatId].step = 'task_deadline';
            await bot.sendMessage(
                chatId,
                '✏️ Введите дедлайн (ДД.ММ.ГГГГ ЧЧ:ММ):',
                { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return;
        }

        // ============================================================
        // 10.5. ДОБАВЛЕНИЕ ЗАДАЧИ - ДЕДЛАЙН
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'task_deadline') {
            const deadline = moment(text, ['DD.MM.YYYY HH:mm', 'DD.MM.YYYY']);
            if (!deadline.isValid()) {
                await bot.sendMessage(chatId, '❌ Неверный формат. Попробуйте снова:');
                return;
            }

            tempData[chatId].deadline = deadline.toDate();
            tempData[chatId].step = 'task_visibility';

            const canCreateGroupTask = user.role === 'admin' || await isCurator(chatId, tempData[chatId].groupId);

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

            await bot.sendMessage(chatId, '🔰 Для кого?', { reply_markup: keyboard });
            return;
        }

        // ============================================================
        // 10.6. ДОБАВЛЕНИЕ ПРЕДМЕТА (куратор)
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'subject_add_direct') {
            const groupId = tempData[chatId].groupId;

            await Subject.create({
                name: text,
                groupId: groupId
            });

            delete tempData[chatId];
            await bot.sendMessage(chatId, `✅ Предмет *"${text}"* добавлен!`, { parse_mode: 'Markdown' });
            return;
        }

        // ============================================================
        // 10.7. ЗАЯВКА НА ПРЕДМЕТ
        // ============================================================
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
            await bot.sendMessage(chatId, `✅ Заявка на предмет *"${text}"* отправлена!`, { parse_mode: 'Markdown' });
            return;
        }

        // ============================================================
        // 10.8. УВЕДОМЛЕНИЕ ГРУППЕ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'notify_group') {
            const groupId = tempData[chatId].groupId;
            const group = await Group.findByPk(groupId);

            await bot.sendMessage(chatId, '⏳ Отправка...');

            const users = await User.findAll({
                include: [{ model: Group, where: { id: groupId } }]
            });

            let sentCount = 0;
            for (const u of users) {
                if (u.telegramId === chatId) continue;
                try {
                    await bot.sendMessage(u.telegramId, `📢 *Уведомление*\n\n${text}`, { parse_mode: 'Markdown' });
                    sentCount++;
                } catch (error) {}
            }

            delete tempData[chatId];
            await bot.sendMessage(chatId, `✅ Отправлено ${sentCount} участникам`);
            return;
        }

        // ============================================================
        // 10.9. РАСПИСАНИЕ - ВРЕМЯ НАЧАЛА
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'schedule_start_time') {
            const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
            if (!timeRegex.test(text)) {
                await bot.sendMessage(chatId, '❌ Неверный формат. Используйте ЧЧ:ММ');
                return;
            }

            tempData[chatId].startTime = text;
            tempData[chatId].step = 'schedule_end_time';
            await bot.sendMessage(chatId, '✏️ Введите время окончания (например: `10:30`):', { parse_mode: 'Markdown' });
            return;
        }

        // ============================================================
        // 10.10. РАСПИСАНИЕ - ВРЕМЯ ОКОНЧАНИЯ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'schedule_end_time') {
            const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
            if (!timeRegex.test(text)) {
                await bot.sendMessage(chatId, '❌ Неверный формат. Используйте ЧЧ:ММ');
                return;
            }

            tempData[chatId].endTime = text;
            tempData[chatId].step = 'schedule_subject';
            await bot.sendMessage(chatId, '✏️ Введите название предмета:');
            return;
        }

        // ============================================================
        // 10.11. РАСПИСАНИЕ - ПРЕДМЕТ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'schedule_subject') {
            tempData[chatId].subjectName = text;
            tempData[chatId].step = 'schedule_teacher';
            await bot.sendMessage(chatId, '✏️ Введите преподавателя (или "-"):');
            return;
        }

        // ============================================================
        // 10.12. РАСПИСАНИЕ - ПРЕПОДАВАТЕЛЬ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'schedule_teacher') {
            tempData[chatId].teacher = text === '-' ? null : text;
            tempData[chatId].step = 'schedule_room';
            await bot.sendMessage(chatId, '✏️ Введите аудиторию (или "-"):');
            return;
        }

        // ============================================================
        // 10.13. РАСПИСАНИЕ - АУДИТОРИЯ → СОХРАНЕНИЕ
        // ============================================================
        if (tempData[chatId] && tempData[chatId].step === 'schedule_room') {
            const data = tempData[chatId];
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
            return;
        }

    } catch (error) {
        console.error('Ошибка:', error);
        await bot.sendMessage(chatId, '❌ Ошибка. Попробуйте снова.');
    }
});

// ============================================================
// 11. УВЕДОМЛЕНИЯ
// ============================================================
async function checkDeadlines() {
    console.log('⏰ Проверка дедлайнов...');

    try {
        const now = moment();
        const weekLater = now.clone().add(7, 'days').toDate();
        const threeDaysLater = now.clone().add(3, 'days').toDate();

        const weekTasks = await Task.findAll({
            where: {
                isCompleted: false,
                deadline: { [Op.between]: [now.toDate(), weekLater] }
            },
            include: [{ model: User }, { model: Subject }]
        });

        const userTasks = {};
        weekTasks.forEach(task => {
            const userId = task.userId;
            if (!userTasks[userId]) userTasks[userId] = [];
            userTasks[userId].push(task);
        });

        for (const [userId, tasks] of Object.entries(userTasks)) {
            const user = await User.findByPk(userId);
            if (!user || !user.notificationsEnabled) continue;

            let message = `⏰ *Напоминание!*\n\n`;
            tasks.forEach(task => {
                const days = moment(task.deadline).diff(moment(), 'days');
                message += `📌 *${task.title}* (${days} дн.)\n`;
            });

            await bot.sendMessage(user.telegramId, message, { parse_mode: 'Markdown' });
        }

        const urgentTasks = await Task.findAll({
            where: {
                isCompleted: false,
                deadline: { [Op.between]: [now.toDate(), threeDaysLater] }
            },
            include: [{ model: User }, { model: Subject }]
        });

        const urgentUserTasks = {};
        urgentTasks.forEach(task => {
            const userId = task.userId;
            if (!urgentUserTasks[userId]) urgentUserTasks[userId] = [];
            const alreadyNotified = weekTasks.some(t => t.id === task.id);
            if (!alreadyNotified) {
                urgentUserTasks[userId].push(task);
            }
        });

        for (const [userId, tasks] of Object.entries(urgentUserTasks)) {
            const user = await User.findByPk(userId);
            if (!user || !user.notificationsEnabled) continue;

            let message = `🚨 *СРОЧНО!*\n\n`;
            tasks.forEach(task => {
                const days = moment(task.deadline).diff(moment(), 'days');
                message += `⚠️ *${task.title}* (${days} дн.)\n`;
            });

            await bot.sendMessage(user.telegramId, message, { parse_mode: 'Markdown' });
        }

    } catch (error) {
        console.error('Ошибка проверки дедлайнов:', error);
    }
}

schedule.scheduleJob('0 9 * * *', checkDeadlines);
setTimeout(checkDeadlines, 5000);

// ============================================================
// 12. ЗАПУСК
// ============================================================
(async () => {
    try {
        await sequelize.authenticate();
        console.log('✅ Подключение к MySQL успешно!');

        await sequelize.sync({ alter: true });
        console.log('✅ Таблицы созданы!');

        console.log('🚀 БОТ ГОТОВ К РАБОТЕ!');
        console.log('📋 Напишите /start в Telegram');

    } catch (error) {
        console.error('❌ Ошибка подключения к базе данных:', error);
        console.error('❌ Проверьте пароль в строке sequelize!');
    }
})();