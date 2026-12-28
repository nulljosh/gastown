import { test } from 'node:test';
import assert from 'node:assert';
import { createGameState } from './js/state.js';
import { Camera } from './js/camera.js';
import { setupInput } from './js/input.js';

test('fingers apart zooms in', () => {
    const cam = new Camera();
    cam.pinch(2);
    assert.strictEqual(cam.zoom, 0.5);   // a smaller number draws the world bigger
});

// A page just big enough for the input handler: it keeps the listeners so a test can fire touches.
function touchPage(state) {
    const on = {}, taps = [];
    globalThis.document = { addEventListener() {} };
    const canvas = { width: 400, height: 800, addEventListener: (k, f) => { on[k] = f; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }) };
    const camera = new Camera();
    setupInput(canvas, camera, state, { onSelectEntity: () => taps.push(1), onPlaceBuilding: () => taps.push(1) });
    const send = (kind, id, x, y) => on[kind]({ preventDefault() {}, changedTouches: [{ identifier: id, clientX: x, clientY: y }] });
    return { camera, send, taps };
}

test('spreading two fingers zooms in, and lifting them is not a tap', () => {
    const { camera, send, taps } = touchPage(createGameState());
    send('touchstart', 1, 180, 400); send('touchstart', 2, 220, 400);
    send('touchmove', 2, 221, 400); send('touchmove', 2, 300, 400);
    assert.ok(camera.zoom < 1, `zoom ${camera.zoom}`);
    send('touchend', 2, 300, 400); send('touchend', 1, 180, 400);
    assert.strictEqual(taps.length, 0);
    send('touchstart', 3, 100, 100); send('touchend', 3, 100, 100);
    assert.strictEqual(taps.length, 1, 'a plain tap still works');
});
