/* === Timetable Manager — app.js ===
 - Interactive Mon-Fri grid with days as rows, times as columns
 - Dark mode toggle (localStorage)
 - Multi-department add/remove (pills)
 - Auto CAPS for course code & departments
 - Systematic randomized placement with spanning for long, stacking for short, conflict checks
 - Click cell -> view/edit/delete modal
 - Drag-drop courses between cells with checks
 - Draggable time headers to reorder
 - Undo/redo for all (inc slots)
 - Editable time labels (double-click) & Add Time Slot button
 - Beforeunload prompt
 - PDF export via print
 - Time slot modal for edit/delete
 - 12hr time format
 - Exhaustive placement fallback
*/

// ---------- Config / Timeslots ----------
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
let timetable = {};
let issues = [];
let undoStack = [];
let redoStack = [];
let hasChanges = false;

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
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const exportPDFBtn = document.getElementById('exportPDF');

const modal = document.getElementById('cellModal');
const modalBody = document.getElementById('modalBody');
const modalTitle = document.getElementById('modalTitle');
const closeModalBtn = document.getElementById('closeModal');

const slotModal = document.getElementById('slotModal');
const slotModalBody = document.getElementById('slotModalBody');
const slotModalTitle = document.getElementById('slotModalTitle');
const closeSlotModalBtn = document.getElementById('closeSlotModal');

let selectedDeptSet = new Set();
let draggedCourse = null;
let draggedSlot = null;

// --------- Initialization ----------
function init(){
  SLOTS.sort((a,b) => a.label.localeCompare(b.label));

  const theme = localStorage.getItem('tm_theme') || 'light';
  document.documentElement.setAttribute('data-theme', theme);
  themeToggle.textContent = theme === 'dark' ? '☀️' : '🌙';

  refreshDeptSelect();

  buildGrid();

  if(addDeptBtn) addDeptBtn.addEventListener('click', onAddDept);
  if(deptSelect) deptSelect.addEventListener('change', onSelectDept);
  if(form) form.addEventListener('submit', onAddCourse);
  const clearFormBtn = document.getElementById('clearFormBtn');
  if(clearFormBtn) clearFormBtn.addEventListener('click', () => form.reset());
  if(themeToggle) themeToggle.addEventListener('click', toggleTheme);
  if(clearTimetableBtn) clearTimetableBtn.addEventListener('click', clearTimetable);
  if(exportJSONBtn) exportJSONBtn.addEventListener('click', exportJSON);
  if(importJSONBtn) importJSONBtn.addEventListener('click', () => importJsonInput.click());
  if(importJsonInput) importJsonInput.addEventListener('change', handleImportFile);
  if(closeModalBtn) closeModalBtn.addEventListener('click', closeModal);
  if(modal) modal.addEventListener('click', (e) => { if(e.target === modal) closeModal(); });
  if(undoBtn) undoBtn.addEventListener('click', undo);
  if(redoBtn) redoBtn.addEventListener('click', redo);
  const addTimeSlotBtn = document.getElementById('addTimeSlotBtn');
  if(addTimeSlotBtn) addTimeSlotBtn.addEventListener('click', openAddTimeSlotModal);
  if(exportPDFBtn) exportPDFBtn.addEventListener('click', () => window.print());
  if(closeSlotModalBtn) closeSlotModalBtn.addEventListener('click', closeSlotModal);
  if(slotModal) slotModal.addEventListener('click', (e) => { if(e.target === slotModal) closeSlotModal(); });

  window.onbeforeunload = () => hasChanges ? 'Changes will be lost. Continue?' : null;

  renderIssues();
  updateUndoRedoButtons();
}

function refreshDeptSelect(){
  if(!deptSelect) return;
  deptSelect.innerHTML = `<option value="">-- select department --</option>`;
  departments.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = d;
    deptSelect.appendChild(opt);
  });
}

