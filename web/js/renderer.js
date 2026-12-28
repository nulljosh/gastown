// Canvas renderer -- 16-bit style sprites, cached to offscreen canvases

import { TILE_SIZE, TileColors, GRID_SIZE } from './world.js';
import { BuildingType } from './state.js';
import { touchesGenerator } from './systems.js';
import { DOG_REACH } from './thieves.js';
import { renderParticles } from './particles.js';

// Sprites come from scripts/gen_sprites.py: the same pixel art the native app ships, at 2x.
// Nothing draws until its image has loaded.
const TILE_SPRITE = ['tile_road', 'tile_sidewalk', 'tile_building', 'tile_billboard', 'tile_subway', 'tile_sewer', 'tile_empty'];
const NAMES = [...TILE_SPRITE, 'lamp', 'light_pool', 'shelter', 'generator', 'drill', 'beacon', 'dog', 'thief_idle', 'thief_walk1', 'thief_walk2', 'res_food', 'res_materials', 'res_power'];
for (let k = 0; k < 4; k++) NAMES.push(`tile_roof_${k}`, `tile_roof_${k}_d`, `tile_wall_${k}`, `tile_wall_${k}_b`, `colonist_${k}_idle`, `colonist_${k}_walk1`, `colonist_${k}_walk2`);
const sprites = {};
for (const n of NAMES) {
    const im = new Image();
    im.src = `sprites/${n}.png`;
    sprites[n] = im;
}
const sprite = n => (sprites[n]?.complete && sprites[n].naturalWidth > 0 ? sprites[n] : null);

function boost(ctx, x, y) {
    ctx.font = "700 9px 'Gastown Sans', sans-serif"; ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = '#0a0c1c'; ctx.strokeText('+50%', x, y);
    ctx.fillStyle = '#ffde5a'; ctx.fillText('+50%', x, y);
    ctx.textAlign = 'left';
}

export function setRenderTheme() {}   // the city is one look, day or night; kept for theme.js

const hash = (c, r) => (Math.imul(c, 73856093) ^ Math.imul(r, 19349663)) >>> 0;
const B = 2, BB = 3; // TileType.building, billboard
const isBlock = t => t === B || t === BB;

// A city block is one colour. Its bottom row shows the street front, with the lights on in most windows.
function blockSprite(grid, c, r, built) {
    const k = hash(Math.floor(c / 16) + 3, Math.floor(r / 12) + 7) % 4, h = hash(c, r);
    const below = grid[r + 1]?.[c];
    if (below !== undefined && (!isBlock(below) || built.has((r + 1) * GRID_SIZE + c))) return `tile_wall_${k}${h % 3 === 0 ? '_b' : ''}`;
    return `tile_roof_${k}${h % 9 === 0 ? '_d' : ''}`;
}
export const hasLamp = (grid, c, r) => grid[r][c] === 1 && hash(c, r) % 13 === 0;
export const crewLook = c => (c._look ??= (parseInt(c.id, 10) || 0) % 4);   // ids count up, so people who arrive together differ

function dogRange(ctx, col, row) {
    const T = TILE_SIZE, side = (2 * DOG_REACH + 1) * T;
    ctx.save(); ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255, 222, 90, 0.8)';
    ctx.strokeRect((col - DOG_REACH) * T, (row - DOG_REACH) * T, side, side);
    ctx.restore();
}

// Render tick for walk animation
let renderTick = 0;

