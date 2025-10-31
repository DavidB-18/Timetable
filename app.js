/* === Timetable Manager — app.js ===
 - Interactive Mon-Fri grid
 - Dark mode toggle (localStorage)
 - Multi-department add/remove (pills)
 - Auto CAPS for course code & departments
 - Random placement respecting duration & preventing lecturer/venue double-booking
 - Click cell -> view/edit/delete modal
 - Editable time labels (double-click) & Add Time Slot button
*/

// ---------- Config / Timeslots ----------
// Make SLOTS mutable so we can add/edit slots dynamically
let SLOTS = [
  { id: 's1', label: '08:15 - 10:15', minutes: 120 },
  { id: 's2', label: '10:15 - 12:15', minutes: 120 },
  { id: 's3', label: '13:00 - 14:00', minutes: 60 },
  { id: 's4', label: '14:00 - 16:00', minutes: 120 },
  { id: 's5', label: '16:00 - 18:00', minutes: 120 },
];

const DAYS = ['Mon','Tue','Wed','Thu','Fri'];

// Data models
let departments = ['COMPUTER SCIENCE','MATHEMATICS','PHYSICS','CHEMISTRY'];
let timetable = {}; // key = `${day}_${slotId}` -> value = courseInstance
let issues = [];

// DOM refs
const deptSelect = document.getElementById('deptSelect');
const addDeptBtn = document.getElementById('addDeptBtn');
const selectedDeptsWrap = document.getElementById('selectedDepts');
const form = document.getElementById('addCourseForm');
const issuesList = document.getElementById('issuesList');
const gridBody = document.getElementById('gridBody');
const themeToggle = document.getElementById('themeToggle');
const clearTimetableBtn = document.getElementById('clearTimetable');
const exportJSONBtn = document.getElementById('exportJSON');
const importJSONBtn = document.getElementById('importJSONBtn');
const importJsonInput = document.getElementById('importJsonInput');

const modal = document.getElementById('cellModal');
const modalBody = document.getElementById('modalBody');
const modalTitle = document.getElementById('modalTitle');
const closeModalBtn = document.getElementById('closeModal');

let selectedDeptSet = new Set();

// --------- Initialization ----------
function init(){
  // theme
  const theme = localStorage.getItem('tm_theme') || 'light';
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  themeToggle.textContent = theme === 'dark' ? '☀️' : '🌙';

  // fill department select
  refreshDeptSelect();

  // build grid
  buildGrid();

  // add Add Time Slot button to grid header (only once)
  addTimeSlotButton();

  // attach events
  addDeptBtn.addEventListener('click', onAddDept);
  deptSelect.addEventListener('change', onSelectDept);
  form.addEventListener('submit', onAddCourse);
  document.getElementById('clearFormBtn')?.addEventListener('click', () => form.reset());
  themeToggle.addEventListener('click', toggleTheme);
  clearTimetableBtn.addEventListener('click', clearTimetable);
  exportJSONBtn.addEventListener('click', exportJSON);
  importJSONBtn.addEventListener('click', () => importJsonInput.click());
  importJsonInput.addEventListener('change', handleImportFile);
  closeModalBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if(e.target === modal) closeModal(); });

  renderIssues();
}

function addTimeSlotButton(){
  // inject a small Add Time Slot button into the .grid-header area if not present
  const gridHeader = document.querySelector('.grid-header');
  if(!gridHeader) return;
  if(document.getElementById('addTimeSlotBtn')) return; // already added

  const wrapper = document.createElement('div');
  wrapper.style.marginLeft = '12px';
  const btn = document.createElement('button');
  btn.id = 'addTimeSlotBtn';
  btn.className = 'muted';
  btn.textContent = '+ Add Time Slot';
  btn.title = 'Add a new time slot (creates a new row)';
  btn.addEventListener('click', onAddTimeSlot);
  wrapper.appendChild(btn);

  // append to .grid-header (keeps existing structure)
  const actions = gridHeader.querySelector('.grid-actions');
  if(actions) {
    actions.parentNode.insertBefore(wrapper, actions.nextSibling);
  } else {
    gridHeader.appendChild(wrapper);
  }
}

