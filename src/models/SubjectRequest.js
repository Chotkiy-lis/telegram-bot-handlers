module.exports = (sequelize, DataTypes) => {
    return sequelize.define('SubjectRequest', {
        name: {
            type: DataTypes.STRING,
            allowNull: false
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        status: {
            type: DataTypes.ENUM('pending', 'approved', 'rejected'),
            defaultValue: 'pending'
        },
        groupId: {
            type: DataTypes.INTEGER,
            allowNull: false
        }
    });
};