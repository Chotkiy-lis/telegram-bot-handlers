const TelegramBot = require('node-telegram-bot-api');

// !!! ЗАМЕНИТЕ НА ВАШ ТОКЕН !!!
const token = '8619386659:AAEvoChEfz_uye8oWy3xi9zrSGNHlFAaCA4';
const bot = new TelegramBot(token, { polling: true });

console.log('🔍 ТЕСТОВЫЙ БОТ ЗАПУЩЕН');

// Команда /start
bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    console.log(`📩 /start от ${chatId}`);
    
    const keyboard = {
        inline_keyboard: [
            [{ text: '📚 ТЕСТОВАЯ ГРУППА', callback_data: 'test_group' }],
            [{ text: '➕ Добавить группу', callback_data: 'add_group' }]
        ]
    };
    
    bot.sendMessage(chatId, '👋 Нажми на кнопку "📚 ТЕСТОВАЯ ГРУППА"', { reply_markup: keyboard });
});

// Обработка нажатий на кнопки
bot.on('callback_query', (callbackQuery) => {
    const chatId = callbackQuery.message.chat.id;
    const data = callbackQuery.data;
    
    bot.answerCallbackQuery(callbackQuery.id);
    console.log(`🔔 НАЖАТА КНОПКА: ${data} от ${chatId}`);
    
    if (data === 'test_group') {
        bot.sendMessage(chatId, '✅ ТЫ НАЖАЛ НА ГРУППУ! МЕНЮ ОТКРЫВАЕТСЯ! 🎉');
    } else if (data === 'add_group') {
        bot.sendMessage(chatId, '✅ ТЫ НАЖАЛ "ДОБАВИТЬ ГРУППУ"');
    } else {
        bot.sendMessage(chatId, `❌ Неизвестная кнопка: ${data}`);
    }
});

console.log('✅ Тестовый бот готов! Напиши /start в Telegram');