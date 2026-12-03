// Run with Electron's Node so the native module matches (see README):
//   PowerShell: $env:ELECTRON_RUN_AS_NODE=1; npx electron test\storage.test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Database = require('better-sqlite3');
const { openDb, createRepo, parseMinutes, MIGRATIONS } = require('../storage/db');
const { createSeededDatabase } = require('../storage/seed-dashboard');
const { importLegacyJson } = require('../storage/migrate-json');
const { registerIpc } = require('../storage/ipc');
const parseMinutesInput = require('../storage/time');

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keen-'));
  const upgradeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'keen-v1-'));
  const db = openDb(dir);
  const repo = createRepo(db);

  try {
    assert.strictEqual(MIGRATIONS.length, 3);
    assert.strictEqual(db.pragma('user_version', { simple: true }), 3);
    assert.deepStrictEqual(repo.analyticsDateBounds(), { from_date: null, to_date: null });
    assert.deepStrictEqual(repo.dailyTotals('2026-01-01', '2026-12-31'), []);
    const oldDb = new Database(path.join(upgradeDir, 'tracker.db'));
    oldDb.exec(MIGRATIONS[0]);
    oldDb.prepare('INSERT INTO tasks (title, task_date, created_at) VALUES (?, ?, ?)').run(
      'Keep this row', '2026-01-02', '2026-01-02 09:00:00'
    );
    oldDb.prepare(
      `UPDATE tasks SET status = 'done', completed_at = '2026-01-02 10:00:00'
       WHERE title = 'Keep this row'`
    ).run();
    oldDb.prepare(
      `INSERT INTO tasks (title, task_date, created_at, deleted_at) VALUES (?, ?, ?, ?)`
    ).run('Keep deleted row', '2026-01-02', '2026-01-02 09:30:00', '2026-01-02 11:00:00');
    oldDb.pragma('user_version = 1');
    oldDb.close();
    const upgradedDb = openDb(upgradeDir);
    try {
      const upgradedRepo = createRepo(upgradedDb);
      assert.strictEqual(upgradedDb.pragma('user_version', { simple: true }), 3);
      assert.strictEqual(upgradedRepo.listAllTasks()[0].title, 'Keep this row');
      assert.ok(fs.existsSync(path.join(upgradeDir, 'tracker.db.pre-v1.bak')));
      assert.deepStrictEqual(
        upgradedRepo.listTaskHistory('2026-01-02', '2026-01-02')
          .filter((event) => event.title === 'Keep this row' || event.title === 'Keep deleted row')
          .map(({ title, type }) => [title, type])
          .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
        [
          ['Keep deleted row', 'deleted'],
          ['Keep deleted row', 'logged'],
          ['Keep this row', 'completed'],
          ['Keep this row', 'logged'],
        ]
      );
    } finally {
      upgradedDb.close();
    }

    [['90', 90], ['45m', 45], ['1h', 60], ['1.5h', 90], ['1h30', 90], ['', 0]]
      .forEach(([input, minutes]) => assert.strictEqual(parseMinutes(input), minutes));
    assert.strictEqual(parseMinutesInput('not a duration'), null);
    assert.strictEqual(db.prepare('PRAGMA table_info(tasks)').all().some((column) => column.name === 'recurrence'), true);

    const t0 = Date.UTC(2026, 10, 2, 9, 0, 0);
    const legacy = path.join(dir, 'tasks.json');
    fs.writeFileSync(legacy, JSON.stringify({
      tb: { id: 'tb', date: '2026-11-02', title: 'Second', tag: 'Alpha', mins: 30, status: 'blocked', created: t0 + 5000 },
      ta: { id: 'ta', date: '2026-11-02', title: 'First', tag: 'alpha', mins: 45, status: 'done', created: t0 },
      tc: { id: 'tc', date: '2026-11-03', title: 'No tag', tag: '', mins: 0, status: 'todo', created: t0 + 9000 },
      bad: { id: 'bad', date: 'nope', title: 'Broken date', tag: '', mins: 0, status: 'todo', created: t0 },
    }));
    const imported = importLegacyJson(db, repo, legacy);
    assert.deepStrictEqual([imported.found, imported.imported, imported.skipped], [true, 3, 1]);
    assert.ok(fs.existsSync(legacy + '.migrated') && !fs.existsSync(legacy));
    assert.strictEqual(importLegacyJson(db, repo, legacy).found, false);

    const handlers = {};
    let dialogArguments;
    let cancelSummary = false;
    registerIpc({ handle: (channel, handler) => { handlers[channel] = handler; } }, repo, {
      documentsPath: dir,
      dialog: {
        showSaveDialog: async (...args) => {
          dialogArguments = args;
          if (cancelSummary) return { canceled: true, filePath: '' };
          return { canceled: false, filePath: path.join(dir, 'summary.txt') };
        },
      },
    });

    const all = handlers['tasks:load']();
    const importedTasks = Object.values(all);
    assert.strictEqual(importedTasks.length, 3);
    const first = importedTasks.find((task) => task.title === 'First');
    assert.deepStrictEqual([first.tag, first.mins, first.status, first.date], ['alpha', 45, 'done', '2026-11-02']);
    assert.strictEqual(importedTasks.filter((task) => task.tag === 'alpha').length, 2);
    assert.strictEqual(first.created, t0);
    assert.deepStrictEqual(handlers['tasks:projects']().map((name) => name.toLowerCase()).sort(), ['alpha']);
    assert.deepStrictEqual(
      repo.listTaskHistory('2026-11-02', '2026-11-03')
        .filter((event) => ['First', 'Second', 'No tag'].includes(event.title))
        .map(({ title, type }) => [title, type])
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
      [
        ['First', 'completed'],
        ['First', 'logged'],
        ['No tag', 'logged'],
        ['Second', 'logged'],
      ]
    );
    assert.deepStrictEqual(repo.monthlyTrend('2026-01-01', '2026-12-31'), [
      { month: '2026-11', tasks: 3, done: 1, minutes: 75 },
    ]);
    assert.deepStrictEqual(handlers['analytics:bounds'](), {
      from_date: '2026-11-02',
      to_date: '2026-11-03',
    });
    assert.deepStrictEqual(
      handlers['analytics:daily-totals'](null, '2026-11-02', '2026-11-03'),
      [
        { day: '2026-11-02', tasks: 2, done: 1, minutes: 75 },
        { day: '2026-11-03', tasks: 1, done: 0, minutes: 0 },
      ]
    );
    assert.deepStrictEqual(handlers['analytics:week-summary'](null, '2026-11-02', '2026-11-03')
      .map(({ project, tasks }) => [project, tasks]), [['alpha', 2], ['No project', 1]]);
    assert.deepStrictEqual(
      handlers['analytics:monthly-trend'](null, '2026-11-01', '2026-11-30'),
      [{ month: '2026-11', tasks: 3, done: 1, minutes: 75 }]
    );
    assert.deepStrictEqual(
      handlers['analytics:patterns'](null, '2026-11-02', '2026-11-03')
        .map(({ weekday }) => weekday),
      [1, 2]
    );
    assert.strictEqual(handlers['analytics:tasks'](null, '2026-11-02', '2026-11-03').length, 3);
    assert.throws(() => handlers['analytics:daily-totals'](null, '2026-11-05', '2026-11-04'), /range/);
    assert.throws(() => handlers['analytics:tasks'](null, '2026-11-01', '2026-12-02'), /range/);
    assert.throws(() => handlers['analytics:project-trend'](null, 'not-a-date', '2026-11-03'), /date/);
    const project = handlers['projects:create'](null, { name: 'Roadmap', color: '#3B6EA8' });
    assert.deepStrictEqual([project.name, project.color, project.archived], ['Roadmap', '#3B6EA8', 0]);
    const projectTask = handlers['tasks:save'](null, {
      id: 'tproject1', date: '2026-11-10', title: 'Project task', tag: 'Roadmap', mins: 30, status: 'doing',
    });
    const projectSummary = handlers['projects:list']().find((item) => item.id === project.id);
    assert.deepStrictEqual(
      [projectSummary.tasks, projectSummary.done, projectSummary.minutes],
      [1, 0, 30]
    );
    assert.deepStrictEqual(
      handlers['analytics:project-progress'](null, '2026-11-10', '2026-11-10')
        .filter((item) => item.name === 'Roadmap')
        .map(({ tasks, done, minutes }) => [tasks, done, minutes]),
      [[1, 0, 30]]
    );
    assert.deepStrictEqual(
      handlers['analytics:project-trend'](null, '2026-11-10', '2026-11-10')
        .map(({ month, project, tasks, minutes }) => [month, project, tasks, minutes]),
      [['2026-11', 'Roadmap', 1, 30]]
    );
    assert.deepStrictEqual(
      handlers['projects:tasks'](null, String(project.id)).map(({ title, status, mins }) => [title, status, mins]),
      [['Project task', 'doing', 30]]
    );
    const renamedProject = handlers['projects:update'](null, String(project.id), {
      name: 'Keen Roadmap', color: '#3F8F7B',
    });
    assert.deepStrictEqual([renamedProject.name, renamedProject.color], ['Keen Roadmap', '#3F8F7B']);
    assert.strictEqual(handlers['tasks:load']()[projectTask.id].tag, 'Keen Roadmap');
    assert.strictEqual(handlers['projects:archive'](null, String(project.id), true).archived, 1);
    assert.ok(!handlers['tasks:projects']().includes('Keen Roadmap'));
    assert.strictEqual(handlers['projects:tasks'](null, String(project.id)).length, 1);
    assert.strictEqual(handlers['projects:archive'](null, String(project.id), false).archived, 0);
    assert.throws(() => handlers['projects:create'](null, { name: '   ', color: '#fff' }), /Project name/);
    assert.throws(() => handlers['projects:update'](null, String(project.id), { color: 'red' }), /six-digit hex/);
    assert.throws(() => handlers['projects:archive'](null, String(project.id), 'yes'), /archive state/);
    assert.throws(() => handlers['projects:tasks'](null, '999999'), /not found/);
    assert.throws(() => handlers['projects:update'](null, 'invalid', { name: 'Nope' }), /project id/);
    assert.strictEqual(handlers['projects:create'](null, { name: 'No color' }).color, null);

    const added = handlers['tasks:save'](null, {
      id: 'tnew123', date: '2026-11-04', title: ' New one ', tag: 'Beta',
      mins: '1h30', estimateMins: '2h', status: 'todo',
    });
    assert.ok(/^\d+$/.test(added.id) && added.title === 'New one');
    assert.deepStrictEqual([added.mins, added.estimateMins], [90, 120]);
    const edited = handlers['tasks:save'](null, {
      ...added, title: 'Edited title', tag: 'Gamma', mins: '45m', estimateMins: '1h', status: 'doing',
    });
    assert.deepStrictEqual(
      [edited.title, edited.tag, edited.mins, edited.estimateMins, edited.status],
      ['Edited title', 'Gamma', 45, 60, 'doing']
    );
    const completedAdded = handlers['tasks:save'](null, { ...edited, status: 'done' });
    assert.strictEqual(completedAdded.status, 'done');
    assert.deepStrictEqual(
      repo.listTaskHistory('2000-01-01', '2099-12-31')
        .filter((event) => event.taskId === added.id)
        .map((event) => event.type)
        .sort(),
      ['completed', 'logged']
    );

    handlers['tasks:save'](null, {
      id: 'testimated1', date: '2026-11-12', title: 'Estimated and spent',
      mins: 30, estimateMins: 60,
    });
    handlers['tasks:save'](null, {
      id: 'testimated2', date: '2026-11-12', title: 'Estimate without spent',
      mins: 0, estimateMins: 45,
    });
    handlers['tasks:save'](null, {
      id: 'testimated3', date: '2026-11-12', title: 'Spent without estimate',
      mins: 20,
    });
    assert.deepStrictEqual(
      repo.workPatterns('2026-11-12', '2026-11-12').map((row) => [
        row.tasks, row.comparable_tasks, row.estimated_minutes, row.actual_estimated_minutes,
      ]),
      [[3, 1, 60, 30]]
    );

    const source = handlers['tasks:save'](null, {
      id: 'tsource9', date: '2026-11-04', title: 'Carry this', tag: 'Gamma', mins: 30, status: 'todo',
    });
    const copied = handlers['tasks:copy-unfinished'](null, '2026-11-05');
    assert.strictEqual(copied.length, 1);
    assert.ok(copied.every((task) => task.date === '2026-11-05' && task.status === 'todo' && task.mins === 0));
    assert.ok(copied.every((task) => !task.recurrence));
    assert.ok(copied.every((task) =>
      repo.listTaskHistory('2000-01-01', '2099-12-31')
        .some((event) => event.taskId === task.id && event.type === 'logged')
    ));

    const order = repo.listTasksByDate('2026-11-04').map((task) => String(task.id));
    const reordered = handlers['tasks:reorder'](null, '2026-11-04', order.slice().reverse());
    assert.deepStrictEqual(reordered.map((task) => task.id), order.slice().reverse());
    assert.deepStrictEqual(reordered.map((task) => task.sortOrder), [0, 1]);
    assert.throws(() => handlers['tasks:reorder'](null, '2026-11-04', [order[0]]), /does not match/);
    assert.throws(() => handlers['tasks:reorder'](null, '2026-11-04', [order[0], order[0]]), /duplicate/);

    const movingTasks = [
      ['tmove11', 'Move first', '2026-11-20'],
      ['tmove12', 'Move selected', '2026-11-20'],
      ['tmove13', 'Move last', '2026-11-20'],
      ['tmove14', 'Destination first', '2026-11-21'],
      ['tmove15', 'Destination last', '2026-11-21'],
    ].map(([id, title, date]) => handlers['tasks:save'](null, { id, title, date }));
    const selectedMove = movingTasks[1];
    const moved = handlers['tasks:move'](null, selectedMove.id, '2026-11-21');
    assert.strictEqual(moved.id, selectedMove.id);
    assert.strictEqual(moved.date, '2026-11-21');
    assert.deepStrictEqual(
      repo.listTasksByDate('2026-11-20').map((task) => [task.title, task.sort_order]),
      [['Move first', 0], ['Move last', 1]]
    );
    assert.deepStrictEqual(
      repo.listTasksByDate('2026-11-21').map((task) => [task.title, task.sort_order]),
      [['Destination first', 0], ['Destination last', 1], ['Move selected', 2]]
    );
    assert.throws(() => handlers['tasks:move'](null, 'invalid', '2026-11-21'), /id/);
    assert.throws(() => handlers['tasks:move'](null, selectedMove.id, '2026-02-30'), /date/);

    const recurring = handlers['tasks:save'](null, {
      id: 'trepeat1', date: '2026-11-06', title: 'Weekday task', tag: 'Gamma',
      mins: '1.5h', status: 'todo', recurrence: 'weekdays',
    });
    const completed = handlers['tasks:save'](null, { ...recurring, status: 'done' });
    assert.strictEqual(completed.status, 'done');
    const mondayTask = repo.listTasksByDate('2026-11-09').find((task) => task.title === 'Weekday task');
    assert.ok(mondayTask, 'weekday recurrence skips the weekend');
    assert.deepStrictEqual([mondayTask.status, mondayTask.actual_min, mondayTask.recurrence], ['todo', 0, 'weekdays']);
    assert.ok(repo.listTaskHistory('2000-01-01', '2099-12-31')
      .some((event) => event.taskId === String(mondayTask.id) && event.type === 'logged'));
    handlers['tasks:save'](null, { ...completed, status: 'done' });
    assert.strictEqual(repo.listTasksByDate('2026-11-09').filter((task) => task.title === 'Weekday task').length, 1);
    const mondayTaskView = handlers['tasks:load']()[mondayTask.id];
    handlers['tasks:save'](null, { ...mondayTaskView, recurrence: 'weekly' });
    const updatedMonday = handlers['tasks:load']()[mondayTask.id];
    handlers['tasks:save'](null, { ...updatedMonday, status: 'done' });
    assert.ok(repo.listTasksByDate('2026-11-16').some((task) => task.title === 'Weekday task' && task.recurrence === 'weekly'));
    const historyBeforeMove = repo.listTaskHistory('2000-01-01', '2099-12-31').length;
    assert.throws(() => handlers['tasks:move'](null, mondayTask.id, '2026-11-16'), /already has a task/);
    const movedOccurrence = handlers['tasks:move'](null, mondayTask.id, '2026-11-17');
    assert.strictEqual(movedOccurrence.id, String(mondayTask.id));
    assert.strictEqual(movedOccurrence.date, '2026-11-17');
    assert.ok(repo.listTasksByDate('2026-11-16').some((task) => task.title === 'Weekday task'));
    assert.ok(!repo.listTasksByDate('2026-11-09').some((task) => task.id === mondayTask.id));
    assert.strictEqual(repo.listTaskHistory('2000-01-01', '2099-12-31').length, historyBeforeMove);

    const removed = handlers['tasks:remove'](null, added.id);
    assert.strictEqual(removed.id, added.id);
    assert.ok(!handlers['tasks:load']()[added.id]);
    const restored = handlers['tasks:undo'](null, added.id);
    assert.deepStrictEqual([restored.id, restored.title], [added.id, 'Edited title']);
    assert.throws(() => handlers['tasks:undo'](null, added.id), /not found/);
    assert.deepStrictEqual(
      repo.listTaskHistory('2000-01-01', '2099-12-31')
        .filter((event) => event.taskId === added.id)
        .map((event) => event.type)
        .sort(),
      ['completed', 'deleted', 'logged', 'restored']
    );
    const today = db.prepare(`SELECT date('now', 'localtime') AS day`).get().day;
    assert.ok(handlers['tasks:history'](null, today, today).some((event) => event.taskId === added.id));
    assert.throws(() => handlers['tasks:history'](null, 'not-a-date', today), /date/);
    assert.throws(() => handlers['tasks:history'](null, '2026-01-01', '2026-01-09'), /seven days/);

    assert.throws(() => handlers['tasks:save'](null, { id: 'tbad1', date: '2026-02-30', title: 'x' }), /date/);
    assert.throws(() => handlers['tasks:save'](null, { id: 'tbad2', date: '2026-11-04', title: 'x', status: 'invalid' }), /status/);
    assert.throws(() => handlers['tasks:save'](null, { id: 'tbad3', date: '2026-11-04', title: 'x', mins: 'soon' }), /time/);
    assert.throws(() => handlers['tasks:save'](null, { id: 'tbad5', date: '2026-11-04', title: 'x', mins: 0, estimateMins: 'soon' }), /estimate/);
    assert.throws(() => handlers['tasks:save'](null, { id: 'tbad6', date: '2026-11-04', title: 'x', mins: 0, estimateMins: 0 }), /estimate/);
    assert.throws(() => handlers['tasks:save'](null, { id: 'bad id', date: '2026-11-04', title: 'x' }), /id/);
    assert.throws(() => handlers['tasks:save'](null, { id: 'tbad4', date: '2026-11-04', title: 'x'.repeat(501) }), /title/);
    assert.throws(() => handlers['tasks:copy-unfinished'](null, 'not-a-date'), /date/);

    const summary = 'Weekly summary\nTasks: 2';
    const saved = await handlers['summary:save'](null, summary);
    assert.strictEqual(saved.saved, true);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'summary.txt'), 'utf8'), summary);
    assert.strictEqual(dialogArguments[0].title, 'Save weekly summary');
    assert.deepStrictEqual(dialogArguments[0].filters, [{ name: 'Text files', extensions: ['txt'] }]);
    cancelSummary = true;
    assert.deepStrictEqual(await handlers['summary:save'](null, summary), { saved: false });
    await assert.rejects(() => handlers['summary:save'](null, '  '), /summary/);

    const seededDb = createSeededDatabase(new Date('2026-11-12T12:00:00.000Z'));
    try {
      const databaseFile = seededDb.prepare('PRAGMA database_list').get().file;
      assert.strictEqual(databaseFile, '', 'dashboard seed stays in an in-memory database');
      const seededRepo = createRepo(seededDb);
      const bounds = seededRepo.analyticsDateBounds();
      assert.strictEqual(bounds.from_date, '2023-11-12');
      assert.strictEqual(bounds.to_date, '2026-11-12');
      assert.ok(seededRepo.dailyTotals(bounds.from_date, bounds.to_date).length > 700);
      assert.ok(seededRepo.projectTrend(bounds.from_date, bounds.to_date).length > 100);
      assert.strictEqual(
        seededDb.prepare(`SELECT COUNT(*) AS count FROM tasks`).get().count,
        seededRepo.analyticsTasks(bounds.from_date, bounds.to_date).length
      );
    } finally {
      seededDb.close();
    }

    console.log('ALL PASSED');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(upgradeDir, { recursive: true, force: true });
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
