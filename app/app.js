'use strict';

/* 温沐宁 · v1.4.0 · 数据与交互 */

const STORAGE_KEY = 'kaoyan-workbench-v1';
const DATA_VERSION = 2;
const VIEWS = ['today', 'plan', 'stats', 'calendar', 'journal', 'settings'];
const CIRC = 2 * Math.PI * 104;
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const NATIVE = window.NativeApp && window.NativeApp.available ? window.NativeApp : null;
const PAUSE_BUDGET_MS = 3 * 60 * 1000;
const JOURNAL_MAX_MEDIA = 9;
const JOURNAL_MEDIA_MAX_BYTES = 200 * 1024 * 1024;
const MEDIA_DB_NAME = 'kaoyan-workbench-media';
const MEDIA_DB_VERSION = 1;
const MEDIA_STORE = 'blobs';
let wakeLockWarning = '';
let nativeStatusCache = null;
let nativeScheduleWarning = '';

const QUOTES = [
  { text: '锲而不舍，金石可镂。', source: '《荀子·劝学》' },
  { text: '不积跬步，无以至千里；不积小流，无以成江海。', source: '《荀子·劝学》' },
  { text: '千里之行，始于足下。', source: '《老子》' },
  { text: '合抱之木，生于毫末；九层之台，起于累土。', source: '《老子》' },
  { text: '天行健，君子以自强不息。', source: '《周易》' },
  { text: '路漫漫其修远兮，吾将上下而求索。', source: '屈原《离骚》' },
  { text: '长风破浪会有时，直挂云帆济沧海。', source: '李白《行路难》' },
  { text: '千磨万击还坚劲，任尔东西南北风。', source: '郑燮《竹石》' },
  { text: '山重水复疑无路，柳暗花明又一村。', source: '陆游《游山西村》' },
  { text: '宝剑锋从磨砺出，梅花香自苦寒来。', source: '《警世贤文》' },
  { text: '黑发不知勤学早，白首方悔读书迟。', source: '颜真卿《劝学》' },
  { text: '少壮不努力，老大徒伤悲。', source: '《长歌行》' },
  { text: '业精于勤，荒于嬉；行成于思，毁于随。', source: '韩愈《进学解》' },
  { text: '学而不思则罔，思而不学则殆。', source: '《论语·为政》' },
  { text: '知之者不如好之者，好之者不如乐之者。', source: '《论语·雍也》' },
  { text: '纸上得来终觉浅，绝知此事要躬行。', source: '陆游《冬夜读书示子聿》' },
  { text: '问渠那得清如许？为有源头活水来。', source: '朱熹《观书有感》' },
  { text: '博观而约取，厚积而薄发。', source: '苏轼《稼说送张琥》' },
  { text: '不经一番寒彻骨，怎得梅花扑鼻香。', source: '黄蘖禅师《上堂开示颂》' },
  { text: '天生我材必有用，千金散尽还复来。', source: '李白《将进酒》' },
  { text: '会当凌绝顶，一览众山小。', source: '杜甫《望岳》' },
  { text: '欲穷千里目，更上一层楼。', source: '王之涣《登鹳雀楼》' },
  { text: '今天弄懂的每一道题，都会在考场上替你说话。', source: '考研小记' },
  { text: '慢一点没关系，别停下来。', source: '考研小记' }
];

const PALETTE = [
  { name: '琥珀', color: '#dc9b45' },
  { name: '雾蓝', color: '#6ba0c5' },
  { name: '藤紫', color: '#927fca' },
  { name: '珊瑚', color: '#d2877d' },
  { name: '松绿', color: '#4b9c82' },
  { name: '石青', color: '#3f8fa3' },
  { name: '赭石', color: '#b8825c' },
  { name: '莓红', color: '#c06b8d' }
];

/* ---------- 小工具 ---------- */
const pad2 = n => String(n).padStart(2, '0');
const $ = id => document.getElementById(id);
const sum = list => list.reduce((acc, n) => acc + n, 0);
const mod = (n, m) => ((n % m) + m) % m;

function dateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function todayStr() {
  return dateStr(new Date());
}
function parseDate(s) {
  const parts = String(s).split('-').map(Number);
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12);
}
function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
function dayNumber(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate();
}
function monthKey(y, m) {
  return `${y}-${pad2(m)}`;
}
function weekdayName(s) {
  return WEEKDAYS[parseDate(s).getDay()];
}
function formatDots(s) {
  return String(s).replace(/-/g, '.');
}
function addDays(s, delta) {
  const d = parseDate(s);
  d.setDate(d.getDate() + delta);
  return dateStr(d);
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
function clampInt(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}
function positiveMinutes(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n);
  return r >= 1 && r <= 1440 ? r : 0;
}
function shuffleIndex(seed) {
  return mod(seed, QUOTES.length);
}
function getQuote(date) {
  const offset = Number(state.ui.quoteOffset[date]) || 0;
  return QUOTES[shuffleIndex(hashStr(date) + offset)];
}
function normalizeHex(v) {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
  if (typeof v === 'string' && /^#[0-9a-fA-F]{3}$/.test(v)) {
    return ('#' + v.slice(1).split('').map(c => c + c).join('')).toLowerCase();
  }
  return '#4d7768';
}
function hexToRgb(hex) {
  const h = normalizeHex(hex);
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function mixHex(a, b, amount) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const t = Math.max(0, Math.min(1, amount));
  return '#' + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, '0')).join('');
}
function subjectStyle(subject) {
  const color = normalizeHex(subject?.color);
  return {
    color,
    soft: mixHex(color, '#ffffff', 0.85),
    line: mixHex(color, '#ffffff', 0.62),
    ink: mixHex(color, '#000000', 0.26),
    deep: mixHex(color, '#000000', 0.12)
  };
}
function subjectById(id) {
  return state.subjects.find(s => s.id === id) || state.subjects[0] || { id: 'unknown', name: '未分类', color: '#4d7768' };
}
function planVarsStyle(subject) {
  const st = subjectStyle(subject);
  return `--c:${st.ink};--soft:${st.soft};--line-c:${st.line};--deep:${st.deep};`;
}
function pickUnusedColor() {
  const used = new Set(state.subjects.map(s => normalizeHex(s.color)));
  const free = PALETTE.find(p => !used.has(p.color));
  return free ? free.color : PALETTE[state.subjects.length % PALETTE.length].color;
}
function formatCompact(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  if (sec === 0) return '0m';
  const totalMin = Math.round(sec / 60);
  if (totalMin === 0) return `${sec}s`;
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
function splitHourMin(sec) {
  const totalMin = Math.round(Math.max(0, Number(sec) || 0) / 60);
  return { h: Math.floor(totalMin / 60), m: totalMin % 60 };
}
function formatCellDuration(sec) {
  if (sec <= 0) return '';
  if (sec >= 3600) return `${(sec / 3600).toFixed(1)}h`;
  return `${Math.max(1, Math.round(sec / 60))}m`;
}
function formatClock(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}
function formatTimeOfDay(ts) {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function sessionDay(s) {
  return dateStr(new Date(Number(s.endedAt) || Number(s.startedAt) || Date.now()));
}
function sessionMonthKey(s) {
  return sessionDay(s).slice(0, 7);
}
function kindTitle(kind) {
  if (kind === 'target') return '倒计时';
  if (kind === 'stopwatch') return '正计时';
  return '倒计时';
}
function kindRecordLabel(s) {
  if (s.kind === 'stopwatch' || s.mode === 'stopwatch') return '正计时';
  return '倒计时';
}
function levelClass(sec) {
  if (sec <= 0) return '';
  const min = sec / 60;
  if (min < 90) return 'lv1';
  if (min < 150) return 'lv2';
  if (min < 210) return 'lv3';
  return 'lv4';
}

/* ---------- 默认数据 / 读取与保存 ---------- */
function createDefaultState() {
  return {
    version: DATA_VERSION,
    settings: {
      examName: '2028 考研',
      examDate: '2027-12-18',
      focusMinutes: 25,
      breakMinutes: 5
    },
    subjects: [
      { id: 'math', name: '数学一', color: '#dc9b45' },
      { id: 'eng', name: '英语一', color: '#6ba0c5' },
      { id: 'cs', name: '408', color: '#927fca' },
      { id: 'pol', name: '政治', color: '#d2877d' }
    ],
    fixedPlans: [],
    days: {},
    journal: [],
    sessions: [],
    timer: null,
    ui: { quoteOffset: {}, collapsed: {}, planGroupOrder: [] }
  };
}

function normalizeTimer(raw, st) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = raw.kind === 'stopwatch' ? 'stopwatch' : 'target';
  const phase = raw.phase === 'break' ? 'break' : 'focus';
  if (kind === 'stopwatch' && phase === 'break') return null;
  const subject = st.subjects.find(s => s.id === raw.subjectId) || st.subjects[0];
  if (!subject) return null;
  const plan = st.fixedPlans.find(p => p.id === raw.planId) || null;
  const fallbackTarget = kind === 'stopwatch' ? 0 : (phase === 'break' ? st.settings.breakMinutes : st.settings.focusMinutes) * 60;
  const targetSec = kind === 'stopwatch' ? 0 : Math.max(1, Math.round(Number(raw.targetSec) || fallbackTarget));
  const accumulatedMs = Math.max(0, Number(raw.accumulatedMs) || 0);
  const running = !!raw.running && Number(raw.startedAt) > 0;
  const startedAt = running ? Number(raw.startedAt) : null;
  const sessionStartedAt = Number(raw.sessionStartedAt) || startedAt || Date.now();
  const returnView = VIEWS.includes(raw.returnView) ? raw.returnView : 'today';
  const pauseUsedMs = Math.min(PAUSE_BUDGET_MS, Math.max(0, Number(raw.pauseUsedMs) || 0));
  // 旧版本没有暂停时间戳：载入时给旧暂停计时一段新的宽限，不让它一打开就直接耗尽。
  const pausedAt = running ? null : (Number(raw.pausedAt) > 0 ? Math.min(Number(raw.pausedAt), Date.now()) : Date.now());
  return {
    id: typeof raw.id === 'string' ? raw.id : uid('timer'),
    kind,
    phase,
    subjectId: subject.id,
    planId: plan ? plan.id : null,
    planTitle: plan ? plan.title : (typeof raw.planTitle === 'string' ? raw.planTitle.slice(0, 60) : null),
    taskId: typeof raw.taskId === 'string' ? raw.taskId : null,
    title: String(raw.title || '自由学习').slice(0, 60),
    targetSec,
    accumulatedMs,
    running,
    startedAt,
    pauseUsedMs,
    pausedAt,
    sessionStartedAt,
    returnView
  };
}

function normalizeData(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = createDefaultState();
  const out = {
    version: DATA_VERSION,
    settings: { ...base.settings },
    subjects: [],
    fixedPlans: [],
    days: {},
    journal: [],
    sessions: [],
    timer: null,
    ui: { quoteOffset: {}, collapsed: {}, planGroupOrder: [] }
  };
  const rs = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  out.settings.examDate = isValidDateStr(rs.examDate) ? rs.examDate : base.settings.examDate;
  out.settings.examName = typeof rs.examName === 'string' && rs.examName.trim() ? rs.examName.trim().slice(0, 20) : base.settings.examName;
  out.settings.focusMinutes = clampInt(rs.focusMinutes, 1, 1440, base.settings.focusMinutes);
  out.settings.breakMinutes = clampInt(rs.breakMinutes, 1, 60, base.settings.breakMinutes);
  if (Array.isArray(raw.subjects)) {
    const seen = new Set();
    for (const s of raw.subjects) {
      if (!s || typeof s.id !== 'string' || !s.id || seen.has(s.id)) continue;
      const name = typeof s.name === 'string' ? s.name.trim().slice(0, 20) : '';
      if (!name) continue;
      seen.add(s.id);
      out.subjects.push({ id: s.id, name, color: normalizeHex(s.color) });
    }
  }
  if (!out.subjects.length) out.subjects = base.subjects.map(s => ({ ...s }));
  const subjectIds = new Set(out.subjects.map(s => s.id));
  if (Array.isArray(raw.fixedPlans)) {
    const seen = new Set();
    for (const p of raw.fixedPlans) {
      if (!p || typeof p.id !== 'string' || seen.has(p.id)) continue;
      if (!subjectIds.has(p.subjectId) || typeof p.title !== 'string' || !p.title.trim()) continue;
      seen.add(p.id);
      /* v0.1 的 target/open 计划迁移为「记住上次倒计时分钟数」；正计时每次开始前可选。 */
      const mode = p.mode === 'open' ? 'open' : (p.mode === 'target' ? 'target' : null);
      const countdownMinutes = mode === 'target'
        ? clampInt(p.targetMinutes, 1, 1440, 60)
        : positiveMinutes(p.countdownMinutes);
      out.fixedPlans.push({
        id: p.id,
        subjectId: p.subjectId,
        title: p.title.trim().slice(0, 60),
        countdownMinutes,
        createdAt: Number(p.createdAt) || Date.now()
      });
    }
  }
  const planIds = new Set(out.fixedPlans.map(p => p.id));
  if (raw.days && typeof raw.days === 'object') {
    for (const [d, arr] of Object.entries(raw.days)) {
      if (!isValidDateStr(d) || !Array.isArray(arr)) continue;
      const list = [];
      const seen = new Set();
      for (const t of arr) {
        if (!t || typeof t !== 'object' || typeof t.title !== 'string' || !t.title.trim()) continue;
        const id = typeof t.id === 'string' && t.id ? t.id : uid('task');
        if (seen.has(id)) continue;
        seen.add(id);
        list.push({
          id,
          title: t.title.trim().slice(0, 60),
          done: !!t.done,
          createdAt: Number(t.createdAt) || Date.now()
        });
      }
      if (list.length) out.days[d] = list;
    }
  }
  if (Array.isArray(raw.sessions)) {
    const seen = new Set();
    for (const s of raw.sessions) {
      if (!s || typeof s !== 'object') continue;
      const durationSec = Math.round(Number(s.durationSec));
      if (!Number.isFinite(durationSec) || durationSec <= 0) continue;
      const id = typeof s.id === 'string' && s.id ? s.id : uid('session');
      if (seen.has(id)) continue;
      seen.add(id);
      const kind = (s.kind === 'stopwatch' || s.mode === 'stopwatch') ? 'stopwatch' : 'target';
      const startedAt = Number(s.startedAt) || Number(s.endedAt) || Date.now();
      const endedAt = Math.max(startedAt, Number(s.endedAt) || (startedAt + durationSec * 1000));
      out.sessions.push({
        id,
        subjectId: subjectIds.has(s.subjectId) ? s.subjectId : out.subjects[0].id,
        planId: planIds.has(s.planId) ? s.planId : null,
        planTitle: typeof s.planTitle === 'string' ? s.planTitle.slice(0, 60) : null,
        taskId: typeof s.taskId === 'string' ? s.taskId : null,
        title: String(s.title || '自由学习').trim().slice(0, 60) || '自由学习',
        startedAt,
        endedAt,
        durationSec,
        mode: kind === 'stopwatch' ? 'stopwatch' : 'countdown',
        kind
      });
    }
  }
  if (Array.isArray(raw.journal)) {
    const byDate = new Map();
    for (const [i, n] of raw.journal.entries()) {
      if (!n || typeof n !== 'object' || !isValidDateStr(n.date)) continue;
      if (typeof n.content !== 'string' || !n.content.trim()) continue;
      const createdAt = Number.isFinite(Number(n.createdAt)) && Number(n.createdAt) > 0 ? Number(n.createdAt) : Date.now();
      const updatedAt = Number.isFinite(Number(n.updatedAt)) && Number(n.updatedAt) > 0 ? Number(n.updatedAt) : createdAt;
      const entry = {
        id: typeof n.id === 'string' && n.id ? n.id : `note_${n.date}_${i}`,
        date: n.date,
        title: typeof n.title === 'string' ? n.title.trim().replace(/\s+/g, ' ').slice(0, 60) : '',
        content: n.content.trim().slice(0, 5000),
        createdAt: Math.min(createdAt, Date.now()),
        updatedAt: Math.min(updatedAt, Date.now())
      };
      if (!entry.content) continue;
      const media = normalizeJournalMedia(n.media);
      if (media.length) entry.media = media;
      const existing = byDate.get(entry.date);
      if (!existing || entry.updatedAt >= existing.updatedAt) byDate.set(entry.date, entry);
    }
    out.journal = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  }
  if (raw.ui && typeof raw.ui === 'object') {
    if (raw.ui.quoteOffset && typeof raw.ui.quoteOffset === 'object') {
      for (const [k, v] of Object.entries(raw.ui.quoteOffset)) {
        if (isValidDateStr(k) && Number.isFinite(Number(v))) out.ui.quoteOffset[k] = Math.round(Number(v));
      }
    }
    if (raw.ui.collapsed && typeof raw.ui.collapsed === 'object') {
      for (const [k, v] of Object.entries(raw.ui.collapsed)) {
        if (subjectIds.has(k)) out.ui.collapsed[k] = !!v;
      }
    }
    if (Array.isArray(raw.ui.planGroupOrder)) {
      const seen = new Set();
      for (const id of raw.ui.planGroupOrder) {
        if (typeof id === 'string' && subjectIds.has(id) && !seen.has(id)) {
          seen.add(id);
          out.ui.planGroupOrder.push(id);
        }
      }
    }
  }
  out.timer = normalizeTimer(raw.timer, out);
  return out;
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!raw) return createDefaultState();
    return normalizeData(raw) || createDefaultState();
  } catch (error) {
    console.warn('读取本地数据失败，将使用默认数据。', error);
    return createDefaultState();
  }
}

let state = loadState();
let ui = {
  view: 'today',
  ...freshStatsUI(),
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth() + 1,
  calSelected: todayStr(),
  lastDay: todayStr()
};
let storageWarned = false;
let toastTimer = null;
let wakeLock = null;
let audioCtx = null;
let planSort = null;
let dialogPersistent = false;
let journalMediaDraft = null;
let journalViewerToken = 0;
let journalViewerUrl = '';
let journalGalleryGen = 0;
let journalGalleryUrls = [];

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageWarned = false;
    return true;
  } catch (error) {
    console.warn('保存本地数据失败。', error);
    if (!storageWarned) {
      storageWarned = true;
      showToast('保存失败，请先导出备份，并检查浏览器存储空间。', 4200);
    }
    return false;
  }
}

function showToast(message, duration = 2200) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

/* ---------- 对话框辅助 ---------- */
const dialogEl = () => $('dialog');

function syncScrollLock() {
  const dialogOpen = !!$('dialog')?.open;
  const timerOpen = !$('timerView').hidden;
  document.body.classList.toggle('modal-open', dialogOpen || timerOpen);
}

function openDialog(title, html, { persistent = false } = {}) {
  const dlg = dialogEl();
  cleanupJournalMediaDraft();
  cleanupJournalMediaViewer();
  if (dlg.open) dlg.close();
  dialogPersistent = persistent;
  $('dialogClose').hidden = persistent;
  dlg.classList.toggle('focus-guard-dialog', persistent);
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = html;
  $('dialogBody').scrollTop = 0;
  dlg.showModal();
  syncScrollLock();
}

function closeDialog() {
  const dlg = dialogEl();
  pendingStrictStart = null;
  cleanupJournalMediaDraft();
  cleanupJournalMediaViewer();
  dialogPersistent = false;
  $('dialogClose').hidden = false;
  dlg.classList.remove('focus-guard-dialog');
  if (dlg.open) dlg.close();
  syncScrollLock();
}

function showFormError(id, message) {
  const el = $(id);
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
}

function clearFormError(id) {
  const el = $(id);
  if (!el) return;
  el.textContent = '';
  el.classList.remove('show');
}

function openInfoDialog(title, html) {
  openDialog(title, `<div class="dialog-note">${html}</div><div class="dialog-actions"><button type="button" class="btn btn-primary" id="infoOkBtn">知道了</button></div>`);
  $('infoOkBtn').addEventListener('click', closeDialog);
}

function openConfirm({ title, message, confirmLabel = '确定', cancelLabel = '取消', danger = false, onConfirm }) {
  openDialog(title, `<div class="dialog-note">${message}</div><div class="dialog-actions"><button type="button" class="btn btn-soft" id="confirmCancel">${esc(cancelLabel)}</button><button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" id="confirmOk">${esc(confirmLabel)}</button></div>`);
  $('confirmCancel').addEventListener('click', closeDialog);
  $('confirmOk').addEventListener('click', () => {
    closeDialog();
    onConfirm();
  });
}

/* ---------- 每日任务：延续与渲染 ---------- */
function carryOverTasks(today) {
  let moved = 0;
  const existing = state.days[today] || [];
  const ids = new Set(existing.map(t => t.id));
  const carried = [];
  const pastDates = Object.keys(state.days).filter(d => d < today).sort();
  for (const d of pastDates) {
    const keptDone = [];
    for (const task of state.days[d]) {
      if (task.done) {
        keptDone.push(task);
      } else if (!ids.has(task.id)) {
        ids.add(task.id);
        carried.push(task);
        moved++;
      }
    }
    if (keptDone.length) state.days[d] = keptDone;
    else delete state.days[d];
  }
  const merged = [...carried, ...existing];
  if (merged.length) state.days[today] = merged;
  else delete state.days[today];
  return moved;
}

