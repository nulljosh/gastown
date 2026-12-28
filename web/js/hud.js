// HUD -- HTML overlay updates

import { prefs } from './sound.js';
import { ResourceTypes, BuildingType, BuildingTypes, selectedColonist, costOf, clockStage, pendingPick, checkVictory } from './state.js';
import { listSlots } from './save.js';

import { bedCount, clockProgress, canAfford } from './systems.js';

const touch = window.matchMedia?.('(pointer: coarse)').matches;
const TAP = touch ? 'TAP' : 'CLICK';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = name => { const i = el('img', 'px'); i.src = `sprites/${name}.png`; i.alt = ''; i.draggable = false; return i; };
const short = n => n >= 10000 ? `${Math.floor(n / 1000)}K` : String(n);

// The HUD is built once and then only its words and classes change, so a tap never lands on a button
// that was swapped out from under it.
let ui = null, builtFor = null;
function build(state, callbacks) {
    const hud = document.getElementById('hud');
    const minimap = document.getElementById('minimap');   // main.js draws on this one; keep it
    hud.textContent = '';
    ui = { res: {}, cards: {} };

    const top = el('div', 'topbar');
    for (const t of ResourceTypes) {
        const chip = el('div', 'chip');
        chip.title = t;
        chip.append(icon('res_' + t), ui.res[t] = el('b'));
        top.append(chip);
    }
    const crew = el('div', 'chip');
    crew.title = 'crew and beds';
    crew.append(icon('colonist_0_idle'), ui.crew = el('b'));
    ui.free = el('button', 'chip free');
    ui.free.onclick = () => callbacks.onFindFree();
    ui.day = el('div', 'chip day');
    ui.pause = el('button', 'chip pause', 'II');
    ui.pause.setAttribute('aria-label', 'Pause');
    ui.pause.onclick = () => { state.isPaused = true; callbacks.onHudUpdate(); };
    ui.thief = el('button', 'chip thief');
    ui.thief.onclick = () => callbacks.onFindThief();
    top.append(crew, ui.free, el('span', 'grow'), ui.day, ui.pause);

    const goal = el('div', 'goal');
    goal.append(icon('beacon'), ui.goalBar = el('div', 'goal-bar'), ui.goalText = el('b'));
    ui.goalBar.append(ui.goalFill = el('i'));

    ui.hint = el('div', 'hint');
    ui.sel = el('div', 'sel');
    ui.selText = el('span');
    ui.selBtn = el('button', 'sel-btn', 'REMOVE');
    ui.selBtn.onclick = () => callbacks.onRemoveSelected();
    ui.sel.append(ui.selText, ui.selBtn);

    const tray = el('div', 'tray');
    BuildingTypes.forEach((key, i) => {
        const bt = BuildingType[key];
        const card = el('button', 'card');
        card.dataset.type = key;
        const cost = el('span', 'cost');
        card.append(el('kbd', null, String(i + 1)), icon(key), el('strong', null, bt.name.toUpperCase()), cost);
        card.onclick = () => callbacks.onPickBuilding(key);
        ui.cards[key] = card;
        tray.append(card);
    });

    const map = el('div'); map.id = 'minimap-container';
    map.append(minimap);
    ui.toast = el('div', 'toast');
    hud.append(top, goal, ui.hint, ui.thief, ui.sel, map, ui.toast, tray);
    builtFor = state;
}

const COACH = [
    `${TAP} A PILE OF BRICKS. YOUR CREW GOES TO WORK`,
    `NOW ${TAP} GENERATOR BELOW, THEN THE STREET`,
    'DRILLS MINE FOR YOU. FILL THE BAR, RAISE THE CLOCK',
];

