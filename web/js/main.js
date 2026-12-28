// Main entry -- game loop, init, auto-start

import { createGameState, createColonist, gameLog, BuildingType, randomColonistName, checkVictory, costOf, clock, clockStage, takePick, pendingPick } from './state.js';
import { generateWorld, GRID_SIZE, TILE_SIZE, tileAt, worldToTile } from './world.js';
import { Pathfinder } from './pathfinder.js';
import { recruitTick, timeTick, machineTick, resourceTick, jobTick, placeBuilding, demolishBuilding,
    wallpaperCameraTick, setDifficulty, demoTick, snapSpot, canAfford, raiseClock, tapTarget, crewFor, orderGather, orderMove } from './systems.js';
import { Camera } from './camera.js';
import { thiefTick, chaseThief, spawnThief } from './thieves.js';
import { renderWorld, renderMinimap } from './renderer.js';
import { setupInput } from './input.js';
import { updateHUD, checkTutorialAdvance } from './hud.js';
import { saveGame, loadGame, listSlots, rebuildGrid } from './save.js';
import { tickParticles, spawnBuildDust, spawnAtTile } from './particles.js';
import { initTheme } from './theme.js';
import { initSound, play, night, prefs, unlock } from './sound.js';

const TAP = window.matchMedia?.('(pointer: coarse)').matches ? 'TAP' : 'CLICK';
let selectedDifficulty = 'medium';
let state = null;
let grid = null;
let pathfinder = null;
let camera = null;
let canvas = null;
let ctx = null;
let minimapCanvas = null;
let minimapCtx = null;
let lastTime = 0;
let running = false;
let loopId = 0;

