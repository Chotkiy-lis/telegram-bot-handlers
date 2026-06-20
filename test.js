const TelegramBot = require('node-telegram-bot-api');
const { Sequelize, DataTypes } = require('sequelize');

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
// 2. МОДЕЛИ (ВСЕ ИМЕНА ТАБЛИЦ В НИЖНЕМ РЕГИСТРЕ)
// ============================================================
const User = sequelize.define('user', {
    telegramId: { type: DataTypes.BIGINT, allowNull: false, unique: true },
    firstName: DataTypes.STRING,
    role: { type: DataTypes.ENUM('user', 'curator', 'admin'), defaultValue: 'user' }
}, {
    tableName: 'users',
    timestamps: true
});

const GroupRequest = sequelize.define('grouprequest', {
    name: { type: DataTypes.STRING, allowNull: false },
    description: DataTypes.TEXT,
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), defaultValue: 'pending' }
}, {
    tableName: 'grouprequests',
    timestamps: true
});

// ============================================================
// 3. СВЯЗИ
// ============================================================
User.hasMany(GroupRequest, { foreignKey: 'userId' });
GroupRequest.belongsTo(User, { foreignKey: 'userId' });

// ============================================================
// 4. БОТ
// ============================================================
// !!! ЗАМЕНИТЕ 'СЮДА_ВАШ_ТОКЕН' НА РЕАЛЬНЫЙ ТОКЕН ОТ @BotFather !!!
const token = '8619386659:AAEvoChEfz_uye8oWy3xi9zrSGNHlFAaCA4';
const bot = new TelegramBot(token, { polling: true });

console.log('🤖 Бот запускается...');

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
            role: 'user'
        });
    }
    return user;
}

// ============================================================
// 6. КЛАВИАТУРА
// ============================================================
async function getMainKeyboard() {
    return {
        inline_keyboard: [
            [{ text: '➕ Добавить группу', callback_data: 'add_group' }]
        ]
    };
}

// ============================================================
// 7. КОМАНДА /start
// ============================================================
bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;
    console.log(`🔔 /start от ${chatId}`);

    try {
        await getUser(chatId);
        const keyboard = await getMainKeyboard();
        await bot.sendMessage(
            chatId,
            '👋 Привет! Нажми кнопку "Добавить группу"',
            { reply_markup: keyboard }
        );
    } catch (error) {
        console.error('Ошибка /start:', error);
        await bot.sendMessage(chatId, '❌ Ошибка: ' + error.message);
    }
});

// ============================================================
// 8. ОБРАБОТЧИК КНОПОК
// ============================================================
bot.on('callback_query', async (callbackQuery) => {
    const chatId = callbackQuery.message.chat.id;
    const data = callbackQuery.data;

    await bot.answerCallbackQuery(callbackQuery.id);
    console.log(`🔔 Кнопка: ${data} от ${chatId}`);

    if (data === 'add_group') {
        tempData[chatId] = { step: 'name' };
        await bot.sendMessage(
            chatId,
            '✏️ Введите название группы:',
            { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
        );
        return;
    }

    if (data === 'cancel') {
        delete tempData[chatId];
        await bot.sendMessage(chatId, '✅ Отменено');
        const keyboard = await getMainKeyboard();
        await bot.sendMessage(chatId, 'Выберите действие:', { reply_markup: keyboard });
        return;
    }
});

// ============================================================
// 9. ОБРАБОТЧИК ТЕКСТОВЫХ СООБЩЕНИЙ
// ============================================================
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;

    if (!text || text.startsWith('/')) return;

    console.log(`🔔 Текст: "${text}" от ${chatId}`);

    try {
        const user = await getUser(chatId);

        if (tempData[chatId] && tempData[chatId].step === 'name') {
            tempData[chatId].name = text;
            tempData[chatId].step = 'description';
            await bot.sendMessage(
                chatId,
                '✏️ Введите описание группы (или "-" для пропуска):',
                { reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'cancel' }]] } }
            );
            return;
        }

        if (tempData[chatId] && tempData[chatId].step === 'description') {
            const description = text === '-' ? '' : text;
            const groupName = tempData[chatId].name;

            console.log(`📝 Создаём заявку: ${groupName}`);

            const request = await GroupRequest.create({
                name: groupName,
                description: description,
                userId: user.id,
                status: 'pending'
            });

            console.log(`✅ Заявка создана! ID: ${request.id}`);

            delete tempData[chatId];

            await bot.sendMessage(
                chatId,
                `✅ Заявка на создание группы *"${groupName}"* отправлена!`,
                { parse_mode: 'Markdown' }
            );

            const keyboard = await getMainKeyboard();
            await bot.sendMessage(chatId, 'Выберите действие:', { reply_markup: keyboard });
            return;
        }

    } catch (error) {
        console.error('❌ Ошибка:', error);
        await bot.sendMessage(chatId, '❌ Ошибка: ' + error.message);
    }
});

// ============================================================
// 10. ЗАПУСК
// ============================================================
(async () => {
    try {
        await sequelize.authenticate();
        console.log('✅ Подключение к MySQL успешно!');

        // ПРОВЕРЯЕМ, ЧТО ТАБЛИЦЫ ЕСТЬ, ЕСЛИ НЕТ - СОЗДАЁМ
        await sequelize.sync({ alter: true });
        console.log('✅ Таблицы проверены!');

        console.log('🚀 Бот готов!');
    } catch (error) {
        console.error('❌ Ошибка подключения:', error);
    }
})();