import { state, setTheme } from './state.js';
import { addDays, escapeHtml, formatDate, formatHours, monday, ymd } from './utils.js';
import { renderPage } from './views.js';

const pageTitle = document.getElementById('page-title');
const pageSubtitle = document.getElementById('page-subtitle');
const viewElement = document.getElementById('view');
const syncElement = document.getElementById('sync');
const toastElement = document.getElementById('toast');
const toastMessage = document.getElementById('toast-message');
const toastUndo = document.getElementById('toast-undo');
const commandDialog = document.getElementById('command-dialog');
const commandInput = document.getElementById('command-input');
const commandOptions = [...document.querySelectorAll('[data-command-view]')];
const detailPanel = document.getElementById('detail-panel');
const shellElement = document.getElementById('shell');
let toastTimer = 0;
let draggedTaskId = '';
let dashboardRequest = 0;
let drilldownRequest = 0;

function applyTheme() {
  if (state.theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = state.theme;
}

function setMessage(message, isError = false) {
  syncElement.textContent = message;
  syncElement.classList.toggle('is-error', isError);
}

function projectTaskEditMarkup(task) {
  const statuses = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done'], ['blocked', 'Blocked']];
  return `<form class="task-edit-form detail-edit-form" data-project-task-edit="${escapeHtml(task.id)}">
    <label class="task-edit-field task-edit-field--wide">Task title
      <input class="text-input" name="title" value="${escapeHtml(task.title)}" maxlength="500" required>
    </label>
    <label class="task-edit-field task-edit-field--wide">Project
      <input class="text-input" name="tag" value="${escapeHtml(task.tag)}" maxlength="120">
    </label>
    <label class="task-edit-field">Estimate
      <input class="text-input" name="estimateMins" value="${escapeHtml(task.estimateMins ? formatHours(task.estimateMins) : '')}" placeholder="e.g. 1h30">
    </label>
    <label class="task-edit-field">Time spent (manual)
      <input class="text-input" name="mins" value="${escapeHtml(task.mins ? formatHours(task.mins) : '')}" placeholder="e.g. 45m">
    </label>
    <label class="task-edit-field task-edit-field--wide">Status
      <select class="select-input" name="status">${statuses.map(([value, label]) => `<option value="${value}"${task.status === value ? ' selected' : ''}>${label}</option>`).join('')}</select>
    </label>
    ${task.recurrence ? '<p class="task-edit-note task-edit-note--wide">Edits apply to this occurrence only.</p>' : ''}
    <div class="edit-actions"><button class="button" type="submit">Save changes</button><button class="button button-secondary" type="button" data-action="cancel-project-task-edit">Cancel</button></div>
  </form>`;
}

function projectTaskDetailMarkup(task) {
  const statuses = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done'], ['blocked', 'Blocked']];
  const status = statuses.find(([value]) => value === task.status)?.[1] || 'To do';
  const date = formatDate(new Date(`${task.date}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (state.editingProjectTaskId === task.id) return projectTaskEditMarkup(task);
  return `<div class="detail-task">
    <span class="status-chip status-chip--${['todo', 'doing', 'done', 'blocked'].includes(task.status) ? task.status : 'todo'}"><span class="status-dot" aria-hidden="true"></span>${status}</span>
    <h3>${escapeHtml(task.title)}</h3>
    <div class="detail-actions">
      <button class="button" type="button" data-action="edit-project-task">Edit</button>
      <button class="button button-secondary" type="button" data-action="complete-project-task">${task.status === 'done' ? 'Reopen' : 'Complete'}</button>
      <label class="detail-status-control">Change status
        <select class="select-input" data-action="project-task-status" aria-label="Change task status">
          ${statuses.map(([value, label]) => `<option value="${value}"${task.status === value ? ' selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <button class="button button-secondary detail-open-day" type="button" data-action="open-task-day">Open on its day</button>
    </div>
    <dl>
      <div><dt>Project</dt><dd>${escapeHtml(task.tag || 'No project')}</dd></div>
      <div><dt>Date</dt><dd>${escapeHtml(date)}</dd></div>
      <div><dt>Estimate</dt><dd>${task.estimateMins ? formatHours(task.estimateMins) : 'Not set'}</dd></div>
      <div><dt>Time spent (manual)</dt><dd>${formatHours(task.mins || 0)}</dd></div>
    </dl>
    <div class="detail-move-controls" role="group" aria-label="${task.recurrence ? 'Move this occurrence' : 'Move task'}">
      <span>${task.recurrence ? 'Move this occurrence' : 'Move task'}</span>
      <div><button class="button button-secondary" type="button" data-action="move-project-task-today">Today</button><button class="button button-secondary" type="button" data-action="move-project-task-tomorrow">Tomorrow</button></div>
      <label>Choose date<input class="text-input" type="date" data-action="move-project-task-date" aria-label="Move task to a date"></label>
      ${task.recurrence ? '<small>Only this occurrence will move.</small>' : ''}
    </div>
    ${task.notes ? `<section class="detail-notes"><h4>Notes</h4><p>${escapeHtml(task.notes)}</p></section>` : ''}
  </div>`;
}

function render() {
  const activeElement = document.activeElement;
  const focusKey = activeElement?.dataset.focusKey;
  const selectionStart = typeof activeElement?.selectionStart === 'number' ? activeElement.selectionStart : null;
  const projectStageWasOpen = viewElement.querySelector('[data-project-stage]')?.classList.contains('is-open');
  const page = renderPage();
  pageTitle.textContent = page.title;
  pageSubtitle.textContent = page.subtitle;
  viewElement.innerHTML = page.content;
  viewElement.querySelectorAll('[data-project-color]').forEach((element) => {
    const color = element.dataset.projectColor;
    if (/^#[\da-f]{6}$/i.test(color)) element.style.setProperty('--folder-color', color);
  });
  viewElement.querySelectorAll('[data-task-index]').forEach((element) => {
    element.style.setProperty('--task-index', element.dataset.taskIndex);
  });
  const projectStage = viewElement.querySelector('[data-project-stage]');
  if (projectStage) {
    projectStage.style.setProperty('--task-count', projectStage.dataset.taskCount);
    if (projectStageWasOpen) projectStage.classList.add('is-open');
  }
  const detailTask = state.projectTasks.find((task) => task.id === state.selectedProjectTaskId);
  shellElement.classList.toggle('has-detail', Boolean(detailTask));
  detailPanel.hidden = !detailTask;
  detailPanel.innerHTML = detailTask ? `<div class="detail-heading"><h2>Task details</h2><button class="icon-button" type="button" data-action="close-task-detail" aria-label="Close task details">×</button></div>
    ${projectTaskDetailMarkup(detailTask)}` : '';
  document.querySelectorAll('[data-view]').forEach((button) => {
    const active = button.dataset.view === page.view
      || (button.classList.contains('bottom-nav-item') && page.view === 'week' && button.dataset.view === 'today');
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.querySelector('.mobile-week').hidden = page.view !== 'today';
  document.querySelector('.mobile-settings').setAttribute('aria-pressed', String(page.view === 'settings'));
  if (focusKey) {
    const nextFocus = [...viewElement.querySelectorAll('[data-focus-key]')].find((element) => element.dataset.focusKey === focusKey);
    if (nextFocus) {
      nextFocus.focus({ preventScroll: true });
      if (selectionStart !== null && typeof nextFocus.setSelectionRange === 'function') {
        nextFocus.setSelectionRange(selectionStart, selectionStart);
      }
    }
  }
}

function activeFilters() {
  return Boolean(state.filters.query || state.filters.project || state.filters.status);
}

function applyTaskFilters() {
  const taskList = document.getElementById('task-list');
  if (!taskList) return;
  const query = state.filters.query.toLocaleLowerCase();
  const filtered = activeFilters();
  let visible = 0;
  const cards = [...taskList.querySelectorAll('.task-card')];
  cards.forEach((card, index) => {
    const matches = (!query || `${card.dataset.title} ${card.dataset.project}`.includes(query))
      && (!state.filters.project || card.dataset.project === state.filters.project.toLocaleLowerCase())
      && (!state.filters.status || card.dataset.status === state.filters.status);
    card.hidden = !matches;
    if (matches) visible += 1;
    const handle = card.querySelector('.drag-handle');
    handle.draggable = !filtered;
    card.querySelectorAll('[data-action="move"]').forEach((button) => {
      button.disabled = filtered || (button.dataset.direction === '-1' ? index === 0 : index === cards.length - 1);
    });
  });
  taskList.dataset.filtered = String(filtered);
  const empty = document.getElementById('filter-empty');
  if (empty) empty.hidden = visible > 0;
}

async function refreshTasks() {
  const weekStart = monday(state.currentDate);
  const weekStartKey = ymd(weekStart);
  const [tasks, projects, folders, history] = await Promise.all([
    window.ttm.load(),
    window.ttm.listProjects(),
    window.ttm.listProjectFolders(),
    window.ttm.listTaskHistory(ymd(weekStart), ymd(addDays(weekStart, 6))),
  ]);
  state.tasks = Object.assign(Object.create(null), tasks || {});
  state.projects = [...new Set(projects || [])].sort((a, b) => a.localeCompare(b));
  state.projectFolders = folders || [];
  if (ymd(monday(state.currentDate)) === weekStartKey) state.weekHistory = history || [];
}

async function refreshSelectedProjectTasks() {
  if (state.selectedProjectId === null) return;
  state.projectTasks = await window.ttm.listProjectTasks(String(state.selectedProjectId));
  if (!state.projectTasks.some((task) => task.id === state.selectedProjectTaskId)) {
    state.selectedProjectTaskId = null;
    state.editingProjectTaskId = null;
  }
}

async function refreshWeekHistory() {
  const weekStart = monday(state.currentDate);
  const weekStartKey = ymd(weekStart);
  try {
    const history = await window.ttm.listTaskHistory(weekStartKey, ymd(addDays(weekStart, 6)));
    if (ymd(monday(state.currentDate)) !== weekStartKey) return;
    state.weekHistory = history;
    if (state.activeView === 'week') render();
  } catch (error) {
    console.error('Could not load weekly task history:', error);
    setMessage(error.message || 'Could not load weekly task history.', true);
  }
}

function dashboardRange(period, bounds) {
  const today = new Date();
  let start;
  let end;
  if (period === 'week') {
    start = monday(today);
    end = addDays(start, 6);
  } else if (period === 'month') {
    start = new Date(today.getFullYear(), today.getMonth(), 1);
    end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  } else if (period === 'quarter') {
    const firstMonth = Math.floor(today.getMonth() / 3) * 3;
    start = new Date(today.getFullYear(), firstMonth, 1);
    end = new Date(today.getFullYear(), firstMonth + 3, 0);
  } else if (period === 'all') {
    const fallback = ymd(today);
    return {
      from: bounds?.from_date || fallback,
      to: bounds?.to_date || fallback,
    };
  } else {
    start = new Date(today.getFullYear(), 0, 1);
    end = new Date(today.getFullYear(), 11, 31);
  }
  return { from: ymd(start), to: ymd(end) };
}

async function refreshDashboard() {
  if (state.activeView !== 'dashboard') return;
  const request = ++dashboardRequest;
  state.dashboard.error = null;
  try {
    const bounds = await window.ttm.analyticsBounds();
    const range = dashboardRange(state.dashboard.period, bounds);
    const year = state.dashboard.year;
    const [summary, days, trend, projects, projectTrend, patterns, heatmap] = await Promise.all([
      window.ttm.analyticsWeekSummary(range.from, range.to),
      window.ttm.analyticsDailyTotals(range.from, range.to),
      window.ttm.analyticsMonthlyTrend(`${year - 1}-01-01`, `${year}-12-31`),
      window.ttm.analyticsProjectProgress(range.from, range.to),
      window.ttm.analyticsProjectTrend(range.from, range.to),
      window.ttm.analyticsPatterns(range.from, range.to),
      window.ttm.analyticsDailyTotals(`${year}-01-01`, `${year}-12-31`),
    ]);
    if (request !== dashboardRequest || state.activeView !== 'dashboard') return;
    state.dashboard.data = {
      ...range,
      period: state.dashboard.period,
      bounds,
      tasks: days.reduce((total, day) => total + day.tasks, 0),
      done: days.reduce((total, day) => total + day.done, 0),
      minutes: days.reduce((total, day) => total + day.minutes, 0),
      summary,
      days,
      trend,
      projects,
      projectTrend,
      patterns,
      heatmap,
    };
    render();
  } catch (error) {
    if (request !== dashboardRequest) return;
    console.error('Could not load dashboard analytics:', error);
    state.dashboard.error = error.message || 'Could not load dashboard analytics.';
    render();
    setMessage(state.dashboard.error, true);
  }
}

async function openAnalyticsDrilldown(from, to, label) {
  const request = ++drilldownRequest;
  state.dashboard.drilldown = { from, to, label, tasks: [] };
  render();
  try {
    const tasks = await window.ttm.analyticsTasks(from, to);
    if (request !== drilldownRequest || state.activeView !== 'dashboard') return;
    state.dashboard.drilldown = { from, to, label, tasks };
    render();
    viewElement.querySelector('[data-action="close-drilldown"]')?.focus({ preventScroll: true });
  } catch (error) {
    if (request !== drilldownRequest) return;
    console.error('Could not load dashboard task details:', error);
    setMessage(error.message || 'Could not load tasks for this chart selection.', true);
  }
}

async function openProject(id) {
  try {
    const project = state.projectFolders.find((item) => item.id === id);
    if (!project) throw new Error('Project not found');
    state.selectedProjectId = id;
    state.selectedProjectTaskId = null;
    state.editingProjectTaskId = null;
    state.editingProjectId = null;
    state.projectTasks = await window.ttm.listProjectTasks(String(id));
    render();
    viewElement.querySelector('[data-action="close-project"]')?.focus();
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      document.querySelector('[data-project-stage]')?.classList.add('is-open');
    }));
  } catch (error) {
    state.selectedProjectId = null;
    console.error('Could not open project:', error);
    setMessage(error.message || 'Could not open this project.', true);
  }
}

async function closeProject() {
  const stage = document.querySelector('[data-project-stage]');
  const count = stage?.querySelectorAll('.project-task').length || 0;
  if (stage && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    stage.classList.add('is-closing');
    await new Promise((resolve) => window.setTimeout(resolve, 420 + Math.min(Math.max(count - 1, 0), 12) * 90));
  }
  const previousProjectId = state.selectedProjectId;
  state.selectedProjectId = null;
  state.selectedProjectTaskId = null;
  state.editingProjectTaskId = null;
  state.projectTasks = [];
  state.editingProjectId = null;
  render();
  document.querySelector(`[data-action="open-project"][data-project-id="${CSS.escape(String(previousProjectId))}"]`)?.focus();
}

function closeProjectTask() {
  const previousTaskId = state.selectedProjectTaskId;
  state.selectedProjectTaskId = null;
  state.editingProjectTaskId = null;
  render();
  document.querySelector(`[data-action="open-project-task"][data-task-id="${CSS.escape(String(previousTaskId))}"]`)?.focus();
}

async function saveProjectForm(form) {
  const values = new FormData(form);
  const project = {
    name: String(values.get('name') || '').trim(),
    color: String(values.get('color') || ''),
  };
  if (!project.name) {
    setMessage('Project name is required.', true);
    form.elements.name.focus();
    return;
  }
  try {
    if (form.id === 'project-create-form') {
      await window.ttm.createProject(project);
    } else {
      await window.ttm.updateProject(form.dataset.projectForm, project);
    }
    await refreshTasks();
    if (state.selectedProjectId !== null) {
      state.projectTasks = await window.ttm.listProjectTasks(String(state.selectedProjectId));
    }
    state.editingProjectId = null;
    render();
    setMessage(form.id === 'project-create-form' ? 'Project created.' : 'Project updated.');
  } catch (error) {
    console.error('Could not save project:', error);
    setMessage(error.message || 'Could not save the project.', true);
  }
}

async function setProjectArchived(id, archived) {
  try {
    await window.ttm.archiveProject(String(id), archived);
    await refreshTasks();
    state.editingProjectId = null;
    render();
    setMessage(archived ? 'Project archived. Its tasks are safe.' : 'Project restored.');
  } catch (error) {
    console.error('Could not update project archive state:', error);
    setMessage(error.message || 'Could not update the project.', true);
  }
}

async function saveTask(task) {
  try {
    const saved = await window.ttm.saveTask(task);
    await refreshTasks();
    if (state.activeView === 'projects') await refreshSelectedProjectTasks();
    state.justAddedTaskId = /^\d+$/.test(String(task.id)) ? '' : saved.id;
    state.editingTaskId = null;
    state.editingProjectTaskId = null;
    render();
    if (state.justAddedTaskId) {
      window.setTimeout(() => {
        state.justAddedTaskId = '';
        document.querySelector(`[data-id="${CSS.escape(saved.id)}"]`)?.classList.remove('task-card--entering');
      }, 240);
    }
    setMessage('Saved on this computer.');
    return true;
  } catch (error) {
    console.error('Could not save task:', error);
    setMessage(error.message || 'Could not save the task. Please try again.', true);
    return false;
  }
}

async function moveTaskToDate(task, date) {
  try {
    await window.ttm.moveTask(String(task.id), date);
    await refreshTasks();
    if (state.activeView === 'projects') await refreshSelectedProjectTasks();
    render();
    const label = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    });
    setMessage(`Moved to ${label}.`);
  } catch (error) {
    console.error('Could not move task:', error);
    setMessage(error.message || 'Could not move the task.', true);
  }
}

function taskPatchFromEditForm(form, task) {
  const values = new FormData(form);
  const title = String(values.get('title') || '').trim();
  const mins = window.keen.parseMinutes(values.get('mins'));
  const estimateInput = String(values.get('estimateMins') || '').trim();
  const estimateMins = estimateInput ? window.keen.parseMinutes(estimateInput) : null;
  if (!title) {
    setMessage('Task title is required.', true);
    form.elements.title.focus();
    return null;
  }
  if (mins == null || mins > 525600) {
    setMessage('Enter time as minutes, 45m, 1.5h, or 1h30.', true);
    form.elements.mins.focus();
    return null;
  }
  if (estimateInput && (estimateMins == null || estimateMins <= 0 || estimateMins > 525600)) {
    setMessage('Enter a positive estimate, such as 45m or 1h30.', true);
    form.elements.estimateMins.focus();
    return null;
  }
  const patch = {
    ...task,
    title,
    tag: String(values.get('tag') || '').trim(),
    mins,
    estimateMins,
  };
  if (values.has('recurrence')) patch.recurrence = String(values.get('recurrence') || '');
  if (values.has('status')) patch.status = String(values.get('status') || task.status);
  return patch;
}

async function restoreHistoryTask(id) {
  try {
    await window.ttm.undoTask(id);
    await refreshTasks();
    render();
    setMessage('Deleted task restored.');
  } catch (error) {
    console.error('Could not restore task from history:', error);
    setMessage(error.message || 'Could not restore the task.', true);
  }
}

function hideToast() {
  window.clearTimeout(toastTimer);
  toastElement.hidden = true;
  toastUndo.hidden = true;
  delete toastUndo.dataset.taskId;
}

function showToast(message, taskId = '') {
  window.clearTimeout(toastTimer);
  toastMessage.textContent = message;
  toastUndo.hidden = !taskId;
  if (taskId) toastUndo.dataset.taskId = taskId;
  else delete toastUndo.dataset.taskId;
  toastElement.hidden = false;
  toastTimer = window.setTimeout(hideToast, 8000);
}

async function removeTask(id, card) {
  if (card && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    card.classList.add('task-card--removing');
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }
  try {
    const deleted = await window.ttm.removeTask(id);
    await refreshTasks();
    render();
    showToast('Task deleted.', deleted.id);
  } catch (error) {
    card?.classList.remove('task-card--removing');
    console.error('Could not delete task:', error);
    setMessage(error.message || 'Could not delete the task. Please try again.', true);
  }
}

async function undoDelete() {
  const id = toastUndo.dataset.taskId;
  if (!id) return;
  toastUndo.disabled = true;
  try {
    await window.ttm.undoTask(id);
    await refreshTasks();
    render();
    hideToast();
    setMessage('Task restored.');
  } catch (error) {
    console.error('Could not restore task:', error);
    setMessage(error.message || 'Could not restore the task.', true);
  } finally {
    toastUndo.disabled = false;
  }
}

async function copySummary(button) {
  const summary = document.getElementById('summary-text');
  if (!summary) return;
  try {
    await navigator.clipboard.writeText(summary.textContent);
    button.textContent = 'Copied';
    setMessage('Weekly summary copied.');
  } catch (error) {
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(summary);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    console.warn('Clipboard access is unavailable:', error);
    setMessage('Could not copy automatically. The summary is selected; copy it manually.', true);
  }
}

async function saveSummary() {
  const summary = document.getElementById('summary-text');
  if (!summary) return;
  try {
    const result = await window.ttm.saveSummary(summary.textContent);
    setMessage(result.saved ? 'Weekly summary saved as a text file.' : 'Save cancelled.');
  } catch (error) {
    console.error('Could not save weekly summary:', error);
    setMessage(error.message || 'Could not save the summary.', true);
  }
}

async function copyYesterday() {
  try {
    const copied = await window.ttm.copyUnfinished(ymd(state.currentDate));
    await refreshTasks();
    render();
    setMessage(copied.length
      ? `Copied ${copied.length} unfinished task${copied.length === 1 ? '' : 's'} from yesterday.`
      : 'There were no unfinished tasks yesterday.');
  } catch (error) {
    console.error('Could not copy yesterday’s tasks:', error);
    setMessage(error.message || 'Could not copy yesterday’s tasks.', true);
  }
}

async function persistOrder(date, ids) {
  try {
    await window.ttm.reorderTasks(date, ids);
    await refreshTasks();
    render();
    setMessage('Task order saved.');
  } catch (error) {
    console.error('Could not save task order:', error);
    try {
      await refreshTasks();
      render();
    } catch (refreshError) {
      console.error('Could not reload tasks after reordering failed:', refreshError);
      setMessage('Could not save the order or reload tasks. Please restart the app.', true);
      return;
    }
    setMessage(error.message || 'Could not save task order.', true);
  }
}

function navigate(view) {
  if (!['today', 'week', 'projects', 'dashboard', 'settings'].includes(view)) return;
  if (view !== 'projects') {
    state.selectedProjectId = null;
    state.selectedProjectTaskId = null;
    state.projectTasks = [];
    state.editingProjectId = null;
  }
  state.activeView = view;
  state.editingTaskId = null;
  state.editingProjectTaskId = null;
  if (view !== 'dashboard') {
    drilldownRequest += 1;
    state.dashboard.drilldown = null;
  }
  render();
  if (view === 'week') void refreshWeekHistory();
  if (view === 'dashboard') void refreshDashboard();
}

function updateCommandOptions() {
  const query = commandInput.value.trim().toLocaleLowerCase();
  commandOptions.forEach((option) => {
    option.hidden = !option.textContent.toLocaleLowerCase().includes(query);
    option.classList.remove('is-selected');
  });
  const first = commandOptions.find((option) => !option.hidden);
  first?.classList.add('is-selected');
  document.getElementById('command-empty').hidden = Boolean(first);
}

function openCommandPalette() {
  commandInput.value = '';
  updateCommandOptions();
  if (!commandDialog.open) commandDialog.showModal();
  commandInput.focus();
}

function closeTaskMenu(menu, returnFocus = false) {
  if (!menu) return;
  menu.hidden = true;
  const trigger = menu.closest('.task-overflow')?.querySelector('.task-overflow-trigger');
  trigger?.setAttribute('aria-expanded', 'false');
  if (returnFocus) trigger?.focus();
}

document.addEventListener('click', (event) => {
  if (!event.target.closest('.task-overflow')) {
    viewElement.querySelectorAll('.task-overflow-menu:not([hidden])').forEach((menu) => closeTaskMenu(menu));
  }
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    event.preventDefault();
    navigate(viewButton.dataset.view);
    return;
  }

  const commandButton = event.target.closest('[data-command-view]');
  if (commandButton) {
    commandDialog.close();
    navigate(commandButton.dataset.commandView);
    return;
  }

  const dateButton = event.target.closest('[data-date-step]');
  if (dateButton) {
    const step = Number(dateButton.dataset.dateStep) * (state.activeView === 'week' ? 7 : 1);
    state.currentDate = addDays(state.currentDate, step);
    render();
    if (state.activeView === 'week') void refreshWeekHistory();
    return;
  }

  if (event.target.closest('#toast-undo')) {
    void undoDelete();
    return;
  }
  if (event.target.closest('#toast-close')) {
    hideToast();
    return;
  }

  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const action = actionButton.dataset.action;
  if (action === 'open-task-menu') {
    viewElement.querySelectorAll('.task-overflow-menu:not([hidden])').forEach((menu) => {
      menu.hidden = true;
      menu.closest('.task-overflow')?.querySelector('.task-overflow-trigger')?.setAttribute('aria-expanded', 'false');
    });
    const menu = document.getElementById(actionButton.getAttribute('aria-controls'));
    if (!menu) return;
    menu.hidden = false;
    actionButton.setAttribute('aria-expanded', 'true');
    menu.querySelector('[data-menu-item]:not(:disabled)')?.focus();
    return;
  }
  if (action === 'set-status') {
    const card = actionButton.closest('.task-card');
    const task = state.tasks[card?.dataset.id];
    if (task && actionButton.dataset.status !== task.status) {
      void saveTask({ ...task, status: actionButton.dataset.status });
    }
    return;
  }
  if (action === 'move-to-today' || action === 'move-to-tomorrow') {
    const task = state.tasks[actionButton.closest('.task-card')?.dataset.id];
    if (!task) return;
    const offset = action === 'move-to-tomorrow' ? 1 : 0;
    void moveTaskToDate(task, ymd(addDays(new Date(), offset)));
    return;
  }
  if (action === 'open-project') {
    void openProject(Number(actionButton.dataset.projectId));
    return;
  }
  if (action === 'close-project') {
    void closeProject();
    return;
  }
  if (action === 'open-project-task') {
    state.selectedProjectTaskId = actionButton.dataset.taskId;
    state.editingProjectTaskId = null;
    render();
    detailPanel.querySelector('[data-action="close-task-detail"]')?.focus();
    return;
  }
  if (action === 'close-task-detail') {
    closeProjectTask();
    return;
  }
  if (action === 'edit-project-task' || action === 'cancel-project-task-edit') {
    state.editingProjectTaskId = action === 'edit-project-task' ? state.selectedProjectTaskId : null;
    render();
    if (action === 'edit-project-task') detailPanel.querySelector('[data-project-task-edit] [name="title"]')?.focus();
    return;
  }
  if (action === 'complete-project-task') {
    const task = state.projectTasks.find((item) => item.id === state.selectedProjectTaskId);
    if (task) void saveTask({ ...task, status: task.status === 'done' ? 'todo' : 'done' });
    return;
  }
  if (action === 'open-task-day') {
    const task = state.projectTasks.find((item) => item.id === state.selectedProjectTaskId);
    if (task) {
      state.currentDate = new Date(`${task.date}T12:00:00`);
      navigate('today');
    }
    return;
  }
  if (action === 'move-project-task-today' || action === 'move-project-task-tomorrow') {
    const task = state.projectTasks.find((item) => item.id === state.selectedProjectTaskId);
    if (!task) return;
    const offset = action === 'move-project-task-tomorrow' ? 1 : 0;
    void moveTaskToDate(task, ymd(addDays(new Date(), offset)));
    return;
  }
  if (action === 'open-history') {
    state.selectedHistoryId = actionButton.dataset.historyId;
    render();
    return;
  }
  if (action === 'close-history-snapshot') {
    state.selectedHistoryId = null;
    render();
    return;
  }
  if (action === 'restore-history') {
    void restoreHistoryTask(actionButton.dataset.taskId);
    return;
  }
  if (action === 'edit-project') {
    state.editingProjectId = Number(actionButton.dataset.projectId);
    render();
    viewElement.querySelector('[data-project-form] [name="name"]')?.focus();
    return;
  }
  if (action === 'cancel-project-edit') {
    state.editingProjectId = null;
    render();
    return;
  }
  if (action === 'archive-project' || action === 'unarchive-project') {
    void setProjectArchived(Number(actionButton.dataset.projectId), action === 'archive-project');
    return;
  }
  if (action === 'toggle-archived') {
    state.showArchivedProjects = !state.showArchivedProjects;
    render();
    return;
  }
  if (action === 'copy-summary') {
    void copySummary(actionButton);
    return;
  }
  if (action === 'save-summary') {
    void saveSummary();
    return;
  }
  if (action === 'retry-dashboard') {
    state.dashboard.error = null;
    render();
    void refreshDashboard();
    return;
  }
  if (action === 'copy-yesterday') {
    void copyYesterday();
    return;
  }
  if (action === 'drilldown') {
    void openAnalyticsDrilldown(
      actionButton.dataset.from,
      actionButton.dataset.to,
      actionButton.dataset.drillLabel
    );
    return;
  }
  if (action === 'close-drilldown') {
    drilldownRequest += 1;
    const drilldown = state.dashboard.drilldown;
    state.dashboard.drilldown = null;
    render();
    if (drilldown) {
      const selector = `[data-action="drilldown"][data-from="${CSS.escape(drilldown.from)}"][data-to="${CSS.escape(drilldown.to)}"]`;
      viewElement.querySelector(selector)?.focus({ preventScroll: true });
    }
    return;
  }
  if (action === 'edit' || action === 'cancel-edit') {
    const task = actionButton.closest('.task-card');
    state.editingTaskId = action === 'edit' ? task.dataset.id : null;
    render();
    if (action === 'edit') viewElement.querySelector('[data-focus-key="edit-title"]')?.focus();
    return;
  }
  if (action === 'move') {
    if (activeFilters()) return;
    const list = actionButton.closest('.task-list');
    const cards = [...list.querySelectorAll('.task-card')];
    const index = cards.indexOf(actionButton.closest('.task-card'));
    const target = cards[index + Number(actionButton.dataset.direction)];
    if (!target) return;
    if (actionButton.dataset.direction === '-1') list.insertBefore(cards[index], target);
    else list.insertBefore(target, cards[index]);
    void persistOrder(list.dataset.date, [...list.querySelectorAll('.task-card')].map((card) => card.dataset.id));
    return;
  }

  const taskElement = actionButton.closest('.task-card');
  if (!taskElement) return;
  const task = state.tasks[taskElement.dataset.id];
  if (!task) return;
  if (action === 'toggle') {
    void saveTask({ ...task, status: task.status === 'done' ? 'todo' : 'done' });
  } else if (action === 'delete') {
    void removeTask(task.id, taskElement);
  }
});

viewElement.addEventListener('input', (event) => {
  if (event.target.name === 'title' && event.target.form?.id === 'task-form') {
    document.getElementById('optional-chips').hidden = !event.target.value.trim();
    return;
  }
  if (event.target.id === 'task-search') {
    state.filters.query = event.target.value;
    applyTaskFilters();
  }
});

viewElement.addEventListener('change', (event) => {
  if (event.target.matches('[data-action="move-to-date"]')) {
    const task = state.tasks[event.target.closest('.task-card')?.dataset.id];
    if (task && event.target.value) void moveTaskToDate(task, event.target.value);
    return;
  }
  if (event.target.matches('[data-dashboard-period]')) {
    state.dashboard.period = event.target.value;
    state.dashboard.data = null;
    state.dashboard.drilldown = null;
    drilldownRequest += 1;
    render();
    void refreshDashboard();
    return;
  }
  if (event.target.matches('[data-dashboard-year]')) {
    state.dashboard.year = Number(event.target.value);
    state.dashboard.data = null;
    state.dashboard.drilldown = null;
    drilldownRequest += 1;
    render();
    void refreshDashboard();
    return;
  }
  if (event.target.id === 'theme-mode') {
    try {
      setTheme(event.target.value);
      applyTheme();
      render();
      setMessage('Theme preference saved.');
    } catch (error) {
      console.error('Could not save theme preference:', error);
      render();
      setMessage('Could not save the theme preference.', true);
    }
    return;
  }
  if (event.target.id === 'project-filter') {
    state.filters.project = event.target.value;
    applyTaskFilters();
    return;
  }
  if (event.target.id === 'status-filter') {
    state.filters.status = event.target.value;
    applyTaskFilters();
    return;
  }
});

viewElement.addEventListener('submit', (event) => {
  const form = event.target;
  if (form.id === 'project-create-form' || form.matches('[data-project-form]')) {
    event.preventDefault();
    void saveProjectForm(form);
    return;
  }
  if (form.id === 'task-form') {
    event.preventDefault();
    const values = new FormData(form);
    const title = String(values.get('title') || '').trim();
    const mins = window.keen.parseMinutes(values.get('mins'));
    const estimateInput = String(values.get('estimateMins') || '').trim();
    const estimateMins = estimateInput ? window.keen.parseMinutes(estimateInput) : null;
    if (!title) return;
    if (mins == null || mins > 525600) {
      setMessage('Enter time as minutes, 45m, 1.5h, or 1h30.', true);
      form.elements.mins.focus();
      return;
    }
    if (estimateInput && (estimateMins == null || estimateMins <= 0 || estimateMins > 525600)) {
      setMessage('Enter a positive estimate, such as 45m or 1h30.', true);
      form.elements.estimateMins.focus();
      return;
    }
    const task = {
      id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      date: ymd(state.currentDate),
      title,
      tag: String(values.get('tag') || '').trim(),
      mins,
      estimateMins,
      recurrence: String(values.get('recurrence') || ''),
      status: 'todo',
    };
    void saveTask(task).then((saved) => {
      if (saved) form.reset();
    });
    return;
  }

  if (!form.matches('[data-edit-form]')) return;
  event.preventDefault();
  const task = state.tasks[form.dataset.editForm];
  if (!task) return;
  const patch = taskPatchFromEditForm(form, task);
  if (patch) void saveTask(patch);
});

detailPanel.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.matches('[data-project-task-edit]')) return;
  event.preventDefault();
  const task = state.projectTasks.find((item) => item.id === form.dataset.projectTaskEdit);
  if (!task) return;
  const patch = taskPatchFromEditForm(form, task);
  if (patch) void saveTask(patch);
});