function init() {
    initTheme();
    initSound();
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');
    minimapCanvas = document.getElementById('minimap');
    minimapCtx = minimapCanvas.getContext('2d');
    if (!ctx || !minimapCtx) return;

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    showMenu();
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

function showMenu() {
    const menu = document.getElementById('menu');
    const hud = document.getElementById('hud');
    menu.style.display = 'flex';
    menu.style.opacity = '1';
    hud.style.display = 'none';
    canvas.style.cursor = 'default';

    // ponytail: /app/?colony (QA and store pictures) skips the menu and stages a small working colony; &beacon raises the clock,
    // &pick, &build and &tour show the other HUD states.
    const q = new URLSearchParams(location.search);
    if (q.has('colony')) { startGame(null); stageColony(q); return; }
    if (q.has('film')) { startFilm(q.get('film')); return; }

    startGame(null, true); // live demo game as the menu background

    // ponytail: /app/?bg embeds just the attract-mode game (landing page hero)
    if (new URLSearchParams(location.search).has('bg')) {
        menu.style.visibility = 'hidden';
        return;
    }

    const slots = listSlots();
    const slotsContainer = document.getElementById('menu-slots');
    slotsContainer.textContent = '';

    for (let i = 0; i < 3; i++) {
        const s = slots[i];
        const btn = document.createElement('button');
        btn.className = 'menu-slot-btn' + (s ? '' : ' empty');
        if (s) {
            btn.textContent = `SLOT ${i + 1}  ·  DAY ${s.dayCount + 1}  ·  CREW ${s.colonistCount}`;
            const slot = i + 1;
            btn.onclick = () => zoomIntoGame(slot);
        } else {
            btn.textContent = `SLOT ${i + 1}  ·  EMPTY`;
            btn.disabled = true;
        }
        slotsContainer.appendChild(btn);
    }

    const panels = { load: document.getElementById('menu-panel-load'), settings: document.getElementById('menu-panel-settings') };
    const toggle = which => { for (const k in panels) panels[k].hidden = k !== which || !panels[k].hidden; };
    document.getElementById('menu-load').onclick = () => toggle('load');
    document.getElementById('menu-settings').onclick = () => toggle('settings');
    for (const key of ['music', 'sound']) {
        const btn = document.getElementById(`menu-${key}`);
        const show = () => { btn.textContent = `${key.toUpperCase()} ${prefs[key] ? 'ON' : 'OFF'}`; btn.classList.toggle('active', prefs[key]); };
        btn.onclick = () => { prefs[key] = !prefs[key]; show(); };
        show();
    }
    document.getElementById('menu-new').onclick = () => {
        setDifficulty(selectedDifficulty);
        zoomIntoGame(null);
    };

}

// Zoom the demo camera in, fade the menu out, then hand over a real game.
function zoomIntoGame(loadSlot) {
    const menu = document.getElementById('menu');
    const startZoom = camera ? camera.zoom : 1;
    const t0 = performance.now();
    const DURATION = 700;
    (function step(now) {
        const t = Math.min(1, (now - t0) / DURATION);
        const e = t * t * (3 - 2 * t);
        if (camera) camera.zoom = startZoom + (0.7 - startZoom) * e;
        menu.style.opacity = String(1 - e);
        if (t < 1) return requestAnimationFrame(step);
        startGame(loadSlot);
    })(t0);
}

function startGame(loadSlot, demo = false) {
    document.getElementById('menu').style.display = demo ? 'flex' : 'none';
    document.getElementById('hud').style.display = demo ? 'none' : 'block';

    state = createGameState();
    state.demoMode = demo;
    pathfinder = new Pathfinder();
    camera = new Camera();

    if (loadSlot) {
        const save = loadGame(loadSlot);
        if (save) {
            grid = rebuildGrid(save);
            state.colonists = save.colonists;
            state.selectedColonistIds = new Set();
            state.buildings = save.buildings;
            state.perks = save.perks || [];
            state.resourceNodes = save.resourceNodes;
            state.resources = save.resources;
            state.currentTick = save.currentTick;
            state.currentHour = Math.floor((save.currentTick % 240) / 10);
            state.lastSaveSlot = loadSlot;
            state.tutorialStep = null;
            gameLog(state, 'Game loaded');
        } else {
            freshWorld();
        }
    } else {
        freshWorld();
        const mult = selectedDifficulty === 'easy' ? 1.5 : selectedDifficulty === 'hard' ? 0.6 : 1;
        Object.keys(state.resources).forEach(k => { state.resources[k] = Math.round((state.resources[k] || 0) * mult); });
    }

    pathfinder.buildGraph(grid);

    const center = GRID_SIZE / 2;
    camera.x = center * TILE_SIZE;
    camera.y = center * TILE_SIZE;
    if (!demo) {   // open on the crew, close enough to tap them on a phone
        const lead = state.colonists[0];
        if (lead) { camera.x = lead.col * TILE_SIZE + 16; camera.y = lead.row * TILE_SIZE + 16; }
        camera.zoom = Math.min(window.innerWidth, window.innerHeight) < 600 ? 0.95 : 0.7;
    }
    if (demo) {
        camera.zoom = new URLSearchParams(location.search).has('bg') ? 0.85 : 1.9; // the landing hero film wants it close
        Object.keys(state.resources).forEach(k => { state.resources[k] = (state.resources[k] || 0) + 400; });
    }

    // Expose state for the HUD
    window._gameState = state;
    window._camera = camera;
    // ?bg only: the landing film fast-forwards the attract city with this before it records.
    if (demo && new URLSearchParams(location.search).has('bg')) window._ff = n => {
        for (let i = 0; i < n; i++) {
            state.currentTick++;
            state.currentHour = Math.floor((state.currentTick % 240) / 10);
            state.isNight = state.currentHour >= 20 || state.currentHour < 6;
            machineTick(state); jobTick(state); resourceTick(state); demoTick(state, grid, pathfinder);
        }
    };
    window._gameCallbacks = {
        toggleWallpaper: () => {
            state.wallpaperMode = !state.wallpaperMode;
            updateHUD(state, hudCallbacks);
        },
    };

    if (!demo) setupInput(canvas, camera, state, {
        onSelectEntity: (wx, wy) => selectEntity(wx, wy),
        onPlaceBuilding: (col, row) => handlePlace(col, row),
        onGhost: (col, row) => { const at = snapSpot(state.selectedBuildingType, col, row, grid, state); state._ghost = at ? { ...at, ok: true } : { col, row, ok: false }; },
        onPickBuilding: type => pickBuilding(type),
        onRemoveSelected: () => removeSelected(),
        onBoxSelect: (start, end) => boxSelect(start, end),
        onSave: () => performSave(),
        onHudUpdate: () => updateHUD(state, hudCallbacks),
        onTutorial: (event) => { checkTutorialAdvance(state, event); updateHUD(state, hudCallbacks); },
    });

    if (!demo) updateHUD(state, hudCallbacks);

    running = true;
    loopId++;
    lastTime = 0;
    const myLoop = loopId;
    requestAnimationFrame(ts => gameLoop(ts, myLoop));
}

function freshWorld() {
    const result = generateWorld();
    grid = result.grid;
    state.resourceNodes = result.resources;

    const center = GRID_SIZE / 2;
    for (let i = 0; i < 4; i++) {
        const name = randomColonistName(state.colonists);
        let col = center, row = center;
        for (let dc = 0; dc < 10; dc++) {
            for (let dr = 0; dr < 10; dr++) {
                const c = center + dc + i;
                const r = center + dr;
                const t = tileAt(grid, c, r);
                if (t !== null && (t === 0 || t === 1 || t === 4)) { col = c; row = r; dc = 99; break; }
            }
        }
        state.colonists.push(createColonist(name, col, row));
    }

    state.lastSaveSlot = 1;

    gameLog(state, 'Welcome to Gastown');
}

function stageColony(q) {
    state.tutorialStep = q.has('tour') ? 0 : null;
    state.autoSaveEnabled = false;
    if (q.has('tour')) { updateHUD(state, hudCallbacks); return; }
    const rich = q.has('beacon') || q.has('ready') || q.has('offer');
    Object.assign(state.resources, { food: 40, materials: rich ? 9000 : 160, power: rich ? 1100 : 30 });
    const home = state.colonists[0];
    const put = (type, dc, dr) => {
        const at = snapSpot(type, home.col + dc, home.row + dr, grid, state, 8);
        return at && placeBuilding(type, at.col, at.row, grid, state, pathfinder);
    };
    put('shelter', -4, 2); put('generator', 3, 2); put('generator', 6, 2);
    const dist = n => Math.abs(n.col - home.col) + Math.abs(n.row - home.row);
    const ore = state.resourceNodes.filter(n => n.type === 'materials').sort((a, b) => dist(a) - dist(b));
    for (const n of ore.slice(0, 2)) put('drill', n.col - home.col, n.row - home.row);
    if (q.has('beacon')) { const b = put('beacon', 0, 4); if (b) b.stage = 3; }
    if (q.has('offer')) put('beacon', 0, 4);   // stage 1 is up: the pick screen
    state.colonists.slice(0, 3).forEach(c => ore[0] && orderGather(c, ore[0], pathfinder));
    for (let i = 0; i < 40; i++) { state.currentTick++; machineTick(state); jobTick(state); resourceTick(state); }
    state.currentHour = q.has('night') ? 22 : 12; state.isNight = q.has('night');
    if (q.has('thief')) {   // one on their way, one already running off with it
        put('dog', 6, -3);
        for (const [dc, dr, loot] of [[1, 6, null], [2, 9, { type: 'materials', amount: 10 }]]) {
            const col = home.col + dc, row = home.row + dr, here = { col, row };
            const step = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ col: col + x, row: row + y }))
                .find(p => pathfinder.walkable[p.row * GRID_SIZE + p.col]);
            const path = Array.from({ length: 120 }, (_, i) => (i % 2 ? here : step));   // pacing, so a picture catches them
            state.thieves.push({ id: `staged${dr}`, col, row, home: here, path, loot });
        }
        updateHUD(state, hudCallbacks);
    }
    if (q.has('pick')) { state.selectedColonistId = state.colonists[3].id; state.selectedColonistIds = new Set([state.colonists[3].id]); }
    if (q.has('build')) pickBuilding('drill');
    if (q.has('remove')) state.selectedBuildingId = state.buildings[0].id;
    updateHUD(state, hudCallbacks);
}

