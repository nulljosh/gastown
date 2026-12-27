// The 2.0 rules: orders gather, machines run on their own, beds gate recruits, the Beacon wins.
import { test } from 'node:test';
import assert from 'node:assert';
import { createGameState, createColonist, checkVictory } from './js/state.js';
import { machineTick, resourceTick, recruitTick, canPlace, placeBuilding, tapTarget } from './js/systems.js';
import { Pathfinder } from './js/pathfinder.js';
import { GRID_SIZE, TileType } from './js/world.js';

const grid = () => Array.from({ length: GRID_SIZE }, () => Array.from({ length: GRID_SIZE }, () => TileType.sidewalk));
const node = (col, row, type = 'materials') => ({ id: 'n' + col, type, col, row, remaining: 50, maxAmount: 50, respawnTicks: 60, ticksSinceDepleted: 0 });

test('a gathering colonist at a node harvests; an idle one does not', () => {
    const s = createGameState(); s.resources.materials = 0;
    s.resourceNodes = [node(5, 5)];
    s.colonists.push(createColonist('A', 5, 6), createColonist('B', 5, 4));
    s.colonists[0].job = 'gather';
    for (let t = 1; t <= 40; t++) { s.currentTick = t; resourceTick(s); }
    assert.equal(s.resources.materials, 10);
});

test('drill needs a node and power; generator makes the power', () => {
    const s = createGameState(); const g = grid(); const pf = new Pathfinder(); pf.buildGraph(g);
    s.resources.materials = 100; s.resources.power = 2;
    s.resourceNodes = [node(10, 10)];
    assert.ok(!canPlace('drill', 30, 30, g, s), 'no node nearby');
    assert.ok(placeBuilding('drill', 10, 11, g, s, pf));
    s.resources.materials = 0; s.resources.power = 0;
    for (let t = 1; t <= 40; t++) { s.currentTick = t; machineTick(s); }
    assert.equal(s.resources.materials, 0, 'dry drill stalls');
    s.buildings.push({ id: 'g', type: 'generator', col: 0, row: 0 });
    for (let t = 41; t <= 80; t++) { s.currentTick = t; machineTick(s); }
    assert.ok(s.resources.materials > 0, 'powered drill mines');
});

test('no bed, no recruit; a shelter opens four beds', () => {
    const s = createGameState(); s.resources.food = 100;
    for (let i = 0; i < 4; i++) s.colonists.push(createColonist('C' + i, 5, 5));
    s.currentTick = 240;
    assert.equal(recruitTick(s), null);
    s.buildings.push({ id: 'b', type: 'shelter', col: 1, row: 1 });
    assert.ok(recruitTick(s));
    assert.equal(s.resources.food, 90);
});

test('the Beacon is the win', () => {
    const s = createGameState();
    assert.ok(!checkVictory(s));
    s.buildings.push({ id: 'x', type: 'beacon', col: 0, row: 0 });
    assert.ok(checkVictory(s));
});

// One tap orders, and buildings that land where they fit. Same rules as JobSystem.crew and BuildSystem.snapSpot.
import { crewFor, orderGather, snapSpot, clockProgress } from './js/systems.js';

test('a tap sends every free hand, then the nearest busy one', () => {
    const s = createGameState(); const g = grid(); const pf = new Pathfinder(); pf.buildGraph(g);
    const bricks = node(8, 8), food = node(2, 9, 'food');
    s.resourceNodes = [bricks, food];
    for (let i = 0; i < 3; i++) s.colonists.push(createColonist('C' + i, 2 + i, 2));
    const first = crewFor(s, bricks);
    assert.equal(first.length, 3);
    for (const c of first) assert.ok(orderGather(c, bricks, pf));
    assert.equal(crewFor(s, bricks).length, 0, 'nobody left to send to the same pile');
    assert.deepEqual(crewFor(s, food).map(c => c.name), ['C0'], 'all busy: the nearest one switches');
    assert.deepEqual(crewFor(s, food, [s.colonists[2].id]).map(c => c.name), ['C2'], 'a picked one goes alone');
});

test('a building snaps to the nearest spot, a drill to a pile', () => {
    const s = createGameState(); const g = grid();
    g[5][5] = TileType.building;
    s.resources.materials = 100; s.resources.power = 10;
    s.resourceNodes = [node(12, 12)];
    const spot = snapSpot('generator', 5, 5, g, s);
    assert.ok(spot && canPlace('generator', spot.col, spot.row, g, s), 'a tap on a roof still finds the street beside it');
    const drill = snapSpot('drill', 13, 13, g, s);
    assert.equal(Math.abs(drill.col - 12) + Math.abs(drill.row - 12), 1, 'beside the pile, never on it');
    assert.equal(snapSpot('drill', 2, 2, g, s), null, 'no pile nearby');
});

test('clock progress is the lesser of its two costs', () => {
    const s = createGameState(); s.resources.materials = 8000; s.resources.power = 250;
    assert.equal(clockProgress(s), 0.25);
});

test('a tap finds a person, a pile, a building or the street', () => {
    const s = createGameState();
    s.resourceNodes = [node(5, 5)];
    s.buildings.push({ id: 'b', type: 'generator', col: 6, row: 5 });
    s.colonists.push(createColonist('A', 9, 9));
    const at = (col, row, dx = 16, dy = 16) => tapTarget(s, col * 32 + dx, row * 32 + dy);
    assert.equal(at(5, 5).pile.col, 5);
    assert.equal(at(4, 4).pile.col, 5, 'one square off still finds the pile');
    assert.equal(at(6, 5).building.id, 'b', 'your building beats the pile beside it');
    assert.equal(at(9, 9).crew.name, 'A');
    const ground = at(20, 20);
    assert.ok(!ground.crew && !ground.pile && !ground.building && ground.col === 20 && ground.row === 20);
    Object.assign(s.colonists[0], { col: 5, row: 5, _renderX: 5 * 32 + 1, _renderY: 5 * 32 + 13 });
    assert.equal(at(5, 5).pile.col, 5, 'the pile keeps its middle');
    assert.equal(at(5, 5, 1, 7).crew.name, 'A', 'the person standing beside it can still be picked');
});
