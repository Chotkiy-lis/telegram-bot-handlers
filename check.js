const TelegramBot = require('node-telegram-bot-api');

// СЮДА ВСТАВЬТЕ ВАШ ТОКЕН
const token = '8619386659:AAEvoChEfz_uye8oWy3xi9zrSGNHlFAaCA4';

const bot = new TelegramBot(token, { polling: true });

console.log('✅ Проверочный бот запущен и ждет сообщений...');

// Ловим ЛЮБЫЕ сообщения
bot.on('message', (msg) => {
    console.log('🔔 Получено сообщение от пользователя:', msg.text);
    bot.sendMessage(msg.chat.id, '✅ Бот работает! Вы написали: ' + msg.text);
});

// Ловим команду /start
bot.onText(/\/start/, (msg) => {
    console.log('🔔 Получена команда /start');
    bot.sendMessage(msg.chat.id, '🚀 Привет! Бот работает отлично!');
});