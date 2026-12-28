// Thieves: the one thing working against you. They walk up to a building, grab a share of your biggest
// supply and run. A crew member next to them, or a guard dog nearby, sends them packing and you get it back.
// Same rules as Sources/Game/Systems/ThiefSystem.swift.
import { clockStage, gameLog } from './state.js';
import { TICKS_PER_DAY, orderGather } from './systems.js';
import { GRID_SIZE } from './world.js';

export const FIRST_THIEF = TICKS_PER_DAY, THIEF_STEP = 2, DOG_REACH = 5, MAX_HAUL = 100;
const hash = n => Math.imul(n, 2654435761) >>> 0;
const reach = (a, b) => Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
export const guarded = (state, at) => state.buildings.some(b => b.type === 'dog' && reach(b, at) <= DOG_REACH);
export const thiefGap = state => Math.max(80, 240 - 20 * state.buildings.length);

export function spawnThief(state, pathfinder, t = state.currentTick) {
    const loot = state.buildings.filter(b => b.type !== 'dog');
    if (!loot.length) return null;
    const mark = loot[(hash(t) >>> 16) % loot.length];   // the low bits of a round tick are all the same
    for (let i = 0; i < 60; i++) {
        const h = hash(t + i * 7919);
        const at = { col: mark.col + (h >>> 3) % 29 - 14, row: mark.row + (h >>> 17) % 29 - 14 };
        if (reach(at, mark) < 10 || at.col < 0 || at.row < 0 || at.col >= GRID_SIZE || at.row >= GRID_SIZE) continue;
        if (guarded(state, at) || state.colonists.some(c => reach(c, at) <= 4)) continue;
        const path = pathfinder.findPathNear(at.col, at.row, mark.col, mark.row);
        if (!path.length) continue;
        const thief = { id: `thief-${t}-${i}`, col: at.col, row: at.row, home: at, path, loot: null };
        state.thieves.push(thief);
        return thief;
    }
    return null;
}

// A tap on a thief sends one person after them: whoever you picked, else the nearest free hand, else anyone.
export function chaseThief(state, thief, picked = []) {
    const near = list => [...list].sort((a, b) => reach(a, thief) - reach(b, thief))[0];
    const who = picked.length ? state.colonists.filter(c => picked.includes(c.id))
        : [near(state.colonists.filter(c => c.job === 'idle' && !c.chase)) || near(state.colonists.filter(c => !c.chase))].filter(Boolean);
    for (const c of who) {
        if (!c.chase) {   // remember the pile they were on, so they go back to it after
            const n = c.pathCols.length, col = n ? c.pathCols[n - 1] : c.col, row = n ? c.pathRows[n - 1] : c.row;
            c.back = c.job === 'gather' ? state.resourceNodes.find(p => Math.abs(p.col - col) + Math.abs(p.row - row) <= 1)?.id ?? null : null;
        }
        c.job = 'idle'; c.chase = thief.id;
    }
    return who;
}

function drop(state, thief) { state.thieves.splice(state.thieves.indexOf(thief), 1); }
function giveBack(state, thief) { if (thief.loot) state.resources[thief.loot.type] += thief.loot.amount; }

function chaseTick(state, pathfinder) {
    for (const c of state.colonists) {
        if (!c.chase) continue;
        const thief = state.thieves.find(t => t.id === c.chase);
        if (thief) {
            if (state.currentTick % THIEF_STEP) continue;
            const path = pathfinder.findPathNear(c.col, c.row, thief.col, thief.row);
            if (path.length) { c.pathCols = path.map(p => p.col); c.pathRows = path.map(p => p.row); c.pathIndex = 0; }
            continue;
        }
        const pile = state.resourceNodes.find(p => p.id === c.back);
        c.chase = null; c.back = null; c.pathCols = []; c.pathRows = []; c.pathIndex = 0;
        if (pile) orderGather(c, pile, pathfinder);
    }
}

// Returns what happened, so the game can say it: { kind: 'spawn' | 'steal' | 'bust' | 'gone', loot }.
export function thiefTick(state, pathfinder) {
    const t = state.currentTick, news = [];
    for (const thief of [...state.thieves]) {
        if (guarded(state, thief) || state.colonists.some(c => reach(c, thief) <= 1)) {
            giveBack(state, thief); drop(state, thief);
            news.push({ kind: 'bust', loot: thief.loot });
            continue;
        }
        if (t % THIEF_STEP) continue;
        const next = thief.path.shift();
        if (next) {
            if (!pathfinder.walkable[next.row * GRID_SIZE + next.col]) {   // you built across their way
                const to = thief.path.at(-1) || next, there = reach(thief, to) <= 1;   // next door is as good as there
                thief.path = there ? [] : pathfinder.findPathNear(thief.col, thief.row, to.col, to.row);
                if (!there && !thief.path.length) { giveBack(state, thief); drop(state, thief); }
                continue;
            }
            thief.col = next.col; thief.row = next.row;
            continue;
        }
        if (thief.loot) { drop(state, thief); news.push({ kind: 'gone', loot: thief.loot }); continue; }
        const [type, have] = ['materials', 'power', 'food'].map(r => [r, state.resources[r]]).sort((a, b) => b[1] - a[1])[0];
        const amount = Math.min(have, MAX_HAUL, Math.max(10, Math.floor(have / 20)));
        state.resources[type] -= amount;
        thief.loot = { type, amount };
        thief.path = pathfinder.findPathNear(thief.col, thief.row, thief.home.col, thief.home.row);
        gameLog(state, `A thief took ${amount} ${type}`);
        news.push({ kind: 'steal', loot: thief.loot });
    }
    chaseTick(state, pathfinder);
    if (t >= FIRST_THIEF && t % thiefGap(state) === 0 && state.thieves.length < 1 + clockStage(state) && spawnThief(state, pathfinder)) {
        news.push({ kind: 'spawn' });
    }
    return news;
}