export function updateHUD(state, callbacks) {
    const hud = document.getElementById('hud');
    if (builtFor !== state) build(state, callbacks);
    hud.style.opacity = state.wallpaperMode ? '0' : '1';

    for (const t of ResourceTypes) ui.res[t].textContent = short(state.resources[t] || 0);
    ui.crew.textContent = `${state.colonists.length}/${bedCount(state)}`;
    const free = state.colonists.filter(c => c.job === 'idle' && !c.chase && c.pathIndex >= c.pathCols.length).length;
    ui.free.textContent = `${free} FREE`;
    ui.free.hidden = !free;
    ui.thief.textContent = state.thieves.length === 1 ? '1 THIEF' : `${state.thieves.length} THIEVES`;
    ui.thief.hidden = !state.thieves.length;
    ui.day.textContent = `DAY ${Math.floor(state.currentTick / 240) + 1}`;
    ui.day.classList.toggle('night', !!state.isNight);

    const p = clockProgress(state);
    ui.goalFill.style.width = `${Math.round(p * 100)}%`;
    const won = checkVictory(state), stage = clockStage(state);
    ui.goalText.textContent = won ? 'THE CLOCK STANDS'
        : p >= 1 ? `READY. ${stage ? 'RAISE' : 'BUILD'} THE STEAM CLOCK` : `CLOCK ${stage + 1} OF 3 · ${Math.floor(p * 100)}%`;

    for (const key of BuildingTypes) {
        const card = ui.cards[key];
        card.classList.toggle('on', state.inputMode === 'build' && state.selectedBuildingType === key);
        card.classList.toggle('dim', !canAfford(key, state));
        card.classList.toggle('glow', key === 'beacon' && p >= 1 && !won);
        showCost(card, costOf(key, state));
    }

    // One line of help at a time: placing a building, then who is picked, then the first-game coach.
    const picked = new Set(state.selectedColonistIds || []);
    if (state.selectedColonistId) picked.add(state.selectedColonistId);
    const one = picked.size === 1 ? selectedColonist(state) || state.colonists.find(c => picked.has(c.id)) : null;
    let hint = '';
    if (state.inputMode === 'build' && state.selectedBuildingType) {
        hint = state.selectedBuildingType === 'drill' ? `${TAP} BESIDE A PILE. TOUCH A GENERATOR FOR +50%` : `${TAP} THE STREET TO BUILD`;
    } else if (picked.size) {
        hint = `${one ? one.name.toUpperCase() : picked.size + ' PICKED'}: ${TAP} A PILE OR THE STREET`;
    } else if (state.tutorialStep != null && COACH[state.tutorialStep]) {
        hint = COACH[state.tutorialStep];
    }
    ui.hint.textContent = hint;
    ui.hint.hidden = !hint;
    ui.hint.classList.toggle('coach', !!hint && state.inputMode !== 'build' && !picked.size);

    const b = state.buildings.find(k => k.id === state.selectedBuildingId);
    ui.sel.hidden = !b;
    ui.selBtn.hidden = b?.type === 'beacon';   // the clock stays
    if (b) ui.selText.textContent = `${BuildingType[b.type].name.toUpperCase()}: ${BuildingType[b.type].desc.toUpperCase().replace('4 MORE', b.type === 'shelter' && state.perks.includes('bunks') ? '6 MORE' : '4 MORE')}`;

    ui.toast.textContent = state.toastMessage?.text || '';
    ui.toast.hidden = !state.toastMessage;

    updatePauseOverlay(state, callbacks);
    updateSaveIndicator(state);
    updateSettings(state, callbacks);
    updateVictory(state, callbacks);
    updatePick(state, callbacks);
}

function createHR() { return document.createElement('hr'); }

// Prices move (clock stages, cheap rigs), so a card redraws its cost only when it changes.
function showCost(card, price) {
    const box = card.querySelector('.cost'), key = JSON.stringify(price);
    if (box.dataset.key === key) return;
    box.dataset.key = key; box.textContent = '';
    for (const [r, a] of Object.entries(price || {})) box.append(icon('res_' + r), el('em', null, a >= 1000 ? `${a / 1000}K` : String(a)));
}