const hudCallbacks = {
    onHudUpdate: () => updateHUD(state, hudCallbacks),
    onPickBuilding: type => pickBuilding(type),
    onRemoveSelected: () => removeSelected(),
    onFindThief: () => {
        const t = state.thieves[0];
        if (t) { camera.x = t.col * TILE_SIZE + 16; camera.y = t.row * TILE_SIZE + 16; }
    },
    onFindFree: () => {
        const c = state.colonists.find(k => k.job === 'idle' && !k.chase && k.pathIndex >= k.pathCols.length);
        if (c) { camera.x = c.col * TILE_SIZE + 16; camera.y = c.row * TILE_SIZE + 16; }
    },
    onNewGame: () => { setDifficulty(selectedDifficulty); startGame(null); },
    onSaveSlot: (slot) => performSave(slot),
    onTakePick: id => takeUpgrade(id),
};

function tellThief({ kind, loot }) {
    const haul = loot ? `${loot.amount} ${loot.type.toUpperCase()}` : '';
    if (kind === 'spawn') { say(`A THIEF! ${TAP} THEM`); play('deny'); }
    if (kind === 'steal') { say(`THIEF TOOK ${haul}. CATCH THEM`); play('remove'); }
    if (kind === 'bust') { say(loot ? `GOT ${haul} BACK` : 'THIEF CHASED OFF'); play('order'); }
    if (kind === 'gone') say(`THIEF GOT AWAY WITH ${haul}`);
}