detailPanel.addEventListener('change', (event) => {
  if (event.target.matches('[data-action="project-task-status"]')) {
    const task = state.projectTasks.find((item) => item.id === state.selectedProjectTaskId);
    if (task && event.target.value !== task.status) void saveTask({ ...task, status: event.target.value });
    return;
  }
  if (event.target.matches('[data-action="move-project-task-date"]')) {
    const task = state.projectTasks.find((item) => item.id === state.selectedProjectTaskId);
    if (task && event.target.value) void moveTaskToDate(task, event.target.value);
  }
});

viewElement.addEventListener('dragstart', (event) => {
  const handle = event.target.closest('.drag-handle');
  const card = handle?.closest('.task-card');
  if (!card || activeFilters()) {
    event.preventDefault();
    return;
  }
  draggedTaskId = card.dataset.id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', draggedTaskId);
  card.classList.add('is-dragging');
});

viewElement.addEventListener('dragover', (event) => {
  const card = event.target.closest('.task-card');
  const list = card?.closest('.task-list');
  if (!card || !list || !draggedTaskId || activeFilters()) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const source = list.querySelector(`[data-id="${CSS.escape(draggedTaskId)}"]`);
  if (!source || source === card) return;
  const after = event.clientY > card.getBoundingClientRect().top + card.offsetHeight / 2;
  list.insertBefore(source, after ? card.nextElementSibling : card);
});