function updatePick(state, callbacks) {
    const box = document.getElementById('tutorial-overlay');
    const offer = !state.demoMode && pendingPick(state);
    if (!offer) { if (box.dataset.for === 'pick') { box.dataset.for = ''; box.style.display = 'none'; } return; }
    state.isPaused = true;
    box.style.display = 'flex';
    if (box.dataset.for === 'pick') return;
    box.dataset.for = 'pick';
    box.textContent = '';
    const card = el('div', 'win-card pick-card');
    card.append(icon('beacon'), el('div', 'win-title', `STAGE ${clockStage(state)} IS UP`), el('div', 'win-sub', 'KEEP ONE UPGRADE'));
    for (const p of offer) {
        const b = el('button', 'pause-action-btn pick-btn');
        b.dataset.pick = p.id;
        b.append(el('strong', null, p.name), el('span', null, p.desc));
        b.onclick = () => callbacks.onTakePick(p.id);
        card.append(b);
    }
    box.append(card);
}

// The fewest days it has ever taken, kept on this device.
function bestDay(day) {
    let best = 0;
    try { best = Number(localStorage.getItem('nyc2_best')) || 0; if (!best || day < best) localStorage.setItem('nyc2_best', day); } catch { /* private browsing */ }
    return !best || day < best ? 'A NEW BEST' : `BEST ${best}`;
}

function updateVictory(state, callbacks) {
    const box = document.getElementById('tutorial-overlay');   // the one centre-screen card slot
    const show = state.victoryShown && !state.victoryDismissed;
    if (!show && box.dataset.for === 'pick') return;
    box.style.display = show ? 'flex' : 'none';
    if (!show || box.dataset.for === 'win') return;
    box.dataset.for = 'win';
    box.textContent = '';
    const card = el('div', 'win-card');
    const img = icon('beacon');
    const keep = el('button', 'pause-action-btn primary', 'KEEP PLAYING');
    keep.onclick = () => { state.victoryDismissed = true; state.isPaused = false; box.dataset.for = ''; callbacks.onHudUpdate(); };
    const menu = el('button', 'pause-action-btn', 'MENU');
    menu.onclick = () => window.location.reload();
    card.append(img, el('div', 'win-title', 'THE STEAM CLOCK STANDS'),
        el('div', 'win-sub', `DAY ${Math.floor(state.currentTick / 240) + 1}  ·  CREW OF ${state.colonists.length}  ·  ${bestDay(Math.floor(state.currentTick / 240) + 1)}`), keep, menu);
    box.append(card);
}

function updatePauseOverlay(state, callbacks) {
    const el = document.getElementById('pause-overlay');
    if (!state.isPaused || state.showSettings || (state.victoryShown && !state.victoryDismissed) || (!state.demoMode && pendingPick(state))) {
        el.style.display = 'none';
        return;
    }
    el.style.display = 'flex';
    el.textContent = '';

    const card = document.createElement('div');
    card.className = 'pause-card';

    const title = document.createElement('div');
    title.className = 'pause-title';
    title.textContent = 'PAUSED';
    card.appendChild(title);

    const actions = [
        { label:'RESUME',       cls:'primary', fn: () => { state.isPaused = false; callbacks.onHudUpdate(); } },
        { label:'SAVE',         cls:'',        fn: () => { callbacks.onSaveSlot(state.lastSaveSlot || 1); } },
        { label:'SETTINGS',     cls:'',        fn: () => { state.showSettings = true; callbacks.onHudUpdate(); } },
        { label:'QUIT TO MENU', cls:'danger',  fn: () => { window._gameCallbacks?.quitToMenu?.() || window.location.reload(); } },
    ];

    for (const a of actions) {
        const btn = document.createElement('button');
        btn.className = 'pause-action-btn' + (a.cls ? ' ' + a.cls : '');
        btn.textContent = a.label;
        btn.onclick = a.fn;
        card.appendChild(btn);
    }

    el.appendChild(card);
}

function updateSaveIndicator(state) {
    document.getElementById('save-indicator').style.display = state.showSaveIndicator ? 'block' : 'none';
}

