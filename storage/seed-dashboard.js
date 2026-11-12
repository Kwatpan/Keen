'use strict';

const Database = require('better-sqlite3');
const { MIGRATIONS } = require('./db');

const PROJECTS = [
  ['Northstar', '#3B6EA8'],
  ['Orchard', '#D08A3C'],
  ['Field notes', '#3F8F7B'],
  ['Studio', '#A0577A'],
  ['Research', '#7A6CC4'],
  ['Operations', '#8A9A5B'],
  ['Personal', '#64748B'],
  ['Planning', '#B7791F'],
];

const TASK_TITLES = [
  'Review the weekly plan',
  'Prepare a project update',
  'Refine the task workflow',
  'Write up research notes',
  'Check in with the team',
  'Plan the next milestone',
  'Review feedback and follow-ups',
  'Finish a focused work block',
];

function createSeededDatabase(now = new Date()) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  MIGRATIONS.forEach((migration, index) => {
    db.transaction(() => {
      db.exec(migration);
      db.pragma(`user_version = ${index + 1}`);
    })();
  });

  const random = (() => {
    let value = 0x4b45454e;
    return () => {
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      return (value >>> 0) / 0x100000000;
    };
  })();
  const insertProject = db.prepare('INSERT INTO projects (name, color) VALUES (?, ?)');
  const projectIds = PROJECTS.map(([name, color]) => insertProject.run(name, color).lastInsertRowid);
  const insertTask = db.prepare(
    `INSERT INTO tasks
       (title, project_id, task_date, status, progress, estimate_min, actual_min, sort_order, created_at, updated_at, completed_at)
     VALUES
       (@title, @project_id, @task_date, @status, @progress, @estimate_min, @actual_min, @sort_order, @created_at, @created_at, @completed_at)`
  );
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startYear = end.getUTCFullYear() - 3;
  const startDay = Math.min(end.getUTCDate(), new Date(Date.UTC(startYear, end.getUTCMonth() + 1, 0)).getUTCDate());
  const start = new Date(Date.UTC(startYear, end.getUTCMonth(), startDay));
  const days = Math.round((end - start) / 86400000) + 1;

  const seed = db.transaction(() => {
    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date(start);
      date.setUTCDate(date.getUTCDate() + offset);
      const weekday = date.getUTCDay();
      const taskCount = offset === 0 || offset === days - 1
        ? 1
        : weekday === 0 || weekday === 6
        ? (random() < 0.3 ? 1 : 0)
        : 1 + Math.floor(random() * 4);
      const taskDate = date.toISOString().slice(0, 10);
      const createdAt = `${taskDate} 12:00:00`;

      for (let index = 0; index < taskCount; index += 1) {
        const statusRoll = random();
        const status = statusRoll < 0.65 ? 'done'
          : statusRoll < 0.82 ? 'doing'
            : statusRoll < 0.9 ? 'blocked' : 'todo';
        const estimate = 25 + Math.floor(random() * 8) * 15;
        const actual = Math.max(5, estimate + Math.floor((random() - 0.45) * estimate));
        insertTask.run({
          title: TASK_TITLES[Math.floor(random() * TASK_TITLES.length)],
          project_id: random() < 0.08 ? null : projectIds[Math.floor(random() * projectIds.length)],
          task_date: taskDate,
          status,
          progress: status === 'done' ? 100 : status === 'doing' ? 50 : 0,
          estimate_min: estimate,
          actual_min: actual,
          sort_order: index,
          created_at: createdAt,
          completed_at: status === 'done' ? createdAt : null,
        });
      }
    }
  });
  seed();
  return db;
}

module.exports = { createSeededDatabase };
