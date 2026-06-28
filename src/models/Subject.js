module.exports = (sequelize, DataTypes) => {
    return sequelize.define('Subject', {
        name: {
            type: DataTypes.STRING,
            allowNull: false
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: true
        }
    });
};