function renderCountdown() {
  const today = todayStr();
  const examDate = state.settings.examDate;
  const days = dayNumber(examDate) - dayNumber(today);
  const examName = state.settings.examName || '2028 考研';
  const label = $('countdownLabel');
  if (days > 0) {
    label.innerHTML = `距离 <b>${esc(examName)}</b> 还有`;
  } else if (days === 0) {
    label.innerHTML = `今天就是 <b>${esc(examName)}</b>`;
  } else {
    label.innerHTML = `<b>${esc(examName)}</b> 已经结束`;
  }
  $('examDays').textContent = days > 0 ? String(days) : '0';
  $('examDateLabel').textContent = `目标日 ${formatDots(examDate)} · ${weekdayName(examDate)}`;
  $('countdownCard').setAttribute('aria-label', `修改考试日期。${days > 0 ? `距离 ${examName} 还有 ${days} 天` : '修改目标考试日期'}`);
}

function renderToday() {
  const today = todayStr();
  const d = new Date();
  $('todayDate').textContent = `${d.getMonth() + 1}月${d.getDate()}日 · ${WEEKDAYS[d.getDay()]}`;

  const todaysSessions = state.sessions.filter(s => sessionDay(s) === today);
  const todaySec = sum(todaysSessions.map(s => s.durationSec));
  $('todayTotal').textContent = formatCompact(todaySec);
  renderCountdown();

  const quote = getQuote(today);
  $('quoteText').textContent = quote.text;
  $('quoteSource').textContent = quote.source;

  const tasks = state.days[today] || [];
  const doneCount = tasks.filter(t => t.done).length;
  $('taskProgressText').textContent = `${doneCount} / ${tasks.length} 已完成`;
  $('taskProgressBar').style.width = tasks.length ? `${(doneCount / tasks.length) * 100}%` : '0%';

  if (!tasks.length) {
    $('todayTasks').innerHTML = `<div class="task-empty">
      <span class="empty-mark" aria-hidden="true">+</span>
      <strong>今天还没有安排</strong>
      <button type="button" class="empty-add" data-action="add">＋ 加一项</button>
    </div>`;
  } else {
    $('todayTasks').innerHTML = tasks.map(task => {
      return `<div class="task-card ${task.done ? 'done' : ''}" data-task-id="${esc(task.id)}">
        <button type="button" class="task-check" data-action="toggle" aria-label="${task.done ? '标为未完成' : '标为完成'}：${esc(task.title)}" aria-pressed="${task.done}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 6.8"/></svg>
        </button>
        <button type="button" class="task-main" data-action="edit" aria-label="编辑任务：${esc(task.title)}">
          <span class="task-title">${esc(task.title)}</span>
        </button>
        <button type="button" class="task-edit" data-action="edit" aria-label="编辑任务：${esc(task.title)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l4-1 10.7-10.7a2.1 2.1 0 0 0-3-3L5.5 15.5l-1 4zM14.8 6.2l3 3"/></svg>
        </button>
      </div>`;
    }).join('');
  }
}

/* ---------- 今日清单：只列要做的事与打勾，不计时 ---------- */
function openTaskDialog(taskId = null) {
  const today = todayStr();
  const tasks = state.days[today] || [];
  const existing = taskId ? tasks.find(t => t.id === taskId) : null;
  const isEdit = !!existing;

  openDialog(isEdit ? '编辑今日计划' : '添加今日计划', `<form id="taskForm" class="form-stack" novalidate>
    <div class="form-field">
      <label class="form-label" for="taskTitleInput">要做的事</label>
      <input class="text-input" id="taskTitleInput" type="text" maxlength="60" placeholder="例如：中值定理习题 1–20" autocomplete="off" value="${esc(existing ? existing.title : '')}">
    </div>
    <p class="form-hint">今日计划是一份纯清单：不打计时、不记科目，完成后打勾就好。想计时时，去「计划」里选一项开始。</p>
    <p class="form-error" id="taskError"></p>
    <div class="dialog-actions">
      ${isEdit ? '<button type="button" class="btn btn-danger" id="taskDelete">删除</button>' : '<button type="button" class="btn btn-soft" id="taskCancel">取消</button>'}
      <button type="submit" class="btn btn-primary">${isEdit ? '保存修改' : '加入今天'}</button>
    </div>
  </form>`);

  $('taskTitleInput').addEventListener('input', () => clearFormError('taskError'));

  if (isEdit) {
    $('taskDelete').addEventListener('click', () => deleteTask(existing.id));
  } else {
    $('taskCancel').addEventListener('click', closeDialog);
  }

  $('taskForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('taskTitleInput').value.trim().replace(/\s+/g, ' ');
    if (!title) {
      showFormError('taskError', '先写下要做的事。');
      $('taskTitleInput').focus();
      return;
    }
    if (isEdit) {
      existing.title = title;
    } else {
      if (!state.days[today]) state.days[today] = [];
      state.days[today].push({ id: uid('task'), title, done: false, createdAt: Date.now() });
    }
    saveState();
    closeDialog();
    renderAll();
    showToast(isEdit ? '任务已更新' : '已加入今日计划');
  });
  setTimeout(() => { if ($('taskTitleInput')) $('taskTitleInput').focus(); }, 40);
}

function deleteTask(taskId) {
  const today = todayStr();
  const arr = state.days[today];
  if (!arr) return;
  const idx = arr.findIndex(t => t.id === taskId);
  if (idx < 0) return;
  arr.splice(idx, 1);
  if (!arr.length) delete state.days[today];
  saveState();
  closeDialog();
  renderAll();
  showToast('任务已删除');
}

function toggleTask(taskId) {
  const today = todayStr();
  const task = (state.days[today] || []).find(t => t.id === taskId);
  if (!task) return;
  task.done = !task.done;
  saveState();
  renderAll();
}

/* ---------- 今日「开始学习」：先选固定计划，再开始一段计时 ---------- */
function openPlanPicker() {
  if (state.timer) {
    openExistingTimerDialog();
    return;
  }
  if (!state.fixedPlans.length) {
    openDialog('开始学习', `<div class="picker-empty">
        <span class="picker-empty-mark" aria-hidden="true">≡</span>
        <strong>先添加一项固定计划</strong>
        <p>计时从固定计划开始。比如先建「高数」，每次开始都可以选正计时或倒计时。</p>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-soft" id="pickerCancel">先不开始</button>
        <button type="button" class="btn btn-primary" id="pickerAddPlan">去添加计划</button>
      </div>`);
    $('pickerCancel').addEventListener('click', closeDialog);
    $('pickerAddPlan').addEventListener('click', () => {
      closeDialog();
      switchView('plan');
      openPlanDialog();
    });
    return;
  }
  const learned = new Map();
  for (const s of state.sessions) {
    if (s.planId) learned.set(s.planId, (learned.get(s.planId) || 0) + s.durationSec);
  }
  openDialog('选择要开始的计划', `<p class="picker-intro">今天想学哪一项？选好后，再决定用正计时还是倒计时。</p>
    <div class="picker-list">${state.fixedPlans.map(p => {
      const sub = subjectById(p.subjectId);
      const st = subjectStyle(sub);
      const sec = learned.get(p.id) || 0;
      return `<button type="button" class="picker-plan" data-picker-plan="${esc(p.id)}" style="--picker-c:${st.color};--picker-ink:${st.ink};--picker-soft:${st.soft};--picker-line:${st.line};">
        <span class="picker-plan-mark" aria-hidden="true"></span>
        <span class="picker-plan-main">
          <strong>${esc(p.title)}</strong>
          <small>${esc(sub.name)} · 已学 ${esc(formatCompact(sec))}</small>
        </span>
        <span class="picker-plan-go" aria-hidden="true">›</span>
      </button>`;
    }).join('')}</div>
    <div class="dialog-actions"><button type="button" class="btn btn-soft" id="pickerCancel">取消</button></div>`);
  $('pickerCancel').addEventListener('click', closeDialog);
  $('dialogBody').querySelectorAll('[data-picker-plan]').forEach(btn => btn.addEventListener('click', () => {
    const plan = state.fixedPlans.find(p => p.id === btn.dataset.pickerPlan);
    if (!plan) return;
    closeDialog();
    openStartDialog({ planId: plan.id });
  }));
}

/* ---------- 固定计划 ---------- */
function orderedPlanSubjects() {
  const byId = new Map(state.subjects.map(s => [s.id, s]));
  const seen = new Set();
  const ordered = [];
  for (const id of state.ui.planGroupOrder || []) {
    const sub = byId.get(id);
    if (sub && !seen.has(id)) { seen.add(id); ordered.push(sub); }
  }
  for (const sub of state.subjects) {
    if (!seen.has(sub.id)) ordered.push(sub);
  }
  return ordered;
}

function commitPlanGroupOrder(ids) {
  if (!Array.isArray(ids)) return false;
  const validIds = new Set(state.subjects.map(s => s.id));
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length || unique.some(id => !validIds.has(id))) return false;
  const shown = new Set(unique);
  const display = orderedPlanSubjects().map(s => s.id).filter(id => !shown.has(id));
  state.ui.planGroupOrder = [...unique, ...display];
  return true;
}

function commitPlanItemsOrder(subjectId, ids) {
  if (!Array.isArray(ids)) return false;
  const current = state.fixedPlans.filter(p => p.subjectId === subjectId);
  if (ids.length !== current.length || new Set(ids).size !== ids.length) return false;
  const byId = new Map(current.map(p => [p.id, p]));
  const ordered = ids.map(id => byId.get(id));
  if (ordered.some(p => !p)) return false;
  const next = state.fixedPlans.slice();
  let k = 0;
  for (let i = 0; i < next.length; i++) {
    if (next[i].subjectId === subjectId) next[i] = ordered[k++];
  }
  state.fixedPlans = next;
  return true;
}

function renderPlan() {
  const list = $('planList');
  if (!state.fixedPlans.length) {
    list.innerHTML = `<div class="plan-empty">
      <strong>还没有固定计划</strong>
      把长期要做的事按科目收进来，比如「高数」「英语阅读」。<br>每次点「开始」，都可以选正计时或倒计时。
      <button type="button" class="btn btn-primary" data-action="add-plan-empty">添加第一个固定计划</button>
    </div>`;
    return;
  }
  const planSecs = new Map();
  for (const s of state.sessions) {
    if (s.planId) planSecs.set(s.planId, (planSecs.get(s.planId) || 0) + s.durationSec);
  }
  const visibleGroups = orderedPlanSubjects().filter(sub => state.fixedPlans.some(p => p.subjectId === sub.id));
  const canSortGroups = visibleGroups.length > 1;
  const gripIcon = `<svg viewBox="0 0 12 20" aria-hidden="true" focusable="false"><circle cx="3.2" cy="4" r="1.25"/><circle cx="8.8" cy="4" r="1.25"/><circle cx="3.2" cy="10" r="1.25"/><circle cx="8.8" cy="10" r="1.25"/><circle cx="3.2" cy="16" r="1.25"/><circle cx="8.8" cy="16" r="1.25"/></svg>`;
  let html = '';
  for (const sub of visibleGroups) {
    const plans = state.fixedPlans.filter(p => p.subjectId === sub.id);
    const canSortPlans = plans.length > 1;
    const actualSec = sum(plans.map(p => planSecs.get(p.id) || 0));
    const meta = [
      `${plans.length} 项`,
      actualSec > 0 ? `已学 ${formatCompact(actualSec)}` : ''
    ].filter(Boolean).join(' · ');
    const collapsed = !!state.ui.collapsed[sub.id];
    html += `<section class="plan-group ${collapsed ? 'is-collapsed' : ''}" data-group="${esc(sub.id)}" style="${planVarsStyle(sub)}">
      <div class="fg-head">
        <button type="button" class="plan-sort-handle" data-drag-kind="group" data-drag-id="${esc(sub.id)}" aria-label="${canSortGroups ? `按住上下拖动，调整分组「${esc(sub.name)}」的顺序` : '只有一项分组时无需排序'}" title="${canSortGroups ? '按住上下拖动，调整分组顺序' : '至少两项分组时可调整顺序'}" ${canSortGroups ? '' : 'disabled'}>${gripIcon}</button>
        <div class="fg-title"><h3>${esc(sub.name)}</h3><span class="fg-meta">${esc(meta)}</span></div>
        <button type="button" class="fg-chev" data-action="toggle-group" data-group="${esc(sub.id)}" aria-label="${collapsed ? '展开' : '收起'}${esc(sub.name)}" aria-expanded="${!collapsed}">⌄</button>
        <button type="button" class="fg-add" data-action="add-plan-subject" data-subject="${esc(sub.id)}" aria-label="给${esc(sub.name)}添加固定计划">+</button>
      </div>
      <div class="plan-items">
        ${plans.map(p => {
          const sec = planSecs.get(p.id) || 0;
          const active = state.timer && state.timer.planId === p.id && state.timer.phase === 'focus';
          const metaLine = active ? `计时中 · 已学 ${formatCompact(sec)}` : `已学 ${formatCompact(sec)} · 开始后可选正计时或倒计时`;
          return `<div class="plan-item" data-plan="${esc(p.id)}">
            <button type="button" class="plan-sort-handle" data-drag-kind="plan" data-drag-id="${esc(p.id)}" data-group="${esc(sub.id)}" aria-label="${canSortPlans ? `按住上下拖动，调整「${esc(p.title)}」的顺序` : '同组只有一项计划时无需排序'}" title="${canSortPlans ? '按住上下拖动，调整计划顺序' : '同组至少两项计划时可调整顺序'}" ${canSortPlans ? '' : 'disabled'}>${gripIcon}</button>
            <button type="button" class="pi-main" data-action="edit-plan" data-plan="${esc(p.id)}" aria-label="编辑固定计划：${esc(p.title)}">
              <span class="pi-title">${esc(p.title)}</span>
              <span class="pi-meta">${esc(metaLine)}</span>
            </button>
            <button type="button" class="pi-start" data-action="start-plan" data-plan="${esc(p.id)}" aria-label="${active ? '查看计时' : '开始'}：${esc(p.title)}">${active ? '查看' : '开始'}</button>
          </div>`;
        }).join('')}
      </div>
    </section>`;
  }
  list.innerHTML = html;
}

function makePlanSortGhost(dragEl, kind, rect) {
  let ghost;
  if (kind === 'group') {
    ghost = document.createElement('div');
    ghost.className = dragEl.className + ' plan-sort-ghost plan-group-ghost';
    ghost.style.cssText = dragEl.style.cssText;
    const head = dragEl.querySelector(':scope > .fg-head');
    if (head) ghost.appendChild(head.cloneNode(true));
    ghost.querySelectorAll('.fg-chev, .fg-add').forEach(el => el.remove());
  } else {
    ghost = dragEl.cloneNode(true);
    ghost.classList.add('plan-sort-ghost');
    const group = dragEl.closest('.plan-group');
    if (group) ghost.style.cssText = group.style.cssText;
  }
  ghost.classList.remove('is-dragging');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.querySelectorAll('button').forEach(el => { el.tabIndex = -1; el.disabled = true; });
  ghost.style.position = 'fixed';
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  ghost.style.width = `${rect.width}px`;
  if (kind === 'plan') ghost.style.height = `${rect.height}px`;
  ghost.style.zIndex = '90';
  document.body.appendChild(ghost);
  return ghost;
}

function updatePlanSortPosition(y) {
  const drag = planSort;
  if (!drag) return;
  const parent = drag.dragEl.parentElement;
  const siblings = [...parent.children].filter(el => el !== drag.dragEl && el.matches(drag.selector));
  let before = null;
  for (const sib of siblings) {
    const rect = sib.getBoundingClientRect();
    if (y < rect.top + rect.height / 2) { before = sib; break; }
  }
  if (before) {
    if (drag.dragEl.nextElementSibling !== before) parent.insertBefore(drag.dragEl, before);
  } else if (parent.lastElementChild !== drag.dragEl) {
    parent.appendChild(drag.dragEl);
  }
}

function planSortAutoScroll() {
  const drag = planSort;
  if (!drag) return;
  const topGuard = 86;
  const bottomGuard = 112;
  let dy = 0;
  if (drag.lastY < topGuard) {
    dy = -Math.min(16, Math.max(4, Math.ceil((topGuard - drag.lastY) / 3)));
  } else if (drag.lastY > window.innerHeight - bottomGuard) {
    dy = Math.min(16, Math.max(4, Math.ceil((drag.lastY - (window.innerHeight - bottomGuard)) / 3)));
  }
  if (dy) {
    const beforeScroll = window.scrollY;
    window.scrollBy(0, dy);
    if (window.scrollY !== beforeScroll) updatePlanSortPosition(drag.lastY);
  }
  drag.raf = requestAnimationFrame(planSortAutoScroll);
}

function beginPlanSort() {
  const drag = planSort;
  if (!drag || drag.moved) return;
  drag.moved = true;
  drag.dragEl.classList.add('is-dragging');
  drag.dragEl.parentElement.classList.add('is-sorting');
  document.body.classList.add('plan-sorting');
  drag.ghost = makePlanSortGhost(drag.dragEl, drag.kind, drag.rect);
  drag.raf = requestAnimationFrame(planSortAutoScroll);
}

function startPlanSort(e) {
  if (planSort || e.isPrimary === false || e.button !== 0) return;
  const handle = e.target.closest('.plan-sort-handle');
  if (!handle || handle.disabled) return;
  const kind = handle.dataset.dragKind;
  if (kind !== 'group' && kind !== 'plan') return;
  const dragEl = handle.closest(kind === 'group' ? '.plan-group' : '.plan-item');
  if (!dragEl) return;
  const selector = kind === 'group' ? '.plan-group' : '.plan-item';
  const peers = [...dragEl.parentElement.children].filter(el => el !== dragEl && el.matches(selector));
  if (!peers.length) return;
  const subjectId = kind === 'plan' ? (dragEl.closest('.plan-group') || {}).dataset?.group : null;
  if (kind === 'plan' && !subjectId) return;
  const rect = dragEl.getBoundingClientRect();
  e.preventDefault();
  /* 捕获放在稳定的列表容器上：拖动时即使卡片被重新插入，指针事件也不会中断。 */
  const captureEl = $('planList');
  try { captureEl.setPointerCapture(e.pointerId); } catch (error) { /* 仍可由 window 上的 pointermove 接管 */ }
  planSort = {
    pointerId: e.pointerId,
    captureEl,
    kind,
    dragEl,
    selector,
    subjectId,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    rect,
    offsetY: e.clientY - rect.top,
    moved: false,
    ghost: null,
    raf: 0,
    originalOrder: [...dragEl.parentElement.children]
      .filter(el => el.matches(selector))
      .map(el => kind === 'group' ? el.dataset.group : el.dataset.plan)
  };
}

function movePlanSort(e) {
  const drag = planSort;
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5) return;
  if (e.cancelable) e.preventDefault();
  if (!drag.moved) beginPlanSort();
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;
  if (drag.ghost) drag.ghost.style.top = `${e.clientY - drag.offsetY}px`;
  updatePlanSortPosition(e.clientY);
}

function finishPlanSort(e, cancelled = false) {
  const drag = planSort;
  if (!drag) return;
  if (e && typeof e.pointerId === 'number' && e.pointerId !== drag.pointerId) return;
  planSort = null;
  if (drag.raf) cancelAnimationFrame(drag.raf);
  if (drag.ghost) drag.ghost.remove();
  drag.dragEl.classList.remove('is-dragging');
  drag.dragEl.parentElement.classList.remove('is-sorting');
  document.body.classList.remove('plan-sorting');
  try {
    if (drag.captureEl.hasPointerCapture(drag.pointerId)) drag.captureEl.releasePointerCapture(drag.pointerId);
  } catch (error) { /* 指针已结束 */ }
  if (!drag.moved) return;
  if (cancelled) { renderPlan(); return; }
  const order = [...drag.dragEl.parentElement.children]
    .filter(el => el.matches(drag.selector))
    .map(el => drag.kind === 'group' ? el.dataset.group : el.dataset.plan);
  if (order.join('\u0001') === drag.originalOrder.join('\u0001')) { renderPlan(); return; }
  const changed = drag.kind === 'group'
    ? commitPlanGroupOrder(order)
    : commitPlanItemsOrder(drag.subjectId, order);
  if (changed) { saveState(); showToast(drag.kind === 'group' ? '分组顺序已保存' : '计划顺序已保存'); }
  renderPlan();
}

function focusPlanSortHandle(kind, id) {
  const handle = [...$('planList').querySelectorAll('.plan-sort-handle')]
    .find(el => el.dataset.dragKind === kind && el.dataset.dragId === id);
  if (handle) handle.focus();
}