export function renderWorld(ctx, canvas, camera, grid, state) {
    renderTick++;
    ctx.save();
    camera.applyTransform(ctx, canvas);

    const bounds = camera.visibleBounds(canvas);
    const T = TILE_SIZE;
    ctx.imageSmoothingEnabled = false; // pixel art

    // The ground under what the player built is street, not roof.
    const built = new Set();
    for (const b of state.buildings) {
        const [w, h] = BuildingType[b.type].size;
        for (let r = b.row; r < b.row + h; r++) for (let c = b.col; c < b.col + w; c++) built.add(r * GRID_SIZE + c);
    }

    // Tiles
    for (let r = bounds.minRow; r <= bounds.maxRow; r++) {
        for (let c = bounds.minCol; c <= bounds.maxCol; c++) {
            const t = grid[r][c];
            const name = built.has(r * GRID_SIZE + c) ? 'tile_sidewalk' : t === B ? blockSprite(grid, c, r, built) : TILE_SPRITE[t];
            const im = sprite(name);
            if (im) ctx.drawImage(im, c * T, r * T, T, T);
        }
    }

    // Lamp light pools on the street, brighter after dark
    const pool = sprite('light_pool'), post = sprite('lamp');
    const lamps = [];
    for (let r = Math.max(0, bounds.minRow - 3); r <= Math.min(GRID_SIZE - 1, bounds.maxRow + 3); r++) {
        for (let c = Math.max(0, bounds.minCol - 3); c <= Math.min(GRID_SIZE - 1, bounds.maxCol + 3); c++) {
            if (hasLamp(grid, c, r)) lamps.push([c, r]);
        }
    }
    if (pool) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = state.isNight ? 0.8 : 0.45;
        for (const [c, r] of lamps) ctx.drawImage(pool, c * T + T / 2 - 80, r * T + T / 2 - 72, 160, 160);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }
    if (post) for (const [c, r] of lamps) ctx.drawImage(post, c * T, r * T - 20, T, 48);

    // Supply piles
    for (const rn of state.resourceNodes) {
        if (rn.col < bounds.minCol || rn.col > bounds.maxCol || rn.row < bounds.minRow || rn.row > bounds.maxRow) continue;
        const im = sprite('res_' + rn.type);
        if (!im) continue;
        ctx.globalAlpha = rn.remaining <= 0 ? 0.3 : 1;
        ctx.drawImage(im, rn.col * T, rn.row * T - 2, T, T);
        ctx.globalAlpha = 1;
    }

    // Buildings stand on their footprint and may rise above it (the Steam Clock is three tiles tall)
    for (const b of state.buildings) {
        const bt = BuildingType[b.type];
        if (!bt) continue;
        const [w, h] = bt.size;
        if (b.col + w < bounds.minCol || b.col > bounds.maxCol + 1 || b.row + h < bounds.minRow || b.row > bounds.maxRow + 3) continue;
        const bim = sprite(b.type);
        if (!bim) continue;
        const dw = w * T, dh = dw * bim.naturalHeight / bim.naturalWidth;
        if (b.id === state.selectedBuildingId) {
            ctx.strokeStyle = '#ffde5a'; ctx.lineWidth = 2;
            ctx.strokeRect(b.col * T + 1, b.row * T + 1, w * T - 2, h * T - 2);
            if (b.type === 'dog') dogRange(ctx, b.col, b.row);
        }
        // the Steam Clock shows only as much of itself as has been raised
        const up = b.type === 'beacon' ? (b.stage ?? 3) / 3 : 1, cut = bim.naturalHeight * (1 - up);
        ctx.drawImage(bim, 0, cut, bim.naturalWidth, bim.naturalHeight - cut, b.col * T, (b.row + h) * T - dh * up, dw, dh * up);
    }

    // Crew, the lower ones drawn last so they stand in front
    const slots = huddle(state);
    for (const c of [...state.colonists].sort((a, b) => (a._renderY ?? a.row * T) - (b._renderY ?? b.row * T))) {
        if (c.col < bounds.minCol - 2 || c.col > bounds.maxCol + 2 || c.row < bounds.minRow - 2 || c.row > bounds.maxRow + 2) continue;
        const [dx, dy] = slots.get(c.id) || [0, 0];
        const targetX = c.col * T + T / 2 + dx;
        const targetY = c.row * T + T / 2 + dy;
        if (c._renderX === undefined) { c._renderX = targetX; c._renderY = targetY; }
        c._renderX += (targetX - c._renderX) * 0.25;
        c._renderY += (targetY - c._renderY) * 0.25;
        const x = Math.round(c._renderX), y = Math.round(c._renderY);
        const moving = c.pathIndex < c.pathCols.length;
        const working = c.job === 'gather' && !moving;

        const isSelected = c.id === state.selectedColonistId || (state.selectedColonistIds && state.selectedColonistIds.has(c.id));
        if (isSelected) {
            ctx.strokeStyle = '#ffde5a';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(x, y + 13, 15, 6, 0, 0, Math.PI * 2);
            ctx.stroke();
        }
        const frame = moving ? (Math.floor(renderTick / 8) % 2 ? 'walk1' : 'walk2') : 'idle';
        const cim = sprite(`colonist_${crewLook(c)}_${frame}`);
        const hop = working && Math.floor(renderTick / 10) % 2 ? 2 : 0;   // a little hop while they work
        if (cim) ctx.drawImage(cim, x - 20, y - 26 - hop, 40, 40);

        // A free hand asks for work: a small yellow mark over the head.
        if (c.job === 'idle' && !c.chase && !moving && !state.demoMode) {
            const by = y - 38 - (Math.floor(renderTick / 20) % 2);
            ctx.fillStyle = '#0a0c1c'; ctx.fillRect(x - 5, by - 1, 10, 12);
            ctx.fillStyle = '#ffde5a'; ctx.fillRect(x - 4, by, 8, 10);
            ctx.fillStyle = '#0a0c1c'; ctx.fillRect(x - 1, by + 2, 2, 4); ctx.fillRect(x - 1, by + 7, 2, 2);
        }
    }

    // Thieves, with what they grabbed held over their heads
    for (const t of state.thieves) {
        const tx = t.col * T + T / 2, ty = t.row * T + T / 2;
        if (t._renderX === undefined) { t._renderX = tx; t._renderY = ty; }
        const far = Math.hypot(tx - t._renderX, ty - t._renderY);
        t._renderX += (tx - t._renderX) * 0.15;
        t._renderY += (ty - t._renderY) * 0.15;
        const x = Math.round(t._renderX), y = Math.round(t._renderY);
        const tim = sprite(far > 2 ? `thief_${Math.floor(renderTick / 7) % 2 ? 'walk1' : 'walk2'}` : 'thief_idle');
        if (tim) ctx.drawImage(tim, x - 20, y - 26, 40, 40);
        const bag = t.loot && sprite('res_' + t.loot.type);
        if (bag) ctx.drawImage(bag, x - 10, y - 44, 20, 20);
        else { ctx.fillStyle = '#0a0c1c'; ctx.fillRect(x - 5, y - 39, 10, 12); ctx.fillStyle = '#e84048'; ctx.fillRect(x - 4, y - 38, 8, 10); }
    }

    // Over the crew's heads: which drills a generator is boosting
    for (const b of state.buildings) if (b.type === 'drill' && touchesGenerator(state, b.col, b.row)) boost(ctx, b.col * T + T / 2, b.row * T - 4);

    // Particles
    renderParticles(ctx);

    // Where an order landed: a ring that opens out
    if (state._ping) {
        const p = state._ping, t = (renderTick - p.t) / 24;
        if (p.t === undefined) p.t = renderTick;
        else if (t >= 1) state._ping = null;
        else {
            ctx.globalAlpha = 1 - t; ctx.strokeStyle = '#ffde5a'; ctx.lineWidth = 3;
            ctx.strokeRect(p.x - 14 - t * 12, p.y - 14 - t * 12, 28 + t * 24, 28 + t * 24);
            ctx.globalAlpha = 1;
        }
    }

    // Build ghost: the building itself, where it would land
    const g = state._ghost;
    if (state.inputMode === 'build' && state.selectedBuildingType && g) {
        const bt = BuildingType[state.selectedBuildingType], gim = sprite(state.selectedBuildingType);
        const [w, h] = bt.size;
        ctx.fillStyle = g.ok ? 'rgba(90, 220, 140, 0.28)' : 'rgba(232, 64, 72, 0.3)';
        ctx.fillRect(g.col * T, g.row * T, w * T, h * T);
        if (state.selectedBuildingType === 'dog' && g.ok) dogRange(ctx, g.col, g.row);
        if (gim && g.ok) {
            const dw = w * T, dh = dw * gim.naturalHeight / gim.naturalWidth;
            ctx.globalAlpha = 0.7; ctx.drawImage(gim, g.col * T, (g.row + h) * T - dh, dw, dh); ctx.globalAlpha = 1;
        }
    }

    // Selection rectangle
    if (state._selRect) {
        const r = state._selRect;
        ctx.strokeStyle = '#ffde5a';
        ctx.fillStyle = 'rgba(255, 222, 90, 0.12)';
        ctx.lineWidth = 2;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
    }

    ctx.restore();

    // Night: a blue dusk over the whole view, deepest from 22:00 to 04:00. It stays readable.
    if (state.isNight) {
        const h = state.currentHour, deep = h >= 22 || h < 4;
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = deep ? 'rgba(8, 12, 44, 0.3)' : 'rgba(8, 12, 44, 0.16)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
    }
    renderRain(ctx, canvas, state.isNight);
}

