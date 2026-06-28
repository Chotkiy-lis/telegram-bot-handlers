const { Sequelize, DataTypes } = require('sequelize');
require('dotenv').config();

const sequelize = new Sequelize(
    process.env.DB_NAME,
    process.env.DB_USER,
    process.env.DB_PASSWORD,
    {
        host: process.env.DB_HOST,
        dialect: 'mysql',
        logging: false
    }
);

// Импорт моделей
const User = require('./User')(sequelize, DataTypes);
const Group = require('./Group')(sequelize, DataTypes);
const Subject = require('./Subject')(sequelize, DataTypes);
const Task = require('./Task')(sequelize, DataTypes);
const GroupRequest = require('./GroupRequest')(sequelize, DataTypes);
const SubjectRequest = require('./SubjectRequest')(sequelize, DataTypes);
const Schedule = require('./Schedule')(sequelize, DataTypes);

// ============================
// СВЯЗИ МЕЖДУ ТАБЛИЦАМИ
// ============================

// User <-> Group (многие ко многим)
User.belongsToMany(Group, { through: 'UserGroups' });
Group.belongsToMany(User, { through: 'UserGroups' });

// User -> Task (один ко многим)
User.hasMany(Task, { foreignKey: 'userId' });
Task.belongsTo(User);

// Group -> Task (один ко многим)
Group.hasMany(Task, { foreignKey: 'groupId' });
Task.belongsTo(Group);

// Group -> Subject (один ко многим)
Group.hasMany(Subject, { foreignKey: 'groupId' });
Subject.belongsTo(Group);

// Subject -> Task (один ко многим)
Subject.hasMany(Task, { foreignKey: 'subjectId' });
Task.belongsTo(Subject);

// User -> GroupRequest (один ко многим)
User.hasMany(GroupRequest, { foreignKey: 'userId' });
GroupRequest.belongsTo(User);

// User -> SubjectRequest (один ко многим)
User.hasMany(SubjectRequest, { foreignKey: 'userId' });
SubjectRequest.belongsTo(User);

// Group -> Schedule (один ко многим)
Group.hasMany(Schedule, { foreignKey: 'groupId' });
Schedule.belongsTo(Group);

module.exports = {
    sequelize,
    User,
    Group,
    Subject,
    Task,
    GroupRequest,
    SubjectRequest,
    Schedule
};