// Game systems: time, machines, gathering, building, orders, recruits

import { gameLog, createBuilding, createColonist, BuildingType, randomColonistName, costOf, clock, has } from './state.js';
import { TileType, TILE_SIZE, tileAt, setTile } from './world.js';

// TimeSystem -- uses real clock for day/night in wallpaper mode
export const TICKS_PER_DAY = 240;
let accumulated = 0;
let TICK_INTERVAL = 0.25;
export function setDifficulty(level) {
    if (level === 'easy')   { TICK_INTERVAL = 0.35; }
    if (level === 'medium') { TICK_INTERVAL = 0.25; }
    if (level === 'hard')   { TICK_INTERVAL = 0.15; }
}

export function timeTick(dt, state) {
    if (state.isPaused) return false;
    accumulated += dt;
    if (accumulated >= TICK_INTERVAL) {
        accumulated -= TICK_INTERVAL;
        state.currentTick++;
        if (state.wallpaperMode) {
            state.currentHour = new Date().getHours();
        } else {
            state.currentHour = Math.floor((state.currentTick % TICKS_PER_DAY) / 10);
        }
        state.isNight = state.currentHour >= 20 || state.currentHour < 6;
        return true;
    }
    return false;
}

export const BASE_BEDS = 4, BEDS_PER_SHELTER = 4, MAX_COLONISTS = 20;

// Machines run on their own, once per building per tick, whether or not anyone is nearby.
export const GATHER_EVERY = 4, DRILL_EVERY = 4, GEN_EVERY = 2, DRILL_REACH = 1, DRILL_YIELD = 1;
export function machineTick(state) {
    const t = state.currentTick;
    for (const b of state.buildings) {
        if (b.type === 'generator' && t % GEN_EVERY === 0) {
            state.resources.power++;
            if (has(state, 'boilers') && t % (GEN_EVERY * 2) === 0) state.resources.power++;
        } else if (b.type === 'drill' && t % DRILL_EVERY === 0 && state.resources.power >= 1) {
            const rn = nodeNear(state, b.col, b.row, DRILL_REACH);
            if (!rn) continue;
            state.resources.power--;
            const other = t % (DRILL_EVERY * 2) === 0;   // every other dig: one extra is +50%
            const extra = other ? (has(state, 'bits') ? 1 : 0) + (touchesGenerator(state, b.col, b.row) ? 1 : 0) : 0;
            state.resources[rn.type] += DRILL_YIELD + extra; // ponytail: ore patches never run dry under a drill
        }
    }
}

// A drill that touches a generator (corners count) digs 50% more.
export function touchesGenerator(state, col, row) {
    return state.buildings.some(g => g.type === 'generator' && col >= g.col - 1 && col <= g.col + 2 && row >= g.row - 1 && row <= g.row + 2);
}

export function nodeNear(state, col, row, reach) {
    return state.resourceNodes.find(rn => Math.abs(rn.col - col) + Math.abs(rn.row - row) <= reach) || null;
}

// ResourceSystem: nodes respawn; a colonist standing at a node harvests it.
export function resourceTick(state) {
    for (const rn of state.resourceNodes) {
        if (rn.remaining <= 0 && ++rn.ticksSinceDepleted >= rn.respawnTicks) {
            rn.remaining = rn.maxAmount;
            rn.ticksSinceDepleted = 0;
        }
    }
    if (state.currentTick % GATHER_EVERY !== 0) return;
    for (const c of state.colonists) {
        if (c.job !== 'gather') continue;
        const rn = state.resourceNodes.find(n => n.remaining > 0 && Math.abs(n.col - c.col) + Math.abs(n.row - c.row) <= 1);
        if (!rn) continue;
        const n = Math.min(rn.remaining, has(state, 'backs') && state.currentTick % (GATHER_EVERY * 2) === 0 ? 2 : 1);
        rn.remaining -= n; state.resources[rn.type] += n;
    }
}