function onPlanSortKeydown(e) {
  if (planSort || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  const handle = e.target.closest('.plan-sort-handle');
  if (!handle || handle.disabled) return;
  e.preventDefault();
  const kind = handle.dataset.dragKind;
  const id = handle.dataset.dragId;
  const step = e.key === 'ArrowUp' ? -1 : 1;
  if (kind === 'group') {
    const visible = orderedPlanSubjects().filter(sub => state.fixedPlans.some(p => p.subjectId === sub.id)).map(s => s.id);
    const i = visible.indexOf(id);
    const j = i + step;
    if (i < 0 || j < 0 || j >= visible.length) return;
    [visible[i], visible[j]] = [visible[j], visible[i]];
    const sub = subjectById(id);
    if (!sub || !commitPlanGroupOrder(visible)) return;
    saveState();
    renderPlan();
    focusPlanSortHandle(kind, id);
    showToast(`已${step < 0 ? '上移' : '下移'}分组「${sub.name}」`);
  } else if (kind === 'plan') {
    const subjectId = handle.dataset.group;
    const ids = state.fixedPlans.filter(p => p.subjectId === subjectId).map(p => p.id);
    const i = ids.indexOf(id);
    const j = i + step;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const plan = state.fixedPlans.find(p => p.id === id);
    if (!plan || !commitPlanItemsOrder(subjectId, ids)) return;
    saveState();
    renderPlan();
    focusPlanSortHandle(kind, id);
    showToast(`已${step < 0 ? '上移' : '下移'}「${plan.title}」`);
  }
}

function openPlanDialog({ planId = null, subjectId = null } = {}) {
  const existing = planId ? state.fixedPlans.find(p => p.id === planId) : null;
  const isEdit = !!existing;
  let subjId = existing ? existing.subjectId : (subjectId && state.subjects.some(s => s.id === subjectId) ? subjectId : state.subjects[0].id);

  openDialog(isEdit ? '编辑固定计划' : '添加固定计划', `<form id="planForm" class="form-stack" novalidate>
    <div class="form-field">
      <label class="form-label" for="planTitleInput">计划内容</label>
      <input class="text-input" id="planTitleInput" type="text" maxlength="40" placeholder="例如：高数" autocomplete="off" value="${esc(existing ? existing.title : '')}">
    </div>
    <div class="form-field">
      <span class="form-label">科目</span>
      <div class="option-row" id="planSubjectRow"></div>
    </div>
    <p class="form-hint">固定计划只收好「学什么」。每次从计划里点「开始」，再选正计时或倒计时，倒计时时长可以当场自定义。</p>
    <p class="form-error" id="planError"></p>
    <div class="dialog-actions">
      ${isEdit ? '<button type="button" class="btn btn-danger" id="planDelete">删除</button>' : '<button type="button" class="btn btn-soft" id="planCancel">取消</button>'}
      <button type="submit" class="btn btn-primary">${isEdit ? '保存修改' : '添加固定计划'}</button>
    </div>
  </form>`);

  $('planSubjectRow').innerHTML = state.subjects.map(s => {
    const st = subjectStyle(s);
    return `<button type="button" class="choice-chip" data-subject="${esc(s.id)}" aria-pressed="${s.id === subjId}" style="--chip-color:${s.color};--chip-soft:${st.soft};">${esc(s.name)}</button>`;
  }).join('');
  $('planSubjectRow').querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
    subjId = btn.dataset.subject;
    $('planSubjectRow').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.subject === subjId)));
  }));

  $('planTitleInput').addEventListener('input', () => clearFormError('planError'));

  if (isEdit) {
    $('planDelete').addEventListener('click', () => requestDeletePlan(existing.id));
  } else {
    $('planCancel').addEventListener('click', closeDialog);
  }

  $('planForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('planTitleInput').value.trim().replace(/\s+/g, ' ');
    if (!title) {
      showFormError('planError', '给这个固定计划起个名字吧。');
      $('planTitleInput').focus();
      return;
    }
    if (!state.subjects.some(s => s.id === subjId)) {
      showFormError('planError', '请选择一个科目。');
      return;
    }
    if (isEdit) {
      Object.assign(existing, { title, subjectId: subjId });
    } else {
      if (!state.ui.collapsed) state.ui.collapsed = {};
      state.fixedPlans.push({ id: uid('plan'), title, subjectId: subjId, countdownMinutes: positiveMinutes(existing?.countdownMinutes) || 0, createdAt: Date.now() });
    }
    saveState();
    closeDialog();
    renderAll();
    showToast(isEdit ? '固定计划已更新' : '已添加固定计划');
  });
  setTimeout(() => { if ($('planTitleInput')) $('planTitleInput').focus(); }, 40);
}

function requestDeletePlan(planId) {
  const plan = state.fixedPlans.find(p => p.id === planId);
  if (!plan) return;
  if (state.timer && state.timer.planId === planId) {
    openInfoDialog('先结束正在进行的计时', `现在有一段计时或休息归属「${esc(plan.title)}」。结束它之后，再来删除这个固定计划吧。`);
    return;
  }
  openConfirm({
    title: '删除固定计划',
    message: `要删除「<b>${esc(plan.title)}</b>」吗？<br><br>已经完成的学习记录仍会留在统计和日历里；今日清单不受影响。`,
    confirmLabel: '确认删除',
    danger: true,
    onConfirm: () => {
      state.fixedPlans = state.fixedPlans.filter(p => p.id !== planId);
      saveState();
      renderAll();
      showToast('固定计划已删除');
    }
  });
}

/* ---------- 设置 ---------- */
function renderSettings() {
  $('examSettingValue').textContent = formatDots(state.settings.examDate);
  $('focusSettingValue').textContent = `${state.settings.focusMinutes} 分钟`;
  $('breakSettingValue').textContent = `${state.settings.breakMinutes} 分钟`;
  $('subjectChips').innerHTML = state.subjects.map(s => {
    const st = subjectStyle(s);
    return `<button type="button" class="subject-pill" data-subject="${esc(s.id)}" style="background:${st.soft};color:${st.ink};--pill-color:${st.color};">${esc(s.name)}</button>`;
  }).join('') + `<button type="button" class="subject-pill add" data-action="add-subject">＋ 添加科目</button>`;
  if (NATIVE) renderNativeReminder();
}

/* ---------- 安卓系统提醒 ---------- */
function nativeReminderReady(s) {
  return !!(s && s.notifications && s.channelEnabled && s.exactAlarm && s.fullScreen && s.batteryUnrestricted);
}

let pendingStrictStart = null;

function nativeStrictReady(s) {
  return !!(s && s.overlay && s.accessibility);
}

function paintStrictGate() {
  const gate = $('strictGateDialog');
  if (!gate) return;
  const s = refreshNativeStatus() || {};
  for (const [buttonId, stateId, key] of [['strictOverlayBtn', 'strictOverlayState', 'overlay'], ['strictAccessibilityBtn', 'strictAccessibilityState', 'accessibility']]) {
    const btn = $(buttonId);
    const stateText = $(stateId);
    if (!btn) continue;
    btn.classList.toggle('is-ready', !!s[key]);
    btn.setAttribute('aria-pressed', String(!!s[key]));
    if (stateText) stateText.textContent = s[key] ? '已开启' : '去开启';
  }
  const ready = nativeStrictReady(s);
  const start = $('strictGateStart');
  if (start) {
    start.textContent = ready ? '已就绪 · 开始专注' : '重新检查';
    start.classList.toggle('btn-primary', ready);
    start.classList.toggle('btn-soft', !ready);
  }
  if (ready) clearFormError('strictGateError');
}

function openStrictPermissionDialog(onReady) {
  pendingStrictStart = onReady;
  openDialog('先开启严格专注', `<div class="strict-gate" id="strictGateDialog">
      <div class="strict-gate-lead"><span class="strict-gate-mark" aria-hidden="true">↩</span><div><strong>切走，就会被带回来。</strong><p>严格专注运行时，按 Home、切到别的应用或回桌面，都会先显示全屏屏障，并立刻把你带回计时页。</p></div></div>
      <div class="strict-check-list">
        <button type="button" class="strict-check" id="strictOverlayBtn" aria-pressed="false"><span class="strict-check-icon" aria-hidden="true">窗</span><span class="strict-check-copy"><strong>悬浮窗权限</strong><small>在其他应用之上显示全屏屏障</small></span><span class="strict-check-state" id="strictOverlayState">待开启</span></button>
        <button type="button" class="strict-check" id="strictAccessibilityBtn" aria-pressed="false"><span class="strict-check-icon" aria-hidden="true">↩</span><span class="strict-check-copy"><strong>严格专注辅助功能</strong><small>识别到切到别的窗口，立即叫回温沐宁</small></span><span class="strict-check-state" id="strictAccessibilityState">待开启</span></button>
      </div>
      <p class="form-error" id="strictGateError"></p>
      <p class="strict-privacy">只观察「前台窗口换了」这一件事：不读取屏幕文字、不代替点击、不收集数据，也不申请联网权限。锁屏、来电和闹钟不会被拦截。</p>
      <p class="form-hint">小米手机若打开无障碍开关没有反应：到「应用信息」右上角允许受限设置；若切走后只看见屏障、不能自动返回，再开启自启动和后台弹出界面。普通应用无法阻止关机、卸载或强行停止。</p>
      <div class="dialog-actions strict-gate-actions">
        <button type="button" class="btn btn-ghost" id="strictGateCancel">暂不开始</button>
        <button type="button" class="btn btn-soft" id="strictGateStart">重新检查</button>
      </div>
    </div>`);
  paintStrictGate();
  $('strictOverlayBtn').addEventListener('click', () => { NATIVE.openStrictOverlaySettings(); });
  $('strictAccessibilityBtn').addEventListener('click', () => { NATIVE.openStrictAccessibilitySettings(); });
  $('strictGateCancel').addEventListener('click', closeDialog);
  $('strictGateStart').addEventListener('click', () => {
    const status = refreshNativeStatus() || {};
    paintStrictGate();
    if (!nativeStrictReady(status)) {
      const missing = [!status.overlay ? '悬浮窗权限' : '', !status.accessibility ? '严格专注辅助功能' : ''].filter(Boolean).join('、');
      showFormError('strictGateError', `还差${missing}，请先在上面的选项里开启，再回来点「重新检查」。`);
      return;
    }
    const action = pendingStrictStart;
    pendingStrictStart = null;
    if (typeof action === 'function') action();
  });
}

function refreshNativeStatus() {
  if (!NATIVE) return null;
  try {
    nativeStatusCache = NATIVE.status();
  } catch (error) {
    nativeStatusCache = null;
  }
  return nativeStatusCache;
}

function renderNativeReminder() {
  const slot = $('androidReminderSlot');
  if (!slot) return;
  if (!NATIVE) {
    slot.hidden = true;
    slot.innerHTML = '';
    return;
  }
  slot.hidden = false;
  const s = nativeStatusCache || refreshNativeStatus();
  if (!s) {
    slot.innerHTML = `<div class="native-reminder-head"><div><b>锁屏后台提醒</b><small>暂时读不到系统权限状态，请重试。</small></div></div>
      <div class="native-reminder-actions"><button type="button" class="btn btn-soft btn-small" data-native-action="refresh">重新检查</button></div>`;
    return;
  }
  const checks = [
    { ok: !!(s.notifications && s.channelEnabled), label: '通知与提醒渠道', missing: s.notifications ? '提醒渠道未开启' : '通知未开启', action: 'notifications', button: s.notificationPermission ? '打开通知设置' : '允许通知' },
    { ok: !!s.exactAlarm, label: '精确闹钟', missing: '到点提醒可能延迟', action: 'exact', button: '开启精确闹钟' },
    { ok: !!s.fullScreen, label: '全屏通知（亮屏提醒）', missing: '到点可能不会亮屏', action: 'fullscreen', button: '允许全屏通知' },
    { ok: !!s.batteryUnrestricted, label: '省电策略：无限制', missing: '锁屏后可能被延迟', action: 'battery', button: '设为无限制' }
  ];
  const ready = checks.every(c => c.ok);
  const missingButtons = checks.filter(c => !c.ok).map(c => `<button type="button" class="btn btn-soft btn-small" data-native-action="${c.action}">${c.button}</button>`).join('');
  const silentNote = s.ringerMode === 0 || s.ringerMode === 2
    ? '<p class="native-reminder-note">手机当前处于静音或振动模式，到点声音可能被系统静音；建议同时调高闹钟音量。应用仍会尝试发通知、振动并亮屏。</p>'
    : s.ringerMode === 1
      ? '<p class="native-reminder-note">如果开启了勿扰，铃声音量或振动可能被系统静音；可以把专注 App 加入允许打扰，或临时关闭勿扰。</p>'
      : '';
  const guardNote = s.foregroundService
    ? '<p class="native-reminder-note native-guard-note">后台守护运行中：倒计时期间保持进程和 CPU 唤醒，系统闹钟与前台服务双重兜底。</p>'
    : '';
  const errorNote = s.lastError
    ? `<p class="native-reminder-note">最近一次后台提醒异常：${esc(s.lastError)}</p>`
    : '';
  const xiaomiNote = s.xiaomi
    ? '<p class="native-reminder-note">小米 / 红米手机，建议再到系统设置里允许「自启动」，并把省电策略设为「无限制」。系统清理后台后能否保活，以手机实际表现为准。</p>'
    : '<p class="native-reminder-note">部分手机还会限制后台自启动。重启手机后，已设置的倒计时会尝试恢复。</p>';
  slot.innerHTML = `<div class="native-reminder-head">
      <div><b>锁屏后台提醒</b><small>${ready ? '倒计时到点，系统会发通知、响铃震动并尝试亮屏。' : '还有系统权限没开，到点可能无法按时提醒或亮屏。'}</small></div>
      <span class="native-badge ${ready ? 'ready' : 'warn'}">${ready ? '已就绪' : '需设置'}</span>
    </div>
    <ul class="native-check-list">${checks.map(c => `<li class="${c.ok ? 'is-ok' : 'is-missing'}"><span class="native-check-mark" aria-hidden="true">${c.ok ? '✓' : '!'}</span><span class="native-check-label">${c.label}</span><small>${c.ok ? '已开启' : c.missing}</small></li>`).join('')}</ul>
    <div class="native-reminder-actions">${missingButtons}
      <button type="button" class="btn btn-ghost btn-small" data-native-action="autostart">自启动设置</button>
      <button type="button" class="btn btn-ghost btn-small" data-native-action="details">应用信息</button>
      <button type="button" class="btn btn-ghost btn-small" data-native-action="refresh">重新检查</button>
    </div>
    ${guardNote}
    ${silentNote}
    ${xiaomiNote}
    ${errorNote}
    <div class="native-strict-slot">
      <div class="native-reminder-head"><div><b>严格专注拦截</b><small>${nativeStrictReady(s) ? '悬浮窗与辅助功能已就绪：切走会显示屏障并自动带回计时页。' : '切到其他应用会被拦下并带回；开始前需要开启悬浮窗和辅助功能。'}</small></div><span class="native-badge ${nativeStrictReady(s) ? 'ready' : 'warn'}">${nativeStrictReady(s) ? '已开启' : '需开启'}</span></div>
      <div class="native-reminder-actions">
        <button type="button" class="btn btn-soft btn-small" data-native-action="strict-overlay">${s.overlay ? '悬浮窗权限 · 已开启' : '开启悬浮窗权限'}</button>
        <button type="button" class="btn btn-soft btn-small" data-native-action="strict-accessibility">${s.accessibility ? '严格专注辅助功能 · 已开启' : '开启严格专注辅助功能'}</button>
      </div>
    </div>
    <p class="native-reminder-note">专注运行时切到后台（例如按 Home 或切换应用），严格专注守护会显示全屏屏障并反复把计时页带回。专注暂停期间允许暂时离开，但原生守护仍在：暂停额度用完后会直接切回拦截并强制返回计时页，自动继续。休息（包括暂停休息）、保存、放弃或完成时解除；锁屏、来电和闹钟不拦截。小米手机如果没有自动返回，请开启自启动和后台弹出界面。</p>
    <p class="native-reminder-note">倒计时运行期间，状态栏会显示一条「专注倒计时」常驻通知，用来保持后台守护；结束或到点后自动消失。到点会发通知、响铃震动并尝试亮屏。手机是否静音、勿扰或厂商的后台限制仍会影响实际效果。</p>`;
}

function paintTimerHint(t = state.timer) {
  const hint = $('timerHint');
  if (!hint) return;
  let text;
  if (NATIVE) {
    if (!t) text = '倒计时在后台也会提醒；回应用后按实际时长结算。';
    else if (nativeScheduleWarning) text = nativeScheduleWarning;
    else if (!t.running) text = t.phase === 'break' ? '休息已暂停 · 点「继续」接着计时' : '已暂停 · 额度用完强制返回';
    else if (t.phase !== 'break' && t.kind === 'stopwatch') text = '正计时不会到点提醒 · 结束时记得保存';
    else if (nativeReminderReady(nativeStatusCache)) text = t.phase === 'break' ? '休息结束由系统提醒并尝试亮屏 · 可安心息屏' : '到点由系统提醒并尝试亮屏 · 可安心息屏';
    else text = '后台提醒权限未完整开启 · 请到「设置」检查安卓提醒';
  } else if (!t) {
    text = '屏幕会保持常亮 · 到点有提示音';
  } else if (wakeLockWarning) {
    text = wakeLockWarning;
  } else if (!t.running) {
    text = '已暂停 · 继续后会重新尝试保持屏幕常亮';
  } else if (t.phase !== 'break' && t.kind === 'stopwatch') {
    text = '正计时不会到点提醒 · 结束时记得保存';
  } else {
    text = '屏幕会保持常亮 · 到点有提示音';
  }
  if (hint.textContent !== text) hint.textContent = text;
}

function nativeScheduleTimer({ quiet = false } = {}) {
  if (!NATIVE) return;
  const t = state.timer;
  const now = Date.now();
  // 暂停时保留原生守护，并把唯一闹钟改为「暂停时间到」：[ReminderDelivery] 到点
  // 会切回全屏拦截并带回计时页。若用户留在应用内，JS 主循环会准点自动恢复并覆盖这条闹钟。
  if (t && !t.running && t.pausedAt) {
    const pauseRemainMs = pauseBudgetRemaining(t, now);
    if (pauseRemainMs <= 0) {
      NATIVE.cancelCountdown();
      nativeScheduleWarning = '';
      return;
    }
    const sub = subjectById(t.subjectId);
    // 休息不进入严格专注；只有专注暂停到点才交给原生拦截器强制返回。
    const pauseTitle = t.phase === 'break' ? '休息暂停时间到' : '暂停时间到';
    const result = NATIVE.scheduleCountdown(
      now + pauseRemainMs, pauseTitle,
      `${sub.name} · ${t.title || '自由学习'} · 本次暂停额度已用完，回来继续${t.phase === 'break' ? '休息' : '专注'}吧`
    );
    if (!result || !result.ok) {
      nativeScheduleWarning = '暂停到点提醒未能设置 · 留在应用内会准时继续';
      if (!quiet) showToast(nativeScheduleWarning, 4200);
      return;
    }
    nativeScheduleWarning = '';
    if (result.mode === 'inexact' && !quiet) {
      showToast('系统只允许近似提醒，暂停到点后可能稍晚恢复；请到「设置」开启精确闹钟。', 4200);
    }
    setTimeout(() => { if (NATIVE && window.refreshNativeReminderUI) window.refreshNativeReminderUI(); }, 220);
    return;
  }
  const needsReminder = t && t.running && (t.phase === 'break' || t.kind === 'target') && t.targetSec > 0;
  if (!needsReminder) {
    NATIVE.cancelCountdown();
    nativeScheduleWarning = '';
    return;
  }
  const remainMs = Math.max(0, t.targetSec * 1000 - timerElapsedMs(t, now));
  if (remainMs <= 0) {
    NATIVE.cancelCountdown();
    nativeScheduleWarning = '';
    return;
  }
  const sub = subjectById(t.subjectId);
  const title = t.phase === 'break' ? '休息结束' : '专注时间到';
  const body = t.phase === 'break'
    ? `${sub.name} · ${t.title || '自由学习'} · 休息结束，回来继续吧`
    : `${sub.name} · ${t.title || '自由学习'} · 已完成 ${formatCompact(Math.max(1, Math.round(t.targetSec)))}`;
  const result = NATIVE.scheduleCountdown(now + remainMs, title, body);
  if (!result || !result.ok) {
    nativeScheduleWarning = '系统提醒未能设置 · 回到应用时会按实际时间结算';
    if (!quiet) showToast(nativeScheduleWarning, 4200);
    return;
  }
  nativeScheduleWarning = '';
  if (result.mode === 'inexact' && !quiet) {
    showToast('系统只允许近似提醒，锁屏后可能延迟；请到「设置」开启精确闹钟。', 4200);
  }
  setTimeout(() => { if (NATIVE && window.refreshNativeReminderUI) window.refreshNativeReminderUI(); }, 220);
}

window.refreshNativeReminderUI = function () {
  if (!NATIVE) return;
  tick();
  refreshNativeStatus();
  renderNativeReminder();
  paintTimerHint();
  paintStrictGate();
};

window.__nativeHandleBack = function () {
  if ($('dialog').open) {
    closeDialog();
    return 'handled';
  }
  if (!$('timerView').hidden) {
    if (isFocusLocked()) {
      openFocusLeaveGuard();
      return 'handled';
    }
    closeTimerView();
    return 'handled';
  }
  if (isFocusLocked()) {
    openTimerView();
    return 'handled';
  }
  if (ui.view !== 'today') {
    switchView('today');
    return 'handled';
  }
  return 'exit';
};

