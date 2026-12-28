// Music and sound effects (made by scripts/gen_audio.py). Browsers stay silent until the first tap or key.
const EFFECTS = ['tap', 'order', 'brick', 'food', 'place', 'deny', 'remove', 'join', 'win'];
const GAP = { brick: 420, food: 420 };   // gathering is a steady knock, not a rattle

let ac = null;
let musicGain = null;
let track = null;      // { name, source, gain }
let wanted = 'music_day';
const buffers = {};
const last = {};

export const prefs = {
    get sound() { return localStorage.getItem('nyc2_sound') !== 'off'; },
    set sound(on) { localStorage.setItem('nyc2_sound', on ? 'on' : 'off'); },
    get music() { return localStorage.getItem('nyc2_music') !== 'off'; },
    set music(on) { localStorage.setItem('nyc2_music', on ? 'on' : 'off'); start(); },
};

function load(name) {
    return buffers[name] ??= fetch(new URL(`../audio/${name}.mp3`, import.meta.url))
        .then(r => r.arrayBuffer())
        .then(data => ac.decodeAudioData(data))
        .catch(() => null);
}

async function start() {
    if (!ac) return;
    const name = prefs.music ? wanted : null;
    if (track?.name === name) return;
    const old = track;
    track = name ? { name } : null;
    if (old?.source) {
        old.gain.gain.setTargetAtTime(0, ac.currentTime, .6);
        old.source.stop(ac.currentTime + 3);
    }
    if (!name) return;
    const mine = track;
    const buffer = await load(name);
    if (!buffer || track !== mine) return;
    mine.source = ac.createBufferSource();
    mine.source.buffer = buffer;
    mine.source.loop = true;
    mine.gain = ac.createGain();
    mine.gain.gain.value = 0;
    mine.gain.gain.setTargetAtTime(.32, ac.currentTime, .8);
    mine.source.connect(mine.gain).connect(musicGain);
    mine.source.start();
}

export function unlock() {
    if (!ac) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        ac = new Context();
        musicGain = ac.createGain();
        musicGain.connect(ac.destination);
        EFFECTS.forEach(load);
    }
    if (ac.state === 'suspended' && !document.hidden) ac.resume();
    start();
}

let heard = null;   // a film listens, to put the effects on its own sound track
export function onPlay(fn) { heard = fn; }

export function initSound() {
    for (const kind of ['pointerdown', 'keydown', 'touchend']) addEventListener(kind, unlock, { passive: true });
    document.addEventListener('visibilitychange', () => {
        if (ac) document.hidden ? ac.suspend() : ac.resume();
    });
}

export function night(isNight) {
    const name = isNight ? 'music_night' : 'music_day';
    if (name === wanted) return;
    wanted = name;
    start();
}

export async function play(name, volume = 1) {
    heard?.(name);
    if (!ac || !prefs.sound) return;
    const now = performance.now();
    if (now - (last[name] || 0) < (GAP[name] || 40)) return;
    last[name] = now;
    const buffer = await load(name);
    if (!buffer) return;
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const gain = ac.createGain();
    gain.gain.value = volume * .7;
    source.connect(gain).connect(ac.destination);
    source.start();
}
