import { state } from './state.js';
import { addDays, escapeHtml, formatDate, formatHours, monday, ymd } from './utils.js';

const viewTitles = {
  today: 'Today',
  week: 'Week',
  projects: 'Projects',
  dashboard: 'Dashboard',
  settings: 'Settings',
};

function dayTasks(dateKey) {
  return Object.values(state.tasks)
    .filter((task) => task.date === dateKey)
    .sort((a, b) => (a.sortOrder ?? a.created) - (b.sortOrder ?? b.created) || a.created - b.created);
}

function dateNavigation(period) {
  const isWeek = period === 'week';
  const date = isWeek ? monday(state.currentDate) : state.currentDate;
  const label = isWeek
    ? `Week of ${formatDate(date, { day: 'numeric', month: 'short' })}`
    : ymd(date) === ymd(new Date()) ? 'Today' : formatDate(date, { weekday: 'long' });
  const detail = isWeek
    ? `${formatDate(date, { day: 'numeric', month: 'short' })} – ${formatDate(addDays(date, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`
    : formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
  return `<div class="date-navigation">
    <button class="date-button" type="button" data-date-step="-1" aria-label="Previous ${isWeek ? 'week' : 'day'}">‹</button>
    <div class="date-label"><strong>${escapeHtml(label)}</strong><span>${escapeHtml(detail)}</span></div>
    <button class="date-button" type="button" data-date-step="1" aria-label="Next ${isWeek ? 'week' : 'day'}">›</button>
  </div>`;
}