function openExamDialog() {
  openDialog('考试日期', `<form id="examForm" class="form-stack" novalidate>
    <div class="form-field">
      <label class="form-label" for="examDateInput">目标考试日期</label>
      <input class="text-input" id="examDateInput" type="date" value="${esc(state.settings.examDate)}" required>
    </div>
    <p class="form-hint">先按 2027 年 12 月 18 日（周六）估算。官方公布日期后，随时回来改。</p>
    <p class="form-error" id="examError"></p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" id="examCancel">取消</button>
      <button type="submit" class="btn btn-primary">保存</button>
    </div>
  </form>`);
  $('examCancel').addEventListener('click', closeDialog);
  $('examForm').addEventListener('submit', e => {
    e.preventDefault();
    const val = $('examDateInput').value;
    if (!isValidDateStr(val)) {
      showFormError('examError', '请选择一个有效的日期。');
      return;
    }
    state.settings.examDate = val;
    saveState();
    closeDialog();
    renderAll();
    showToast('考试日期已更新');
  });
}

function openMinutesDialog(settingKey) {
  const isFocus = settingKey === 'focusMinutes';
  const current = Number(state.settings[settingKey]) || (isFocus ? 25 : 5);
  const max = isFocus ? 1440 : 60;
  openDialog(isFocus ? '倒计时默认时长' : '休息时长', `<form id="minutesForm" class="form-stack" novalidate>
    <div class="form-field">
      <label class="form-label" for="minutesInput">${isFocus ? '新建倒计时的默认分钟数' : '每次休息的分钟数'}</label>
      <input class="text-input" id="minutesInput" type="number" inputmode="numeric" min="1" max="${max}" step="1" value="${current}">
    </div>
    <p class="form-hint">${isFocus ? '默认 25 分钟，最多 1440 分钟。开始计时时随时可以改这一次的时长；正在走的计时不会改变。' : '默认 5 分钟，最多 60 分钟。倒计时结束或手动保存一段专注后，可以休息这么久。'}</p>
    <p class="form-error" id="minutesError"></p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" id="minutesCancel">取消</button>
      <button type="submit" class="btn btn-primary">保存</button>
    </div>
  </form>`);
  $('minutesCancel').addEventListener('click', closeDialog);
  $('minutesForm').addEventListener('submit', e => {
    e.preventDefault();
    const raw = Number($('minutesInput').value);
    if (!Number.isInteger(raw) || raw < 1 || raw > max) {
      showFormError('minutesError', `请输入 1–${max} 之间的整数。`);
      $('minutesInput').focus();
      return;
    }
    state.settings[settingKey] = raw;
    saveState();
    closeDialog();
    renderAll();
    showToast(isFocus ? '倒计时默认时长已更新' : '休息时长已更新');
  });
}

function openSubjectDialog(subjectId = null) {
  const existing = subjectId ? state.subjects.find(s => s.id === subjectId) : null;
  const isEdit = !!existing;
  let color = existing ? normalizeHex(existing.color) : pickUnusedColor();

  const colorButtons = PALETTE.map(p => {
    const on = p.color === color;
    return `<button type="button" class="color-option ${on ? 'selected' : ''}" data-color="${p.color}" aria-label="${p.name}" aria-pressed="${on}" title="${p.name}" style="background:${p.color};"></button>`;
  }).join('') + (!PALETTE.some(p => p.color === color) ? `<button type="button" class="color-option selected" data-color="${color}" aria-label="当前颜色" aria-pressed="true" style="background:${color};"></button>` : '');

  openDialog(isEdit ? '编辑科目' : '添加科目', `<form id="subjectForm" class="form-stack" novalidate>
    <div class="form-field">
      <label class="form-label" for="subjectNameInput">科目名称</label>
      <input class="text-input" id="subjectNameInput" type="text" maxlength="16" placeholder="例如：专业课二" autocomplete="off" value="${esc(existing ? existing.name : '')}">
    </div>
    <div class="form-field">
      <span class="form-label">颜色</span>
      <div class="color-options" id="subjectColorRow">${colorButtons}</div>
    </div>
    <p class="form-error" id="subjectError"></p>
    <div class="dialog-actions">
      ${isEdit ? '<button type="button" class="btn btn-danger" id="subjectDelete">删除</button>' : '<button type="button" class="btn btn-soft" id="subjectCancel">取消</button>'}
      <button type="submit" class="btn btn-primary">${isEdit ? '保存修改' : '添加科目'}</button>
    </div>
  </form>`);

  const colorEls = $('subjectColorRow').querySelectorAll('.color-option');
  colorEls.forEach(btn => btn.addEventListener('click', () => {
    color = btn.dataset.color;
    colorEls.forEach(b => {
      const on = b === btn;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }));
  $('subjectNameInput').addEventListener('input', () => clearFormError('subjectError'));

  if (isEdit) {
    $('subjectDelete').addEventListener('click', () => requestDeleteSubject(existing.id));
  } else {
    $('subjectCancel').addEventListener('click', closeDialog);
  }

  $('subjectForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('subjectNameInput').value.trim().replace(/\s+/g, ' ');
    if (!name) {
      showFormError('subjectError', '给这个科目起个名字吧。');
      $('subjectNameInput').focus();
      return;
    }
    if (state.subjects.some(s => s.name === name && (!existing || s.id !== existing.id))) {
      showFormError('subjectError', '已经有同名科目了，换个名字吧。');
      return;
    }
    if (isEdit) {
      Object.assign(existing, { name, color });
    } else {
      state.subjects.push({ id: uid('subject'), name, color });
    }
    saveState();
    closeDialog();
    renderAll();
    showToast(isEdit ? '科目已更新' : '已添加科目');
  });
  setTimeout(() => { if ($('subjectNameInput')) $('subjectNameInput').focus(); }, 40);
}

function requestDeleteSubject(subjectId) {
  const sub = state.subjects.find(s => s.id === subjectId);
  if (!sub) return;
  if (state.subjects.length <= 1) {
    showFormError('subjectError', '至少要保留一个科目。');
    return;
  }
  const used = state.sessions.some(x => x.subjectId === subjectId)
    || state.fixedPlans.some(p => p.subjectId === subjectId)
    || Object.values(state.days).some(arr => arr.some(t => t.subjectId === subjectId))
    || (state.timer && state.timer.subjectId === subjectId);
  if (used) {
    showFormError('subjectError', '这个科目已经有计划或学习记录，第一版先保留它。可以改个名字或换个颜色。');
    return;
  }
  openConfirm({
    title: '删除科目',
    message: `要删除「<b>${esc(sub.name)}</b>」吗？`,
    confirmLabel: '确认删除',
    danger: true,
    onConfirm: () => {
      state.subjects = state.subjects.filter(x => x.id !== subjectId);
      delete state.ui.collapsed[subjectId];
      state.ui.planGroupOrder = state.ui.planGroupOrder.filter(id => id !== subjectId);
      saveState();
      renderAll();
      showToast('科目已删除');
    }
  });
}

/* ---------- 数据备份 ---------- */
function exportBackup() {
  const data = JSON.parse(JSON.stringify(state));
  data.timer = null;
  const payload = {
    app: 'kaoyan-workbench',
    version: 1,
    exportedAt: new Date().toISOString(),
    mediaIncluded: false,
    data
  };
  const fileName = `温沐宁备份-${todayStr()}.json`;
  const text = JSON.stringify(payload, null, 2);
  if (NATIVE) {
    if (NATIVE.saveBackup(fileName, text)) showToast('请选择文字备份的保存位置（不含图片 / 视频）…', 2400);
    else showToast('无法打开保存位置，请再试一次。', 2800);
    return;
  }
  try {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('文字备份已导出（不含图片 / 视频和进行中的计时）', 3200);
  } catch (error) {
    console.warn(error);
    showToast('导出失败，请再试一次。');
  }
}

function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error('这不是一个有效的备份文件。');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('这不是温沐宁的备份文件。');
  let data;
  if (parsed.app === 'kaoyan-workbench') {
    data = parsed.data;
  } else if (parsed.version === 1 && parsed.settings && parsed.subjects) {
    data = parsed;
  } else {
    throw new Error('这不是温沐宁的备份文件。');
  }
  if (!data || typeof data !== 'object') throw new Error('备份文件里没有可恢复的数据。');
  if (!data.settings || !Array.isArray(data.subjects) || !Array.isArray(data.sessions)) throw new Error('备份文件的内容不完整，无法恢复。');
  const norm = normalizeData(data);
  if (!norm) throw new Error('备份文件的内容无法读取。');
  norm.timer = null;
  return { state: norm, exportedAt: parsed.exportedAt };
}

async function handleImportFile(file) {
  if (!file) return;
  let parsed;
  try {
    const text = await file.text();
    parsed = parseBackup(text);
  } catch (error) {
    openInfoDialog('无法导入这个文件', esc(error.message || '备份文件无法读取。'));
    return;
  }
  const incoming = parsed.state;
  const totalSec = sum(incoming.sessions.map(s => s.durationSec));
  const incomingMedia = sum(incoming.journal.map(note => Array.isArray(note.media) ? note.media.length : 0));
  const when = parsed.exportedAt && !Number.isNaN(new Date(parsed.exportedAt).getTime()) ? `（${formatDots(dateStr(new Date(parsed.exportedAt)))} 导出）` : '';
  const mediaNotice = incomingMedia
    ? `<br><br>其中包含 <b>${incomingMedia}</b> 个图片 / 视频附件的引用，但<b>附件文件不会随 JSON 备份迁移</b>：在这台设备上原文件还在时可以直接读取；换到其他设备后，只会保留记录文字和附件名称。`
    : '';
  openConfirm({
    title: '从备份恢复',
    message: `备份${when}里有 <b>${incoming.subjects.length}</b> 个科目、<b>${incoming.sessions.length}</b> 条学习记录，累计 <b>${esc(formatCompact(totalSec))}</b>。${mediaNotice}<br><br>恢复后，当前的数据会被这份备份替换。`,
    confirmLabel: '恢复备份',
    danger: true,
    onConfirm: () => {
      if (NATIVE) NATIVE.cancelCountdown();
      state = incoming;
      const now = new Date();
      const today = todayStr();
      ui = {
        view: 'today',
        ...freshStatsUI(today),
        calYear: now.getFullYear(),
        calMonth: now.getMonth() + 1,
        calSelected: today,
        lastDay: today
      };
      carryOverTasks(today);
      saveState();
      closeTimerView();
      switchView('today', { keepScroll: true });
      renderAll();
      showToast('已从备份恢复');
    }
  });
}

/* ---------- 开始计时对话框 ---------- */
function openExistingTimerDialog() {
  const t = state.timer;
  if (!t) return;
  const sub = subjectById(t.subjectId);
  const label = t.phase === 'break' ? `休息 · ${sub.name}` : `${kindTitle(t.kind)} · ${sub.name}`;
  openDialog('还有一段计时在进行', `<div class="dialog-note">现在正在进行 <b>${esc(label)}</b>，内容：${esc(t.title)}。<br><br>先回到计时页，把它继续或结束吧。</div>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" id="existingCancel">先不开始</button>
      <button type="button" class="btn btn-primary" id="existingGo">回到计时</button>
    </div>`);
  $('existingCancel').addEventListener('click', closeDialog);
  $('existingGo').addEventListener('click', () => {
    closeDialog();
    openTimerView();
  });
}

function openStartDialog(preset = {}) {
  if (state.timer) {
    openExistingTimerDialog();
    return;
  }
  const plan = state.fixedPlans.find(p => p.id === preset.planId) || null;
  if (!plan) {
    openPlanPicker();
    return;
  }
  const sub = subjectById(plan.subjectId);
  const st = subjectStyle(sub);
  const learnedSec = sum(state.sessions.filter(s => s.planId === plan.id).map(s => s.durationSec));
  const remembered = positiveMinutes(plan.countdownMinutes) || clampInt(state.settings.focusMinutes, 1, 1440, 25);
  const sel = {
    mode: preset.kind === 'stopwatch' ? 'stopwatch' : 'countdown',
    minutes: remembered
  };
  let initialTitle = typeof preset.title === 'string' ? preset.title : plan.title;
  const presets = [25, 45, 60, 90];

  openDialog('准备计时', `<form id="startForm" class="form-stack" novalidate>
    <div class="timer-plan-card" style="--plan-color:${st.color};--plan-soft:${st.soft};--plan-ink:${st.ink};--plan-line:${st.line};">
      <span class="timer-plan-dot" aria-hidden="true"></span>
      <span class="timer-plan-info">
        <small>正在学</small>
        <strong>${esc(plan.title)}</strong>
        <span>${esc(sub.name)} · 已学 ${esc(formatCompact(learnedSec))}</span>
      </span>
    </div>
    <div class="form-field">
      <span class="form-label">计时方式</span>
      <div class="segmented timer-mode-choice" id="startModeRow" role="group" aria-label="计时方式">
        <button type="button" data-start-mode="stopwatch" class="${sel.mode === 'stopwatch' ? 'active' : ''}" aria-pressed="${sel.mode === 'stopwatch'}">正计时</button>
        <button type="button" data-start-mode="countdown" class="${sel.mode === 'countdown' ? 'active' : ''}" aria-pressed="${sel.mode === 'countdown'}">倒计时</button>
      </div>
      <p class="form-hint" id="startModeHint"></p>
    </div>
    <div class="form-field countdown-field" id="countdownField" ${sel.mode === 'countdown' ? '' : 'hidden'}>
      <label class="form-label" for="countdownInput">倒计时多久 <small>分钟</small></label>
      <div class="duration-inputs">
        <button type="button" class="step-btn" id="countdownMinus" aria-label="减少 5 分钟">−</button>
        <input class="text-input" id="countdownInput" type="number" inputmode="numeric" min="1" max="1440" step="1" value="${sel.minutes}" aria-describedby="countdownHint">
        <button type="button" class="step-btn" id="countdownPlus" aria-label="增加 5 分钟">＋</button>
      </div>
      <div class="duration-presets" id="countdownPresets" aria-label="常用倒计时时长">
        ${presets.map(n => `<button type="button" data-countdown-minute="${n}" aria-pressed="${n === sel.minutes}">${n} 分钟</button>`).join('')}
      </div>
      <p class="form-hint" id="countdownHint">可填 1–1440 分钟。会记住这次时长，下次倒计时直接沿用，也可以再改。</p>
    </div>
    <div class="form-field" id="startTitleField">
      <label class="form-label" for="startTitleInput">这一段学什么 <small>可不填</small></label>
      <input class="text-input" id="startTitleInput" type="text" maxlength="60" placeholder="例如：第二章 中值定理" autocomplete="off" value="${esc(initialTitle)}">
    </div>
    <p class="form-error" id="startError"></p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" id="startCancel">再想想</button>
      <button type="submit" class="btn btn-primary" id="startSubmit">开始倒计时</button>
    </div>
  </form>`);

  function readMinutes() {
    const raw = Number($('countdownInput').value);
    return Number.isInteger(raw) && raw >= 1 && raw <= 1440 ? raw : 0;
  }

  function paint() {
    $('startModeRow').querySelectorAll('button').forEach(btn => {
      const on = btn.dataset.startMode === sel.mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const counting = sel.mode === 'countdown';
    $('countdownField').hidden = !counting;
    $('startModeHint').textContent = counting
      ? '从你设定的时长往下走，到点了会提醒你。'
      : '从 0 开始往上记，想停的时候点结束，按实际专注时长记录。';
    $('startSubmit').textContent = counting ? '开始倒计时' : '开始正计时';
    const activeMin = readMinutes();
    $('countdownPresets').querySelectorAll('button').forEach(btn => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.countdownMinute) === activeMin));
    });
    $('countdownField').classList.toggle('is-invalid', counting && activeMin === 0);
  }

  function setCountdownValue(value) {
    const n = Math.min(1440, Math.max(1, Math.round(value)));
    $('countdownInput').value = String(n);
    sel.minutes = n;
    clearFormError('startError');
    paint();
  }

  $('startModeRow').querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
    sel.mode = btn.dataset.startMode;
    paint();
    if (sel.mode === 'countdown') setTimeout(() => { if ($('countdownInput')) $('countdownInput').focus(); }, 20);
  }));
  $('countdownInput').addEventListener('input', () => {
    clearFormError('startError');
    paint();
  });
  $('countdownMinus').addEventListener('click', () => setCountdownValue((readMinutes() || sel.minutes || remembered) - 5));
  $('countdownPlus').addEventListener('click', () => setCountdownValue((readMinutes() || sel.minutes || remembered) + 5));
  $('countdownPresets').querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
    setCountdownValue(Number(btn.dataset.countdownMinute));
  }));
  $('startTitleInput').addEventListener('input', () => clearFormError('startError'));
  $('startCancel').addEventListener('click', closeDialog);

  paint();

  $('startForm').addEventListener('submit', e => {
    e.preventDefault();
    clearFormError('startError');
    if (!state.fixedPlans.some(p => p.id === plan.id)) {
      showFormError('startError', '这个固定计划已经不存在了，请重新选择。');
      return;
    }
    const isStopwatch = sel.mode === 'stopwatch';
    let countdownMin = 0;
    if (!isStopwatch) {
      countdownMin = readMinutes();
      if (!countdownMin) {
        showFormError('startError', '倒计时请填 1–1440 之间的整数分钟。');
        $('countdownInput').focus();
        return;
      }
    }
    if (state.timer) {
      openExistingTimerDialog();
      return;
    }
    const title = ($('startTitleInput').value || '').trim().replace(/\s+/g, ' ') || plan.title;
    const launch = () => {
      if (!isStopwatch) plan.countdownMinutes = countdownMin;
      closeDialog();
      startTimer({
        subjectId: plan.subjectId,
        planId: plan.id,
        planTitle: plan.title,
        title
      }, isStopwatch ? 'stopwatch' : 'target', countdownMin * 60);
    };
    if (NATIVE && !nativeStrictReady(refreshNativeStatus())) {
      openStrictPermissionDialog(launch);
      return;
    }
    launch();
  });
}

/* ---------- 计时核心 ---------- */
function timerElapsedMs(t, now = Date.now()) {
  return Math.max(0, (Number(t.accumulatedMs) || 0) + (t.running && t.startedAt ? Math.max(0, now - t.startedAt) : 0));
}

function isFocusLocked(t = state.timer) {
  return !!(t && t.running && t.phase === 'focus');
}

/** 本次计时还剩多少可暂停额度；正在暂停时也实时扣减这一次停留。 */
function pauseBudgetRemaining(t = state.timer, now = Date.now()) {
  if (!t) return 0;
  const used = Math.min(PAUSE_BUDGET_MS, Math.max(0, Number(t.pauseUsedMs) || 0));
  const thisPause = !t.running && Number(t.pausedAt) > 0 ? Math.max(0, now - Number(t.pausedAt)) : 0;
  return Math.max(0, PAUSE_BUDGET_MS - used - thisPause);
}

/** 暂停额度耗尽：从理论到期那一刻续上计时（不是从发现它的时候才续），并回到计时页。 */
function resumeExpiredPause(now = Date.now()) {
  const t = state.timer;
  if (!t || t.running || !(Number(t.pausedAt) > 0)) return false;
  const pausedAt = Number(t.pausedAt);
  const used = Math.min(PAUSE_BUDGET_MS, Math.max(0, Number(t.pauseUsedMs) || 0));
  const budgetLeft = Math.max(0, PAUSE_BUDGET_MS - used);
  if (now < pausedAt + budgetLeft) return false;
  t.pauseUsedMs = PAUSE_BUDGET_MS;
  t.running = true;
  t.startedAt = pausedAt + budgetLeft;
  t.pausedAt = null;
  // 这条已送出的通知是「暂停到点」，不是专注完成；清掉它，完成时仍会正常提示。
  if (NATIVE) NATIVE.consumeDeliveredAlert();
  nativeScheduleTimer();
  saveState();
  openTimerView();
  showToast('暂停时间到，已继续计时。', 2800);
  return true;
}

function ensureAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch (error) {
    /* 没有声音也不影响计时 */
  }
}

function playChime(times = 2) {
  if (!audioCtx) return;
  try {
    const base = audioCtx.currentTime + 0.04;
    const notes = [880, 1046.5];
    for (let i = 0; i < times; i++) {
      notes.forEach((freq, idx) => {
        const t0 = base + i * 0.42 + idx * 0.17;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.28);
      });
    }
  } catch (error) {
    /* 忽略音频错误 */
  }
}

function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (error) { /* 忽略 */ }
}

function startTimer(ctx, kind, targetSec) {
  const now = Date.now();
  state.timer = {
    id: uid('timer'),
    kind,
    phase: 'focus',
    subjectId: ctx.subjectId,
    planId: ctx.planId || null,
    planTitle: ctx.planTitle || null,
    taskId: ctx.taskId || null,
    title: ctx.title || '自由学习',
    targetSec: kind === 'stopwatch' ? 0 : Math.max(1, Math.round(Number(targetSec) || 0)),
    accumulatedMs: 0,
    running: true,
    startedAt: now,
    pauseUsedMs: 0,
    pausedAt: null,
    sessionStartedAt: now,
    returnView: ui.view
  };
  ensureAudio();
  nativeScheduleTimer();
  saveState();
  renderAll();
  openTimerView();
}