// One step of the rules, in the order both platforms use.
function simTick() {
    machineTick(state);
    jobTick(state);
    const { materials, food } = state.resources;
    resourceTick(state);
    if (!state.demoMode) {   // the crew's own work makes a noise, the machines run quietly
        if (state.resources.materials > materials) play('brick', .5);
        if (state.resources.food > food) play('food', .5);
        night(state.isNight);
    }
    if (!state.demoMode) for (const n of thiefTick(state, pathfinder)) tellThief(n);
    const joined = recruitTick(state);
    if (joined) { say(`${joined.name.toUpperCase()} JOINED THE CREW`); if (!state.demoMode) play('join'); }
    demoTick(state, grid, pathfinder);
    tickParticles();

    if (!state.demoMode && checkVictory(state) && !state.victoryShown) {
        state.victoryShown = true;
        state.isPaused = true;
        gameLog(state, 'THE STEAM CLOCK STANDS');
        play('win');
    }

    if (!state.demoMode && state.autoSaveEnabled && state.currentTick > 0 && state.currentTick % 60 === 0 && state.lastSaveSlot) {
        performSave(state.lastSaveSlot);
    }

    if (!state.demoMode) updateHUD(state, hudCallbacks);
}

function paint(timestamp) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#182a6c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    renderWorld(ctx, canvas, camera, grid, state);
    if (Math.floor(timestamp / 16) % 10 === 0) renderMinimap(minimapCtx, minimapCanvas, grid, state, camera);
}

function gameLoop(timestamp, id) {
    if (!running || id !== loopId) return; // ponytail: one loop wins; demo loop dies on handoff

    try {
        const dt = lastTime === 0 ? 0 : (timestamp - lastTime) / 1000;
        lastTime = timestamp;

        camera.update(dt);
        wallpaperCameraTick(camera, state);
        if (timeTick(dt, state)) simTick();
        paint(timestamp);
    } catch (e) {
        console.error('Game loop error:', e);
    }

    requestAnimationFrame(ts => gameLoop(ts, id));
}

// ponytail: /app/?film=trailer or =letsplay (scripts/film.sh). The game does not run by the clock: the film
// asks for each frame, so every recording is the same. Nothing else reads this.
async function startFilm(which) {
    let seed = 20261227;
    Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    startGame(null);
    running = false;
    state.autoSaveEnabled = false;
    state.tutorialStep = null;
    let frame = 0;
    const api = {
        get state() { return state; }, get grid() { return grid; }, get camera() { return camera; }, get pathfinder() { return pathfinder; }, canvas, take: takeUpgrade,
        tap: (col, row) => selectEntity(col * TILE_SIZE + 16, row * TILE_SIZE + 16),
        tapAt: selectEntity,
        pick: pickBuilding, place: handlePlace, say,
        tick(n) {
            for (let i = 0; i < n && !state.isPaused; i++) {
                state.currentTick++;
                state.currentHour = Math.floor((state.currentTick % 240) / 10);
                state.isNight = state.currentHour >= 20 || state.currentHour < 6;
                simTick();
            }
        },
        draw() { paint(frame++ * 160); updateHUD(state, hudCallbacks); },
    };
    const { makeFilm } = await import('./film.js');
    window._film = await makeFilm(api, which);

    // &live: play it in front of someone, in real time and with the sound, without a recorder asking for frames.
    if (new URLSearchParams(location.search).has('live')) {
        let played = 0;
        unlock();   // the Dock app lets sound start by itself; a browser waits for a tap
        const timer = setInterval(() => {
            if (!window._film.step()) clearInterval(timer);
            for (; played < window._film.cues.length; played++) {
                const { id } = window._film.cues[played];
                night(state.isNight);
                if (!/^(sfx:|night$|day$)/.test(id)) new Audio(`voice/${id}.mp3`).play().catch(() => {});
            }
        }, 1000 / 24);
    }
}

