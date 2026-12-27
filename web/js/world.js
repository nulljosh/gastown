// World generation -- direct port from Swift WorldGenerator + TileType + TileMap

import { createResource } from './state.js';

export const GRID_SIZE = 128;
export const TILE_SIZE = 32;

const AVENUE_SPACING = 16;
const STREET_SPACING = 12;
const AVENUE_WIDTH = 4;
const STREET_WIDTH = 3;

export const TileType = { road: 0, sidewalk: 1, building: 2, billboard: 3, subway: 4, sewer: 5, empty: 6 };

// Minimap colours, matched to the sprites. One city, so one palette.
export const TileColors = {
    [TileType.road]:      '#28325c',
    [TileType.sidewalk]:  '#6c7cac',
    [TileType.building]:  '#3c4a82',
    [TileType.billboard]: '#3d7bff',
    [TileType.subway]:    '#f0f6ff',
    [TileType.sewer]:     '#646ea0',
    [TileType.empty]:     '#182a6c',
};
export function setTilePalette() {}   // kept for theme.js

export const WalkableTiles = new Set([TileType.road, TileType.sidewalk, TileType.subway]);

function isAvenueCol(col) { const o = col % AVENUE_SPACING; return o >= 0 && o < AVENUE_WIDTH; }
function isStreetRow(row) { const o = row % STREET_SPACING; return o >= 0 && o < STREET_WIDTH; }
function isAvenueSidewalkCol(col) { const o = col % AVENUE_SPACING; return o === AVENUE_WIDTH || (o === AVENUE_SPACING - 1 && col > 0); }
function isStreetSidewalkRow(row) { const o = row % STREET_SPACING; return o === STREET_WIDTH || (o === STREET_SPACING - 1 && row > 0); }

export function generateWorld() {
    const grid = [];
    for (let r = 0; r < GRID_SIZE; r++) {
        grid[r] = new Int8Array(GRID_SIZE);
        grid[r].fill(TileType.building);
    }

    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            if (isAvenueCol(c) || isStreetRow(r)) grid[r][c] = TileType.road;
            else if (isAvenueSidewalkCol(c) || isStreetSidewalkRow(r)) grid[r][c] = TileType.sidewalk;
        }
    }

    for (let r = STREET_SPACING; r < GRID_SIZE; r += STREET_SPACING) {
        for (let c = AVENUE_SPACING; c < GRID_SIZE; c += AVENUE_SPACING) {
            if (r < GRID_SIZE && c < GRID_SIZE) grid[r][c] = TileType.subway;
        }
    }

    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            if (grid[r][c] === TileType.building) {
                const adjAvenue = isAvenueSidewalkCol(c - 1) || isAvenueSidewalkCol(c + 1);
                if (adjAvenue && Math.random() < 0.2) grid[r][c] = TileType.billboard;
            }
        }
    }

    addWater(grid);

    const resources = [];
    const resTypes = ['food','food','materials','materials','materials','power'];
    const maxAmounts = { food: 10, materials: 15, power: 8 };

    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            if (grid[r][c] === TileType.sidewalk && Math.random() < 0.025) {
                const rtype = resTypes[Math.floor(Math.random() * resTypes.length)];
                resources.push(createResource(rtype, c, r, maxAmounts[rtype]));
            }
        }
    }

    starterPiles(grid, resources, maxAmounts);
    return { grid, resources };
}

// A new crew always has bricks and food in sight: one pile of each on the sidewalks nearest the start,
// unless the scatter already put one there. Same rule as WorldGenerator.starterPiles.
function starterPiles(grid, resources, maxAmounts) {
    const mid = GRID_SIZE / 2, dist = (c, r) => Math.abs(c - mid) + Math.abs(r - mid);
    const spots = [];
    for (let r = mid - 6; r <= mid + 6; r++) for (let c = mid - 6; c <= mid + 6; c++) {
        if (grid[r]?.[c] === TileType.sidewalk && dist(c, r) >= 2 && !resources.some(n => n.col === c && n.row === r)) spots.push([c, r]);
    }
    spots.sort((a, b) => dist(...a) - dist(...b));
    for (const type of ['materials', 'food']) {
        if (resources.some(n => n.type === type && dist(n.col, n.row) <= 6)) continue;
        const i = spots.findIndex(([c, r]) => !resources.some(n => Math.abs(n.col - c) + Math.abs(n.row - r) < 3));
        if (i < 0) continue;
        const [c, r] = spots.splice(i, 1)[0];
        resources.push(createResource(type, c, r, maxAmounts[type]));
    }
}

// Vancouver: Burrard Inlet along the north edge and False Creek across the south, each with a
// seawall path, and one bridge over the creek. Water is TileType.empty. Same shape as WorldGenerator.addWater.
const INLET_END = 9, CREEK = [106, 112], CREEK_COLS = 88, BRIDGE = [32, 36];
function addWater(grid) {
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const inCreek = r >= CREEK[0] && r < CREEK[1] && c < CREEK_COLS, bridge = c >= BRIDGE[0] && c < BRIDGE[1];
            if (r < INLET_END || (inCreek && !bridge)) grid[r][c] = TileType.empty;
            else if (r === INLET_END || ((r === CREEK[0] - 1 || r === CREEK[1]) && c < CREEK_COLS && !bridge)) grid[r][c] = TileType.sidewalk;
            else if (inCreek) grid[r][c] = TileType.road;
        }
    }
}

export function tileAt(grid, col, row) {
    if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return null;
    return grid[row][col];
}

export function setTile(grid, col, row, type) {
    if (col >= 0 && col < GRID_SIZE && row >= 0 && row < GRID_SIZE) grid[row][col] = type;
}

export function worldToTile(wx, wy) {
    return {
        col: Math.max(0, Math.min(Math.floor(wx / TILE_SIZE), GRID_SIZE - 1)),
        row: Math.max(0, Math.min(Math.floor(wy / TILE_SIZE), GRID_SIZE - 1)),
    };
}

export function tileToWorld(col, row) {
    return { x: col * TILE_SIZE + TILE_SIZE / 2, y: row * TILE_SIZE + TILE_SIZE / 2 };
}