function addSessionFromTimer(t, { endedAt, durationSec, kind }) {
  const plan = t.planId ? state.fixedPlans.find(p => p.id === t.planId) || null : null;
  const subject = subjectById(t.subjectId);
  state.sessions.push({
    id: uid('session'),
    subjectId: subject.id,
    planId: plan ? plan.id : null,
    planTitle: plan ? plan.title : (t.planTitle || null),
    taskId: t.taskId || null,
    title: t.title || '自由学习',
    startedAt: Number(t.sessionStartedAt) || endedAt - durationSec * 1000,
    endedAt,
    durationSec: Math.max(1, Math.round(durationSec)),
    mode: kind === 'stopwatch' ? 'stopwatch' : 'countdown',
    kind
  });
}

function completeFocus(t) {
  const nativeAlerted = NATIVE ? NATIVE.consumeDeliveredAlert() : false;
  if (NATIVE) {
    NATIVE.cancelCountdown();
    nativeScheduleWarning = '';
  }
  const targetMs = t.targetSec * 1000;
  const endedAt = t.running && t.startedAt ? t.startedAt + Math.max(0, targetMs - t.accumulatedMs) : Date.now();
  const durationSec = Math.max(1, Math.round(targetMs / 1000));
  addSessionFromTimer(t, { endedAt, durationSec, kind: t.kind });
  state.timer = null;
  saveState();
  closeTimerView();
  renderAll();
  if (!nativeAlerted) {
    playChime(2);
    vibrate([130, 70, 130]);
  }
  openFocusDoneDialog(t, durationSec);
}

function completeBreak(t) {
  const nativeAlerted = NATIVE ? NATIVE.consumeDeliveredAlert() : false;
  if (NATIVE) {
    NATIVE.cancelCountdown();
    nativeScheduleWarning = '';
  }
  const context = { subjectId: t.subjectId, planId: t.planId, taskId: t.taskId, title: t.title, planTitle: t.planTitle, kind: t.kind };
  state.timer = null;
  saveState();
  closeTimerView();
  renderAll();
  if (!nativeAlerted) {
    playChime(1);
    vibrate([100]);
  }
  openBreakDoneDialog(context);
}

function startBreakTimer(t) {
  const now = Date.now();
  const context = { subjectId: t.subjectId, planId: t.planId, taskId: t.taskId, title: t.title, planTitle: t.planTitle, kind: t.kind };
  state.timer = {
    id: uid('timer'),
    kind: t.kind,
    phase: 'break',
    subjectId: context.subjectId,
    planId: context.planId || null,
    planTitle: context.planTitle || null,
    taskId: context.taskId || null,
    title: context.title || '自由学习',
    targetSec: Math.max(1, Number(state.settings.breakMinutes) || 5) * 60,
    accumulatedMs: 0,
    running: true,
    startedAt: now,
    pauseUsedMs: 0,
    pausedAt: null,
    sessionStartedAt: now,
    returnView: ui.view
  };
  nativeScheduleTimer();
  saveState();
  renderAll();
  openTimerView();
}

function toggleTimer() {
  const t = state.timer;
  if (!t) return;
  const now = Date.now();
  if (t.running) {
    if (pauseBudgetRemaining(t, now) <= 0) {
      updateTimerUI(now);
      showToast('本次计时的 3 分钟暂停额度已用完，计时会继续。', 3000);
      return;
    }
    t.accumulatedMs = timerElapsedMs(t, now);
    t.running = false;
    t.startedAt = null;
    t.pausedAt = now;
  } else {
    if (!(Number(t.pausedAt) > 0)) t.pausedAt = now;
    const used = Math.min(PAUSE_BUDGET_MS, Math.max(0, Number(t.pauseUsedMs) || 0));
    const budgetLeft = Math.max(0, PAUSE_BUDGET_MS - used);
    if (now - Number(t.pausedAt) >= budgetLeft) {
      resumeExpiredPause(now);
      return;
    }
    t.pauseUsedMs = used + Math.max(0, now - Number(t.pausedAt));
    t.running = true;
    t.startedAt = now;
    t.pausedAt = null;
    ensureAudio();
  }
  saveState();
  nativeScheduleTimer();
  updateTimerUI(now);
  syncWakeLock();
  syncFocusMode();
}

function saveEarlySession() {
  const t = state.timer;
  if (!t || t.phase === 'break') return;
  const now = Date.now();
  const durationSec = Math.max(1, Math.round(timerElapsedMs(t, now) / 1000));
  addSessionFromTimer(t, { endedAt: now, durationSec, kind: t.kind });
  state.timer = null;
  if (NATIVE) NATIVE.cancelCountdown();
  saveState();
  closeTimerView();
  renderAll();
  showToast(`已记下 ${formatCompact(durationSec)} · ${subjectById(t.subjectId).name}`);
}

function discardTimer() {
  if (!state.timer) return;
  state.timer = null;
  if (NATIVE) NATIVE.cancelCountdown();
  saveState();
  closeTimerView();
  renderAll();
  showToast('这一段时间没有记下来');
}

function skipBreak() {
  if (!state.timer) return;
  state.timer = null;
  if (NATIVE) NATIVE.cancelCountdown();
  saveState();
  closeTimerView();
  renderAll();
  showToast('已跳过休息');
}

function openEndDialog() {
  const t = state.timer;
  if (!t) return;
  if (t.phase === 'break') {
    skipBreak();
    return;
  }
  const sub = subjectById(t.subjectId);
  const elapsedMs = timerElapsedMs(t);
  const elapsedSec = Math.floor(elapsedMs / 1000);
  const canSave = elapsedMs >= 1000;
  if (canSave) {
    openDialog('结束这一段？', `<div class="dialog-note">已经专注 <b>${esc(formatClock(elapsedSec))}</b>，保存后会记入今天的 <b>${esc(sub.name)}</b>。</div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-primary" id="endSaveBtn">保存并结束</button>
        <button type="button" class="btn btn-danger" id="endDiscardBtn">不保存</button>
      </div>
      <button type="button" class="btn btn-soft block" id="endContinueBtn" style="margin-top:8px;">继续计时</button>`);
    $('endSaveBtn').addEventListener('click', () => { closeDialog(); saveEarlySession(); });
    $('endDiscardBtn').addEventListener('click', () => { closeDialog(); discardTimer(); });
    $('endContinueBtn').addEventListener('click', closeDialog);
  } else {
    openDialog('结束这一段？', `<div class="dialog-note">还没开始多久，这一段不会留下学习记录。</div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-primary" id="endContinueBtn">继续计时</button>
        <button type="button" class="btn btn-danger" id="endDiscardBtn">结束，不记录</button>
      </div>`);
    $('endDiscardBtn').addEventListener('click', () => { closeDialog(); discardTimer(); });
    $('endContinueBtn').addEventListener('click', closeDialog);
  }
}

function openFocusDoneDialog(t, durationSec) {
  const sub = subjectById(t.subjectId);
  const quote = getQuote(todayStr());
  const breakMin = Math.max(1, Number(state.settings.breakMinutes) || 5);
  openDialog('这一轮完成了', `<div class="celebrate">
      <div class="celebrate-mark" aria-hidden="true">✓</div>
      <h3>专注了 ${esc(formatCompact(durationSec))}</h3>
      <p class="celebrate-sub">${esc(sub.name)} · ${esc(t.title)}<br>已经记进今天的学习记录</p>
      <div class="celebrate-quote"><p>${esc(quote.text)}</p><span>${esc(quote.source)}</span></div>
    </div>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" id="focusDoneBtn">先不休息</button>
      <button type="button" class="btn btn-primary" id="startBreakBtn">休息 ${breakMin} 分钟</button>
    </div>`);
  $('focusDoneBtn').addEventListener('click', closeDialog);
  $('startBreakBtn').addEventListener('click', () => {
    closeDialog();
    startBreakTimer(t);
  });
}

function openBreakDoneDialog(context) {
  openDialog('休息结束', `<div class="celebrate">
      <div class="celebrate-mark" aria-hidden="true">☕</div>
      <h3>休息好了吗？</h3>
      <p class="celebrate-sub">${context.kind === 'stopwatch' ? '准备好，就再开始下一段。' : '准备好了，就回到书桌。'}</p>
    </div>
    <div class="dialog-actions">
      <button type="button" class="btn btn-soft" id="breakDoneHome">回到今日</button>
      <button type="button" class="btn btn-primary" id="breakDoneAgain">再来一段</button>
    </div>`);
  $('breakDoneHome').addEventListener('click', closeDialog);
  $('breakDoneAgain').addEventListener('click', () => {
    closeDialog();
    openStartDialog({
      planId: context.planId || undefined,
      kind: context.kind
    });
  });
}

/* ---------- 计时视图 / 迷你条 ---------- */
let lastDocumentTitle = '';
let lastNativeGuardState = 'off';
let focusReturnGuardPending = false;
function setDocumentTitle(value) {
  if (document.title !== value) document.title = value;
  lastDocumentTitle = value;
}

/** 运行中的专注计时会被历史记录里的哨兵条目护住；暂停/结束后哨兵失效，不再多推历史。 */
function syncFocusHistory() {
  try {
    const current = history.state && typeof history.state === 'object' ? history.state : {};
    if (isFocusLocked()) {
      if (current.wmFocusEntry === true) {
        if (current.wmFocusGuard !== true) history.replaceState({ ...current, wmFocusGuard: true }, '');
      } else {
        history.pushState({ ...current, wmFocusEntry: true, wmFocusGuard: true }, '');
      }
    } else if (current.wmFocusEntry === true && current.wmFocusGuard === true) {
      history.replaceState({ ...current, wmFocusGuard: false }, '');
    }
  } catch (error) {
    /* file:// 或受限 WebView 若不允许改历史，仍保留应用内按钮和原生返回拦截。 */
  }
}

/** 专注运行中，背景页面和底部导航设为 inert，视觉上只剩计时页可操作。 */
function syncFocusMode() {
  const locked = isFocusLocked();
  document.body.classList.toggle('focus-locked', locked);
  for (const id of ['views', 'tabbar', 'miniTimer']) {
    const el = $(id);
    if (el) el.inert = locked;
  }
  if (locked) {
    const active = document.activeElement;
    if (active && active !== document.body && !$('timerView').contains(active) && (!$('dialog').open || !$('dialog').contains(active))) active.blur();
  }
  if (!locked) focusReturnGuardPending = false;
  // 专注运行中立即拦截；暂停期间仍让原生守护保持存活，只等到期后切回拦截并强制返回。
  const pauseRemainMs = state.timer && !state.timer.running && state.timer.phase !== 'break'
    && Number(state.timer.pausedAt) > 0 ? pauseBudgetRemaining(state.timer) : 0;
  const guardState = locked ? 'strict' : (pauseRemainMs > 0 ? 'pause' : 'off');
  const changed = guardState !== lastNativeGuardState;
  lastNativeGuardState = guardState;
  if (NATIVE && changed) {
    if (guardState === 'strict') NATIVE.setFocusGuard(true);
    else if (guardState === 'pause') {
      // 旧版原生壳不认识暂停守护入口时退回原行为：暂停期间不再拦截。
      if (!NATIVE.armPauseGuard(Date.now() + pauseRemainMs)) NATIVE.setFocusGuard(false);
    } else NATIVE.setFocusGuard(false);
  }
  if (changed || locked) syncFocusHistory();
}

/** 运行专注时的离页强提醒：没有悄悄走掉的出口，只有留下或正式结束这一段。 */
function openFocusLeaveGuard() {
  if (!isFocusLocked()) return false;
  if ($('dialog').open && dialogPersistent) return true;
  const t = state.timer;
  const sub = subjectById(t.subjectId);
  openDialog('专注还在继续', `<div class="focus-guard">
      <span class="focus-guard-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-2.8 8-7 10-4.2-2-7-5.5-7-10V6z"/><path d="M12 8v5M12 16.2h.01"/></svg></span>
      <p class="focus-guard-lead">要离开这一轮专注吗？</p>
      <p class="focus-guard-text">计时还在继续，现在走开会打断你的节奏。<br>手滑了，就回到书桌；真的学完了，可以先结束并保存这一段。</p>
      <div class="focus-guard-task"><span>正在学</span><b>${esc(sub.name)} · ${esc(t.title || '自由学习')}</b></div>
    </div>
    <div class="dialog-actions focus-guard-actions">
      <button type="button" class="btn btn-soft" id="focusLeaveFinish">结束本次学习</button>
      <button type="button" class="btn btn-primary" id="focusLeaveStay" autofocus>继续专注</button>
    </div>`, { persistent: true });
  $('focusLeaveStay').focus();
  $('focusLeaveStay').addEventListener('click', closeDialog);
  $('focusLeaveFinish').addEventListener('click', () => {
    if (!state.timer) { closeDialog(); return; }
    closeDialog();
    openEndDialog();
  });
  return true;
}

function openTimerView() {
  if (!state.timer) return;
  $('timerView').hidden = false;
  syncScrollLock();
  updateTimerUI();
  syncWakeLock();
  syncFocusMode();
}

function closeTimerView() {
  const tv = $('timerView');
  if (!tv.hidden) tv.hidden = true;
  syncScrollLock();
  updateTimerUI();
  syncWakeLock();
  syncFocusMode();
}

async function syncWakeLock() {
  if (NATIVE) {
    paintTimerHint();
    return;
  }
  try {
    const should = !$('timerView').hidden && state.timer && state.timer.running;
    if (should && !wakeLock) {
      if ('wakeLock' in navigator) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLockWarning = '';
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else {
        wakeLockWarning = '这个浏览器可能无法保持屏幕常亮，请留意剩余时间';
      }
    } else if (!should && wakeLock) {
      const old = wakeLock;
      wakeLock = null;
      await old.release();
    }
  } catch (error) {
    wakeLock = null;
    wakeLockWarning = '屏幕保持常亮暂时不可用，请留意剩余时间';
  }
  paintTimerHint();
}

function updateTimerUI(now = Date.now()) {
  const t = state.timer;
  const tv = $('timerView');
  const mini = $('miniTimer');
  document.body.classList.toggle('has-mini', !!t);
  paintTimerHint(t);
  if (!t) {
    if (!tv.hidden) {
      tv.hidden = true;
      syncScrollLock();
    }
    mini.hidden = true;
    setDocumentTitle('温沐宁');
    return;
  }
  const sub = subjectById(t.subjectId);
  const elapsedMs = timerElapsedMs(t, now);
  const paused = !t.running;
  const isStop = t.kind === 'stopwatch' && t.phase !== 'break';
  const targetMs = Math.max(1, t.targetSec * 1000);
  const remainMs = Math.max(0, targetMs - elapsedMs);
  const mainSec = isStop ? Math.floor(elapsedMs / 1000) : Math.ceil(remainMs / 1000);
  const timeStr = formatClock(mainSec);
  mini.hidden = !tv.hidden;
  if (t.phase === 'break') $('miniTimerLabel').textContent = paused ? '休息已暂停' : `休息中 · ${sub.name}`;
  else $('miniTimerLabel').textContent = `${kindTitle(t.kind)} · ${sub.name}${paused ? ' · 已暂停' : ''}`;
  $('miniTimerTime').textContent = timeStr;
  if (tv.hidden) {
    setDocumentTitle('温沐宁');
    return;
  }
  tv.classList.toggle('is-break', t.phase === 'break');
  tv.classList.toggle('is-paused', paused);
  $('timerModeTitle').textContent = t.phase === 'break' ? `休息 · ${sub.name}` : `${kindTitle(t.kind)} · ${sub.name}`;
  if (paused) {
    $('timerPhase').textContent = t.phase === 'break' ? '休息已暂停' : '已暂停 · 准备好了再继续';
  } else if (t.phase === 'break') {
    $('timerPhase').textContent = '休息一下 · 放松眼睛';
  } else if (t.kind === 'target') {
    $('timerPhase').textContent = '倒计时 · 专注中';
  } else {
    $('timerPhase').textContent = '正计时 · 安心学';
  }
  $('timerMainLabel').textContent = isStop ? '已专注' : '剩余时间';
  $('timerMainTime').textContent = timeStr;
  if (isStop) {
    $('timerSubTime').textContent = paused ? '已暂停' : `开始于 ${formatTimeOfDay(t.sessionStartedAt)}`;
  } else if (t.phase === 'break') {
    $('timerSubTime').textContent = `已休息 ${formatClock(Math.floor(elapsedMs / 1000))}`;
  } else {
    $('timerSubTime').textContent = `已专注 ${formatClock(Math.floor(elapsedMs / 1000))}`;
  }
  $('timerTaskLabel').textContent = t.phase === 'break' ? '刚刚完成' : '正在学';
  $('timerTaskTitle').textContent = t.title || '自由学习';
  $('timerEndBtn').textContent = t.phase === 'break' ? '跳过休息' : '结束';
  const pauseRemainMs = pauseBudgetRemaining(t, now);
  const pauseRemainSec = Math.ceil(pauseRemainMs / 1000);
  const pauseMeter = $('timerPauseMeter');
  const pauseText = $('timerPauseText');
  const pauseExhausted = t.running && pauseRemainMs <= 0;
  if (pauseText) {
    pauseText.textContent = paused
      ? `暂停剩余 ${formatClock(pauseRemainSec)} · ${NATIVE ? '到点强制返回' : '到点自动继续'}`
      : (pauseExhausted ? '本次暂停已用完 · 计时继续中' : `本次暂停额度 ${formatClock(pauseRemainSec)}`);
  }
  if (pauseMeter) {
    pauseMeter.classList.toggle('is-paused', paused);
    pauseMeter.classList.toggle('is-empty', pauseExhausted);
  }
  const toggleBtn = $('timerToggleBtn');
  toggleBtn.disabled = pauseExhausted;
  toggleBtn.textContent = paused ? '继续' : (pauseExhausted ? '暂停已用完' : '暂停');
  $('timerBackBtn').setAttribute('aria-label', isFocusLocked(t) ? '尝试离开专注，会先提醒' : '返回上一页，计时会继续');
  let frac;
  if (isStop) frac = Math.min(1, elapsedMs / 3600000);
  else frac = Math.max(0, Math.min(1, remainMs / targetMs));
  $('ringFill').style.strokeDashoffset = String(CIRC * (1 - frac));
  let title;
  if (t.phase === 'break') title = `${paused ? '已暂停' : timeStr} · 休息`;
  else if (isStop) title = `${paused ? '已暂停' : timeStr} · 正计时`;
  else title = `${paused ? '已暂停' : timeStr} · ${kindTitle(t.kind)}`;
  setDocumentTitle(`${title} · 温沐宁`);
}

