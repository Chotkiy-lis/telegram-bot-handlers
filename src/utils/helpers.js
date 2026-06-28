const moment = require('moment');

module.exports = {
    formatDate: (date) => moment(date).format('DD.MM.YYYY'),
    
    formatDateTime: (date) => moment(date).format('DD.MM.YYYY HH:mm'),
    
    getDaysLeft: (date) => moment(date).diff(moment(), 'days'),
    
    isOverdue: (date) => moment(date).isBefore(moment()),
    
    getTaskIcon: (days) => {
        if (days < 0) return '🔴';
        if (days <= 3) return '🟡';
        if (days <= 7) return '🟠';
        return '🟢';
    },
    
    getTaskStatusText: (days) => {
        if (days < 0) return '🔥 Просрочено!';
        if (days === 0) return '🔥 Сегодня!';
        if (days <= 3) return `⚠️ ${days} дн.`;
        return `${days} дн.`;
    },
    
    getTaskPriority: (days) => {
        if (days < 0) return 'critical';
        if (days <= 3) return 'high';
        if (days <= 7) return 'medium';
        return 'low';
    },
    
    getDateFromString: (text) => {
        const formats = ['DD.MM.YYYY HH:mm', 'DD.MM.YYYY'];
        const date = moment(text, formats);
        return date.isValid() ? date.toDate() : null;
    },
    
    isValidTime: (text) => {
        return /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(text);
    },
    
    escapeMarkdown: (text) => {
        if (!text) return '';
        return text.replace(/([_\*\[\]\(\)~`>#+\-=|{}.!])/g, '\\$1');
    }
};