function updateSettings(state, callbacks) {
    const el = document.getElementById('settings-overlay');
    if (!state.showSettings) { el.style.display = 'none'; return; }
    el.style.display = 'flex';
    el.textContent = '';

    const panel = document.createElement('div');
    panel.className = 'settings-panel';
    panel.onclick = e => e.stopPropagation();

    const title = document.createElement('div');
    title.className = 'hud-big-title';
    title.textContent = 'SETTINGS';
    panel.appendChild(title);
    panel.appendChild(createHR());

    for (const [key, name] of [['music', 'Music'], ['sound', 'Sound effects']]) {
        const row = document.createElement('div');
        row.className = 'save-row';
        const label = document.createElement('span');
        label.style.cssText = 'color:var(--text-1);font-size:12px';
        label.textContent = name;
        const btn = document.createElement('button');
        btn.className = 'save-btn';
        btn.textContent = prefs[key] ? 'ON' : 'OFF';
        btn.onclick = e => { e.stopPropagation(); prefs[key] = !prefs[key]; btn.textContent = prefs[key] ? 'ON' : 'OFF'; };
        row.append(label, btn);
        panel.appendChild(row);
    }
    panel.appendChild(createHR());

    const ctrlTitle = document.createElement('div');
    ctrlTitle.className = 'hud-section-title';
    ctrlTitle.textContent = 'CONTROLS';
    panel.appendChild(ctrlTitle);

    const controls = touch ? [
        ['Tap a pile', 'Send the crew'], ['Tap crew, then a spot', 'Send just them'], ['Tap a card, then street', 'Build'],
        ['Tap a building', 'See it, remove it'], ['Drag', 'Look around'], ['Pinch', 'Zoom'],
    ] : [
        ['Click a pile', 'Send the crew'], ['Click crew, then a spot', 'Send just them'], ['Drag a box', 'Pick several crew'],
        ['Click a card or 1-4', 'Build'], ['Click a building, X', 'Remove it'], ['WASD / Arrows', 'Look around'],
        ['Scroll', 'Zoom'], ['Space', 'Pause'], ['Ctrl+S', 'Save'], ['Esc', 'Cancel, or settings'],
    ];
    controls.forEach(([key, action]) => {
        const row = document.createElement('div');
        row.className = 'ctrl-row';
        const k = document.createElement('span');
        k.className = 'ctrl-key';
        k.textContent = key;
        row.appendChild(k);
        row.appendChild(document.createTextNode(action));
        panel.appendChild(row);
    });

    panel.appendChild(createHR());

    const saveTitle = document.createElement('div');
    saveTitle.className = 'hud-section-title';
    saveTitle.textContent = 'SAVE / LOAD';
    panel.appendChild(saveTitle);

    const slots = listSlots();
    for (let i = 0; i < 3; i++) {
        const s = slots[i];
        const row = document.createElement('div');
        row.className = 'save-row';
        const label = document.createElement('span');
        label.style.cssText = s ? 'color:var(--text-1);font-size:12px' : 'color:var(--text-3);font-size:12px';
        label.textContent = s ? `Slot ${i + 1}, day ${s.dayCount + 1}` : `Slot ${i + 1}, empty`;
        const btn = document.createElement('button');
        btn.className = 'save-btn';
        btn.textContent = 'SAVE';
        const slot = i + 1;
        btn.onclick = e => { e.stopPropagation(); callbacks.onSaveSlot(slot); };
        row.appendChild(label);
        row.appendChild(btn);
        panel.appendChild(row);
    }

    panel.appendChild(createHR());

    const hint = document.createElement('div');
    hint.style.cssText = 'font-size:11px;color:var(--text-3)';
    hint.textContent = 'Press ESC to close';
    panel.appendChild(hint);

    el.appendChild(panel);
    el.onclick = () => { state.showSettings = false; state.isPaused = false; callbacks.onHudUpdate(); };
}

export function checkTutorialAdvance(state, event) {
    const step = state.tutorialStep;
    if (step === 0 && event === 'ordered') state.tutorialStep = 1;
    else if (step === 1 && event === 'built') state.tutorialStep = 2;
    else if (step === 2 && event === 'built') state.tutorialStep = null;
}