function refreshDeptSelect(){
  deptSelect.innerHTML = `<option value="">-- select department --</option>`;
  departments.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = d;
    deptSelect.appendChild(opt);
  });
}

function buildGrid(){
  gridBody.innerHTML = '';
  SLOTS.forEach(slot => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.className = 'time-label';
    th.textContent = slot.label;
    th.dataset.slot = slot.id;
    // double-click to edit the time label (and minutes)
    th.addEventListener('dblclick', () => {
      const newLabel = prompt('Edit slot label (e.g. 08:00 - 09:00)', slot.label);
      if(newLabel === null) return; // cancelled
      const minutesStr = prompt('Enter slot duration in minutes (e.g. 60 or 120)', String(slot.minutes));
      const minutes = parseInt(minutesStr, 10);
      slot.label = newLabel.trim() || slot.label;
      if(!Number.isNaN(minutes) && minutes > 0) slot.minutes = minutes;
      // rebuild grid (preserves timetable entries keyed by slot.id)
      buildGrid();
      renderTimetable();
      renderIssues();
    });
    tr.appendChild(th);

    DAYS.forEach(day => {
      const td = document.createElement('td');
      td.dataset.day = day;
      td.dataset.slot = slot.id;
      td.addEventListener('click', () => onCellClick(day, slot.id));
      // create container for course cards
      const inner = document.createElement('div');
      inner.className = 'cell-inner';
      td.appendChild(inner);
      tr.appendChild(td);
    });

    gridBody.appendChild(tr);
  });
  renderTimetable();
}

// ---------- UI: Dept pills ----------
function onAddDept(){
  const name = prompt('Enter new department name (will be saved in ALL CAPS):');
  if(!name) return;
  const up = name.trim().toUpperCase();
  if(!up) return;
  if(!departments.includes(up)){
    departments.push(up);
    refreshDeptSelect();
    selectDept(up);
  } else {
    selectDept(up);
  }
}

function onSelectDept(){
  const val = deptSelect.value;
  if(!val) return;
  selectDept(val);
  deptSelect.value = '';
}

function selectDept(deptName){
  selectedDeptSet.add(deptName);
  renderSelectedDepts();
}

function renderSelectedDepts(){
  selectedDeptsWrap.innerHTML = '';
  if(selectedDeptSet.size === 0){
    selectedDeptsWrap.innerHTML = `<div class="dept-pill" style="background:transparent;color:var(--muted);font-weight:600">No department selected</div>`;
    return;
  }
  selectedDeptSet.forEach(d => {
    const pill = document.createElement('div');
    pill.className = 'dept-pill';
    pill.innerHTML = `<span>${d}</span><button data-dept="${d}">✕</button>`;
    pill.querySelector('button').addEventListener('click', (e) => {
      selectedDeptSet.delete(e.target.dataset.dept);
      renderSelectedDepts();
    });
    selectedDeptsWrap.appendChild(pill);
  });
}