// The whole game is taps. Tap a supply pile and the crew goes to work it (systems.js crewFor says who).
// Tap one of the crew first to send just them, to a pile or anywhere on the street.
// Tap a building of yours to see it. Tap a build card, then the street.
let toastTimer = 0;
function say(text) {
    state.toastMessage = { text };
    clearTimeout(toastTimer);
    const mine = state;
    toastTimer = setTimeout(() => { if (state === mine) { state.toastMessage = null; updateHUD(state, hudCallbacks); } }, 2200);
    updateHUD(state, hudCallbacks);
}

function pickedIds() {
    const ids = new Set(state.selectedColonistIds || []);
    if (state.selectedColonistId) ids.add(state.selectedColonistId);
    return [...ids];
}
function clearPicked() { state.selectedColonistId = null; state.selectedColonistIds = new Set(); }

function selectEntity(wx, wy) {
    const { thief, crew: hit, pile: node, building, col, row } = tapTarget(state, wx, wy);
    const picked = pickedIds();

    if (thief) {
        const who = chaseThief(state, thief, picked);
        if (who.length) { say(who.length === 1 ? `${who[0].name.toUpperCase()} IS AFTER THEM` : `${who.length} AFTER THEM`); play('order'); }
        clearPicked();
        state.selectedBuildingId = null;
        updateHUD(state, hudCallbacks);
        return;
    }

    if (hit) {
        const again = picked.length === 1 && picked[0] === hit.id;
        clearPicked();
        if (!again) { state.selectedColonistId = hit.id; state.selectedColonistIds = new Set([hit.id]); }
        state.selectedBuildingId = null;
        play('tap');
        updateHUD(state, hudCallbacks);
        return;
    }

    if (node) {
        const crew = crewFor(state, node, picked);
        const sent = crew.filter(c => orderGather(c, node, pathfinder)).length;
        if (sent) {
            state._ping = { x: node.col * TILE_SIZE + 16, y: node.row * TILE_SIZE + 16 };
            checkTutorialAdvance(state, 'ordered');
            play('order');
            say(sent === 1 ? `${crew[0].name} IS ON IT` : `${sent} ON IT`);
        } else { say(crew.length ? 'NO WAY THERE' : 'EVERYONE IS ALREADY HERE'); play('deny'); }
        clearPicked();
        state.selectedBuildingId = null;
        updateHUD(state, hudCallbacks);
        return;
    }

    if (building && !picked.length) {
        state.selectedBuildingId = state.selectedBuildingId === building.id ? null : building.id;
        updateHUD(state, hudCallbacks);
        return;
    }

    state.selectedBuildingId = null;
    if (picked.length) {
        const moved = state.colonists.filter(c => picked.includes(c.id) && orderMove(c, col, row, pathfinder)).length;
        if (moved) state._ping = { x: col * TILE_SIZE + 16, y: row * TILE_SIZE + 16 };
        else say('NO WAY THERE');
        play(moved ? 'order' : 'deny');
        clearPicked();
    }
    updateHUD(state, hudCallbacks);
}

function boxSelect(start, end) {
    const minX = Math.min(start.x, end.x);
    const maxX = Math.max(start.x, end.x);
    const minY = Math.min(start.y, end.y);
    const maxY = Math.max(start.y, end.y);

    clearPicked();
    for (const c of state.colonists) {
        const cx = c.col * TILE_SIZE + TILE_SIZE / 2;
        const cy = c.row * TILE_SIZE + TILE_SIZE / 2;
        if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) state.selectedColonistIds.add(c.id);
    }
    if (state.selectedColonistIds.size === 1) state.selectedColonistId = state.selectedColonistIds.values().next().value;
    updateHUD(state, hudCallbacks);
}

// One of the three upgrades a finished stage offers. The city waits while you choose.
function takeUpgrade(id) {
    if (!takePick(state, id)) return false;
    state.isPaused = false;
    play('join');
    updateHUD(state, hudCallbacks);
    return true;
}