function taskMarkup(task, index, tasks, filtered) {
  const id = escapeHtml(task.id);
  const status = ['todo', 'doing', 'done', 'blocked'].includes(task.status) ? task.status : 'todo';
  const project = task.tag ? `<span class="project-chip">${escapeHtml(task.tag)}</span>` : '';
  const activeStatus = status === 'doing' || status === 'blocked'
    ? `<span class="status-chip status-chip--${status}"><span class="status-dot" aria-hidden="true"></span>${status === 'doing' ? 'In progress' : 'Blocked'}</span>`
    : '';
  const estimate = task.estimateMins ? `<span>Estimate ${formatHours(task.estimateMins)}</span>` : '';
  const time = task.mins ? `<span>Spent ${formatHours(task.mins)}</span>` : '';
  const editing = state.editingTaskId === task.id;
  const moveDisabled = filtered ? ' disabled title="Clear filters to reorder tasks"' : '';
  const edit = editing ? `<form class="task-edit-form" data-edit-form="${id}">
      <label class="task-edit-field task-edit-field--wide">Task title
        <input class="text-input" id="edit-title-${id}" name="title" data-focus-key="edit-title" value="${escapeHtml(task.title)}" maxlength="500" required>
      </label>
      <label class="task-edit-field">Project
        <input class="text-input" id="edit-project-${id}" name="tag" list="project-suggestions" value="${escapeHtml(task.tag)}" maxlength="120" placeholder="Optional">
      </label>
      <label class="task-edit-field">Estimate
        <input class="text-input" id="edit-estimate-${id}" name="estimateMins" value="${escapeHtml(task.estimateMins ? formatHours(task.estimateMins) : '')}" placeholder="e.g. 1h30">
      </label>
      <label class="task-edit-field">Time spent (manual)
        <input class="text-input" id="edit-mins-${id}" name="mins" value="${escapeHtml(task.mins ? formatHours(task.mins) : '')}" placeholder="e.g. 45m">
      </label>
      <label class="task-edit-field">Repeat
      <select class="select-input" id="edit-repeat-${id}" name="recurrence">
        <option value=""${!task.recurrence ? ' selected' : ''}>Does not repeat</option>
        <option value="daily"${task.recurrence === 'daily' ? ' selected' : ''}>Every day</option>
        <option value="weekdays"${task.recurrence === 'weekdays' ? ' selected' : ''}>Weekdays</option>
        <option value="weekly"${task.recurrence === 'weekly' ? ' selected' : ''}>Every week</option>
      </select>
      </label>
      ${task.recurrence ? '<p class="task-edit-note task-edit-note--wide">Other changes apply to this occurrence. Changing Repeat updates the series cadence.</p>' : ''}
      <div class="edit-actions"><button class="button" type="submit">Save changes</button><button class="button button-secondary" type="button" data-action="cancel-edit">Cancel</button></div>
    </form>`
    : `<div class="task-title-row"><span class="task-title">${escapeHtml(task.title)}</span></div>
      <div class="task-meta">${activeStatus}${project}${estimate}${time}${task.recurrence ? `<span class="repeat-indicator">${({ daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly' })[task.recurrence] || 'Repeats'}</span>` : ''}</div>`;
  const entering = state.justAddedTaskId === task.id ? ' task-card--entering' : '';
  return `<article class="task-card${status === 'done' ? ' task-card--done' : ''}${entering}" data-id="${id}" data-title="${escapeHtml(task.title.toLocaleLowerCase())}" data-project="${escapeHtml(task.tag.toLocaleLowerCase())}" data-status="${status}">
    <button class="drag-handle" type="button" draggable="${!filtered}" aria-label="Drag to reorder ${escapeHtml(task.title)}" title="Drag to reorder">⠿</button>
    <button class="task-check" type="button" role="checkbox" data-action="toggle" aria-label="${status === 'done' ? 'Reopen' : 'Complete'} ${escapeHtml(task.title)}" aria-checked="${status === 'done'}">${status === 'done' ? '✓' : ''}</button>
    <div class="task-content">${edit}</div>
    <div class="task-overflow">
      <button class="task-overflow-trigger" type="button" data-action="open-task-menu" aria-label="More actions for ${escapeHtml(task.title)}" aria-haspopup="true" aria-expanded="false" aria-controls="task-menu-${id}">⋯</button>
      <div class="task-overflow-menu" id="task-menu-${id}" role="menu" aria-label="Actions for ${escapeHtml(task.title)}" hidden>
        <button class="task-menu-item" type="button" role="menuitem" data-menu-item data-action="edit">Edit task</button>
        <div class="task-menu-statuses" role="group" aria-label="Change status">
          <span class="task-menu-label" aria-hidden="true">Change status</span>
          ${[['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done'], ['blocked', 'Blocked']].map(([value, label]) => `<button class="task-menu-item" type="button" role="menuitemradio" aria-checked="${status === value}" data-menu-item data-action="set-status" data-status="${value}">${label}${status === value ? ' · Current' : ''}</button>`).join('')}
        </div>
        <div class="task-menu-move" role="group" aria-label="${task.recurrence ? 'Move this occurrence' : 'Move task'}">
          <span class="task-menu-label">${task.recurrence ? 'Move this occurrence' : 'Move task'}</span>
          <button class="task-menu-item" type="button" role="menuitem" data-menu-item data-action="move-to-today">Today</button>
          <button class="task-menu-item" type="button" role="menuitem" data-menu-item data-action="move-to-tomorrow">Tomorrow</button>
          <label class="task-menu-date">Choose date
            <input class="text-input" type="date" data-action="move-to-date" aria-label="Move task to a date">
          </label>
          ${task.recurrence ? '<p class="task-menu-note">Only this occurrence will move.</p>' : ''}
        </div>
        <button class="task-menu-item" type="button" role="menuitem" data-menu-item data-action="move" data-direction="-1" aria-label="Reorder ${escapeHtml(task.title)} up"${index === 0 ? ' disabled' : ''}${moveDisabled}>Reorder up</button>
        <button class="task-menu-item" type="button" role="menuitem" data-menu-item data-action="move" data-direction="1" aria-label="Reorder ${escapeHtml(task.title)} down"${index === tasks.length - 1 ? ' disabled' : ''}${moveDisabled}>Reorder down</button>
        <button class="task-menu-item task-menu-item--danger" type="button" role="menuitem" data-menu-item data-action="delete">Delete task</button>
      </div>
    </div>
  </article>`;
}

function renderToday() {
  const key = ymd(state.currentDate);
  const tasks = dayTasks(key);
  const done = tasks.filter((task) => task.status === 'done').length;
  const minutes = tasks.reduce((total, task) => total + (task.mins || 0), 0);
  const filtered = Boolean(state.filters.query || state.filters.project || state.filters.status);
  const projectOptions = state.projects.map((project) => `<option value="${escapeHtml(project)}"></option>`).join('');
  const projectFilters = [...new Set(state.projects)].sort((a, b) => a.localeCompare(b));
  const visibleTasks = tasks.filter((task) => {
    const query = state.filters.query.toLocaleLowerCase();
    return (!query || `${task.title} ${task.tag}`.toLocaleLowerCase().includes(query))
      && (!state.filters.project || task.tag === state.filters.project)
      && (!state.filters.status || task.status === state.filters.status);
  });
  return `${dateNavigation('day')}
    <section class="panel" aria-label="Add a task">
      <form class="entry-form" id="task-form">
        <input class="text-input task-title-input" name="title" data-focus-key="task-title" placeholder="What are you working on?" autocomplete="off" maxlength="500" required aria-label="Task title">
        <div class="optional-chips" id="optional-chips" hidden>
          <label class="task-edit-field">Project
            <input class="text-input" name="tag" list="project-suggestions" placeholder="Optional" autocomplete="off" maxlength="120" aria-label="Project">
          </label>
          <label class="task-edit-field">Estimate
            <input class="text-input" name="estimateMins" placeholder="e.g. 1h30" autocomplete="off" aria-label="Estimate">
          </label>
          <label class="task-edit-field">Time spent (manual)
            <input class="text-input" name="mins" placeholder="e.g. 45m" autocomplete="off" aria-label="Time spent (manual)">
          </label>
          <label class="task-edit-field">Repeat
          <select class="select-input" id="new-repeat" name="recurrence" aria-label="Recurring task">
            <option value="">Does not repeat</option><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekly">Every week</option>
          </select>
          </label>
        </div>
        <datalist id="project-suggestions">${projectOptions}</datalist>
        <button class="button" type="submit">Add task</button>
      </form>
      <p class="time-entry-note">Time spent is entered manually.</p>
      <div class="add-secondary"><button class="text-button" type="button" data-action="copy-yesterday">Copy yesterday’s unfinished tasks</button></div>
    </section>
    <section class="task-filters" aria-label="Filter tasks">
        <label class="filter-search"><span class="sr-only">Search tasks</span><input class="text-input" id="task-search" data-focus-key="task-search" type="search" value="${escapeHtml(state.filters.query)}" placeholder="Search tasks (/)" autocomplete="off"></label>
        <label><span class="sr-only">Filter by project</span><select class="select-input" id="project-filter" data-focus-key="project-filter"><option value="">All projects</option>${projectFilters.map((project) => `<option value="${escapeHtml(project)}"${state.filters.project === project ? ' selected' : ''}>${escapeHtml(project)}</option>`).join('')}</select></label>
        <label><span class="sr-only">Filter by status</span><select class="select-input" id="status-filter" data-focus-key="status-filter">
          <option value="">All statuses</option><option value="todo"${state.filters.status === 'todo' ? ' selected' : ''}>To do</option><option value="doing"${state.filters.status === 'doing' ? ' selected' : ''}>Doing</option><option value="done"${state.filters.status === 'done' ? ' selected' : ''}>Done</option><option value="blocked"${state.filters.status === 'blocked' ? ' selected' : ''}>Blocked</option>
        </select></label>
    </section>
    <div class="task-list" id="task-list" data-date="${key}">${tasks.map((task, index) => taskMarkup(task, index, tasks, filtered)).join('')}
      <div class="empty-state" id="filter-empty"${visibleTasks.length ? ' hidden' : ''}>${tasks.length || filtered ? 'No tasks match these filters.' : 'No tasks logged for this day yet. Add one above, or copy yesterday’s unfinished tasks.'}</div>
    </div>
    ${tasks.length ? `<p class="task-totals">${done} of ${tasks.length} done · ${formatHours(minutes)} logged</p>` : ''}`;
}

function weekData() {
  const start = monday(state.currentDate);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(start, index);
    const dateKey = ymd(date);
    return {
      date,
      tasks: dayTasks(dateKey),
      events: state.weekHistory.filter((event) => event.date === dateKey),
    };
  });
  const tasks = days.flatMap((day) => day.tasks);
  const done = tasks.filter((task) => task.status === 'done');
  const blocked = tasks.filter((task) => task.status === 'blocked');
  const open = tasks.filter((task) => task.status === 'todo' || task.status === 'doing');
  const minutes = tasks.reduce((total, task) => total + (task.mins || 0), 0);
  const history = state.weekHistory;
  const historyCounts = history.reduce((counts, event) => {
    counts[event.type] = (counts[event.type] || 0) + 1;
    return counts;
  }, Object.create(null));
  const projects = Object.create(null);
  tasks.forEach((task) => {
    const project = task.tag || 'Untagged';
    projects[project] ??= { count: 0, minutes: 0 };
    projects[project].count += 1;
    projects[project].minutes += task.mins || 0;
  });
  return { start, days, tasks, done, blocked, open, minutes, projects, history, historyCounts };
}

function renderWeek() {
  const week = weekData();
  const completion = week.tasks.length ? Math.round((week.done.length / week.tasks.length) * 100) : 0;
  const maxTasks = Math.max(1, ...week.days.map((day) => day.tasks.length));
  const dayRows = week.days.map((day) => {
    const completed = day.tasks.filter((task) => task.status === 'done').length;
    const width = Math.round((day.tasks.length / maxTasks) * 100);
    const opacity = day.tasks.length ? (0.35 + (0.65 * completed / day.tasks.length)).toFixed(2) : '0';
    const activityLabel = day.events.length
      ? `${day.events.length} histor${day.events.length === 1 ? 'y event' : 'y events'}`
      : '';
    return `<div class="week-row"><span class="week-day">${formatDate(day.date, { weekday: 'short' })}</span>
      <svg class="week-track" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${day.tasks.length} scheduled tasks, ${completed} done, ${activityLabel || 'no task history'}">
        <rect class="week-track-bg" x="0" y="0" width="100" height="10" rx="5"></rect>
        <rect class="week-track-fill" x="0" y="0" width="${width}" height="10" rx="5" opacity="${opacity}"></rect>
      </svg><span class="week-count">${completed}/${day.tasks.length}${activityLabel ? `<small>${day.events.length} event${day.events.length === 1 ? '' : 's'}</small>` : ''}</span></div>`;
  }).join('');
  const projectRows = Object.entries(week.projects)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([project, value]) => `<div class="week-project-row"><span>${escapeHtml(project)}</span><span class="week-project-value">${value.count} · ${formatHours(value.minutes)}</span></div>`)
    .join('');
  const attentionRows = [
    ...week.blocked.map((task) => `<div class="attention-row"><span class="status-chip status-chip--blocked"><span class="status-dot" aria-hidden="true"></span>Blocked</span>${escapeHtml(task.title)}</div>`),
    ...week.open.map((task) => `<div class="attention-row"><span class="status-chip status-chip--${task.status}"><span class="status-dot" aria-hidden="true"></span>${task.status === 'doing' ? 'In progress' : 'To do'}</span>${escapeHtml(task.title)}</div>`),
  ].join('');
  const summary = summaryText(week);
  const historyByDay = new Map();
  week.history.forEach((event) => {
    if (!historyByDay.has(event.date)) historyByDay.set(event.date, []);
    historyByDay.get(event.date).push(event);
  });
  const historyGroups = [...historyByDay].map(([day, events], index) => {
    const dateLabel = formatDate(new Date(`${day}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long' });
    const rows = events.map((event) => {
      const eventDate = new Date(`${event.date}T12:00:00`);
      const taskDate = new Date(`${event.taskDate}T12:00:00`);
      const eventTime = new Date(event.occurredAt);
      const eventLabels = { logged: 'Logged', completed: 'Completed', deleted: 'Deleted', restored: 'Restored' };
      const label = eventLabels[event.type] || 'Updated';
      const meta = [
        `Event ${formatDate(eventDate, { weekday: 'short', day: 'numeric', month: 'short' })} · ${eventTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
        event.taskDate !== event.date
          ? `Scheduled ${formatDate(taskDate, { weekday: 'short', day: 'numeric', month: 'short' })}`
          : '',
        event.project ? `Project ${event.project}` : '',
      ].filter(Boolean).map(escapeHtml).join(' · ');
      const restore = event.type === 'deleted' && !state.tasks[event.taskId]
        ? `<button class="button button-secondary history-restore" type="button" data-action="restore-history" data-task-id="${escapeHtml(event.taskId)}">Restore</button>`
        : '';
      return `<li class="history-row history-row--${escapeHtml(event.type)}">
        <button class="history-snapshot-trigger" type="button" data-action="open-history" data-history-id="${escapeHtml(event.id)}" aria-label="View saved task snapshot: ${escapeHtml(event.title)}">
          <span class="history-event-label">${label}</span>
          <span class="history-event-content"><strong>${escapeHtml(event.title)}</strong><small>${meta}</small></span>
          ${event.minutes ? `<span class="history-event-time">${formatHours(event.minutes)}</span>` : ''}
        </button>
        ${restore}
      </li>`;
    }).join('');
    return `<details class="history-day"${index === 0 ? ' open' : ''}>
      <summary>${escapeHtml(dateLabel)} <span>${events.length} event${events.length === 1 ? '' : 's'}</span></summary>
      <ol class="history-list">${rows}</ol>
    </details>`;
  }).join('');
  const selectedHistory = week.history.find((event) => event.id === state.selectedHistoryId);
  const historySnapshot = selectedHistory ? `<section class="history-snapshot" aria-labelledby="history-snapshot-title">
    <div><h3 id="history-snapshot-title">Saved task snapshot</h3><button class="text-button" type="button" data-action="close-history-snapshot">Close</button></div>
    <dl>
      <div><dt>Task</dt><dd>${escapeHtml(selectedHistory.title)}</dd></div>
      <div><dt>Event</dt><dd>${escapeHtml(formatDate(new Date(`${selectedHistory.date}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${escapeHtml(new Date(selectedHistory.occurredAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</dd></div>
      <div><dt>Scheduled for</dt><dd>${escapeHtml(formatDate(new Date(`${selectedHistory.taskDate}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</dd></div>
      <div><dt>Project</dt><dd>${escapeHtml(selectedHistory.project || 'No project')}</dd></div>
      <div><dt>Status</dt><dd>${escapeHtml(selectedHistory.status)}</dd></div>
      <div><dt>Time spent</dt><dd>${formatHours(selectedHistory.minutes || 0)}</dd></div>
    </dl>
  </section>` : '';
  const historyDescription = [
    `${week.historyCounts.logged || 0} logged`,
    `${week.historyCounts.completed || 0} completed`,
    `${week.historyCounts.deleted || 0} deleted`,
    `${week.historyCounts.restored || 0} restored`,
  ].join(' · ');
  return `${dateNavigation('week')}
    <div class="stats-grid">
      <div class="stat-card"><strong class="stat-value">${week.done.length}/${week.tasks.length}</strong><span class="stat-label">Active tasks done</span></div>
      <div class="stat-card"><strong class="stat-value">${completion}%</strong><span class="stat-label">Active completion</span></div>
      <div class="stat-card"><strong class="stat-value">${formatHours(week.minutes)}</strong><span class="stat-label">Active time logged</span></div>
    </div>
    <section class="panel task-history-panel" aria-label="Task history for this week">
      <div class="history-heading"><div><h2 class="panel-title">Task history</h2><p class="history-summary">${historyDescription}</p></div></div>
      ${historyGroups ? `<div class="history-days">${historyGroups}</div>` : '<p class="history-empty">Tasks you log, complete, delete, or restore this week will appear here.</p>'}
      ${historySnapshot}
    </section>
    <section class="panel"><h2 class="panel-title">By day</h2>${dayRows}</section>
    ${projectRows ? `<section class="panel"><h2 class="panel-title">By project</h2>${projectRows}</section>` : ''}
    ${attentionRows ? `<section class="panel"><h2 class="panel-title">Needs attention</h2>${attentionRows}</section>` : ''}
    <section class="panel"><h2 class="panel-title">Summary to share</h2><pre class="summary-text" id="summary-text">${escapeHtml(summary)}</pre><div class="summary-actions"><button class="button" type="button" data-action="copy-summary">Copy summary</button><button class="button button-secondary" type="button" data-action="save-summary">Save as text file</button></div></section>`;
}

function summaryText(week) {
  const end = addDays(week.start, 6);
  const completion = week.tasks.length ? Math.round((week.done.length / week.tasks.length) * 100) : 0;
  let text = `Weekly summary: ${formatDate(week.start, { day: 'numeric', month: 'short' })} – ${formatDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}\n`;
  text += `Scheduled tasks: ${week.tasks.length}, ${week.done.length} done (${completion}%), ${week.open.length} open, ${week.blocked.length} blocked\nTime logged: ${formatHours(week.minutes)}\n\nBy day:\n`;
  text += `Task activity: ${week.historyCounts.logged || 0} logged, ${week.historyCounts.completed || 0} completed, ${week.historyCounts.deleted || 0} deleted, ${week.historyCounts.restored || 0} restored\n\n`;
  week.days.forEach((day) => {
    if (day.tasks.length || day.events.length) {
      const activity = day.events.length ? `, ${day.events.length} history event${day.events.length === 1 ? '' : 's'}` : '';
      text += `• ${formatDate(day.date, { weekday: 'short' })}: ${day.tasks.filter((task) => task.status === 'done').length}/${day.tasks.length} done${activity}\n`;
    }
  });
  if (week.history.length) {
    text += `\nTask history:\n`;
    const eventLabels = { logged: 'Logged', completed: 'Completed', deleted: 'Deleted', restored: 'Restored' };
    week.history.forEach((event) => {
      text += `• ${eventLabels[event.type] || 'Updated'}: ${event.title}${event.project ? ` [${event.project}]` : ''} (${formatDate(new Date(`${event.date}T12:00:00`), { weekday: 'short', day: 'numeric', month: 'short' })})\n`;
    });
  }
  text += `\nCurrently completed (not deleted):\n${week.done.length ? week.done.map((task) => `• ${task.title}${task.tag ? ` [${task.tag}]` : ''}`).join('\n') : '• None'}\n`;
  if (week.blocked.length) text += `\nBlocked:\n${week.blocked.map((task) => `• ${task.title}`).join('\n')}\n`;
  if (week.open.length) text += `\nCarry over:\n${week.open.map((task) => `• ${task.title}`).join('\n')}\n`;
  return text;
}

function renderSettings() {
  return `<section class="panel">
    <h2 class="panel-title">Appearance</h2>
    <div class="settings-row">
      <div><label class="settings-label" for="theme-mode">Theme</label><p class="settings-help">Follow your system setting or choose a theme for Keen.</p></div>
      <select class="select-input" id="theme-mode" name="theme">
        <option value="system"${state.theme === 'system' ? ' selected' : ''}>Use system setting</option>
        <option value="light"${state.theme === 'light' ? ' selected' : ''}>Light</option>
        <option value="dark"${state.theme === 'dark' ? ' selected' : ''}>Dark</option>
      </select>
    </div>
  </section>`;
}

function projectColor(project) {
  return /^#[\da-f]{6}$/i.test(project.color || '') ? project.color : '#3B6EA8';
}

function projectEditor(project) {
  const isNew = !project;
  const id = isNew ? '' : escapeHtml(project.id);
  return `<form class="project-edit-form${isNew ? ' project-create-form' : ''}" ${isNew ? 'id="project-create-form"' : `data-project-form="${id}"`}>
    <label class="sr-only" for="project-name-${isNew ? 'new' : id}">Project name</label>
    <input class="text-input" id="project-name-${isNew ? 'new' : id}" name="name" value="${isNew ? '' : escapeHtml(project.name)}" maxlength="120" placeholder="Project name" required>
    <label class="sr-only" for="project-color-${isNew ? 'new' : id}">Project color</label>
    <input class="project-color-input" id="project-color-${isNew ? 'new' : id}" name="color" type="color" value="${isNew ? '#3B6EA8' : projectColor(project)}">
    <button class="button" type="submit">${isNew ? 'Create project' : 'Save'}</button>
    ${isNew ? '' : '<button class="button button-secondary" type="button" data-action="cancel-project-edit">Cancel</button>'}
  </form>`;
}

function projectCard(project) {
  const id = escapeHtml(project.id);
  const color = projectColor(project);
  const archived = Boolean(project.archived);
  const editing = state.editingProjectId === project.id;
  return `<article class="project-card${archived ? ' project-card--archived' : ''}" data-project-color="${color}">
    <button class="project-folder" type="button" data-action="open-project" data-project-id="${id}" aria-label="Open ${escapeHtml(project.name)} project, ${project.tasks} tasks">
      <span class="folder-art" aria-hidden="true"><span class="folder-tab"></span><span class="folder-face"><span class="folder-monogram">${escapeHtml(project.name.trim().slice(0, 1).toLocaleUpperCase())}</span></span></span>
      <span class="project-card-heading"><strong>${escapeHtml(project.name)}</strong>${archived ? '<span class="project-archived-label">Archived</span>' : ''}</span>
      <span class="project-card-stats"><span>${project.tasks} task${project.tasks === 1 ? '' : 's'}</span><span>${formatHours(project.minutes || 0)}</span></span>
      <span class="project-progress" role="img" aria-label="${project.progress}% progress"><span data-progress="${Math.min(100, Math.max(0, project.progress))}"></span></span>
      <span class="project-progress-label">${project.progress}% progress · ${project.done} done</span>
    </button>
    ${editing ? projectEditor(project) : `<div class="project-card-actions">
      <button class="text-button" type="button" data-action="edit-project" data-project-id="${id}">Edit</button>
      <button class="text-button" type="button" data-action="${archived ? 'unarchive-project' : 'archive-project'}" data-project-id="${id}">${archived ? 'Restore' : 'Archive'}</button>
    </div>`}
  </article>`;
}

function projectTaskCard(task, index) {
  const id = escapeHtml(task.id);
  const status = ['todo', 'doing', 'done', 'blocked'].includes(task.status) ? task.status : 'todo';
  const date = formatDate(new Date(`${task.date}T12:00:00`), { weekday: 'short', day: 'numeric', month: 'short' });
  return `<button class="project-task" type="button" data-task-index="${Math.min(index, 12)}" data-action="open-project-task" data-task-id="${id}" aria-label="Open task details: ${escapeHtml(task.title)}">
    <span class="project-task-heading"><strong>${escapeHtml(task.title)}</strong><span class="status-chip status-chip--${status}"><span class="status-dot" aria-hidden="true"></span>${status === 'doing' ? 'In progress' : status === 'todo' ? 'To do' : status === 'done' ? 'Done' : 'Blocked'}</span></span>
    <span class="project-task-meta"><span>${escapeHtml(date)}</span>${task.estimateMins ? `<span>Estimate ${formatHours(task.estimateMins)}</span>` : ''}${task.mins ? `<span>Spent ${formatHours(task.mins)}</span>` : ''}</span>
  </button>`;
}

function renderProjects() {
  const selected = state.projectFolders.find((project) => project.id === state.selectedProjectId);
  const projects = state.projectFolders.filter((project) => state.showArchivedProjects || !project.archived);
  if (!selected) {
    const activeCount = state.projectFolders.filter((project) => !project.archived).length;
    const archivedCount = state.projectFolders.length - activeCount;
    return `<section class="project-tools panel" aria-label="Create a project">
      <div><h2 class="panel-title">New project</h2><p class="muted">Group related tasks in a folder.</p></div>
      ${projectEditor(null)}
    </section>
    <div class="project-grid-heading"><div><h2>Project folders</h2><p class="muted">${activeCount} active project${activeCount === 1 ? '' : 's'}</p></div>
      ${archivedCount ? `<button class="text-button" type="button" data-action="toggle-archived">${state.showArchivedProjects ? 'Hide' : 'Show'} archived (${archivedCount})</button>` : ''}
    </div>
    ${projects.length ? `<section class="project-grid" aria-label="Projects">${projects.map(projectCard).join('')}</section>` : `<section class="panel project-empty"><h2>No projects yet</h2><p>Create a project above, or assign a project while adding a task.</p></section>`}`;
  }
  const archived = Boolean(selected.archived);
  const edit = state.editingProjectId === selected.id;
  const taskCount = state.projectTasks.length;
  return `<section class="project-stage" data-project-stage data-task-count="${Math.min(taskCount, 13)}">
    <div class="project-stage-toolbar">
      <button class="button button-secondary project-close-button" type="button" data-action="close-project">← Close project</button>
      <div class="project-stage-actions">
        ${edit ? '' : `<button class="text-button" type="button" data-action="edit-project" data-project-id="${escapeHtml(selected.id)}">Edit</button>
          <button class="text-button" type="button" data-action="${archived ? 'unarchive-project' : 'archive-project'}" data-project-id="${escapeHtml(selected.id)}">${archived ? 'Restore' : 'Archive'}</button>`}
      </div>
    </div>
    <div class="project-stage-folder">
      ${edit ? projectEditor(selected) : `<div class="project-folder-hero" data-project-color="${projectColor(selected)}">
        <span class="folder-art folder-art--large" aria-hidden="true"><span class="folder-tab"></span><span class="folder-face"><span class="folder-monogram">${escapeHtml(selected.name.trim().slice(0, 1).toLocaleUpperCase())}</span></span></span>
        <div><h2>${escapeHtml(selected.name)}${archived ? ' <span class="project-archived-label">Archived</span>' : ''}</h2><p>${taskCount} task${taskCount === 1 ? '' : 's'} · ${formatHours(selected.minutes || 0)} logged · ${selected.progress}% progress</p></div>
      </div>`}
    </div>
    <section class="project-task-list" aria-label="Tasks in ${escapeHtml(selected.name)}">
      <h3>${taskCount ? 'Tasks' : 'No tasks in this project yet'}</h3>
      ${taskCount ? state.projectTasks.map(projectTaskCard).join('') : '<p class="muted">Tasks assigned to this project will appear here.</p>'}
    </section>
  </section>`;
}

function dashboardRangeLabel(period, from, to) {
  const start = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  if (period === 'all') return 'All available time';
  return `${formatDate(start, { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function dashboardControls(data) {
  const periods = [
    ['week', 'Week'],
    ['month', 'Month'],
    ['quarter', 'Quarter'],
    ['year', 'Year'],
    ['all', 'All time'],
  ];
  const firstYear = Number(data.bounds?.from_date?.slice(0, 4)) || state.dashboard.year;
  const minYear = Math.max(firstYear, state.dashboard.year - 99);
  const maxYear = Math.max(Number(data.bounds?.to_date?.slice(0, 4)) || state.dashboard.year, state.dashboard.year);
  const years = [];
  for (let year = minYear; year <= maxYear; year += 1) years.push(year);
  if (firstYear < minYear) years.unshift(firstYear);
  if (!years.includes(state.dashboard.year)) years.push(state.dashboard.year);
  years.sort((a, b) => a - b);
  const periodLabel = periods.find(([value]) => value === data.period)?.[1] || 'Overview';
  return `<div class="dashboard-controls">
    <label class="sr-only" for="dashboard-period">Overview range</label>
    <select class="select-input" id="dashboard-period" data-dashboard-period data-focus-key="dashboard-period">
      ${periods.map(([value, label]) => `<option value="${value}"${state.dashboard.period === value ? ' selected' : ''}>${label}</option>`).join('')}
    </select>
    <span class="dashboard-range-label">Overview: ${escapeHtml(periodLabel)} · ${escapeHtml(dashboardRangeLabel(data.period, data.from, data.to))}</span>
    <label class="dashboard-year-label" for="dashboard-year">Heatmap and trend year</label>
    <select class="select-input" id="dashboard-year" data-dashboard-year data-focus-key="dashboard-year">
      ${years.map((year) => `<option value="${year}"${year === state.dashboard.year ? ' selected' : ''}>${year}</option>`).join('')}
    </select>
  </div>`;
}

function dashboardCards(data) {
  const completion = data.tasks ? Math.round((data.done / data.tasks) * 100) : 0;
  const open = data.tasks - data.done;
  const cards = [
    [data.tasks.toLocaleString(), 'Tasks in range', `${open} open · ${data.done} completed`],
    [`${completion}%`, 'Completion rate', ''],
    [formatHours(data.minutes), 'Time logged', ''],
    [data.projects.filter((project) => project.tasks).length.toLocaleString(), 'Active projects', ''],
  ];
  return `<div class="stats-grid dashboard-stats">${cards.map(([value, label, detail]) => `<div class="stat-card"><strong class="stat-value">${escapeHtml(value)}</strong><span class="stat-label">${label}</span>${detail ? `<span class="stat-detail">${escapeHtml(detail)}</span>` : ''}</div>`).join('')}</div>`;
}

function heatmapMarkup(data) {
  const year = state.dashboard.year;
  const totals = new Map(data.heatmap.map((day) => [day.day, day]));
  const maxMinutes = Math.max(1, ...data.heatmap.map((day) => day.minutes));
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const firstWeekday = (start.getDay() + 6) % 7;
  const cells = Array.from({ length: firstWeekday }, () => '<span class="heatmap-cell heatmap-cell--empty" aria-hidden="true"></span>');
  let firstCell = true;
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const key = ymd(date);
    const total = totals.get(key) || { tasks: 0, done: 0, minutes: 0 };
    const level = total.minutes === 0 ? 0 : Math.min(4, Math.ceil((total.minutes / maxMinutes) * 4));
    const label = `${formatDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}: ${total.tasks} task${total.tasks === 1 ? '' : 's'}, ${formatHours(total.minutes)} logged`;
    cells.push(`<button class="heatmap-cell" type="button" tabindex="${firstCell ? '0' : '-1'}" data-action="drilldown" data-heat-date="${key}" data-from="${key}" data-to="${key}" data-drill-label="${escapeHtml(formatDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}" data-level="${level}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"></button>`);
    firstCell = false;
  }
  const weekdays = ['Mon', 'Wed', 'Fri'].map((day) => `<span>${day}</span>`).join('');
  return `<section class="panel dashboard-panel">
    <div class="dashboard-panel-heading"><div><h2 class="panel-title">Activity</h2><p class="dashboard-help">Daily time logged in ${year}. Select a day to see its tasks.</p></div></div>
    <div class="heatmap-scroll" role="region" aria-label="Activity heatmap for ${year}">
      <div class="heatmap-calendar">
        <div class="heatmap-weekdays" aria-hidden="true">${weekdays}</div>
        <div class="heatmap-grid" role="group" aria-label="Daily activity for ${year}">${cells.join('')}</div>
      </div>
    </div>
    <div class="heatmap-legend" aria-hidden="true"><span>Less</span>${[0, 1, 2, 3, 4].map((level) => `<i data-level="${level}"></i>`).join('')}<span>More</span></div>
  </section>`;
}

function trendChart(data, metric, label) {
  const chartWidth = 360;
  const chartHeight = 160;
  const left = 55;
  const right = 350;
  const top = 14;
  const bottom = 122;
  const values = data.trend.filter((row) => row.month.startsWith(`${state.dashboard.year - 1}-`) || row.month.startsWith(`${state.dashboard.year}-`));
  const byMonth = new Map(values.map((row) => [row.month, row]));
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const observedValues = values.filter((row) => {
    const [year, month] = row.month.split('-').map(Number);
    return year < currentYear || (year === currentYear && month - 1 <= currentMonth);
  });
  const max = Math.max(1, ...observedValues.map((row) => row[metric]));
  const points = [];
  for (const year of [state.dashboard.year - 1, state.dashboard.year]) {
    const colorIndex = year === state.dashboard.year ? 1 : 0;
    const chartValues = Array.from({ length: 12 }, (_, index) => {
      const month = `${year}-${String(index + 1).padStart(2, '0')}`;
      const row = byMonth.get(month);
      const future = year > currentYear || (year === currentYear && index > currentMonth);
      return row && !future ? { ...row, year, index } : null;
    });
    const coords = chartValues.map((row) => row && ({
      ...row,
      x: left + (row.index * (right - left) / 11),
      y: bottom - (row[metric] / max) * (bottom - top),
    }));
    const segments = [];
    let segment = [];
    for (const point of coords) {
      if (point) segment.push(point);
      else if (segment.length > 1) {
        segments.push(segment);
        segment = [];
      } else segment = [];
    }
    if (segment.length > 1) segments.push(segment);
    points.push(segments.map((items) => {
      const path = items.map((point, index) =>
        `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`
      ).join(' ');
      return `<path class="trend-line trend-line--${colorIndex}" d="${path}"></path>`;
    }).join(''));
    points.push(coords.filter(Boolean).map((point) => {
      const date = new Date(point.year, point.index, 1);
      const monthLabel = formatDate(date, { month: 'long', year: 'numeric' });
      const value = metric === 'minutes' ? formatHours(point.minutes) : `${point.tasks} tasks`;
      const from = `${point.year}-${String(point.index + 1).padStart(2, '0')}-01`;
      const to = ymd(new Date(point.year, point.index + 1, 0));
      const aria = `${monthLabel}: ${value}. Select to show tasks.`;
      return `<circle class="trend-point trend-point--${colorIndex}" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="4" tabindex="0" role="button" data-action="drilldown" data-from="${from}" data-to="${to}" data-drill-label="${escapeHtml(monthLabel)}" aria-label="${escapeHtml(aria)}"><title>${escapeHtml(aria)}</title></circle>`;
    }).join(''));
  }
  const axis = (max >= 2 ? [1, 0.5, 0] : [1, 0]).map((fraction) => {
    const y = bottom - fraction * (bottom - top);
    const value = Math.round(max * fraction);
    const tickLabel = metric === 'minutes' ? formatHours(value) : String(value);
    return `<g><line class="trend-axis trend-gridline" x1="${left}" y1="${y.toFixed(1)}" x2="${right}" y2="${y.toFixed(1)}"></line><text x="${left - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end">${escapeHtml(tickLabel)}</text></g>`;
  }).join('');
  const monthLabels = Array.from({ length: 12 }, (_, index) => {
    const labelText = formatDate(new Date(2026, index, 1), { month: 'short' });
    return `<text x="${(left + index * (right - left) / 11).toFixed(1)}" y="146" text-anchor="middle">${labelText}</text>`;
  }).join('');
  return `<section class="panel trend-panel">
    <h3>${label}</h3>
    <svg class="trend-chart" viewBox="0 0 ${chartWidth} ${chartHeight}" role="group" aria-label="${label} per month for ${state.dashboard.year - 1} and ${state.dashboard.year}. The value axis uses ${metric === 'minutes' ? 'hours and minutes' : 'tasks'}. Months with no recorded tasks or after the current month are gaps. Select a point to show tasks.">
      <text class="trend-axis-title" x="0" y="10">${metric === 'minutes' ? 'Time' : 'Tasks'}</text>
      ${axis}${points.join('')}${monthLabels}
    </svg>
    <div class="trend-legend"><span class="trend-key trend-key--0">${state.dashboard.year - 1}</span><span class="trend-key trend-key--1">${state.dashboard.year}</span></div>
  </section>`;
}

function projectBreakdown(data) {
  const totals = new Map();
  data.projectTrend.forEach((row) => {
    const current = totals.get(row.project) || { minutes: 0, tasks: 0, color: row.color };
    current.minutes += row.minutes;
    current.tasks += row.tasks;
    totals.set(row.project, current);
  });
  const featured = [...totals.entries()].sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 5);
  const featuredNames = new Set(featured.map(([name]) => name));
  const series = featured.map(([name], index) => ({
    name,
    index,
  }));
  if (totals.size > featured.length) series.push({ name: 'Other', index: 5 });
  const months = [...new Set(data.projectTrend.map((row) => row.month))];
  const rows = months.map((month) => {
    const monthRows = data.projectTrend.filter((row) => row.month === month);
    const monthDate = new Date(`${month}-01T12:00:00`);
    const label = formatDate(monthDate, { month: 'long', year: 'numeric' });
    const from = `${month}-01`;
    const to = ymd(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0));
    const minutes = monthRows.reduce((sum, row) => sum + row.minutes, 0);
    const denominator = minutes || monthRows.reduce((sum, row) => sum + row.tasks, 0);
    const segments = series.map((item, index) => {
      const value = monthRows.filter((row) => item.name === 'Other'
        ? !featuredNames.has(row.project)
        : row.project === item.name)
        .reduce((sum, row) => sum + (minutes ? row.minutes : row.tasks), 0);
      if (!value) return '';
      const width = denominator ? (value / denominator) * 100 : 0;
      return `<span class="stacked-segment" data-series="${index}" data-width="${Math.round(width)}" title="${escapeHtml(item.name)}: ${minutes ? formatHours(value) : `${value} tasks`}" aria-hidden="true"></span>`;
    }).join('');
    return `<button class="stacked-month" type="button" data-action="drilldown" data-from="${from}" data-to="${to}" data-drill-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}: ${formatHours(minutes)} logged, ${monthRows.reduce((sum, row) => sum + row.tasks, 0)} tasks. Select to show tasks."><span class="stacked-month-label">${escapeHtml(formatDate(monthDate, { month: 'short', year: '2-digit' }))}</span><span class="stacked-track">${segments}</span></button>`;
  }).join('');
  const legend = series.map((item) => `<span class="project-legend-item"><i data-series="${item.index}"></i>${escapeHtml(item.name)}</span>`).join('');
  return `<section class="panel dashboard-panel">
    <div class="dashboard-panel-heading"><div><h2 class="panel-title">Projects over time</h2><p class="dashboard-help">Monthly time by project. Select a month to inspect tasks.</p></div></div>
    ${months.length ? `<div class="project-legend">${legend}</div><div class="stacked-chart">${rows}</div>` : '<p class="dashboard-empty">No project activity in this range.</p>'}
  </section>`;
}

function projectSummaryMarkup(data) {
  const rows = data.summary.map((project) => `<div class="dashboard-summary-row"><span>${escapeHtml(project.project)}</span><span>${project.tasks} task${project.tasks === 1 ? '' : 's'} · ${project.done} done</span><strong>${formatHours(project.minutes)}</strong></div>`).join('');
  const activeProjects = data.projects.filter((project) => project.tasks);
  const progress = activeProjects.map((project) => {
    const value = Math.min(100, Math.max(0, project.progress));
    return `<article class="dashboard-project-card">
      <div class="dashboard-project-heading"><strong>${escapeHtml(project.name)}</strong><span>${value}%</span></div>
      <div class="project-progress dashboard-project-progress"><span data-progress="${value}"></span></div>
      <p>${project.done}/${project.tasks} done · ${formatHours(project.minutes)}</p>
    </article>`;
  }).join('');
  return `<section class="panel dashboard-panel">
    <div class="dashboard-panel-heading"><div><h2 class="panel-title">Project progress</h2><p class="dashboard-help">Projects with activity in the selected range.</p></div></div>
    ${progress ? `<div class="dashboard-project-grid">${progress}</div>` : '<p class="dashboard-empty">No active project work in this range.</p>'}
    ${rows ? `<div class="dashboard-summary-list"><h3>Time by project</h3>${rows}</div>` : ''}
  </section>`;
}

function dashboardPatterns(data) {
  const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const busiest = [...data.patterns].sort((a, b) => b.tasks - a.tasks)[0];
  const taskCount = data.patterns.reduce((sum, row) => sum + row.tasks, 0);
  const comparableTasks = data.patterns.reduce((sum, row) => sum + row.comparable_tasks, 0);
  const excludedTasks = taskCount - comparableTasks;
  const estimated = data.patterns.reduce((sum, row) => sum + row.estimated_minutes, 0);
  const actual = data.patterns.reduce((sum, row) => sum + row.actual_estimated_minutes, 0);
  const variance = estimated ? Math.round(((actual - estimated) / estimated) * 100) : null;
  const varianceLabel = variance === null ? 'No estimates yet'
    : `${variance > 0 ? '+' : ''}${variance}% vs estimate`;
  return `<section class="dashboard-patterns" aria-label="Work patterns">
    <div class="stat-card"><span class="stat-label">Busiest weekday</span><strong class="stat-value">${busiest ? weekdayNames[busiest.weekday] : '—'}</strong><span class="stat-label">${busiest?.tasks || 0} tasks</span></div>
    <div class="stat-card"><span class="stat-label">Estimate vs time spent</span><strong class="stat-value">${comparableTasks ? `${formatHours(estimated)} estimated · ${formatHours(actual)} spent` : '—'}</strong><span class="stat-label">${comparableTasks ? `${varianceLabel} · ${comparableTasks} tasks compared` : 'No tasks with both estimate and time spent yet'}${excludedTasks ? ` · ${excludedTasks} excluded (missing estimate or time spent)` : ''}</span></div>
  </section>`;
}

function dashboardDrilldown(drilldown) {
  const tasks = drilldown.tasks.map((task) => {
    const project = task.project ? ` · ${escapeHtml(task.project)}` : '';
    const time = task.minutes ? ` · ${formatHours(task.minutes)}` : '';
    return `<li><span class="drill-task-title">${escapeHtml(task.title)}</span><span class="drill-task-meta">${escapeHtml(formatDate(new Date(`${task.date}T12:00:00`), { weekday: 'short', day: 'numeric', month: 'short' }))}${project}${time}</span></li>`;
  }).join('');
  return `<section class="panel drilldown-panel" aria-live="polite">
    <div class="dashboard-panel-heading"><div><h2 class="panel-title">${escapeHtml(drilldown.label)}</h2><p class="dashboard-help">${drilldown.tasks.length} task${drilldown.tasks.length === 1 ? '' : 's'} in range</p></div><button class="button button-secondary" type="button" data-action="close-drilldown">Close</button></div>
    ${tasks ? `<ul class="drill-task-list">${tasks}</ul>` : '<p class="dashboard-empty">No tasks for this date.</p>'}
  </section>`;
}

function renderDashboard() {
  const data = state.dashboard.data;
  if (state.dashboard.error) {
    return `<section class="panel dashboard-empty dashboard-error" role="alert"><p>${escapeHtml(state.dashboard.error)}</p><button class="button button-secondary" type="button" data-action="retry-dashboard">Retry</button></section>`;
  }
  if (!data) return '<section class="panel dashboard-empty" role="status">Loading your dashboard…</section>';
  if (!data.bounds?.from_date) {
    return `${dashboardControls(data)}<section class="panel dashboard-empty" role="status">Add your first tasks to see stats.</section>`;
  }
  return `${dashboardControls(data)}
    ${dashboardCards(data)}
    ${heatmapMarkup(data)}
    <div class="trend-grid">${trendChart(data, 'minutes', 'Hours logged')}${trendChart(data, 'tasks', 'Tasks logged')}</div>
    ${projectBreakdown(data)}
    ${projectSummaryMarkup(data)}
    ${dashboardPatterns(data)}
    ${state.dashboard.drilldown ? dashboardDrilldown(state.dashboard.drilldown) : ''}`;
}

export function renderPage() {
  const view = viewTitles[state.activeView] ? state.activeView : 'today';
  const title = viewTitles[view];
  const subtitle = view === 'today' || view === 'week'
    ? 'A calm place to plan your work.'
    : view === 'dashboard' ? 'Your work, across seasons and years.'
    : view === 'settings' ? 'Make Keen feel right for you.' : '';
  let content = '';
  if (view === 'today') content = renderToday();
  else if (view === 'week') content = renderWeek();
  else if (view === 'projects') content = renderProjects();
  else if (view === 'dashboard') content = renderDashboard();
  else if (view === 'settings') content = renderSettings();

  return { title, subtitle, content, view };
}