// ---------- Add Course & Placement ----------
function onAddCourse(e){
  e.preventDefault();
  // gather values and normalize
  const courseCodeInput = document.getElementById('courseCode');
  const courseCode = courseCodeInput.value.trim().toUpperCase();
  const lecturer = document.getElementById('lecturer').value.trim(); // case-sensitive warning
  const venue = document.getElementById('venue').value.trim().toUpperCase();
  const level = document.getElementById('level').value;
  let duration = document.getElementById('duration').value;
  let lecturesPerWeek = document.getElementById('lecturesPerWeek').value;

  if (!courseCode || !lecturer || !venue || !level || selectedDeptSet.size === 0){
    alert('Please fill required fields and select at least one department.');
    return;
  }

  // normalize random choices
  if(duration === 'random'){
    duration = (Math.random() < 0.5) ? '60' : '120';
  }
  duration = Number(duration);

  if(lecturesPerWeek === 'random'){
    lecturesPerWeek = Math.floor(Math.random()*3)+1;
  }
  lecturesPerWeek = Number(lecturesPerWeek);

  // create course object
  const course = {
    courseCode, lecturer, venue, level,
    durationMinutes: duration,
    lecturesPerWeek,
    departments: Array.from(selectedDeptSet)
  };

  // attempt placement: try to place `lecturesPerWeek` times on different day-slot combinations
  const placements = [];
  const tried = new Set();
  let attempts = 0;
  for(let i=0;i<lecturesPerWeek;i++){
    let placed = false;
    let localAttempts = 0;
    while(!placed && localAttempts < 200){
      localAttempts++;
      attempts++;
      // pick random day and random slot that fits duration
      const day = DAYS[Math.floor(Math.random()*DAYS.length)];
      // pick slot that has minutes >= duration
      const candidates = SLOTS.filter(s => s.minutes >= duration);
      // if no candidate slots, break
      if(candidates.length === 0){
        issues.push(`No available slot fits duration for ${course.courseCode}`);
        break;
      }
      const slot = candidates[Math.floor(Math.random()*candidates.length)];
      const key = `${day}_${slot.id}`;
      if(tried.has(`${i}_${key}`)) continue;

      // check availability constraints: no same venue or lecturer at same slot
      const existing = timetable[key];
      if(existing){
        // conflict — skip
        tried.add(`${i}_${key}`);
        continue;
      }

      // Also ensure lecturer not scheduled elsewhere same slot across whole timetables
      const lecturerConflict = checkLecturerConflict(day, slot.id, course.lecturer);
      if(lecturerConflict){
        tried.add(`${i}_${key}`);
        continue;
      }

      // Ok place
      const inst = {
        id: `${course.courseCode}_${Date.now()}_${i}`,
        courseCode: course.courseCode,
        lecturer: course.lecturer,
        venue: course.venue,
        level: course.level,
        departments: course.departments,
        durationMinutes: course.durationMinutes,
        generated: true
      };
      timetable[key] = inst;
      placements.push({ day, slotId: slot.id, inst });
      placed = true;
    }
    if(!placed){
      issues.push(`Could not place ${course.courseCode} (one instance). Please use manual edit.`);
    }
  }

  // update UI
  renderTimetable();
  renderIssues();

  // reset form & de-select departments
  form.reset();
  selectedDeptSet.clear();
  renderSelectedDepts();
}

// check lecturer conflict
function checkLecturerConflict(day, slotId, lecturer){
  const key = `${day}_${slotId}`;
  const item = timetable[key];
  if(item && item.lecturer === lecturer) return true;
  return false;
}

// ---------- Render Timetable ----------
function renderTimetable(){
  // clear all cells
  document.querySelectorAll('#timetableGrid td').forEach(td => {
    td.querySelector('.cell-inner').innerHTML = '';
  });

  // populate
  for(const key in timetable){
    const [day, slotId] = key.split('_');
    const td = document.querySelector(`#timetableGrid td[data-day="${day}"][data-slot="${slotId}"]`);
    if(!td) continue;
    const inst = timetable[key];
    const card = document.createElement('div');
    card.className = 'course-card ok';
    card.dataset.key = key;
    // basic conflict detection: if venue or lecturer duplicates anywhere same slot -> conflict style
    const hasConflict = detectConflictForInstance(day, slotId, inst);
    card.className = hasConflict ? 'course-card conflict' : 'course-card ok';

    /* display in strict vertical order: course name, venue, lecturer */
    card.innerHTML = `
      <span class="course-title">${inst.courseCode}</span>
      <span class="course-meta">${inst.venue}</span>
      <span class="course-meta">${inst.lecturer}</span>
      <span class="course-meta" style="font-weight:600">${inst.departments.join(', ')} • ${inst.level}</span>
    `;
    card.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openModalForKey(key);
    });

    td.querySelector('.cell-inner').appendChild(card);
  }
}