function to12hr(timeStr) {
  const [start, end] = timeStr.split(' - ');
  const convert = t => {
    let [h, m] = t.split(':');
    h = parseInt(h);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${m} ${ampm}`;
  };
  return `${convert(start)} - ${convert(end)}`;
}

function buildGrid(){
  const thead = document.querySelector('#timetableGrid thead tr');
  if(!thead) return;
  thead.innerHTML = '<th>Day</th>';
  SLOTS.forEach(slot => {
    const th = document.createElement('th');
    th.className = 'time-label';
    th.textContent = to12hr(slot.label);
    th.dataset.slotId = slot.id;
    th.draggable = true;
    th.addEventListener('dragstart', onSlotDragStart);
    th.addEventListener('dragover', onSlotDragOver);
    th.addEventListener('drop', onSlotDrop);
    th.addEventListener('click', () => openSlotModal(slot));
    thead.appendChild(th);
  });

  if(!gridBody) return;
  gridBody.innerHTML = '';
  DAYS.forEach(day => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = day;
    tr.appendChild(th);

    SLOTS.forEach(slot => {
      const td = document.createElement('td');
      td.dataset.day = day;
      td.dataset.slot = slot.id;
      td.style.setProperty('--slot-minutes', slot.minutes);
      td.addEventListener('click', (e) => {
        e.stopPropagation();
        onCellClick(day, slot.id);
      });
      td.addEventListener('dragover', onDragOver);
      td.addEventListener('drop', onDrop);
      const inner = document.createElement('div');
      inner.className = 'cell-inner';
      td.appendChild(inner);
      tr.appendChild(td);
    });

    gridBody.appendChild(tr);
  });
  renderTimetable();
}

// Slot modal for edit
function openSlotModal(slot){
  slotModalTitle.textContent = `Time Slot: ${to12hr(slot.label)}`;
  slotModalBody.innerHTML = `
    <form id="editSlotForm">
      <div style="margin-bottom:8px"><label>Label (e.g. 08:00 - 09:00)</label><input id="s_label" value="${slot.label}" required /></div>
      <div style="margin-bottom:8px"><label>Duration (mins)</label><input id="s_minutes" type="number" value="${slot.minutes}" min="30" required /></div>
      <div style="margin-top:10px; display:flex; gap:8px;">
        <button type="submit" class="primary">Save</button>
        <button type="button" id="deleteSlotBtn" class="muted">Delete</button>
        <button type="button" id="cancelSlot" class="muted">Cancel</button>
      </div>
    </form>
  `;
  document.getElementById('cancelSlot').addEventListener('click', closeSlotModal);
  document.getElementById('editSlotForm').addEventListener('submit', (e) => {
    e.preventDefault();
    pushUndo();
    hasChanges = true;
    slot.label = document.getElementById('s_label').value.trim();
    slot.minutes = parseInt(document.getElementById('s_minutes').value, 10);
    buildGrid();
    renderTimetable();
    renderIssues();
    closeSlotModal();
  });
  document.getElementById('deleteSlotBtn').addEventListener('click', () => {
    if(confirm('Delete this time slot?')){
      pushUndo();
      hasChanges = true;
      SLOTS = SLOTS.filter(s => s.id !== slot.id);
      Object.keys(timetable).forEach(k => {
        if(k.endsWith(`_${slot.id}`)) delete timetable[k];
      });
      buildGrid();
      renderTimetable();
      renderIssues();
      closeSlotModal();
    }
  });

  slotModal.classList.remove('hidden');
  slotModal.setAttribute('aria-hidden','false');
}

// Add time slot modal
function openAddTimeSlotModal(){
  slotModalTitle.textContent = 'Add Time Slot';
  slotModalBody.innerHTML = `
    <form id="addSlotForm">
      <div style="margin-bottom:8px"><label>Label (e.g. 08:00 - 09:00)</label><input id="s_label" required /></div>
      <div style="margin-bottom:8px"><label>Duration (mins)</label><input id="s_minutes" type="number" min="30" required value="60" /></div>
      <div style="margin-top:10px; display:flex; gap:8px;">
        <button type="submit" class="primary">Add</button>
        <button type="button" id="cancelAddSlot" class="muted">Cancel</button>
      </div>
    </form>
  `;
  document.getElementById('cancelAddSlot').addEventListener('click', closeSlotModal);
  document.getElementById('addSlotForm').addEventListener('submit', (e) => {
    e.preventDefault();
    pushUndo();
    hasChanges = true;
    const label = document.getElementById('s_label').value.trim();
    const minutes = parseInt(document.getElementById('s_minutes').value, 10);
    const id = `s${Date.now()}`;
    SLOTS.push({ id, label, minutes });
    SLOTS.sort((a,b) => a.label.localeCompare(b.label));
    buildGrid();
    renderTimetable();
    closeSlotModal();
  });

  slotModal.classList.remove('hidden');
  slotModal.setAttribute('aria-hidden','false');
}

function closeSlotModal(){
  slotModal.classList.add('hidden');
  slotModal.setAttribute('aria-hidden','true');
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
  if(!selectedDeptsWrap) return;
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
  pushUndo();
  hasChanges = true;
  const courseCode = document.getElementById('courseCode').value.trim().toUpperCase();
  const lecturer = document.getElementById('lecturer').value.trim();
  const venue = document.getElementById('venue').value.trim().toUpperCase();
  const level = document.getElementById('level').value || 'N/A';
  const durationHours = document.getElementById('duration').value;
  let lecturesPerWeek = document.getElementById('lecturesPerWeek').value;

  if (!courseCode || !lecturer || !venue || !durationHours){
    alert('Please fill required fields and select duration.');
    return;
  }

  const duration = Number(durationHours) * 60;

  if(lecturesPerWeek === 'random'){
    lecturesPerWeek = Math.floor(Math.random()*3)+1;
  }
  lecturesPerWeek = Number(lecturesPerWeek);

  const course = {
    courseCode, lecturer, venue, level,
    durationMinutes: duration,
    lecturesPerWeek,
    departments: Array.from(selectedDeptSet)
  };

  let placed = 0;
  for(let i=0; i<lecturesPerWeek; i++){
    if(placeCourseInstance(course, true)){ // Random try
      placed++;
    }
  }
  for(let i=placed; i<lecturesPerWeek; i++){
    if(placeCourseInstance(course, false)){ // Exhaustive
      placed++;
    } else {
      issues.push(`Could not place instance ${i+1} of ${course.courseCode}.`);
    }
  }

  renderTimetable();
  renderIssues();
  updateUndoRedoButtons();

  form.reset();
  selectedDeptSet.clear();
  renderSelectedDepts();
}

function placeCourseInstance(course, randomMode = true){
  const needed = findNeededSlots(course.durationMinutes);
  if(needed === 0) return false;

  let daysOrder = [...DAYS];
  let startsOrder = Array.from({length: SLOTS.length}, (_, i) => i);
  if(randomMode){
    daysOrder.sort(() => Math.random() - 0.5);
    startsOrder.sort(() => Math.random() - 0.5);
  }

  for(const day of daysOrder){
    if(hasCourseOnDay(day, course.courseCode)) continue;

    for(const startIdx of startsOrder){
      if(startIdx > SLOTS.length - needed) continue;
      const consec = getConsecutiveSlots(day, startIdx, needed);
      if(consec){
        const sum = consec.reduce((s, sl) => s + sl.minutes, 0);
        if(sum < course.durationMinutes) continue;
        if(!hasConflictInSlot(day, SLOTS[startIdx].id, course)){
          const inst = {...course, id: `${course.courseCode}_${Date.now()}_${Math.random().toString(36).slice(2)}`};
          const startKey = `${day}_${SLOTS[startIdx].id}`;
          if(!timetable[startKey]) timetable[startKey] = {courses: [], spannedBy: null};
          timetable[startKey].courses.push(inst);
          for(let j=1; j<needed; j++){
            const spanKey = `${day}_${consec[j].id}`;
            timetable[spanKey] = {courses: [], spannedBy: startKey};
          }
          return true;
        }
      }
    }
  }
  return false;
}

function hasCourseOnDay(day, courseCode){
  return SLOTS.some(slot => {
    const key = `${day}_${slot.id}`;
    return timetable[key]?.courses?.some(c => c.courseCode === courseCode);
  });
}

function findNeededSlots(duration){
  let minCount = Infinity;
  for(let start=0; start<SLOTS.length; start++){
    let sum = 0;
    let count = 0;
    while(sum < duration && start + count < SLOTS.length){
      sum += SLOTS[start + count].minutes;
      count++;
    }
    if(sum >= duration) minCount = Math.min(minCount, count);
  }
  return minCount === Infinity ? 0 : minCount;
}

function getConsecutiveSlots(day, startIdx, needed){
  const consec = SLOTS.slice(startIdx, startIdx + needed);
  if(consec.length < needed) return null;
  for(let i=0; i<needed; i++){
    const key = `${day}_${SLOTS[startIdx + i].id}`;
    if(timetable[key] && (timetable[key].courses?.length > 0 || timetable[key].spannedBy)) return null;
  }
  return consec;
}

// ---------- Conflict Checks ----------
function hasConflictInSlot(day, slotId, newInst){
  const key = `${day}_${slotId}`;
  const slotData = timetable[key] || {courses: []};
  const currentSum = slotData.courses.reduce((sum, c) => sum + c.durationMinutes, 0);
  const slotMinutes = SLOTS.find(s => s.id === slotId).minutes;
  if(currentSum + newInst.durationMinutes > slotMinutes) return true;
  for(const inst of slotData.courses){
    if(inst.lecturer === newInst.lecturer) return true;
    if(inst.venue === newInst.venue) return true;
    if(inst.level === newInst.level && inst.departments.some(d => newInst.departments.includes(d))) return true;
  }
  return false;
}

function detectConflictsForSlot(day, slotId){
  const key = `${day}_${slotId}`;
  const slotData = timetable[key] || {courses: []};
  let hasConflict = false;
  const currentSum = slotData.courses.reduce((sum, c) => sum + c.durationMinutes, 0);
  const slotMinutes = SLOTS.find(s => s.id === slotId).minutes;
  if(currentSum > slotMinutes) hasConflict = true;
  for(let i=0; i<slotData.courses.length; i++){
    for(let j=i+1; j<slotData.courses.length; j++){
      const a = slotData.courses[i];
      const b = slotData.courses[j];
      if(a.lecturer === b.lecturer || a.venue === b.venue ||
         (a.level === b.level && a.departments.some(d => b.departments.includes(d)))){
        hasConflict = true;
      }
    }
  }
  return hasConflict;
}

// ---------- Render Timetable ----------
function renderTimetable(){
  document.querySelectorAll('#timetableGrid td .cell-inner').forEach(inner => inner.innerHTML = '');

  DAYS.forEach(day => {
    SLOTS.forEach((slot, slotIdx) => {
      const td = document.querySelector(`td[data-day="${day}"][data-slot="${slot.id}"]`);
      if(!td) return;
      td.style.height = `${slot.minutes / 60 * 40}px`;
      const key = `${day}_${slot.id}`;
      const slotData = timetable[key];

      if(slotData && slotData.spannedBy){
        td.classList.add('spanned');
        td.style.display = 'none';
        const startSlotId = slotData.spannedBy.split('_')[1];
        const startTd = document.querySelector(`td[data-day="${day}"][data-slot="${startSlotId}"]`);
        if(startTd){
          const currentSpan = parseInt(startTd.getAttribute('rowspan') || '1');
          startTd.setAttribute('rowspan', currentSpan + 1);
        }
        return;
      }

      td.classList.remove('spanned');
      td.style.display = '';
      td.removeAttribute('rowspan');

      if(!slotData || !slotData.courses || slotData.courses.length === 0) return;

      const hasConflict = detectConflictsForSlot(day, slot.id);
      slotData.courses.forEach(inst => {
        const card = document.createElement('div');
        card.className = hasConflict ? 'course-card conflict' : 'course-card ok';
        card.dataset.key = key;
        card.dataset.instId = inst.id;
        card.draggable = true;
        card.addEventListener('dragstart', onDragStart);
        card.innerHTML = `
          <span class="course-title">${inst.courseCode}</span>
          <span class="course-meta">${inst.venue}</span>
          <span class="course-meta">${inst.lecturer}</span>
          <span class="course-meta" style="font-weight:600">${inst.departments.join(', ')} • ${inst.level} • ${inst.durationMinutes / 60} hours</span>
        `;
        card.addEventListener('click', (ev) => {
          ev.stopPropagation();
          openModalForKey(key, inst.id);
        });
        td.querySelector('.cell-inner').appendChild(card);
      });

      const spannedCount = calculateSpannedCount(key);
      if(spannedCount > 1){
        td.setAttribute('rowspan', spannedCount);
      }
    });
  });
}

function calculateSpannedCount(startKey){
  let count = 1;
  const [day] = startKey.split('_');
  const startIdx = SLOTS.findIndex(s => s.id === startKey.split('_')[1]);
  for(let i=1; i<SLOTS.length - startIdx; i++){
    const nextKey = `${day}_${SLOTS[startIdx + i].id}`;
    if(timetable[nextKey] && timetable[nextKey].spannedBy === startKey){
      count++;
    } else {
      break;
    }
  }
  return count;
}

// ---------- Drag-Drop for Courses ----------
function onDragStart(e){
  draggedCourse = {
    key: e.target.dataset.key,
    instId: e.target.dataset.instId
  };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', '');
  const img = new Image();
  img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  e.dataTransfer.setDragImage(img, 0, 0);
}

function onDragOver(e){
  e.preventDefault();
}

function onDrop(e){
  e.preventDefault();
  if(!draggedCourse) return;
  const targetTd = e.target.closest('td');
  if(!targetTd) return;
  const targetDay = targetTd.dataset.day;
  const targetSlot = targetTd.dataset.slot;
  const targetKey = `${targetDay}_${targetSlot}`;

  if(timetable[targetKey]?.spannedBy || targetKey === draggedCourse.key) return;

  pushUndo();
  hasChanges = true;

  const sourceSlot = timetable[draggedCourse.key];
  const inst = sourceSlot.courses.find(c => c.id === draggedCourse.instId);
  sourceSlot.courses = sourceSlot.courses.filter(c => c.id !== draggedCourse.instId);

  cleanSpSpans(draggedCourse.key);

  if(!placeInstanceInSlot(targetKey, inst)){
    issues.push(`Conflict when moving ${inst.courseCode}.`);
  } else {
    // Force re-render to ensure drop shows
    renderTimetable();
  }

  renderIssues();
  updateUndoRedoButtons();
  draggedCourse = null;
}

function placeInstanceInSlot(key, inst){
  const [day, slotId] = key.split('_');
  const startIdx = SLOTS.findIndex(s => s.id === slotId);
  const needed = findNeededSlots(inst.durationMinutes);
  if(needed > 1){
    const consec = getConsecutiveSlots(day, startIdx, needed);
    if(!consec) return false;
    const sum = consec.reduce((s, sl) => s + sl.minutes, 0);
    if(sum < inst.durationMinutes) return false;
    if(hasConflictInSlot(day, slotId, inst)) return false;

    if(!timetable[key]) timetable[key] = {courses: [], spannedBy: null};
    timetable[key].courses.push(inst);

    for(let j=1; j<needed; j++){
      const spanKey = `${day}_${consec[j].id}`;
      timetable[spanKey] = {courses: [], spannedBy: key};
    }
  } else {
    if(hasConflictInSlot(day, slotId, inst)) return false;
    if(!timetable[key]) timetable[key] = {courses: [], spannedBy: null};
    timetable[key].courses.push(inst);
  }
  return true;
}

function cleanSpSpans(key){
  const [day] = key.split('_');
  const startIdx = SLOTS.findIndex(s => s.id === key.split('_')[1]);
  for(let i=1; i<SLOTS.length - startIdx; i++){
    const nextKey = `${day}_${SLOTS[startIdx + i].id}`;
    if(timetable[nextKey]?.spannedBy === key){
      delete timetable[nextKey];
    } else {
      break;
    }
  }
}

// ---------- Slot Drag Reorder ----------
function onSlotDragStart(e){
  draggedSlot = e.target.dataset.slotId;
  e.dataTransfer.setData('text/plain', '');
}

function onSlotDragOver(e){
  e.preventDefault();
}

function onSlotDrop(e){
  e.preventDefault();
  const targetSlotId = e.target.dataset.slotId;
  if(!draggedSlot || draggedSlot === targetSlotId) return;

  pushUndo();
  hasChanges = true;

  const fromIdx = SLOTS.findIndex(s => s.id === draggedSlot);
  const toIdx = SLOTS.findIndex(s => s.id === targetSlotId);
  const [moved] = SLOTS.splice(fromIdx, 1);
  SLOTS.splice(toIdx, 0, moved);

  buildGrid();
  renderTimetable();
  draggedSlot = null;
}

// ---------- Cell interactions ----------
function onCellClick(day, slotId){
  const key = `${day}_${slotId}`;
  if(timetable[key]?.spannedBy) return;
  openModalForKey(key);
}

function openModalForKey(key, instId = null){
  const [day, slotId] = key.split('_');
  const slot = SLOTS.find(s => s.id === slotId);
  modalTitle.textContent = `Slot: ${day} @ ${to12hr(slot.label)}`;
  modalBody.innerHTML = '';

  const slotData = timetable[key] || {courses: []};

  if(slotData.courses.length === 0){
    modalBody.innerHTML = `<p>Empty slot. Drag courses here or quick add.</p>
      <p><button id="quickAddBtn" class="primary">Quick add course here</button></p>`;
    const quickAddBtn = document.getElementById('quickAddBtn');
    if(quickAddBtn) quickAddBtn.addEventListener('click', () => quickAddToSlot(key));
  } else {
    let html = '';
    slotData.courses.forEach(inst => {
      html += `
        <div style="margin-bottom:12px; border-bottom:1px solid rgba(0,0,0,0.1);">
          <div style="margin-bottom:4px"><strong>${inst.courseCode}</strong></div>
          <div style="font-size:13px; color:var(--muted)"><strong>Venue:</strong> ${inst.venue}</div>
          <div style="font-size:13px; color:var(--muted)"><strong>Lecturer:</strong> ${inst.lecturer}</div>
          <div style="font-size:13px; color:var(--muted)"><strong>Departments:</strong> ${inst.departments.join(', ')}</div>
          <div style="font-size:13px; color:var(--muted)"><strong>Duration:</strong> ${inst.durationMinutes / 60} hours</div>
          <div style="margin-top:10px; display:flex; gap:8px;">
            <button class="primary edit-btn" data-inst="${inst.id}">Edit</button>
            <button class="muted delete-btn" data-inst="${inst.id}">Delete</button>
          </div>
        </div>
      `;
    });
    modalBody.innerHTML = html;

    modalBody.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if(confirm('Delete this course?')){
          pushUndo();
          hasChanges = true;
          slotData.courses = slotData.courses.filter(c => c.id !== btn.dataset.inst);
          cleanSpSpans(key);
          renderTimetable();
          renderIssues();
          updateUndoRedoButtons();
          closeModal();
        }
      });
    });

    modalBody.querySelectorAll('.edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const inst = slotData.courses.find(c => c.id === btn.dataset.inst);
        openEditFormInModal(key, inst);
      });
    });
  }

  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');
}

function quickAddToSlot(key){
  modalBody.innerHTML = `
    <form id="quickAddForm">
      <div style="margin-bottom:8px"><label>Course Code</label><input id="q_courseCode" required /></div>
      <div style="margin-bottom:8px"><label>Lecturer</label><input id="q_lecturer" required /></div>
      <div style="margin-bottom:8px"><label>Venue</label><input id="q_venue" required /></div>
      <div style="margin-bottom:8px"><label>Duration</label>
        <select id="q_duration" required>
          <option value="">-- select --</option>
          <option value="1">1 hour</option>
          <option value="2">2 hours</option>
          <option value="3">3 hours</option>
        </select>
      </div>
      <div style="display:flex; gap:8px"><button type="submit" class="primary">Add</button><button id="qCancel" type="button" class="muted">Cancel</button></div>
    </form>
  `;
  document.getElementById('qCancel').addEventListener('click', closeModal);
  const quickAddForm = document.getElementById('quickAddForm');
  if(quickAddForm) quickAddForm.addEventListener('submit', (e) => {
    e.preventDefault();
    pushUndo();
    hasChanges = true;
    const courseCode = document.getElementById('q_courseCode').value.trim().toUpperCase();
    const lecturer = document.getElementById('q_lecturer').value.trim();
    const venue = document.getElementById('q_venue').value.trim().toUpperCase();
    const durationHours = document.getElementById('q_duration').value;

    if(!courseCode || !lecturer || !venue || !durationHours) { alert('Fill fields'); return; }

    const duration = Number(durationHours) * 60;

    const inst = {
      id: `${courseCode}_${Date.now()}`,
      courseCode, lecturer, venue,
      departments: ['MANUAL'],
      level: 'N/A',
      durationMinutes: duration
    };

    if(placeInstanceInSlot(key, inst)){
      renderTimetable();
      renderIssues();
      updateUndoRedoButtons();
      closeModal();
    } else {
      alert('Conflict or no fit.');
    }
  });
}

function openEditFormInModal(key, inst){
  modalBody.innerHTML = `
    <form id="editForm">
      <div style="margin-bottom:8px"><label>Course Code</label><input id="e_courseCode" value="${inst.courseCode}" required /></div>
      <div style="margin-bottom:8px"><label>Lecturer</label><input id="e_lecturer" value="${inst.lecturer}" required /></div>
      <div style="margin-bottom:8px"><label>Venue</label><input id="e_venue" value="${inst.venue}" required /></div>
      <div style="margin-bottom:8px"><label>Departments (comma sep)</label><input id="e_depts" value="${inst.departments.join(', ')}" /></div>
      <div style="margin-bottom:8px"><label>Duration</label>
        <select id="e_duration" required>
          <option value="1" ${inst.durationMinutes === 60 ? 'selected' : ''}>1 hour</option>
          <option value="2" ${inst.durationMinutes === 120 ? 'selected' : ''}>2 hours</option>
          <option value="3" ${inst.durationMinutes === 180 ? 'selected' : ''}>3 hours</option>
        </select>
      </div>
      <div style="margin-top:8px; display:flex; gap:8px;">
        <button type="submit" class="primary">Save</button>
        <button id="cancelEdit" type="button" class="muted">Cancel</button>
      </div>
    </form>
  `;
  document.getElementById('cancelEdit').addEventListener('click', closeModal);
  document.getElementById('editForm').addEventListener('submit', (e) => {
    e.preventDefault();
    pushUndo();
    hasChanges = true;
    const courseCode = document.getElementById('e_courseCode').value.trim().toUpperCase();
    const lecturer = document.getElementById('e_lecturer').value.trim();
    const venue = document.getElementById('e_venue').value.trim().toUpperCase();
    const depts = document.getElementById('e_depts').value.split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);
    const durationHours = document.getElementById('e_duration').value;
    const duration = Number(durationHours) * 60;

    inst.courseCode = courseCode;
    inst.lecturer = lecturer;
    inst.venue = venue;
    inst.departments = depts.length ? depts : ['N/A'];
    inst.durationMinutes = duration;

    const slotData = timetable[key];
    slotData.courses = slotData.courses.filter(c => c.id !== inst.id);
    cleanSpanns(key);
    if(!placeInstanceInSlot(key, inst)){
      alert('Updated but conflict/no fit for new duration.');
      issues.push(`Re-placement failed for edited ${courseCode}.`);
    } else {
      renderTimetable();
    }

    renderIssues();
    updateUndoRedoButtons();
    closeModal();
  });
}

// ---------- Issues rendering ----------
function renderIssues(){
  if(!issuesList) return;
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
  if(issues.length > 50) issues = issues.slice(-50);
}

// ---------- Theme Toggle ----------
function toggleTheme(){
  let current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('tm_theme', next);
  themeToggle.textContent = next === 'dark' ? '☀️' : '🌙';
}

// ---------- Clear / Export / Import ----------
function clearTimetable(){
  if(!confirm('Clear entire timetable?')) return;
  pushUndo();
  hasChanges = true;
  timetable = {};
  issues = [];
  renderTimetable();
  renderIssues();
  updateUndoRedoButtons();
}

function exportJSON(){
  const payload = { timetable, slots: SLOTS, meta: { exportedAt: new Date().toISOString() } };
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
        pushUndo();
        hasChanges = true;
        timetable = { ...timetable, ...payload.timetable };
        if(payload.slots) SLOTS = payload.slots;
        buildGrid();
        renderTimetable();
        renderIssues();
        updateUndoRedoButtons();
        alert('Imported and merged.');
      } else {
        alert('Invalid format.');
      }
    } catch(err){
      alert('Parse error.');
    }
  };
  reader.readAsText(file);
  importJsonInput.value = '';
}

// ---------- Undo/Redo ----------
function pushUndo(){
  undoStack.push(JSON.stringify({timetable, slots: SLOTS}));
  redoStack = [];
  updateUndoRedoButtons();
}

function undo(){
  if(undoStack.length === 0) return;
  redoStack.push(JSON.stringify({timetable, slots: SLOTS}));
  const prev = JSON.parse(undoStack.pop());
  timetable = prev.timetable;
  SLOTS = prev.slots;
  buildGrid();
  renderTimetable();
  renderIssues();
  updateUndoRedoButtons();
}

function redo(){
  if(redoStack.length === 0) return;
  undoStack.push(JSON.stringify({timetable, slots: SLOTS}));
  const next = JSON.parse(redoStack.pop());
  timetable = next.timetable;
  SLOTS = next.slots;
  buildGrid();
  renderTimetable();
  renderIssues();
  updateUndoRedoButtons();
}

function updateUndoRedoButtons(){
  if(undoBtn) undoBtn.disabled = undoStack.length === 0;
  if(redoBtn) redoBtn.disabled = redoStack.length === 0;
}

// ---------- Modal helpers ----------
function closeModal(){
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden','true');
}

// ---------- Start ----------
init();