// People standing on one square fan out around it, so four never look like one, and a pile under them stays
// in sight. Same table as ColonistNode.huddle.
const HUDDLE = [[-15, -3], [15, -3], [-9, 13], [9, 13], [0, -19], [-23, 9], [23, 9], [0, 22]];
export function huddle(state) {
    const at = new Map(), slots = new Map();
    for (const c of state.colonists) {
        if (c.pathIndex < c.pathCols.length) continue;
        const k = `${c.col},${c.row}`;
        if (!at.has(k)) at.set(k, []);
        at.get(k).push(c.id);
    }
    const piles = new Set(state.resourceNodes.map(n => `${n.col},${n.row}`));
    for (const [k, ids] of at) if (ids.length > 1 || piles.has(k)) ids.forEach((id, i) => slots.set(id, HUDDLE[i % HUDDLE.length]));
    return slots;
}

// Vancouver rain: light, always, a little heavier at night. Screen space, so it never pans.
const DROPS = Array.from({ length: 140 }, (_, i) => ({ x: (i * 97.13) % 1, y: (i * 57.71) % 1, s: 0.6 + ((i * 31) % 10) / 20 }));
function renderRain(ctx, canvas, night) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = night ? 'rgba(160, 180, 230, 0.32)' : 'rgba(190, 205, 235, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const t = renderTick * 0.012;
    for (const d of DROPS) {
        const x = ((d.x + t * 0.25 * d.s) % 1) * canvas.width, y = ((d.y + t * d.s) % 1) * canvas.height;
        ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 11 * d.s);
    }
    ctx.stroke();
    ctx.restore();
}