// detect conflicts: same lecturer or venue in same slot across days? we only check same slot across whole timetable
function detectConflictForInstance(day, slotId, inst){
  // check entire timetable for another item with same slot and same lecturer or venue (excluding itself)
  for(const k in timetable){
    if(k === `${day}_${slotId}`) continue;
    // if same slot id but different day -> not conflict; we only flag exact same day+slot double place (we prevented that).
  }
  // double-check: search same day+slot for duplicates (shouldn't happen)
  let countSameSlot = 0;
  for(const d of DAYS){
    const key = `${d}_${slotId}`;
    if(timetable[key] && (timetable[key].lecturer === inst.lecturer || timetable[key].venue === inst.venue)){
      // only conflict if day is same (we already ensured unique per cell)
    }
  }
  // For UI we return false (no complex cross-faculty check implemented in this prototype)
  return false;
}

// ---------- Cell interactions ----------
function onCellClick(day, slotId){
  const key = `${day}_${slotId}`;
  const content = timetable[key];
  openModalForKey(key);
}

function openModalForKey(key){
  modalTitle.textContent = `Slot: ${key.replace('_',' @ ')}`;
  modalBody.innerHTML = '';

  const [day, slotId] = key.split('_');
  const slot = SLOTS.find(s => s.id === slotId);
  const cell = timetable[key];

  if(!cell){
    // empty slot -> show quick add option
    modalBody.innerHTML = `<p>Empty slot (${day} • ${slot.label}).</p>
      <p><button id="quickAddBtn" class="primary">Quick add course here</button></p>`;
    document.getElementById('quickAddBtn').addEventListener('click', () => quickAddToSlot(day, slotId));
  } else {
    // show details and actions: edit or delete
    const html = `
      <div style="margin-bottom:8px"><strong>${cell.courseCode}</strong></div>
      <div style="font-size:13px; color:var(--muted)"><strong>Venue:</strong> ${cell.venue}</div>
      <div style="font-size:13px; color:var(--muted)"><strong>Lecturer:</strong> ${cell.lecturer}</div>
      <div style="font-size:13px; color:var(--muted)"><strong>Departments:</strong> ${cell.departments.join(', ')}</div>
      <div style="margin-top:10px; display:flex; gap:8px;">
        <button id="editSlotBtn" class="primary">Edit</button>
        <button id="deleteSlotBtn" class="muted">Delete</button>
      </div>
    `;
    modalBody.innerHTML = html;

    document.getElementById('deleteSlotBtn').addEventListener('click', () => {
      if(confirm('Delete this slot?')){
        delete timetable[key];
        renderTimetable();
        renderIssues();
        closeModal();
      }
    });

    document.getElementById('editSlotBtn').addEventListener('click', () => {
      openEditFormInModal(key);
    });
  }

  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');
}

function quickAddToSlot(day, slotId){
  // open a small prefilled add form inside modal
  modalBody.innerHTML = `
    <form id="quickAddForm">
      <div style="margin-bottom:8px"><label>Course Code</label><input id="q_courseCode" required /></div>
      <div style="margin-bottom:8px"><label>Lecturer (case sensitive)</label><input id="q_lecturer" required /></div>
      <div style="margin-bottom:8px"><label>Venue</label><input id="q_venue" required /></div>
      <div style="display:flex; gap:8px"><button type="submit" class="primary">Add</button><button id="qCancel" type="button" class="muted">Cancel</button></div>
    </form>
  `;
  document.getElementById('qCancel').addEventListener('click', closeModal);
  document.getElementById('quickAddForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const courseCode = document.getElementById('q_courseCode').value.trim().toUpperCase();
    const lecturer = document.getElementById('q_lecturer').value.trim();
    const venue = document.getElementById('q_venue').value.trim().toUpperCase();

    if(!courseCode || !lecturer || !venue) { alert('fill fields'); return; }

    const inst = {
      id: `${courseCode}_${Date.now()}`,
      courseCode, lecturer, venue,
      departments: ['MANUAL'],
      level: 'N/A',
      durationMinutes: SLOTS.find(s=>s.id===slotId).minutes,
      generated: false
    };
    timetable[`${day}_${slotId}`] = inst;
    renderTimetable();
    renderIssues();
    closeModal();
  });
}

