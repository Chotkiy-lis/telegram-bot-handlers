module.exports = (sequelize, DataTypes) => {
    return sequelize.define('Schedule', {
        dayOfWeek: {
            type: DataTypes.INTEGER,
            allowNull: false
        },
        startTime: {
            type: DataTypes.STRING,
            allowNull: false
        },
        endTime: {
            type: DataTypes.STRING,
            allowNull: false
        },
        subjectName: {
            type: DataTypes.STRING,
            allowNull: false
        },
        teacher: {
            type: DataTypes.STRING,
            allowNull: true
        },
        room: {
            type: DataTypes.STRING,
            allowNull: true
        },
        groupId: {
            type: DataTypes.INTEGER,
            allowNull: false
        }
    });
};