viewElement.addEventListener('drop', (event) => {
  if (!draggedTaskId) return;
  const list = event.target.closest('.task-list');
  if (!list || activeFilters()) return;
  event.preventDefault();
  const ids = [...list.querySelectorAll('.task-card')].map((card) => card.dataset.id);
  draggedTaskId = '';
  void persistOrder(list.dataset.date, ids);
});

viewElement.addEventListener('dragend', () => {
  draggedTaskId = '';
  viewElement.querySelector('.is-dragging')?.classList.remove('is-dragging');
});

viewElement.addEventListener('keydown', (event) => {
  const taskMenu = event.target.closest?.('.task-overflow-menu');
  const dateControl = event.target.matches?.('input, select, textarea');
  if (taskMenu && !dateControl && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') return;
    const items = [...taskMenu.querySelectorAll('[data-menu-item]:not(:disabled)')];
    if (!items.length) return;
    const current = items.indexOf(document.activeElement);
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    items[(current + direction + items.length) % items.length].focus();
    return;
  }
  if (taskMenu && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeTaskMenu(taskMenu, true);
    return;
  }
  const heatmapCell = event.target.closest?.('[data-heat-date]');
  if (heatmapCell && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    const offset = event.key === 'ArrowLeft' ? -1
      : event.key === 'ArrowRight' ? 1
        : event.key === 'ArrowUp' ? -7 : 7;
    const nextDate = ymd(addDays(new Date(`${heatmapCell.dataset.heatDate}T12:00:00`), offset));
    const nextCell = viewElement.querySelector(`[data-heat-date="${nextDate}"]`);
    if (nextCell) {
      heatmapCell.tabIndex = -1;
      nextCell.tabIndex = 0;
      nextCell.focus();
    }
    return;
  }
  const chartPoint = event.target.closest?.('.trend-point[data-action="drilldown"]');
  if (chartPoint && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    chartPoint.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
});

toastUndo.addEventListener('click', () => void undoDelete());
document.getElementById('toast-close').addEventListener('click', hideToast);
commandInput.addEventListener('input', updateCommandOptions);
commandDialog.addEventListener('click', (event) => {
  if (event.target === commandDialog) commandDialog.close();
});
commandDialog.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
  const visible = commandOptions.filter((option) => !option.hidden);
  if (!visible.length) return;
  const current = visible.indexOf(document.activeElement);
  if (event.key === 'Enter') {
    const selected = visible.find((option) => option.classList.contains('is-selected')) || visible[0];
    event.preventDefault();
    selected.click();
    return;
  }
  event.preventDefault();
  const next = event.key === 'ArrowDown'
    ? (current + 1 + visible.length) % visible.length
    : (current <= 0 ? visible.length - 1 : current - 1);
  visible.forEach((option, index) => option.classList.toggle('is-selected', index === next));
  visible[next].focus();
});

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openCommandPalette();
    return;
  }
  if (commandDialog.open) return;
  if (event.key === 'Escape' && state.selectedProjectTaskId) {
    closeProjectTask();
    return;
  }
  if (event.key === 'Escape' && state.editingProjectId !== null) {
    state.editingProjectId = null;
    render();
    return;
  }
  if (event.key === 'Escape' && state.selectedProjectId !== null) {
    void closeProject();
    return;
  }
  if (event.key === 'Escape' && state.editingTaskId) {
    state.editingTaskId = null;
    render();
    return;
  }
  const target = event.target;
  const typing = target instanceof HTMLElement
    && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));
  if (typing) return;
  if (event.key === 't' || event.key === 'T') {
    state.currentDate = new Date();
    navigate('today');
  } else if (event.key === '/' && state.activeView !== 'today') {
    navigate('today');
    viewElement.querySelector('#task-search')?.focus();
  } else if (event.key === '/' && state.activeView === 'today') {
    event.preventDefault();
    viewElement.querySelector('#task-search')?.focus();
  } else if (['today', 'week'].includes(state.activeView) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    state.currentDate = addDays(state.currentDate, (event.key === 'ArrowLeft' ? -1 : 1) * (state.activeView === 'week' ? 7 : 1));
    render();
    if (state.activeView === 'week') void refreshWeekHistory();
  }
});

applyTheme();
if (state.themeError) {
  console.error('Could not read the theme preference:', state.themeError);
  setMessage('Could not read the saved theme preference. Using the system setting.', true);
}
render();

try {
  await refreshTasks();
  render();
  if (state.activeView === 'dashboard') void refreshDashboard();
  if (!state.themeError) setMessage('Saved on this computer.');
} catch (error) {
  console.error('Could not load tasks:', error);
  setMessage('Could not load tasks. Please restart the app or check its local storage.', true);
}