// A build card: tap it, then tap the street. Tap it again to put it back.
function pickBuilding(type) {
    if (pendingPick(state)) return;   // choose first
    const bt = BuildingType[type];
    if (state.inputMode === 'build' && state.selectedBuildingType === type) {
        state.inputMode = 'normal'; state.selectedBuildingType = null; state._ghost = null;
    } else if (type === 'beacon' && clock(state) && canAfford(type, state)) {
        raiseClock(state);   // the clock is already placed: the card is the whole order
        const b = clock(state);
        state.inputMode = 'normal'; state.selectedBuildingType = null; state._ghost = null;
        play('place');
        spawnBuildDust(b.col, b.row, bt.size[0], bt.size[1]);
        say(`STEAM CLOCK: STAGE ${clockStage(state)} OF 3`);
        updateHUD(state, hudCallbacks);
        return;
    } else if (!canAfford(type, state)) {
        if (!costOf(type, state)) return;
        const short = Object.entries(costOf(type, state)).filter(([res, amt]) => (state.resources[res] || 0) < amt)
            .map(([res, amt]) => `${amt - (state.resources[res] || 0)} MORE ${res.toUpperCase()}`).join(' AND ');
        say(`${bt.name.toUpperCase()} NEEDS ${short}`);
        play('deny');
        return;
    } else {
        state.inputMode = 'build'; state.selectedBuildingType = type; state._ghost = null;
        clearPicked(); state.selectedBuildingId = null;
    }
    play('tap');
    updateHUD(state, hudCallbacks);
}

function handlePlace(col, row) {
    const type = state.selectedBuildingType;
    if (!type) return;
    const at = snapSpot(type, col, row, grid, state);
    const model = at && placeBuilding(type, at.col, at.row, grid, state, pathfinder);
    if (!model) {
        say(type === 'drill' ? 'A DRILL GOES BESIDE A SUPPLY PILE' : 'NO ROOM THERE. TRY THE STREET');
        play('deny');
        return;
    }
    const bt = BuildingType[type];
    play('place');
    spawnBuildDust(at.col, at.row, bt.size[0], bt.size[1]);
    spawnAtTile(at.col, at.row, { text: bt.name.toUpperCase(), color: '#ffde5a', life: 36, size: 9 });
    checkTutorialAdvance(state, 'built');
    state.inputMode = 'normal'; state.selectedBuildingType = null; state._ghost = null;
    updateHUD(state, hudCallbacks);
}

function removeSelected() {
    if (!state.selectedBuildingId) return;
    if (!demolishBuilding(state.selectedBuildingId, grid, state, pathfinder)) return;
    play('remove');
    state.selectedBuildingId = null;
    updateHUD(state, hudCallbacks);
}

function performSave(slot) {
    const targetSlot = slot || state.lastSaveSlot || 1;
    saveGame(targetSlot, state, grid);
    state.lastSaveSlot = targetSlot;
    state.showSaveIndicator = true;
    updateHUD(state, hudCallbacks);
    setTimeout(() => { state.showSaveIndicator = false; updateHUD(state, hudCallbacks); }, 2000);
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            selectedDifficulty = btn.dataset.diff;
        });
    });
    document.querySelector('.diff-btn[data-diff="medium"]').classList.add('selected');

    init();

    const mm = document.getElementById('minimap');
    mm.addEventListener('click', e => {
        if (!camera || !grid) return;
        const rect = mm.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        camera.x = px * GRID_SIZE * TILE_SIZE;
        camera.y = py * GRID_SIZE * TILE_SIZE;
    });
});

// Accessors for webmcp.js -- keep module state private, expose only what agents need
export function mcpGetState() {
    if (!state) return null;
    return {
        resources: state.resources,
        currentTick: state.currentTick,
        currentHour: state.currentHour,
        isNight: state.isNight,
        isPaused: state.isPaused,
        colonists: state.colonists.length,
        buildingCount: state.buildings.length,
        lastSaveSlot: state.lastSaveSlot,
        difficulty: selectedDifficulty,
    };
}

export function mcpStartGame(difficulty) {
    if (difficulty) {
        selectedDifficulty = difficulty;
        setDifficulty(difficulty);
    }
    startGame(null);
}

export function mcpLoadSave(slot) {
    startGame(slot);
}

export function mcpSaveGame(slot) {
    performSave(slot);
}