// BuildSystem
export function canPlace(type, col, row, grid, state) {
    const bt = BuildingType[type];
    const [w, h] = bt.size;
    if (type === 'beacon' && clock(state)) return false;   // one clock, raised in place
    if (type === 'drill') { // one drill per ore patch
        const rn = nodeNear(state, col, row, DRILL_REACH);
        if (!rn || state.buildings.some(b => b.type === 'drill' && nodeNear(state, b.col, b.row, DRILL_REACH) === rn)) return false;
    }
    for (let r = row; r < row + h; r++) {
        for (let c = col; c < col + w; c++) {
            const t = tileAt(grid, c, r);
            if (t === null || !isWalkable(t)) return false;
            // never wall a survivor in
            if (state.colonists.some(k => k.col === c && k.row === r)) return false;
        }
    }
    return canAfford(type, state);
}

export function canAfford(type, state) {
    const cost = costOf(type, state);
    return !!cost && Object.entries(cost).every(([res, amt]) => (state.resources[res] || 0) >= amt);
}

function pay(state, cost) { for (const [res, amt] of Object.entries(cost)) state.resources[res] -= amt; }

// The next stage of a clock that is already standing.
export function raiseClock(state) {
    const b = clock(state);
    if (!b || !canAfford('beacon', state)) return false;
    pay(state, costOf('beacon', state));
    b.stage++;
    gameLog(state, `Raised the Steam Clock to stage ${b.stage}`);
    return true;
}

// A tap does not have to land on the exact tile. Returns the nearest spot that works, or null.
// A drill goes beside the nearest supply pile that has no drill yet.
export function snapSpot(type, col, row, grid, state, reach = 3) {
    if (type === 'drill') {
        const piles = state.resourceNodes
            .map(n => ({ n, d: Math.abs(n.col - col) + Math.abs(n.row - row) }))
            .filter(p => p.d <= reach + 1).sort((a, b) => a.d - b.d);
        for (const { n } of piles) {
            let best = null;
            for (const [dc, dr] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
                const c = n.col + dc, r = n.row + dr;
                if (!canPlace('drill', c, r, grid, state)) continue;
                const d = Math.abs(c - col) + Math.abs(r - row);
                if (!best || d < best.d) best = { col: c, row: r, d };
            }
            if (best) return { col: best.col, row: best.row };
        }
        return null;
    }
    for (let d = 0; d <= reach; d++) {
        for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
            if (Math.max(Math.abs(dc), Math.abs(dr)) !== d) continue;
            if (canPlace(type, col + dc, row + dr, grid, state)) return { col: col + dc, row: row + dr };
        }
    }
    return null;
}

function isWalkable(t) { return t === TileType.road || t === TileType.sidewalk || t === TileType.subway; }

export function placeBuilding(type, col, row, grid, state, pathfinder) {
    if (!canPlace(type, col, row, grid, state)) return null;
    const bt = BuildingType[type];
    pay(state, costOf(type, state));
    const [w, h] = bt.size;
    for (let r = row; r < row + h; r++) {
        for (let c = col; c < col + w; c++) {
            setTile(grid, c, r, TileType.building);
            pathfinder.removeNode(c, r);
        }
    }
    // Anyone routed through the new footprint re-plans; a stale path would walk them into the wall.
    for (const c of state.colonists) {
        for (let i = c.pathIndex; i < c.pathCols.length; i++) {
            const pc = c.pathCols[i], pr = c.pathRows[i];
            if (pc >= col && pc < col + w && pr >= row && pr < row + h) { c.pathCols = []; c.pathRows = []; c.pathIndex = 0; break; }
        }
    }
    const model = createBuilding(type, col, row);
    if (type === 'beacon') model.stage = 1;
    state.buildings.push(model);
    gameLog(state, `Built ${bt.name}`);
    return model;
}

