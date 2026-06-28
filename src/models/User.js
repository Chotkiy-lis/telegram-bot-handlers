module.exports = (sequelize, DataTypes) => {
    return sequelize.define('User', {
        telegramId: { 
            type: DataTypes.BIGINT, 
            allowNull: false, 
            unique: true 
        },
        username: {
            type: DataTypes.STRING,
            allowNull: true
        },
        firstName: {
            type: DataTypes.STRING,
            allowNull: true
        },
        lastName: {
            type: DataTypes.STRING,
            allowNull: true
        },
        role: {
            type: DataTypes.ENUM('user', 'curator', 'admin'),
            defaultValue: 'user'
        },
        notificationsEnabled: {
            type: DataTypes.BOOLEAN,
            defaultValue: true
        }
    });
};