/* ---------- 统计 ---------- */
function currentStreak() {
  const totals = dayTotalsMap();
  let d = todayStr();
  if (!totals.get(d)) d = addDays(d, -1);
  let n = 0;
  while (totals.get(d) > 0 && n < 4000) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

function dayTotalsMap() {
  const map = new Map();
  for (const s of state.sessions) {
    const d = sessionDay(s);
    map.set(d, (map.get(d) || 0) + s.durationSec);
  }
  return map;
}

const STATS_RANGES = ['day', 'week', 'month', 'custom'];
const STATS_MAX_CUSTOM_DAYS = 3660;

function freshStatsUI(today = todayStr()) {
  const anchor = isValidDateStr(today) ? today : dateStr(new Date());
  return {
    statsRange: 'day',
    statsAnchor: anchor,
    statsCustomStart: addDays(anchor, -6),
    statsCustomEnd: anchor
  };
}

function statsWeekStart(date) {
  const weekday = parseDate(date).getDay();
  return addDays(date, -((weekday + 6) % 7));
}

function statsPeriodInfo() {
  const today = todayStr();
  const range = STATS_RANGES.includes(ui.statsRange) ? ui.statsRange : 'day';
  const anchor = isValidDateStr(ui.statsAnchor) ? ui.statsAnchor : today;
  let start = anchor;
  let end = anchor;
  if (range === 'week') {
    start = statsWeekStart(anchor);
    end = addDays(start, 6);
  } else if (range === 'month') {
    const d = parseDate(anchor);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    start = `${y}-${pad2(m)}-01`;
    end = `${y}-${pad2(m)}-${pad2(daysInMonth(y, m))}`;
  } else if (range === 'custom') {
    let s = ui.statsCustomStart;
    let e = ui.statsCustomEnd;
    if (!isValidDateStr(s) || !isValidDateStr(e) || s > e ||
        dayNumber(e) - dayNumber(s) + 1 > STATS_MAX_CUSTOM_DAYS) {
      s = addDays(today, -6);
      e = today;
    }
    start = s;
    end = e;
  }
  return { range, anchor: range === 'custom' ? today : anchor, start, end, today, days: dayNumber(end) - dayNumber(start) + 1 };
}

function statsPeriodLabel(p) {
  const s = parseDate(p.start);
  const e = parseDate(p.end);
  const todayDate = parseDate(p.today);
  const md = `${s.getMonth() + 1}月${s.getDate()}日`;
  if (p.range === 'day') {
    if (p.start === p.today) return `今天 · ${md}`;
    const withYear = s.getFullYear() === todayDate.getFullYear() ? md : `${s.getFullYear()}年${md}`;
    return `${withYear} · ${weekdayName(p.start)}`;
  }
  if (p.range === 'week') {
    const span = s.getFullYear() === e.getFullYear()
      ? `${pad2(s.getMonth() + 1)}.${pad2(s.getDate())}–${pad2(e.getMonth() + 1)}.${pad2(e.getDate())}`
      : `${s.getFullYear()}.${pad2(s.getMonth() + 1)}.${pad2(s.getDate())}–${e.getFullYear()}.${pad2(e.getMonth() + 1)}.${pad2(e.getDate())}`;
    const relation = p.start === statsWeekStart(p.today) ? '本周'
      : p.start === statsWeekStart(addDays(p.today, -7)) ? '上周'
      : p.start === statsWeekStart(addDays(p.today, 7)) ? '下周' : '';
    return relation ? `${relation} · ${span}` : span;
  }
  if (p.range === 'month') {
    return `${s.getFullYear()}年${s.getMonth() + 1}月`;
  }
  if (p.days === 1) return `${s.getFullYear()}.${pad2(s.getMonth() + 1)}.${pad2(s.getDate())}`;
  if (s.getFullYear() === e.getFullYear()) {
    return `${s.getFullYear()}.${pad2(s.getMonth() + 1)}.${pad2(s.getDate())}–${pad2(e.getMonth() + 1)}.${pad2(e.getDate())}`;
  }
  return `${s.getFullYear()}.${pad2(s.getMonth() + 1)}.${pad2(s.getDate())}–${e.getFullYear()}.${pad2(e.getMonth() + 1)}.${pad2(e.getDate())}`;
}

function shiftStatsAnchor(direction) {
  const p = statsPeriodInfo();
  if (p.range === 'custom') return;
  if (p.range === 'day') ui.statsAnchor = addDays(p.anchor, direction);
  else if (p.range === 'week') ui.statsAnchor = addDays(p.anchor, direction * 7);
  else if (p.range === 'month') {
    const d = parseDate(p.anchor);
    const target = new Date(d.getFullYear(), d.getMonth() + direction, 1, 12);
    target.setDate(Math.min(d.getDate(), daysInMonth(target.getFullYear(), target.getMonth() + 1)));
    ui.statsAnchor = dateStr(target);
  }
  renderStats();
}

function setStatsCustomError(message = '') {
  const el = $('statsCustomError');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('show', Boolean(message));
  for (const id of ['statsCustomStart', 'statsCustomEnd']) {
    const input = $(id);
    if (!input) continue;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function renderStats() {
  const p = statsPeriodInfo();
  const { range, start, end, today, days } = p;
  const startDate = parseDate(start);
  const y = startDate.getFullYear();
  const m = startDate.getMonth() + 1;
  const dcount = daysInMonth(y, m);
  $('statsMonthLabel').textContent = statsPeriodLabel(p);
  const navNames = { day: ['上一天', '下一天'], week: ['上一周', '下一周'], month: ['上个月', '下个月'] };
  $('statsPrev').setAttribute('aria-label', navNames[range] ? navNames[range][0] : '上一期');
  $('statsNext').setAttribute('aria-label', navNames[range] ? navNames[range][1] : '下一期');
  $('statsNav').hidden = range === 'custom';

  for (const tab of $('rangeTabs').querySelectorAll('button[data-range]')) {
    const active = tab.dataset.range === range;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  $('statsCustomPanel').hidden = range !== 'custom';
  if (range === 'custom') {
    setStatsCustomError('');
    $('statsCustomStart').value = ui.statsCustomStart;
    $('statsCustomEnd').value = ui.statsCustomEnd;
  } else {
    setStatsCustomError('');
  }

  /* 累计卡片始终展示全部历史，不受上方统计范围影响。 */
  const totalSecAll = sum(state.sessions.map(s => s.durationSec));
  const split = splitHourMin(totalSecAll);
  $('totalHours').textContent = String(split.h);
  $('totalMins').textContent = String(split.m);
  $('totalSessions').textContent = `${state.sessions.length} 次`;
  const allDayTotals = dayTotalsMap();
  $('totalDays').textContent = `${allDayTotals.size} 天`;
  $('totalAvg').textContent = allDayTotals.size ? formatCompact(totalSecAll / allDayTotals.size) : '0m';
  if (state.sessions.length) {
    const first = Math.min(...state.sessions.map(s => Number(s.endedAt) || Number(s.startedAt) || Date.now()));
    $('totalSince').textContent = `自 ${dateStr(new Date(first))} 起`;
  } else {
    $('totalSince').textContent = '还没有记录';
  }

  const rangeSessions = state.sessions.filter(s => {
    const day = sessionDay(s);
    return day >= start && day <= end;
  });
  const rangeSec = sum(rangeSessions.map(s => s.durationSec));
  const byDay = new Map();
  for (const s of rangeSessions) {
    const day = sessionDay(s);
    byDay.set(day, (byDay.get(day) || 0) + s.durationSec);
  }
  const words = {
    day: { scope: '当天', subject: '当天占比', hour: '按开始时间 · 当天', insight: '这一天的小结', empty: '这一天还没有专注记录', emptyLong: '这一天还没有专注记录。从一段 25 分钟的倒计时开始，给自己一个轻松的开头。' },
    week: { scope: '这一周', subject: '本周占比', hour: '按开始时间 · 本周', insight: '这一周的小结', empty: '这一周还没有专注记录', emptyLong: '这一周还没有专注记录。从一段 25 分钟的倒计时开始，给自己一个轻松的开头。' },
    month: { scope: '这个月', subject: '本月占比', hour: '按开始时间 · 本月', insight: '这个月的小结', empty: '这个月还没有专注记录', emptyLong: '这个月还没有专注记录。从一段 25 分钟的倒计时开始，给自己一个轻松的开头。' },
    custom: { scope: '这段时间', subject: '时段占比', hour: '按开始时间 · 所选时段', insight: '这段时间的小结', empty: '这段时间还没有专注记录', emptyLong: '这段时间还没有专注记录。从一段 25 分钟的倒计时开始，给自己一个轻松的开头。' }
  };
  const copy = words[range];
  $('monthStatTotal').textContent = formatCompact(rangeSec);
  $('subjectChartSub').textContent = copy.subject;
  $('hourChartSub').textContent = copy.hour;

  /* 学习时长分布：单日按小时；周 / 月按天；长自定义区间自动合并，最多约 30 根柱。 */
  const hourly = range === 'day' || (range === 'custom' && days === 1);
  const compactDate = d => `${d.getMonth() + 1}月${d.getDate()}日`;
  let chartSub = '';
  let chartAria = '';
  if (hourly) {
    const hours = new Array(24).fill(0);
    for (const s of rangeSessions) {
      const ts = Number(s.startedAt) || Number(s.endedAt) || Date.now();
      hours[new Date(ts).getHours()] += s.durationSec;
    }
    const maxHour = Math.max(...hours, 1);
    const currentHour = start === today ? new Date().getHours() : -1;
    const bars = hours.map((sec, h) => {
      const pct = sec > 0 ? Math.max(4, Math.round((sec / maxHour) * 100)) : 0;
      const cls = ['day-col', sec > 0 ? 'has-data' : 'no-data'];
      if (h === currentHour) cls.push('today');
      return `<div class="${cls.join(' ')}" title="${compactDate(startDate)} ${pad2(h)}:00–${pad2(h + 1)}:00 · ${esc(formatCompact(sec))}"><span class="bar" style="height:${pct}%;"></span></div>`;
    }).join('');
    const labels = [0, 6, 12, 18].map(h => `<span style="grid-column:${h + 1};">${h}时</span>`).join('');
    $('dayChart').innerHTML = `<div class="day-chart-wrap">
      <div class="day-bars" role="img" aria-label="${y}年${m}月${startDate.getDate()}日每小时学习时长">${bars}</div>
      <div class="day-axis" style="grid-template-columns:repeat(24,minmax(0,1fr));">${labels}</div>
    </div>`;
    chartSub = start === today ? '今天 · 按小时' : `${compactDate(startDate)} · 按小时`;
    chartAria = `${y}年${m}月${startDate.getDate()}日每小时学习时长`;
  } else {
    const bucketDays = range === 'custom' && days > 31 ? Math.ceil(days / 30) : 1;
    const buckets = [];
    for (let offset = 0; offset < days; offset += bucketDays) {
      const bStart = addDays(start, offset);
      const span = Math.min(bucketDays, days - offset);
      const bEnd = addDays(bStart, span - 1);
      let sec = 0;
      for (let j = 0; j < span; j++) sec += byDay.get(addDays(bStart, j)) || 0;
      buckets.push({ start: bStart, end: bEnd, sec });
    }
    const maxDay = Math.max(...buckets.map(b => b.sec), 1);
    const bars = buckets.map(b => {
      const pct = b.sec > 0 ? Math.max(4, Math.round((b.sec / maxDay) * 100)) : 0;
      const cls = ['day-col', b.sec > 0 ? 'has-data' : 'no-data'];
      if (bucketDays === 1 && b.start === today) cls.push('today');
      const sd = parseDate(b.start);
      const ed = parseDate(b.end);
      const when = b.start === b.end
        ? `${compactDate(sd)} ${weekdayName(b.start)}`
        : `${compactDate(sd)}–${ed.getMonth() + 1}月${ed.getDate()}日`;
      return `<div class="${cls.join(' ')}" title="${when} · ${esc(formatCompact(b.sec))}"><span class="bar" style="height:${pct}%;"></span></div>`;
    }).join('');
    const labels = [];
    if (range === 'week') {
      buckets.forEach((b, i) => labels.push(`<span style="grid-column:${i + 1};text-align:center;">${weekdayName(b.start)}</span>`));
    } else if (range === 'month') {
      for (let d = 1; d <= dcount; d++) {
        if (d === 1 || d === 7 || d === 14 || d === 21 || d === 28) labels.push(`<span style="grid-column:${d};">${d}日</span>`);
      }
    } else {
      const step = buckets.length <= 7 ? 1 : Math.ceil(buckets.length / 5);
      for (let i = 0; i < buckets.length; i += step) {
        const bd = parseDate(buckets[i].start);
        labels.push(`<span style="grid-column:${i + 1};">${bd.getMonth() + 1}/${bd.getDate()}</span>`);
      }
    }
    if (range === 'week') {
      chartSub = '周一至周日 · 每日';
      chartAria = `${formatDots(start)}至${formatDots(end)}每日学习时长`;
    } else if (range === 'month') {
      chartSub = `${y}年${m}月 · 每日`;
      chartAria = `${y}年${m}月每日学习时长`;
    } else {
      chartSub = bucketDays === 1 ? `共 ${days} 天 · 每日` : `共 ${days} 天 · 每 ${bucketDays} 天汇总`;
      chartAria = `${formatDots(start)}至${formatDots(end)}学习时长`;
    }
    $('dayChart').innerHTML = rangeSec <= 0
      ? `<div class="chart-empty">${copy.empty}</div>`
      : `<div class="day-chart-wrap">
          <div class="day-bars${buckets.length <= 10 ? ' sparse' : ''}" role="img" aria-label="${chartAria}">${bars}</div>
          <div class="day-axis" style="grid-template-columns:repeat(${buckets.length},minmax(0,1fr));">${labels.join('')}</div>
        </div>`;
  }
  $('dayChartSub').textContent = chartSub;
  if (rangeSec <= 0) $('dayChart').innerHTML = `<div class="chart-empty">${copy.empty}</div>`;

  /* 各科占比 */
  const subjectTotals = state.subjects.map(sub => ({
    subject: sub,
    sec: sum(rangeSessions.filter(s => s.subjectId === sub.id).map(s => s.durationSec))
  })).filter(x => x.sec > 0);
  let topSubject = null;
  for (const x of subjectTotals) {
    if (!topSubject || x.sec > topSubject.sec) topSubject = x;
  }
  $('subjectPeak').textContent = topSubject ? `${topSubject.subject.name}最多` : '暂无数据';
  if (!subjectTotals.length) {
    $('subjectChart').innerHTML = `<div class="chart-empty">${copy.empty.replace('专注记录', '各科记录')}</div>`;
  } else {
    const pieR = 46;
    const pieC = 2 * Math.PI * pieR;
    let offset = 0;
    const slices = subjectTotals.map(x => {
      const frac = x.sec / rangeSec;
      const pct = Math.round(frac * 100);
      const len = frac * pieC;
      const color = subjectStyle(x.subject).color;
      const seg = `<circle cx="60" cy="60" r="${pieR}" fill="none" stroke="${color}" stroke-width="18" stroke-dasharray="${len.toFixed(3)} ${(pieC - len).toFixed(3)}" stroke-dashoffset="${(-offset).toFixed(3)}" transform="rotate(-90 60 60)"><title>${esc(x.subject.name)}：${esc(formatCompact(x.sec))}（${pct}%）</title></circle>`;
      offset += len;
      return seg;
    }).join('');
    const topPct = Math.round((topSubject.sec / rangeSec) * 100);
    const summary = subjectTotals.map(x => `${x.subject.name} ${Math.round((x.sec / rangeSec) * 100)}%`).join('，');
    const scopePrefix = range === 'day' ? `${y}年${m}月${startDate.getDate()}日`
      : range === 'week' ? `${formatDots(start)}至${formatDots(end)}`
      : range === 'month' ? `${y}年${m}月` : `${formatDots(start)}至${formatDots(end)}所选时段`;
    $('subjectChart').innerHTML = `<div class="subject-donut-layout">
      <div class="subject-pie" role="img" aria-label="${scopePrefix}各科时长占比：${esc(summary)}">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${pieR}" fill="none" stroke="#f0ece1" stroke-width="18"></circle>${slices}</svg>
        <div class="pie-center" aria-hidden="true"><strong>${topPct}%</strong><span>${esc(topSubject.subject.name)}</span></div>
      </div>
      <div class="pie-legend">
        ${subjectTotals.map(x => {
          const st = subjectStyle(x.subject);
          return `<div class="pie-legend-item" title="${esc(x.subject.name)}：${esc(formatCompact(x.sec))}">
            <span class="pie-name"><i style="background:${st.color};"></i>${esc(x.subject.name)}</span>
            <span class="pie-val"><strong>${Math.round((x.sec / rangeSec) * 100)}%</strong><small>${esc(formatCompact(x.sec))}</small></span>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }

  /* 专注时段（按开始时间，每 2 小时一栏；跟随所选统计周期） */
  const hours = new Array(12).fill(0);
  for (const s of rangeSessions) {
    const h = new Date(Number(s.startedAt) || Number(s.endedAt)).getHours();
    hours[Math.floor(h / 2)] += s.durationSec;
  }
  let peakBin = -1;
  for (let i = 0; i < hours.length; i++) {
    if (hours[i] > 0 && (peakBin < 0 || hours[i] > hours[peakBin])) peakBin = i;
  }
  const binLabel = i => `${pad2(i * 2)}–${pad2(i * 2 + 2)}`;
  $('hourPeak').textContent = peakBin >= 0 ? `${binLabel(peakBin)} 点最多` : '暂无数据';
  if (rangeSec <= 0) {
    $('hourChart').innerHTML = `<div class="chart-empty">开始专注后，这里会显示你最常在哪些时段学习</div>`;
  } else {
    const maxHour = Math.max(...hours, 1);
    $('hourChart').innerHTML = `<div class="hour-bars" role="img" aria-label="${chartAria} · 专注时段分布">
        ${hours.map((sec, i) => `<div class="hour-col ${i === peakBin ? 'peak' : ''}" title="${binLabel(i)} 点 · ${esc(formatCompact(sec))}"><span style="height:${sec > 0 ? Math.max(7, Math.round((sec / maxHour) * 100)) : 2}%;"></span></div>`).join('')}
      </div>
      <div class="hour-axis" aria-hidden="true">${hours.map((_, i) => `<span>${i % 2 === 0 ? pad2(i * 2) : ''}</span>`).join('')}</div>`;
  }

  /* 小结 */
  let insightText;
  if (rangeSec <= 0) {
    insightText = copy.emptyLong;
  } else {
    const parts = [];
    if (topSubject) parts.push(`${topSubject.subject.name} 学得最多`);
    if (peakBin >= 0) parts.push(`${binLabel(peakBin)} 点最常开始学习`);
    insightText = parts.join('，') + '。';
    const streak = start <= today && today <= end ? currentStreak() : 0;
    if (streak > 0) insightText += `已经连续打卡 ${streak} 天，`;
    insightText += '按自己的节奏继续。';
  }
  $('statsInsight').innerHTML = `<span class="insight-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.8l2.6 5.8 6.3.7-4.7 4.3 1.3 6.2-5.5-3.1-5.5 3.1 1.3-6.2L3.1 9.3l6.3-.7z"/></svg></span>
    <div class="insight-main"><strong>${copy.insight}</strong><p>${esc(insightText)}</p></div>`;
}

function recordRowHtml(s) {
  const sub = subjectById(s.subjectId);
  const st = subjectStyle(sub);
  const planLabel = s.planTitle && s.planTitle !== s.title ? ` · 归属 ${esc(s.planTitle)}` : '';
  const range = `${formatTimeOfDay(s.startedAt)}–${formatTimeOfDay(s.endedAt)}`;
  return `<div class="record-row">
    <span class="record-dot" style="background:${st.color};"></span>
    <div class="record-main">
      <div class="record-title">${esc(s.title || '自由学习')}</div>
      <div class="record-meta">${esc(sub.name)} · ${kindRecordLabel(s)} · ${range}${planLabel}</div>
    </div>
    <span class="record-dur">${esc(formatCompact(s.durationSec))}</span>
  </div>`;
}

function openRecordsDialog(date = null) {
  let sessions = state.sessions.slice();
  if (date) sessions = sessions.filter(s => sessionDay(s) === date);
  sessions.sort((a, b) => b.endedAt - a.endedAt);
  const title = date ? `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日 学习记录` : '全部专注记录';
  let body;
  if (!sessions.length) {
    body = `<div class="record-empty">${date ? '这一天还没有专注记录。<br>空白也是节奏的一部分。' : '还没有专注记录。<br>回到今日，开始第一段吧。'}</div>`;
  } else if (date) {
    body = `<div class="record-list">${sessions.map(recordRowHtml).join('')}</div>`;
  } else {
    const groups = new Map();
    for (const s of sessions) {
      const d = sessionDay(s);
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(s);
    }
    body = [...groups.entries()].map(([d, arr]) => {
      const header = `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日 · ${weekdayName(d)}`;
      return `<p class="record-day-title">${header}</p><div class="record-list">${arr.map(recordRowHtml).join('')}</div>`;
    }).join('');
  }
  openDialog(title, body);
}

/* ---------- 每日记录 ---------- */
const MEDIA_TYPE_BY_EXT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
  '3gp': 'video/3gpp', mpeg: 'video/mpeg', mpg: 'video/mpeg', ogv: 'video/ogg'
};
let mediaDbPromise = null;

function mediaKindOf(type) {
  const t = String(type || '').split(';')[0].trim().toLowerCase();
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('video/')) return 'video';
  return '';
}

function normalizedMediaType(rawType, fileName) {
  const type = String(rawType || '').split(';')[0].trim().toLowerCase();
  if (mediaKindOf(type)) return type;
  const match = /\.([a-z0-9]+)$/i.exec(String(fileName || ''));
  return match ? (MEDIA_TYPE_BY_EXT[match[1].toLowerCase()] || '') : '';
}

function sanitizeMediaName(name, kind) {
  const clean = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const chars = Array.from(clean || (kind === 'video' ? '视频' : '图片'));
  return chars.slice(0, 100).join('') || '附件';
}

function normalizeJournalMedia(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || out.length >= JOURNAL_MAX_MEDIA) continue;
    if (raw.kind !== 'image' && raw.kind !== 'video') continue;
    const id = typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(raw.id) ? raw.id : '';
    if (!id || seen.has(id)) continue;
    const type = normalizedMediaType(raw.type, '');
    if (mediaKindOf(type) !== raw.kind) continue;
    const size = Number(raw.size);
    if (!Number.isFinite(size) || size <= 0) continue;
    seen.add(id);
    out.push({
      id,
      kind: raw.kind,
      name: sanitizeMediaName(raw.name, raw.kind),
      type,
      size: Math.round(size),
      addedAt: Number.isFinite(Number(raw.addedAt)) && Number(raw.addedAt) > 0 ? Math.min(Number(raw.addedAt), Date.now()) : Date.now()
    });
  }
  return out;
}

function formatFileSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function mediaFailureMessage(error) {
  const name = error && error.name;
  if (name === 'QuotaExceededError') return '设备剩余空间不足，附件没有保存。可以少选几个，或清理存储后再试。';
  if (name === 'MediaStorageUnavailable' || name === 'SecurityError' || name === 'InvalidStateError' || name === 'NotSupportedError') {
    return '当前环境无法保存本地图片和视频，请换用新版 Chrome 或温沐宁安卓 App 后再试。';
  }
  return '图片或视频保存失败，附件没有写入。请检查设备存储空间后再试。';
}

function openMediaDb() {
  if (!('indexedDB' in window)) {
    const error = new Error('IndexedDB unavailable');
    error.name = 'MediaStorageUnavailable';
    return Promise.reject(error);
  }
  if (!mediaDbPromise) {
    let p;
    p = new Promise((resolve, reject) => {
      let request;
      try { request = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION); } catch (error) { reject(error); return; }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); if (mediaDbPromise === p) mediaDbPromise = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error('无法打开媒体存储'));
      request.onblocked = () => reject(new Error('媒体存储被占用'));
    });
    mediaDbPromise = p;
    p.catch(() => { if (mediaDbPromise === p) mediaDbPromise = null; });
  }
  return mediaDbPromise;
}