// Minimap
export function renderMinimap(ctx, canvas, grid, state, camera) {
    const mw = canvas.width;
    const mh = canvas.height;
    const scale = mw / (GRID_SIZE * TILE_SIZE);

    ctx.fillStyle = '#182a6c';
    ctx.fillRect(0, 0, mw, mh);

    const step = Math.max(1, Math.floor(GRID_SIZE / mw));
    for (let r = 0; r < GRID_SIZE; r += step) {
        if (!grid[r]) continue;
        for (let c = 0; c < GRID_SIZE; c += step) {
            ctx.fillStyle = TileColors[grid[r][c]] || '#182a6c';
            const px = (c * TILE_SIZE) * scale;
            const py = (r * TILE_SIZE) * scale;
            const ps = TILE_SIZE * scale * step;
            ctx.fillRect(px, py, Math.max(1, ps), Math.max(1, ps));
        }
    }

    ctx.fillStyle = '#ffde5a';
    for (const b of state.buildings) ctx.fillRect(b.col * TILE_SIZE * scale - 1, b.row * TILE_SIZE * scale - 1, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillStyle = '#e84048';
    for (const t of state.thieves) ctx.fillRect(t.col * TILE_SIZE * scale - 2, t.row * TILE_SIZE * scale - 2, 5, 5);
    ctx.fillStyle = '#ffffff';
    for (const c of state.colonists) {
        const px = c.col * TILE_SIZE * scale;
        const py = c.row * TILE_SIZE * scale;
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, Math.PI * 2);
        ctx.fill();
    }

    const bounds = camera.visibleBounds(document.getElementById('game'));
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
        bounds.minCol * TILE_SIZE * scale,
        bounds.minRow * TILE_SIZE * scale,
        (bounds.maxCol - bounds.minCol) * TILE_SIZE * scale,
        (bounds.maxRow - bounds.minRow) * TILE_SIZE * scale
    );
}