export function demolishBuilding(id, grid, state, pathfinder) {
    const idx = state.buildings.findIndex(b => b.id === id);
    if (idx === -1 || state.buildings[idx].type === 'beacon') return false;   // the clock stays
    const b = state.buildings[idx];
    const bt = BuildingType[b.type];
    const [w, h] = bt.size;
    for (let r = b.row; r < b.row + h; r++) {
        for (let c = b.col; c < b.col + w; c++) {
            setTile(grid, c, r, TileType.sidewalk);
            pathfinder.addNode(c, r);
        }
    }
    state.buildings.splice(idx, 1);
    gameLog(state, `Demolished ${bt.name}`);
    return true;
}

// JobSystem: colonists only walk. Orders (input) set the path and job; resourceTick does the work.
export function jobTick(state) {
    for (const c of state.colonists) {
        if (c.pathIndex >= c.pathCols.length) continue;
        c.col = c.pathCols[c.pathIndex];
        c.row = c.pathRows[c.pathIndex];
        c.pathIndex++;
    }
}

// What a tap lands on: a person, a supply pile, one of your buildings, or else the street.
// People huddle around a square, so the closest one wins, and a pile keeps its own middle. A pile one
// square away still counts (fat fingers), unless that square is a building of yours.
export function tapTarget(state, wx, wy) {
    const col = Math.floor(wx / TILE_SIZE), row = Math.floor(wy / TILE_SIZE);
    // A thief wins the tap: they are the thing in a hurry.
    const thief = state.thieves?.find(t => Math.abs(wx - (t._renderX ?? (t.col + 0.5) * TILE_SIZE)) < 24
        && Math.abs(wy - ((t._renderY ?? (t.row + 0.5) * TILE_SIZE) - 6)) < 26);
    if (thief) return { thief, col, row };
    const far = (x, y) => Math.hypot(wx - x, wy - y);
    const under = state.resourceNodes.find(n => n.col === col && n.row === row);
    let crew = null, best = under ? far((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE) : Infinity;
    for (const c of state.colonists) {
        const x = c._renderX ?? (c.col + 0.5) * TILE_SIZE, y = (c._renderY ?? (c.row + 0.5) * TILE_SIZE) - 6;
        if (Math.abs(wx - x) < 20 && Math.abs(wy - y) < 22 && far(x, y) < best) { best = far(x, y); crew = c; }
    }
    if (crew) return { crew, col, row };
    const building = state.buildings.find(b => {
        const [w, h] = BuildingType[b.type].size;
        return col >= b.col && col < b.col + w && row >= b.row && row < b.row + h;
    });
    const pile = under || (building ? undefined : state.resourceNodes.find(n => Math.max(Math.abs(n.col - col), Math.abs(n.row - row)) === 1));
    return { pile, building: pile ? undefined : building, col, row };
}

// Orders. A tap on a supply pile is the order, and this says who answers it: the ones you picked,
// or else every free hand, or else (everyone is busy) the nearest one working somewhere else.
// It only ever runs on a tap. Nobody finds work alone.
const worksAt = (c, node) => {
    if (c.job !== 'gather') return false;
    const n = c.pathCols.length, col = n ? c.pathCols[n - 1] : c.col, row = n ? c.pathRows[n - 1] : c.row;
    return Math.abs(col - node.col) + Math.abs(row - node.row) <= 1;
};
export function crewFor(state, node, picked = []) {
    if (picked.length) return state.colonists.filter(c => picked.includes(c.id));
    const free = state.colonists.filter(c => c.job === 'idle' && !c.chase);
    if (free.length) return free;
    const dist = c => Math.abs(c.col - node.col) + Math.abs(c.row - node.row);
    const other = state.colonists.filter(c => !worksAt(c, node)).sort((a, b) => dist(a) - dist(b))[0];
    return other ? [other] : [];
}

export function orderGather(c, node, pathfinder) {
    const beside = Math.abs(c.col - node.col) + Math.abs(c.row - node.row) <= 1;
    const path = beside ? [] : pathfinder.findPathNear(c.col, c.row, node.col, node.row);
    if (!beside && !path.length) return false;
    c.job = 'gather'; c.chase = null;
    c.pathCols = path.map(p => p.col); c.pathRows = path.map(p => p.row); c.pathIndex = 0;
    return true;
}

export function orderMove(c, col, row, pathfinder) {
    const path = pathfinder.findPath(c.col, c.row, col, row);
    if (!path.length) return false;
    c.job = 'idle'; c.chase = null;
    c.pathCols = path.map(p => p.col); c.pathRows = path.map(p => p.row); c.pathIndex = 0;
    return true;
}

export const bedCount = state => Math.min(MAX_COLONISTS, BASE_BEDS
    + (has(state, 'bunks') ? 6 : BEDS_PER_SHELTER) * state.buildings.filter(b => b.type === 'shelter').length);

// How close the next stage of the Steam Clock is, 0 to 1: the lesser of the things it costs.
export function clockProgress(state) {
    const cost = costOf('beacon', state);
    if (!cost) return 1;
    return Math.min(1, ...Object.entries(cost).map(([res, amt]) => (state.resources[res] || 0) / amt));
}

// Recruits: once a day, a survivor walks in if there is a free bed and 10 food. They arrive idle.
export function recruitTick(state) {
    const open = has(state, 'door'), every = open ? TICKS_PER_DAY / 2 : TICKS_PER_DAY, meal = open ? 0 : 10;
    if (state.demoMode || state.currentTick === 0 || state.currentTick % every !== 0) return null;
    if (!state.colonists.length) return null;
    if (state.colonists.length >= bedCount(state) || state.resources.food < meal) return null;
    state.resources.food -= meal;
    const host = state.colonists[0];
    const c = createColonist(randomColonistName(state.colonists), host.col, host.row);
    state.colonists.push(c);
    gameLog(state, `${c.name} arrives, looking for work`);
    return c;
}

// Wallpaper auto-camera: slow drift
export function wallpaperCameraTick(camera, state) {
    if (!state.wallpaperMode && !state.demoMode) return;
    if (!state.colonists.length) return;
    const target = state.colonists[Math.floor(state.currentTick / 120) % state.colonists.length];
    camera.x += (target.col * 32 + 16 - camera.x) * 0.02;
    camera.y += (target.row * 32 + 16 - camera.y) * 0.02;
}

// DemoSystem: menu attract mode ONLY. Never runs in a real game: every call site
// and this guard require state.demoMode, set only for the throwaway menu background.
export function demoTick(state, grid, pathfinder) {
    if (!state.demoMode) return;
    for (const c of state.colonists) {
        if (c.job !== 'idle' || Math.random() > 0.05) continue;
        const nodes = state.resourceNodes.filter(n => n.remaining > 0);
        if (!nodes.length) continue;
        const n = nodes[Math.floor(Math.random() * nodes.length)];
        const path = pathfinder.findPath(c.col, c.row, n.col, n.row);
        if (!path.length) continue;
        c.job = 'gather';
        c.pathCols = path.map(p => p.col);
        c.pathRows = path.map(p => p.row);
        c.pathIndex = 0;
    }
    if (state.currentTick % 16 !== 0 || !state.colonists.length) return;
    const types = Object.keys(BuildingType); // the attract city may raise a Steam Clock too; demo never checks victory
    const type = types[Math.floor(Math.random() * types.length)];
    const near = state.colonists[Math.floor(Math.random() * state.colonists.length)];
    for (let i = 0; i < 12; i++) {
        let col = near.col + Math.floor(Math.random() * 11) - 5, row = near.row + Math.floor(Math.random() * 11) - 5;
        if (type === 'drill') { // a drill only works beside a resource
            const rn = state.resourceNodes[Math.floor(Math.random() * state.resourceNodes.length)];
            col = rn.col + Math.floor(Math.random() * 3) - 1; row = rn.row + Math.floor(Math.random() * 3) - 1;
        }
        if (placeBuilding(type, col, row, grid, state, pathfinder)) return;
    }
}
