const TelegramBot = require('node-telegram-bot-api');

// ВСТАВЬТЕ СВОЙ ТОКЕН
const token = '8619386659:AAEvoChEfz_uye8oWy3xi9zrSGNHlFAaCA4';
const bot = new TelegramBot(token, { polling: true });

console.log('🤖 ПРОСТОЙ БОТ ЗАПУЩЕН');

// Хранилище
const users = {};

// КОМАНДА /start
bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    console.log(`📩 /start от ${chatId}`);
    
    const keyboard = {
        inline_keyboard: [
            [{ text: '📚 Моя группа', callback_data: 'group_1' }],
            [{ text: '➕ Добавить группу', callback_data: 'add_group' }]
        ]
    };
    
    bot.sendMessage(chatId, '👋 Привет! Нажми на кнопку "Моя группа"', { 
        reply_markup: keyboard 
    });
});

// Обработка нажатий
bot.on('callback_query', (callbackQuery) => {
    const chatId = callbackQuery.message.chat.id;
    const data = callbackQuery.data;
    
    bot.answerCallbackQuery(callbackQuery.id);
    console.log(`🔔 Кнопка: ${data}`);
    
    if (data === 'group_1') {
        const keyboard = {
            inline_keyboard: [
                [{ text: '📋 Задачи', callback_data: 'tasks' }],
                [{ text: '➕ Добавить задачу', callback_data: 'add_task' }],
                [{ text: '⬅️ Назад', callback_data: 'back' }]
            ]
        };
        bot.sendMessage(chatId, '📚 *Моя группа*\n\nВыберите действие:', { 
            reply_markup: keyboard,
            parse_mode: 'Markdown'
        });
    }
    else if (data === 'add_group') {
        bot.sendMessage(chatId, '✏️ Введите название группы:');
        users[chatId] = { step: 'group_name' };
    }
    else if (data === 'tasks') {
        bot.sendMessage(chatId, '📋 Список задач:\n\n1. Сделать домашку (до 25.06)\n2. Подготовить проект (до 30.06)');
    }
    else if (data === 'add_task') {
        bot.sendMessage(chatId, '✏️ Введите название задачи:');
        users[chatId] = { step: 'task_name' };
    }
    else if (data === 'back') {
        const keyboard = {
            inline_keyboard: [
                [{ text: '📚 Моя группа', callback_data: 'group_1' }],
                [{ text: '➕ Добавить группу', callback_data: 'add_group' }]
            ]
        };
        bot.sendMessage(chatId, '👋 Главное меню:', { reply_markup: keyboard });
    }
});

// Обработка текста
bot.on('message', (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;
    
    if (!text || text.startsWith('/')) return;
    
    console.log(`📝 Текст: "${text}"`);
    
    // Создание группы
    if (users[chatId] && users[chatId].step === 'group_name') {
        delete users[chatId];
        bot.sendMessage(chatId, `✅ Группа "${text}" создана!`);
        
        const keyboard = {
            inline_keyboard: [
                [{ text: '📚 Моя группа', callback_data: 'group_1' }],
                [{ text: '➕ Добавить группу', callback_data: 'add_group' }]
            ]
        };
        bot.sendMessage(chatId, '👋 Главное меню:', { reply_markup: keyboard });
    }
    // Создание задачи
    else if (users[chatId] && users[chatId].step === 'task_name') {
        delete users[chatId];
        bot.sendMessage(chatId, `✅ Задача "${text}" создана!`);
    }
});

console.log('✅ Бот готов! Напиши /start в Telegram');