function mediaPutMany(entries) {
  if (!entries.length) return Promise.resolve();
  return openMediaDb().then(db => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE);
      for (const item of entries) store.put(item.blob, item.id);
    } catch (error) { reject(error); return; }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('媒体写入失败'));
    tx.onabort = () => reject(tx.error || new Error('媒体写入被中止'));
  }));
}

function mediaGet(id) {
  return openMediaDb().then(db => new Promise((resolve, reject) => {
    let tx;
    try { tx = db.transaction(MEDIA_STORE, 'readonly'); } catch (error) { reject(error); return; }
    const request = tx.objectStore(MEDIA_STORE).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('读取媒体失败'));
  }));
}

function mediaDeleteIds(ids) {
  if (!ids.length) return Promise.resolve();
  return openMediaDb().then(db => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE);
      for (const id of ids) store.delete(id);
    } catch (error) { reject(error); return; }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('清理媒体失败'));
    tx.onabort = () => reject(tx.error || new Error('清理媒体被中止'));
  }));
}

function mediaIdsOfNote(note) {
  return note && Array.isArray(note.media) ? note.media.map(m => m.id).filter(id => typeof id === 'string' && id) : [];
}

function cleanupJournalMediaDraft() {
  if (!journalMediaDraft) return;
  for (const entry of journalMediaDraft.entries) {
    if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
  }
  journalMediaDraft = null;
}

function cleanupJournalMediaViewer() {
  journalViewerToken++;
  if (journalViewerUrl) {
    URL.revokeObjectURL(journalViewerUrl);
    journalViewerUrl = '';
  }
}

function resetJournalGallery() {
  journalGalleryGen++;
  for (const url of journalGalleryUrls) URL.revokeObjectURL(url);
  journalGalleryUrls = [];
  return journalGalleryGen;
}

function renderJournalDraftMedia(draft) {
  const list = $('journalMediaDraft');
  if (!list) return;
  list.innerHTML = draft.entries.map(entry => {
    const kindLabel = entry.kind === 'video' ? '视频' : '图片';
    let visual = '';
    if (entry.previewUrl) {
      visual = entry.kind === 'video'
        ? `<video src="${entry.previewUrl}" controls playsinline preload="metadata" aria-label="预览视频：${esc(entry.name)}"></video>`
        : `<img src="${entry.previewUrl}" alt="预览图片：${esc(entry.name)}">`;
    } else if (entry.loading) {
      visual = '<span class="journal-media-loading">正在读取…</span>';
    } else {
      visual = `<span class="journal-media-missing"><b>${kindLabel}</b><small>${entry.missing ? '未在这台设备上找到' : '暂时无法预览'}</small></span>`;
    }
    return `<li class="journal-media-item ${entry.previewUrl ? 'has-preview' : 'is-loading'}" data-media-id="${esc(entry.id)}">
      <div class="journal-media-visual">${visual}</div>
      <button type="button" class="journal-media-remove" data-action="remove-journal-media" data-media-id="${esc(entry.id)}" aria-label="移除${kindLabel}：${esc(entry.name)}">×</button>
      <div class="journal-media-caption"><span title="${esc(entry.name)}">${esc(entry.name)}</span><small>${kindLabel} · ${formatFileSize(entry.size)}</small></div>
    </li>`;
  }).join('');
  const count = $('journalMediaCount');
  if (count) count.textContent = `${draft.entries.length} / ${JOURNAL_MAX_MEDIA}`;
  const input = $('journalMediaInput');
  if (input) input.disabled = draft.entries.length >= JOURNAL_MAX_MEDIA;
  const addBtn = $('journalMediaAddBtn');
  if (addBtn) addBtn.classList.toggle('is-full', draft.entries.length >= JOURNAL_MAX_MEDIA);
}

function hydrateJournalDraftMedia(draft) {
  for (const entry of draft.entries) {
    if (entry.previewUrl || entry.pending || !entry.loading) continue;
    mediaGet(entry.id).then(blob => {
      if (journalMediaDraft !== draft) return;
      entry.loading = false;
      if (!blob) {
        entry.missing = true;
        renderJournalDraftMedia(draft);
        return;
      }
      entry.missing = false;
      entry.previewUrl = URL.createObjectURL(blob);
      renderJournalDraftMedia(draft);
    }).catch(error => {
      console.warn('读取记录附件失败', error);
      if (journalMediaDraft !== draft) return;
      entry.loading = false;
      entry.missing = true;
      renderJournalDraftMedia(draft);
    });
  }
}

function pickJournalMediaFiles(fileList, draft) {
  const problems = [];
  let skippedAtLimit = 0;
  for (const file of Array.from(fileList || [])) {
    if (draft.entries.length >= JOURNAL_MAX_MEDIA) { skippedAtLimit++; continue; }
    const type = normalizedMediaType(file.type, file.name);
    const kind = mediaKindOf(type);
    const displayName = sanitizeMediaName(file.name, kind);
    if (!kind) { problems.push(`「${displayName}」不是可添加的图片或视频。`); continue; }
    if (!file.size) { problems.push(`「${displayName}」是空文件，未添加。`); continue; }
    if (file.size > JOURNAL_MEDIA_MAX_BYTES) { problems.push(`「${displayName}」超过 200 MB，未添加。`); continue; }
    const blob = file.type.toLowerCase() === type ? file : file.slice(0, file.size, type);
    let previewUrl = '';
    try { previewUrl = URL.createObjectURL(blob); } catch (error) {
      problems.push(`「${displayName}」无法预览，未添加。`);
      continue;
    }
    draft.entries.push({
      id: uid('media'), kind, name: displayName, type, size: file.size, addedAt: Date.now(),
      pending: true, blob, previewUrl, loading: false, missing: false
    });
  }
  if (skippedAtLimit) problems.push(`每条记录最多添加 ${JOURNAL_MAX_MEDIA} 个附件，另有 ${skippedAtLimit} 个没有添加。`);
  renderJournalDraftMedia(draft);
  if (problems.length) showFormError('journalMediaError', problems.join(' '));
  else clearFormError('journalMediaError');
}

function journalMediaGalleryHtml(note) {
  const media = Array.isArray(note.media) ? note.media : [];
  if (!media.length) return '';
  return `<div class="journal-media-gallery ${media.length === 1 ? 'is-single' : ''}" aria-label="图片和视频附件">${media.map(m =>
    `<button type="button" class="journal-media-thumb is-loading" data-action="view-journal-media" data-date="${esc(note.date)}" data-media-id="${esc(m.id)}" aria-label="查看${m.kind === 'video' ? '视频' : '图片'}：${esc(m.name)}"><span class="journal-media-thumb-loading">正在读取…</span></button>`
  ).join('')}</div>`;
}

function hydrateJournalGallery(gen) {
  const buttons = [...document.querySelectorAll('#journalList .journal-media-thumb')];
  for (const btn of buttons) {
    const date = btn.dataset.date;
    const id = btn.dataset.mediaId;
    const note = journalEntryFor(date);
    const meta = note && Array.isArray(note.media) ? note.media.find(m => m.id === id) : null;
    const markMissing = () => {
      if (gen !== journalGalleryGen || !btn.isConnected) return;
      btn.classList.remove('is-loading');
      btn.classList.add('is-missing');
      const kindLabel = meta && meta.kind === 'video' ? '视频' : '图片';
      btn.innerHTML = `<span class="journal-media-thumb-fallback"><b>附件不在这台设备上</b><small>${kindLabel}不会随 JSON 备份迁移</small></span>`;
      btn.setAttribute('aria-label', `查看未保存的附件：${meta ? meta.name : '附件'}`);
    };
    if (!meta) { markMissing(); continue; }
    mediaGet(id).then(blob => {
      if (gen !== journalGalleryGen || !btn.isConnected) return;
      if (!blob) { markMissing(); return; }
      const url = URL.createObjectURL(blob);
      journalGalleryUrls.push(url);
      btn.classList.remove('is-loading');
      btn.classList.add('has-media');
      btn.innerHTML = meta.kind === 'video'
        ? `<video src="${url}" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video><span class="journal-video-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span>`
        : `<img src="${url}" alt="" loading="lazy" decoding="async">`;
    }).catch(error => {
      console.warn('读取附件预览失败', error);
      markMissing();
    });
  }
}

function hydrateJournalViewer(mediaId, token, meta) {
  mediaGet(mediaId).then(blob => {
    if (token !== journalViewerToken) return;
    const stage = $('journalViewerStage');
    if (!stage || !dialogEl().open) return;
    if (!blob) {
      stage.innerHTML = '<div class="journal-viewer-fallback"><b>没有在这台设备上找到这个附件</b><span>图片和视频只保存在添加它的设备里，不会随 JSON 备份迁移。原文件若还在设备上，可以重新编辑记录并添加一次。</span></div>';
      return;
    }
    journalViewerUrl = URL.createObjectURL(blob);
    const el = document.createElement(meta.kind === 'video' ? 'video' : 'img');
    el.className = 'journal-viewer-media';
    el.src = journalViewerUrl;
    if (meta.kind === 'video') {
      el.controls = true;
      el.autoplay = true;
      el.playsInline = true;
      el.preload = 'metadata';
      el.setAttribute('aria-label', meta.name);
    } else {
      el.alt = meta.name;
    }
    el.addEventListener('error', () => {
      if (token !== journalViewerToken || !el.isConnected) return;
      stage.innerHTML = `<div class="journal-viewer-fallback"><b>这个${meta.kind === 'video' ? '视频' : '图片'}暂时无法打开</b><span>可能是文件格式不受当前浏览器支持，或原文件已经损坏。可以尝试在手机相册或其他播放器里打开原文件。</span></div>`;
    });
    stage.replaceChildren(el);
  }).catch(error => {
    console.warn('打开附件失败', error);
    if (token !== journalViewerToken) return;
    const stage = $('journalViewerStage');
    if (stage) stage.innerHTML = '<div class="journal-viewer-fallback"><b>读取附件时出了点问题</b><span>请关闭后再试一次。</span></div>';
  });
}

function openJournalMediaViewer(date, mediaId) {
  const note = journalEntryFor(date);
  const meta = note && Array.isArray(note.media) ? note.media.find(m => m.id === mediaId) : null;
  if (!meta) { showToast('没有找到这个附件'); return; }
  const kindLabel = meta.kind === 'video' ? '视频' : '图片';
  openDialog(`查看${kindLabel}`, `<div class="journal-viewer" data-media-id="${esc(meta.id)}">
      <div class="journal-viewer-stage" id="journalViewerStage"><span class="journal-viewer-loading">正在读取…</span></div>
      <div class="journal-viewer-info"><strong>${esc(meta.name)}</strong><span>${kindLabel} · ${formatFileSize(meta.size)} · ${esc(formatDots(date))} 的记录</span></div>
    </div>
    <p class="form-hint journal-viewer-note">图片和视频只保存在这台设备里，不包含在 JSON 备份中。</p>
    <div class="dialog-actions"><button type="button" class="btn btn-primary" id="journalViewerClose">关闭</button></div>`);
  const token = journalViewerToken;
  $('journalViewerClose').addEventListener('click', closeDialog);
  hydrateJournalViewer(mediaId, token, meta);
}

function journalEntryFor(date) {
  return state.journal.find(n => n.date === date) || null;
}

function journalExcerpt(text, max = 96) {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('') + '…' : text;
}

function renderJournal() {
  const galleryGen = resetJournalGallery();
  const today = todayStr();
  const todayNote = journalEntryFor(today);
  $('journalCount').textContent = `${state.journal.length} 天`;
  $('journalWriteBtn').textContent = todayNote ? '编辑今天的记录' : '写今天的记录';
  const entries = state.journal.slice().sort((a, b) => b.date.localeCompare(a.date));
  if (!entries.length) {
    $('journalList').innerHTML = `<div class="journal-empty">
      <span class="journal-empty-mark" aria-hidden="true">✎</span>
      <strong>今天，有什么想记下的？</strong>
      <span class="journal-empty-date">${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日 · ${weekdayName(today)}</span>
    </div>`;
    return;
  }
  $('journalList').innerHTML = entries.map(note => {
    const dt = parseDate(note.date);
    const edited = note.updatedAt > note.createdAt + 60000;
    const relative = note.date === today ? ' · 今天' : (note.date === addDays(today, -1) ? ' · 昨天' : '');
    return `<article class="journal-card ${note.date === today ? 'is-today' : ''}" data-note-date="${esc(note.date)}">
      <header class="journal-card-head">
        <div class="journal-date">
          <span class="journal-daynum">${pad2(dt.getDate())}</span>
          <span class="journal-date-text"><strong>${dt.getMonth() + 1}月${dt.getDate()}日${relative}</strong><small>${dt.getFullYear()}年 · ${weekdayName(note.date)}</small></span>
        </div>
        <button type="button" class="journal-edit" data-action="edit-journal" data-date="${esc(note.date)}" aria-label="编辑 ${dt.getMonth() + 1}月${dt.getDate()}日 的记录">编辑</button>
      </header>
      ${note.title ? `<h3>${esc(note.title)}</h3>` : ''}
      <p class="journal-content">${esc(note.content)}</p>
      ${journalMediaGalleryHtml(note)}
      <footer class="journal-foot">写于 ${esc(formatTimeOfDay(note.createdAt))}${edited ? ' · 之后修改过' : ''}</footer>
    </article>`;
  }).join('');
  hydrateJournalGallery(galleryGen);
}

function openJournalDialog(date = todayStr()) {
  if (!isValidDateStr(date)) date = todayStr();
  const existing = journalEntryFor(date);
  const dt = parseDate(date);
  const isToday = date === todayStr();
  openDialog(existing ? '编辑这一天的记录' : (isToday ? '写下今天' : '补记这一天'), `<form id="journalForm" class="form-stack" novalidate>
    <div class="journal-date-banner">
      <span class="journal-banner-day">${pad2(dt.getDate())}</span>
      <span><strong>${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日</strong><small>${weekdayName(date)}${isToday ? ' · 今天' : ' · 每日记录'}</small></span>
    </div>
    <div class="form-field">
      <label class="form-label" for="journalTitleInput">小标题 <small>可不填</small></label>
      <input class="text-input" id="journalTitleInput" type="text" maxlength="60" placeholder="例如：终于弄懂中值定理" autocomplete="off" value="${esc(existing ? existing.title : '')}">
    </div>
    <div class="form-field">
      <label class="form-label" for="journalContentInput">这一天想记下的事 <small>必填</small></label>
      <textarea class="text-input journal-textarea" id="journalContentInput" rows="7" maxlength="5000" placeholder="今天学了什么、哪里卡住了、心情怎么样……写给自己看就好。" required>${esc(existing ? existing.content : '')}</textarea>
      <div class="journal-input-foot"><span>一天一篇，随时可以回来改</span><span id="journalCharCount"></span></div>
    </div>
    <div class="form-field journal-media-field">
      <div class="journal-media-head"><span class="form-label">图片 / 视频 <small>可不加</small></span><span class="journal-media-count" id="journalMediaCount" aria-live="polite">0 / ${JOURNAL_MAX_MEDIA}</span></div>
      <div class="journal-media-add" id="journalMediaAddBtn">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.2" cy="10" r="1.5"/><path d="M4 17l4.8-4.6 3.4 3 2.3-2 5.5 4.2"/></svg>
        <span>添加图片或视频</span>
        <input type="file" id="journalMediaInput" class="journal-media-input" accept="image/*,video/*" multiple aria-label="添加图片或视频" aria-describedby="journalMediaLimit">
      </div>
      <p class="journal-media-limit" id="journalMediaLimit">从相册选择，可多选 · 每条记录最多 ${JOURNAL_MAX_MEDIA} 个，单个不超过 200 MB</p>
      <ul class="journal-media-draft" id="journalMediaDraft" aria-label="已添加的图片和视频"></ul>
      <p class="form-error" id="journalMediaError" role="alert"></p>
    </div>
    <p class="form-hint">文字记录和图片 / 视频只保存在这台设备里。图片 / 视频不包含在 JSON 备份中。</p>
    <p class="form-error" id="journalError"></p>
    <div class="dialog-actions">
      ${existing ? '<button type="button" class="btn btn-danger" id="journalDelete">删除</button>' : '<button type="button" class="btn btn-soft" id="journalCancel">取消</button>'}
      <button type="submit" class="btn btn-primary">${existing ? '保存修改' : '记下来'}</button>
    </div>
  </form>`);

  const draft = {
    entries: existing && Array.isArray(existing.media)
      ? existing.media.map(m => ({ ...m, pending: false, loading: true, missing: false, previewUrl: '' }))
      : []
  };
  journalMediaDraft = draft;
  renderJournalDraftMedia(draft);
  hydrateJournalDraftMedia(draft);
  $('journalMediaInput').addEventListener('change', e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (journalMediaDraft !== draft) return;
    pickJournalMediaFiles(files, draft);
  });
  $('journalMediaDraft').addEventListener('click', e => {
    const btn = e.target.closest('[data-action="remove-journal-media"]');
    if (!btn || journalMediaDraft !== draft) return;
    const idx = draft.entries.findIndex(m => m.id === btn.dataset.mediaId);
    if (idx < 0) return;
    const removed = draft.entries.splice(idx, 1)[0];
    if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
    clearFormError('journalMediaError');
    renderJournalDraftMedia(draft);
  });

  const contentEl = $('journalContentInput');
  const countEl = $('journalCharCount');
  const updateCount = () => { countEl.textContent = `${contentEl.value.length} / 5000`; };
  updateCount();
  contentEl.addEventListener('input', () => { clearFormError('journalError'); updateCount(); });
  $('journalTitleInput').addEventListener('input', () => clearFormError('journalError'));
  if (existing) {
    $('journalDelete').addEventListener('click', () => {
      const attached = Array.isArray(existing.media) ? existing.media.length : 0;
      openConfirm({
        title: '删除这一天的记录',
        message: `要删除「<b>${dt.getMonth() + 1}月${dt.getDate()}日</b>」的这条记录吗？${attached ? `<br><br>记录里的 <b>${attached}</b> 个图片或视频附件也会一起删除。` : ''}<br><br>删除后无法恢复。`,
        confirmLabel: '确认删除',
        danger: true,
        onConfirm: async () => {
          const removed = journalEntryFor(date);
          const removedIds = mediaIdsOfNote(removed);
          const before = state.journal;
          state.journal = state.journal.filter(n => n.date !== date);
          if (!saveState()) { state.journal = before; renderAll(); return; }
          if (removedIds.length) {
            try { await mediaDeleteIds(removedIds); } catch (error) { console.warn('删除记录附件失败，稍后将重新清理。', error); }
          }
          renderAll();
          showToast('这一天的记录已删除');
        }
      });
    });
  } else {
    $('journalCancel').addEventListener('click', closeDialog);
  }
  let savingJournal = false;
  const submitBtn = $('journalForm').querySelector('button[type="submit"]');
  const submitLabel = submitBtn.textContent;
  $('journalForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (savingJournal) return;
    const content = contentEl.value.trim();
    const title = $('journalTitleInput').value.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!content) {
      showFormError('journalError', '写一点今天想留下的话吧。');
      contentEl.focus();
      return;
    }
    if (content.length > 5000) {
      showFormError('journalError', '最多写 5000 个字，挑最想记下的部分吧。');
      contentEl.focus();
      return;
    }
    const now = Date.now();
    const draftMeta = draft.entries.map(m => ({ id: m.id, kind: m.kind, name: m.name, type: m.type, size: m.size, addedAt: m.addedAt }));
    const newItems = draft.entries.filter(m => m.pending && m.blob).map(m => ({ id: m.id, blob: m.blob }));
    const keptIds = new Set(draftMeta.map(m => m.id));
    const oldMedia = existing && Array.isArray(existing.media) ? existing.media : [];
    const removedIds = oldMedia.filter(m => !keptIds.has(m.id)).map(m => m.id);
    let stagedIds = [];
    savingJournal = true;
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-busy', 'true');
    submitBtn.textContent = '正在保存…';
    clearFormError('journalError');
    try {
      if (newItems.length) {
        await mediaPutMany(newItems);
        stagedIds = newItems.map(item => item.id);
      }
      if (journalMediaDraft !== draft || !dialogEl().open) {
        if (stagedIds.length) await mediaDeleteIds(stagedIds).catch(error => console.warn('回滚未使用的附件失败', error));
        stagedIds = [];
        return;
      }
      const current = journalEntryFor(date);
      let newEntry = null;
      let beforeCurrent = null;
      if (current) {
        beforeCurrent = { ...current, media: Array.isArray(current.media) ? current.media.map(m => ({ ...m })) : null };
        current.title = title;
        current.content = content;
        current.updatedAt = Math.max(now, current.createdAt);
        if (draftMeta.length) current.media = draftMeta;
        else delete current.media;
      } else {
        newEntry = { id: uid('note'), date, title, content, createdAt: now, updatedAt: now };
        if (draftMeta.length) newEntry.media = draftMeta;
        state.journal.push(newEntry);
      }
      if (!saveState()) {
        if (current && beforeCurrent) {
          current.title = beforeCurrent.title;
          current.content = beforeCurrent.content;
          current.updatedAt = beforeCurrent.updatedAt;
          if (beforeCurrent.media) current.media = beforeCurrent.media;
          else delete current.media;
        } else if (newEntry) {
          state.journal = state.journal.filter(n => n !== newEntry);
        }
        if (stagedIds.length) await mediaDeleteIds(stagedIds).catch(error => console.warn('回滚未使用的附件失败', error));
        stagedIds = [];
        showFormError('journalError', '保存失败。请检查浏览器存储空间，或先导出备份后再试。');
        return;
      }
      if (removedIds.length) {
        mediaDeleteIds(removedIds).catch(error => console.warn('清理已移除的附件失败', error));
      }
      closeDialog();
      renderAll();
      showToast(existing ? '这一天的记录已更新' : (isToday ? '今天的事，已经记下了' : '这一天，已经补记好了'));
    } catch (error) {
      console.warn('保存每日记录或附件失败。', error);
      if (stagedIds.length) await mediaDeleteIds(stagedIds).catch(cleanError => console.warn('回滚未使用的附件失败', cleanError));
      if (journalMediaDraft === draft && dialogEl().open) {
        showFormError('journalError', error && error.name === 'QuotaExceededError' || error && error.name === 'MediaStorageUnavailable' || error && error.name === 'SecurityError' || error && error.name === 'InvalidStateError' || error && error.name === 'NotSupportedError'
          ? mediaFailureMessage(error)
          : (newItems.length ? mediaFailureMessage(error) : '保存失败，请稍后再试。'));
      }
    } finally {
      savingJournal = false;
      if (submitBtn.isConnected) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
        submitBtn.textContent = submitLabel;
      }
    }
  });
  setTimeout(() => { if ($('journalTitleInput') && !existing) $('journalTitleInput').focus(); }, 40);
}

