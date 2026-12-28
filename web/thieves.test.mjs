import { test } from 'node:test';
import assert from 'node:assert';
import { createGameState, createColonist, createBuilding, createResource } from './js/state.js';
import { TileType, GRID_SIZE } from './js/world.js';
import { Pathfinder } from './js/pathfinder.js';
import { thiefTick, spawnThief, chaseThief, FIRST_THIEF } from './js/thieves.js';
import { jobTick } from './js/systems.js';

function street() {
    const grid = Array.from({ length: GRID_SIZE }, () => new Int8Array(GRID_SIZE).fill(TileType.road));
    const pf = new Pathfinder(); pf.buildGraph(grid);
    const s = createGameState();
    s.buildings.push(createBuilding('generator', 60, 60));
    for (let r = 60; r < 62; r++) for (let c = 60; c < 62; c++) pf.removeNode(c, r);
    s.currentTick = FIRST_THIEF + 1;
    return { s, pf };
}
function run(s, pf, ticks) {
    const news = [];
    for (let i = 0; i < ticks; i++) { s.currentTick++; jobTick(s); news.push(...thiefTick(s, pf).map(n => n.kind)); }
    return news;
}

test('a thief left alone takes a share and gets away', () => {
    const { s, pf } = street();
    assert.ok(spawnThief(s, pf));
    const before = s.resources.materials;
    const news = run(s, pf, 150);
    assert.deepStrictEqual(news.slice(0, 2), ['steal', 'gone']);
    assert.strictEqual(s.resources.materials, before - 10);
});

test('tapping a thief sends one person, who gets it back and returns to work', () => {
    const { s, pf } = street();
    const c = createColonist('Alex', 58, 60); s.colonists.push(c);
    s.resourceNodes.push(createResource('materials', 57, 60, 500));
    c.job = 'gather';
    const thief = spawnThief(s, pf);
    assert.strictEqual(chaseThief(s, thief).length, 1);
    const before = s.resources.materials;
    const news = run(s, pf, 80);
    assert.ok(news.includes('bust'));
    assert.ok(!news.includes('gone'));
    assert.strictEqual(s.resources.materials, before);
    assert.strictEqual(c.job, 'gather');
    assert.strictEqual(c.chase, null);
});

test('a guard dog keeps them off', () => {
    const { s, pf } = street();
    assert.ok(spawnThief(s, pf));
    s.buildings.push(createBuilding('dog', s.thieves[0].col, s.thieves[0].row));
    assert.deepStrictEqual(run(s, pf, 2), ['bust']);
    assert.strictEqual(s.thieves.length, 0);
});