function openEditFormInModal(key){
  const inst = timetable[key];
  modalBody.innerHTML = `
    <form id="editForm">
      <div style="margin-bottom:8px"><label>Course Code</label><input id="e_courseCode" value="${inst.courseCode}" required /></div>
      <div style="margin-bottom:8px"><label>Lecturer (case sensitive)</label><input id="e_lecturer" value="${inst.lecturer}" required /></div>
      <div style="margin-bottom:8px"><label>Venue</label><input id="e_venue" value="${inst.venue}" required /></div>
      <div style="margin-bottom:8px"><label>Departments (comma separated)</label><input id="e_depts" value="${inst.departments.join(', ')}" /></div>
      <div style="margin-top:8px; display:flex; gap:8px;">
        <button type="submit" class="primary">Save</button>
        <button id="cancelEdit" type="button" class="muted">Cancel</button>
      </div>
    </form>
  `;
  document.getElementById('cancelEdit').addEventListener('click', () => openModalForKey(key));
  document.getElementById('editForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const courseCode = document.getElementById('e_courseCode').value.trim().toUpperCase();
    const lecturer = document.getElementById('e_lecturer').value.trim();
    const venue = document.getElementById('e_venue').value.trim().toUpperCase();
    const depts = document.getElementById('e_depts').value.split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);

    // update
    timetable[key].courseCode = courseCode;
    timetable[key].lecturer = lecturer;
    timetable[key].venue = venue;
    timetable[key].departments = depts.length ? depts : ['N/A'];

    renderTimetable();
    renderIssues();
    closeModal();
  });
}

// ---------- Issues / Unplaced rendering ----------
function renderIssues(){
  issuesList.innerHTML = '';
  if(issues.length === 0){
    issuesList.innerHTML = '<li>No issues</li>';
    return;
  }
  issues.forEach(it => {
    const li = document.createElement('li');
    li.textContent = it;
    issuesList.appendChild(li);
  });
  // keep recent issues only
  if(issues.length > 50) issues = issues.slice(-50);
}

// ---------- Theme Toggle ----------
function toggleTheme(){
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next === 'dark' ? 'dark' : 'light');
  localStorage.setItem('tm_theme', next);
  themeToggle.textContent = next === 'dark' ? '☀️' : '🌙';
}

// ---------- Clear / Export / Import ----------
function clearTimetable(){
  if(!confirm('Clear entire timetable?')) return;
  timetable = {};
  issues = [];
  renderTimetable();
  renderIssues();
}

function exportJSON(){
  const payload = { timetable, meta: { exportedAt: new Date().toISOString() } };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `timetable-export-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleImportFile(e){
  const file = e.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const payload = JSON.parse(ev.target.result);
      if(payload && payload.timetable){
        // basic merge: override existing keys with imported ones
        timetable = { ...timetable, ...payload.timetable };
        renderTimetable();
        renderIssues();
        alert('Imported timetable JSON (merged).');
      } else {
        alert('Invalid import format.');
      }
    } catch(err){
      alert('Could not parse JSON.');
    }
  };
  reader.readAsText(file);
  importJsonInput.value = ''; // reset
}

// ---------- Add Time Slot handler ----------
function onAddTimeSlot(){
  const label = prompt('New slot label (e.g. 08:00 - 09:00)');
  if(!label) return;
  const minsStr = prompt('Duration in minutes (e.g. 60)', '60');
  const minutes = parseInt(minsStr, 10) || 60;
  const id = `s${Date.now()}`;
  SLOTS.push({ id, label: label.trim(), minutes });
  // rebuild grid and keep existing timetable entries (keyed by slot ids unaffected)
  buildGrid();
  renderTimetable();
}

// ---------- Modal helpers ----------
function closeModal(){
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden','true');
}

// ---------- Start ----------
init();