/* ---------- 日历 ---------- */
function renderCalendar() {
  const y = ui.calYear;
  const m = ui.calMonth;
  const ym = monthKey(y, m);
  const today = todayStr();
  $('calMonthLabel').textContent = `${y}年${m}月`;
  const allTotals = dayTotalsMap();

  let monthSec = 0;
  let monthDays = 0;
  for (const [d, sec] of allTotals.entries()) {
    if (d.startsWith(ym + '-')) {
      monthSec += sec;
      if (sec > 0) monthDays++;
    }
  }
  $('calTotal').textContent = formatCompact(monthSec);
  $('calDays').textContent = `${monthDays} 天`;
  const streak = currentStreak();
  $('calStreak').textContent = `${streak} 天`;
  $('calStreak').title = '截至今天的连续学习天数；今天还没学的话，从昨天往前算。';

  const firstOffset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const totalCells = Math.ceil((firstOffset + daysInMonth(y, m)) / 7) * 7;
  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(y, m - 1, 1 - firstOffset + i);
    const ds = dateStr(dt);
    const inMonth = dt.getFullYear() === y && dt.getMonth() === m - 1;
    const sec = allTotals.get(ds) || 0;
    const cls = ['cal-cell'];
    if (!inMonth) cls.push('other-month');
    const lv = levelClass(sec);
    if (lv) cls.push(lv);
    if (inMonth && journalEntryFor(ds)) cls.push('has-journal');
    if (ds === today) cls.push('today');
    if (ds === ui.calSelected) cls.push('selected');
    const hasNote = inMonth && !!journalEntryFor(ds);
    const aria = `${dt.getMonth() + 1}月${dt.getDate()}日 ${WEEKDAYS[dt.getDay()]}，${sec > 0 ? '已学 ' + formatCompact(sec) : '没有学习记录'}${hasNote ? '，有每日记录' : ''}`;
    cells.push(`<button type="button" class="${cls.join(' ')}" ${inMonth ? '' : 'disabled'} data-date="${ds}" aria-label="${esc(aria)}" aria-pressed="${ds === ui.calSelected}">
      <span class="dnum">${dt.getDate()}</span>${sec > 0 ? `<span class="dtime">${formatCellDuration(sec)}</span>` : ''}
    </button>`);
  }
  $('calGrid').innerHTML = cells.join('');

  /* 选中日期的明细 */
  const sel = ui.calSelected;
  const selDate = parseDate(sel);
  const daySessions = state.sessions.filter(s => sessionDay(s) === sel);
  const daySec = sum(daySessions.map(s => s.durationSec));
  let detail = `<div class="dd-head">
    <div><b>${selDate.getMonth() + 1}月${selDate.getDate()}日</b><span>${weekdayName(sel)}</span></div>
    <strong>${esc(formatCompact(daySec))}</strong>
  </div>`;
  if (!daySessions.length) {
    detail += `<p class="dd-empty">${sel === today ? '今天还没有学习记录。从一小段开始吧，哪怕只有 10 分钟。' : '这一天还没有学习记录。空白也是节奏的一部分。'}</p>`;
  } else {
    const rows = state.subjects.map(sub => ({
      subject: sub,
      sec: sum(daySessions.filter(s => s.subjectId === sub.id).map(s => s.durationSec))
    })).filter(x => x.sec > 0);
    detail += `<div class="dd-rows">${rows.map(x => {
      const st = subjectStyle(x.subject);
      return `<div class="dd-row">
        <span class="dd-name"><i style="background:${st.color};"></i><span>${esc(x.subject.name)}</span></span>
        <span class="dd-bar"><i style="width:${Math.max(2, (x.sec / daySec) * 100)}%;background:${st.color};"></i></span>
        <span class="dd-dur">${esc(formatCompact(x.sec))}</span>
      </div>`;
    }).join('')}</div>`;
    const countdownCount = daySessions.filter(s => s.kind !== 'stopwatch' && s.mode !== 'stopwatch').length;
    const stopwatchCount = daySessions.length - countdownCount;
    const parts = [];
    if (countdownCount) parts.push(`倒计时 ${countdownCount} 次`);
    if (stopwatchCount) parts.push(`正计时 ${stopwatchCount} 次`);
    detail += `<div class="dd-foot">
      <span>${parts.join(' · ')}</span>
      <button type="button" class="dd-link" data-action="day-records" data-date="${sel}">查看当天 ${daySessions.length} 条学习记录 →</button>
    </div>`;
  }
  const note = journalEntryFor(sel);
  detail += `<div class="dd-journal ${note ? 'has-note' : ''}">
    ${note ? `<div class="dd-journal-head"><span class="dd-journal-label">${esc(note.title || '这一天的记录')}</span><span class="dd-journal-time">${esc(formatTimeOfDay(note.createdAt))}</span></div>
      <p class="dd-journal-text">${esc(journalExcerpt(note.content, 110))}</p>` : ''}
    <button type="button" class="dd-journal-btn" data-action="day-journal" data-date="${sel}">${note ? '编辑这天的记录 ✎' : (sel === today ? '＋ 记下今天的事' : '＋ 给这一天补一条记录')}</button>
  </div>`;
  $('dayDetail').innerHTML = detail;
}

function shiftCalendarMonth(delta) {
  let y = ui.calYear;
  let m = ui.calMonth + delta;
  if (m < 1) { m = 12; y--; }
  if (m > 12) { m = 1; y++; }
  ui.calYear = y;
  ui.calMonth = m;
  const today = todayStr();
  const ym = monthKey(y, m);
  if (today.startsWith(ym + '-')) {
    ui.calSelected = today;
  } else {
    const totals = dayTotalsMap();
    let pick = `${ym}-01`;
    for (let d = daysInMonth(y, m); d >= 1; d--) {
      const ds = `${ym}-${pad2(d)}`;
      if ((totals.get(ds) || 0) > 0) { pick = ds; break; }
    }
    ui.calSelected = pick;
  }
  renderCalendar();
}

/* ---------- 导航与整体渲染 ---------- */
function switchView(name, { keepScroll = false } = {}) {
  if (!VIEWS.includes(name)) name = 'today';
  if (isFocusLocked() && !$('timerView').hidden) {
    openFocusLeaveGuard();
    return false;
  }
  ui.view = name;
  for (const v of VIEWS) {
    const el = $(`view-${v}`);
    if (el) el.hidden = v !== name;
  }
  document.querySelectorAll('#tabbar .tab').forEach(tab => {
    const active = tab.dataset.view === name;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  if (!keepScroll) window.scrollTo(0, 0);
  return true;
}

function renderAll() {
  renderToday();
  renderPlan();
  renderStats();
  renderCalendar();
  renderJournal();
  renderSettings();
  updateTimerUI();
}

/* ---------- 主循环 ---------- */
function tick() {
  const now = Date.now();
  const today = todayStr();
  if (today !== ui.lastDay) {
    ui.lastDay = today;
    const moved = carryOverTasks(today);
    const d = new Date();
    Object.assign(ui, freshStatsUI(today));
    ui.calYear = d.getFullYear();
    ui.calMonth = d.getMonth() + 1;
    ui.calSelected = today;
    saveState();
    renderAll();
    if (moved > 0) showToast(`昨天没做完的 ${moved} 项，已经带到今天`);
  }
  const t = state.timer;
  if (t && !t.running && t.pausedAt && pauseBudgetRemaining(t, now) <= 0) {
    resumeExpiredPause(now);
  }
  if (NATIVE && !NATIVE.isForeground()) return;
  if (t && t.running && t.kind !== 'stopwatch') {
    const elapsed = timerElapsedMs(t, now);
    if (elapsed >= t.targetSec * 1000) {
      if (t.phase === 'break') completeBreak(t);
      else completeFocus(t);
    }
  }
  updateTimerUI(Date.now());
}

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  const dlg = $('dialog');
  $('dialogClose').addEventListener('click', closeDialog);
  dlg.addEventListener('click', e => {
    if (e.target === dlg && !dialogPersistent) closeDialog();
  });
  dlg.addEventListener('cancel', e => {
    if (dialogPersistent) {
      e.preventDefault();
      showToast('还在专注中。想休息一下，可以点「继续专注」后按暂停。', 2800);
    }
  });
  dlg.addEventListener('close', () => { cleanupJournalMediaDraft(); cleanupJournalMediaViewer(); syncScrollLock(); });

  $('tabbar').addEventListener('click', e => {
    const tab = e.target.closest('.tab[data-view]');
    if (!tab) return;
    switchView(tab.dataset.view);
  });

  $('countdownCard').addEventListener('click', openExamDialog);
  $('examSetting').addEventListener('click', openExamDialog);
  $('focusSetting').addEventListener('click', () => openMinutesDialog('focusMinutes'));
  $('breakSetting').addEventListener('click', () => openMinutesDialog('breakMinutes'));

  $('quoteRefresh').addEventListener('click', () => {
    const today = todayStr();
    state.ui.quoteOffset[today] = ((Number(state.ui.quoteOffset[today]) || 0) + 1) % 1000;
    saveState();
    renderToday();
  });

  $('addTaskBtn').addEventListener('click', () => openTaskDialog());
  $('startStudyBtn').addEventListener('click', openPlanPicker);
  $('todayTasks').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'add') {
      openTaskDialog();
      return;
    }
    const card = btn.closest('[data-task-id]');
    if (!card) return;
    const taskId = card.dataset.taskId;
    if (action === 'toggle') toggleTask(taskId);
    else if (action === 'edit') openTaskDialog(taskId);
  });

  $('addPlanBtn').addEventListener('click', () => openPlanDialog());
  $('planList').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'add-plan-empty') { openPlanDialog(); return; }
    if (action === 'toggle-group') {
      const id = btn.dataset.group;
      state.ui.collapsed[id] = !state.ui.collapsed[id];
      saveState();
      renderPlan();
    } else if (action === 'add-plan-subject') {
      openPlanDialog({ subjectId: btn.dataset.subject });
    } else if (action === 'edit-plan') {
      openPlanDialog({ planId: btn.dataset.plan });
    } else if (action === 'start-plan') {
      const plan = state.fixedPlans.find(p => p.id === btn.dataset.plan);
      if (plan) openStartDialog({ planId: plan.id });
    }
  });
  $('planList').addEventListener('pointerdown', startPlanSort);
  $('planList').addEventListener('keydown', onPlanSortKeydown);
  $('planList').addEventListener('lostpointercapture', e => {
    if (planSort && e.pointerId === planSort.pointerId) finishPlanSort(e, true);
  });
  window.addEventListener('pointermove', movePlanSort, { passive: false });
  window.addEventListener('pointerup', e => finishPlanSort(e, false));
  window.addEventListener('pointercancel', e => finishPlanSort(e, true));
  window.addEventListener('blur', () => { if (planSort) finishPlanSort(null, true); });

  $('statsPrev').addEventListener('click', () => shiftStatsAnchor(-1));
  $('statsNext').addEventListener('click', () => shiftStatsAnchor(1));
  $('rangeTabs').addEventListener('click', e => {
    const btn = e.target.closest('button[data-range]');
    if (!btn) return;
    if (ui.statsRange !== btn.dataset.range) {
      ui.statsRange = btn.dataset.range;
      renderStats();
    }
  });
  $('rangeTabs').addEventListener('keydown', e => {
    const current = e.target.closest('button[data-range]');
    if (!current) return;
    const tabs = [...$('rangeTabs').querySelectorAll('button[data-range]')];
    const index = tabs.indexOf(current);
    let next = index;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  });
  $('statsCustomStart').addEventListener('input', () => setStatsCustomError(''));
  $('statsCustomEnd').addEventListener('input', () => setStatsCustomError(''));
  $('statsCustomForm').addEventListener('submit', e => {
    e.preventDefault();
    const start = $('statsCustomStart').value;
    const end = $('statsCustomEnd').value;
    if (!isValidDateStr(start) || !isValidDateStr(end)) {
      setStatsCustomError('请选择开始日期和结束日期。');
      return;
    }
    if (start > end) {
      setStatsCustomError('开始日期不能晚于结束日期，请重新选择。');
      return;
    }
    if (dayNumber(end) - dayNumber(start) + 1 > STATS_MAX_CUSTOM_DAYS) {
      setStatsCustomError('自定义范围最长 10 年，请缩小日期范围。');
      return;
    }
    setStatsCustomError('');
    ui.statsCustomStart = start;
    ui.statsCustomEnd = end;
    ui.statsRange = 'custom';
    renderStats();
  });
  $('allRecordsBtn').addEventListener('click', () => openRecordsDialog());

  $('calPrev').addEventListener('click', () => shiftCalendarMonth(-1));
  $('calNext').addEventListener('click', () => shiftCalendarMonth(1));
  $('calGrid').addEventListener('click', e => {
    const cell = e.target.closest('.cal-cell');
    if (!cell || cell.disabled) return;
    ui.calSelected = cell.dataset.date;
    renderCalendar();
  });
  $('dayDetail').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'day-records') openRecordsDialog(btn.dataset.date);
    else if (btn.dataset.action === 'day-journal') openJournalDialog(btn.dataset.date);
  });

  $('journalWriteBtn').addEventListener('click', () => openJournalDialog());
  $('journalList').addEventListener('click', e => {
    const mediaBtn = e.target.closest('[data-action="view-journal-media"]');
    if (mediaBtn) { openJournalMediaViewer(mediaBtn.dataset.date, mediaBtn.dataset.mediaId); return; }
    const btn = e.target.closest('[data-action="edit-journal"]');
    if (btn) openJournalDialog(btn.dataset.date);
  });

  $('subjectChips').addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.action === 'add-subject') openSubjectDialog();
    else if (btn.dataset.subject) openSubjectDialog(btn.dataset.subject);
  });
  $('androidReminderSlot').addEventListener('click', e => {
    const btn = e.target.closest('[data-native-action]');
    if (!btn || !NATIVE) return;
    const action = btn.dataset.nativeAction;
    if (action === 'notifications') NATIVE.requestNotifications();
    else if (action === 'exact') NATIVE.openExactAlarmSettings();
    else if (action === 'fullscreen') NATIVE.openFullScreenSettings();
    else if (action === 'battery') NATIVE.openBatterySettings();
    else if (action === 'autostart') NATIVE.openAutoStartSettings();
    else if (action === 'details') NATIVE.openAppDetails();
    else if (action === 'strict-overlay') NATIVE.openStrictOverlaySettings();
    else if (action === 'strict-accessibility') NATIVE.openStrictAccessibilitySettings();
    else if (action === 'refresh') window.refreshNativeReminderUI();
  });

  $('exportBtn').addEventListener('click', exportBackup);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) await handleImportFile(file);
  });

  $('miniTimer').addEventListener('click', openTimerView);
  $('timerBackBtn').addEventListener('click', () => {
    if (isFocusLocked()) openFocusLeaveGuard();
    else closeTimerView();
  });
  $('timerInfoBtn').addEventListener('click', () => {
    if (NATIVE) {
      openInfoDialog('计时说明', `每一段计时从「计划」里的一项开始，开始前可以选正计时或倒计时；倒计时分钟数每次可自定义，并会记住上次的选择。<br><br><b>专注时留在这一页：</b>专注运行中，应用只显示计时页。按返回键或尝试切到其他页面，会弹出「专注还在继续」；切到后台时，严格专注守护会显示全屏屏障并强制带回计时页。若手机系统限制后台拉起，重新打开应用时也会看到它，再选择「继续专注」或「结束本次学习」。休息不锁定，可随时离开。<br><br><b>暂停规则：</b>点「暂停」可短暂离开；每次计时的多次暂停合计最多 3 分钟，暂停期间不计时。这 3 分钟是这一次计时的总额度，不会每次暂停重新给；额度用完会自动回到计时页并继续计时。安卓 App 在专注暂停期间会让严格专注守护保持待命：额度到点直接切回全屏拦截，强制返回计时页并自动继续，而不只是发一条提醒。休息暂停不会强制锁屏。悬浮窗、严格专注辅助功能或系统后台限制仍可能影响最后一步，详见设置。<br><br>正计时需点「结束」保存；倒计时到点自动记入学习记录。倒计时和休息到点由安卓系统在后台发通知、响铃震动并尝试亮屏，不需要一直亮屏。请到「设置」开启通知、精确闹钟和全屏通知，小米手机还建议允许自启动、省电设为无限制。权限缺失、系统限制或其他应用抢占提醒时，回应用后会按实际时间续上或结算。`);
    } else {
      openInfoDialog('计时说明', `每一段计时从「计划」里的一项开始，开始前可以选正计时或倒计时；倒计时分钟数每次可自定义，并会记住上次的选择。<br><br><b>专注时留在这一页：</b>专注运行中，应用内只显示计时页；点返回或页面内的其他入口，会弹出「专注还在继续」。切到其他标签页或窗口后回来，也会弹出同一个确认。可以回到书桌，或选择「结束本次学习」后保存/放弃这一段。休息不锁定，可随时离开。<br><br><b>暂停规则：</b>点「暂停」可短暂离开；每次计时的多次暂停合计最多 3 分钟，暂停期间不计时。额度用完会自动回到计时页并继续计时（离开太久时，以原本应当到期的那一刻为准续上）。<br><br>正计时需点「结束」保存；倒计时到点自动记入学习记录。浏览器地址栏、Home 键、切换应用、关闭标签或锁屏无法被网页锁住；页面在后台时先暂停，回来后按实际时间续上或结算。手机浏览器不一定能准时响铃，重要的时候，请让这个页面留在屏幕上。`);
    }
  });
  $('timerToggleBtn').addEventListener('click', toggleTimer);
  $('timerEndBtn').addEventListener('click', () => {
    if (!state.timer) return;
    if (state.timer.phase === 'break') skipBreak();
    else openEndDialog();
  });
  window.addEventListener('popstate', () => {
    if (!isFocusLocked()) return;
    syncFocusHistory();
    openFocusLeaveGuard();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tick();
      syncWakeLock();
      if (NATIVE) window.refreshNativeReminderUI();
      if (!NATIVE && focusReturnGuardPending) {
        focusReturnGuardPending = false;
        if (isFocusLocked()) openFocusLeaveGuard();
      }
    } else if (!NATIVE && isFocusLocked()) {
      // 安卓端由 Activity 的 onUserLeaveHint 区分真正切走与息屏；浏览器只能作页面返回提示。
      focusReturnGuardPending = true;
    }
  });
}

/* ---------- 启动 ---------- */
function boot() {
  const now = new Date();
  const today = todayStr();
  Object.assign(ui, freshStatsUI(today));
  ui.calYear = now.getFullYear();
  ui.calMonth = now.getMonth() + 1;
  ui.calSelected = today;
  ui.lastDay = today;
  const movedOnBoot = carryOverTasks(today);
  if (movedOnBoot || state.timer) saveState();

  bindEvents();
  if (NATIVE) {
    refreshNativeStatus();
    nativeScheduleTimer({ quiet: true });
  }
  renderAll();
  switchView('today', { keepScroll: true });
  if (!NATIVE && !('wakeLock' in navigator)) {
    wakeLockWarning = '这个浏览器可能无法保持屏幕常亮，请留意剩余时间';
  }
  paintTimerHint();
  tick();
  if (isFocusLocked()) openTimerView();
  else if (NATIVE) syncFocusMode();
  setInterval(tick, 250);
  if (movedOnBoot > 0) {
    setTimeout(() => showToast(`有 ${movedOnBoot} 项昨天没做完的任务，已经带到今天`), 350);
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service worker 注册失败', error));
    });
  }
}

boot();
