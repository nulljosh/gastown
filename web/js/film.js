// The trailer and the let's play, played with the same taps a player makes. scripts/film.sh asks for one
// frame at a time (window._film.step()), so every recording comes out the same. 24 frames a second;
// the game ticks four times a second, so real speed is one tick every six frames.
import { TILE_SIZE } from './world.js';
import { BuildingType, pendingPick, clockStage } from './state.js';
import { canAfford, bedCount, clockProgress } from './systems.js';
import { onPlay } from './sound.js';
import { spawnThief } from './thieves.js';
import { stream } from './film-stream.js';

const T = TILE_SIZE, REAL = 1 / 6;

export async function makeFilm(api, which) {
    const voice = await fetch(new URL('./film-voice.json', import.meta.url)).then(r => r.json());
    const { state, camera, canvas } = api;
    const count = t => state.buildings.filter(b => b.type === t).length;
    const dist = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
    const home = { col: state.colonists[1].col, row: state.colonists[1].row };

    // What the film adds to the page: a caption, a finger, and an end card. The hint line is the film's caption.
    const css = document.createElement('style');
    css.textContent = `
        #hud .hint, #minimap-container { display:none !important; }
        .film-cap { position:fixed; left:50%; top:118px; transform:translateX(-50%); z-index:60; max-width:80vw; padding:12px 22px;
            background:#ffde5a; color:#0a0c1c; border:3px solid #0a0c1c; border-radius:14px; box-shadow:0 5px 0 #0a0c1c;
            font:700 26px/1.2 'Gastown Sans',sans-serif; letter-spacing:.04em; text-align:center; white-space:pre-line; }
        .film-cap:empty { display:none; }
        .film-cap.say { background:#1b2452; color:#f0f6ff; font-size:22px; max-width:760px; white-space:normal; }
        .film-tap { position:fixed; z-index:61; width:56px; height:56px; margin:-28px 0 0 -28px; border-radius:50%;
            border:5px solid #fff; background:rgba(255,255,255,.35); box-shadow:0 0 0 3px #0a0c1c; pointer-events:none; }
        .film-end { position:fixed; inset:0; z-index:70; display:grid; place-content:center; gap:18px; text-align:center;
            background:rgba(10,12,28,.82); color:#f0f6ff; font:700 30px/1.2 'Gastown Sans',sans-serif; letter-spacing:.05em; }
        .film-end b { font-size:92px; line-height:1; color:#ffde5a; letter-spacing:.03em; }
        .film-end img { height:168px; margin:0 auto; image-rendering:pixelated; }
        .film-end small { font-size:24px; color:#acbad8; }`;
    document.head.append(css);
    const capEl = document.createElement('div'); capEl.className = 'film-cap';
    const tapEl = document.createElement('div'); tapEl.className = 'film-tap'; tapEl.hidden = true;
    document.body.append(capEl, tapEl);
    const cap = text => { capEl.classList.remove('say'); capEl.textContent = text || ''; };
    // What the sound track plays and when, in frames: the narration and the clock's whistle.
    const cues = [];
    let shot = 0, talkEnd = 0, wasNight = null;
    onPlay(name => cues.push({ id: `sfx:${name}`, frame: shot }));

    let tapLife = 0, fast = false;   // no finger while the film is sped up: it would never leave the screen
    const finger = (x, y) => { if (fast) return; tapEl.style.left = x + 'px'; tapEl.style.top = y + 'px'; tapEl.hidden = false; tapLife = 9; };
    const screenAt = (x, y) => {
        const k = canvas.clientWidth / canvas.width, p = camera.worldToScreen(x, y, canvas);
        return [p.x * k, p.y * k];
    };
    const screenOf = (col, row) => screenAt(col * T + T / 2, row * T + T / 2);

    // The player's three moves.
    const tap = (col, row) => { finger(...screenOf(col, row)); api.tap(col, row); };
    const tapThief = t => {
        const x = t._renderX ?? (t.col + 0.5) * T, y = (t._renderY ?? (t.row + 0.5) * T) - 6;
        finger(...screenAt(x, y)); api.tapAt(x, y);
    };
    const card = type => {
        const r = document.querySelector(`#hud .card[data-type="${type}"]`).getBoundingClientRect();
        finger(r.left + r.width / 2, r.top + r.height / 2);
        api.pick(type);
    };
    const place = (col, row) => { finger(...screenOf(col, row)); api.place(col, row); };

    const look = { x: camera.x, y: camera.y, zoom: camera.zoom };
    const pan = (col, row, zoom) => { look.x = col * T + T / 2; look.y = row * T + T / 2; if (zoom) look.zoom = zoom; };
    const cut = (col, row, zoom) => { pan(col, row, zoom); camera.x = look.x; camera.y = look.y; camera.zoom = look.zoom; };

    let owed = 0;
    function* run(frames, speed = REAL) {
        for (let i = 0; i < frames; i++) {
            owed += speed; const n = Math.floor(owed); owed -= n;
            api.tick(n);
            camera.x += (look.x - camera.x) * 0.08; camera.y += (look.y - camera.y) * 0.08; camera.zoom += (look.zoom - camera.zoom) * 0.08;
            if (tapLife > 0 && --tapLife === 0) tapEl.hidden = true;
            yield;
        }
    }

    function* over() { while (shot < talkEnd) yield* run(1); }
    // The let's play is a livestream: webcam, chat and its own captions
    const live = which === 'letsplay' ? stream(api) : null;
    function* say(id) {
        yield* over();
        cues.push({ id, frame: shot });
        const frames = Math.ceil(voice[id].s * 24) + 8;
        if (live) { cap(''); live.say(id, voice[id].text, frames); }
        else { cap(voice[id].text); capEl.classList.add('say'); }
        talkEnd = shot + frames;
    }
    const whistle = () => cues.push({ id: 'whistle', frame: shot });

    const pile = (type, from = home) => state.resourceNodes.filter(n => n.type === type && n.remaining > 0).sort((a, b) => dist(a, from) - dist(b, from))[0];
    const free = () => state.colonists.filter(c => c.job === 'idle' && c.pathIndex >= c.pathCols.length);

    // A sensible player: beds when the crew is full, a generator for every drill, drills on the nearest bricks,
    // free hands to whatever is short. Only ever through taps.
    let spot = 0;
    const street = () => { const ring = [[-3, 3], [3, 3], [-3, -3], [3, -3], [0, 5], [-6, 0], [6, 0], [0, -5], [-6, 4], [6, 4], [-6, -4], [6, -4]]; const [c, r] = ring[spot++ % ring.length]; return [home.col + c, home.row + r]; };
    function build(type, at) {
        if (!canAfford(type, state)) return false;
        const before = state.buildings.length;
        card(type);
        if (state.inputMode !== 'build') return false;
        place(...at);
        if (state.buildings.length === before) { api.pick(type); return false; }
        return true;
    }
    function drillSpot() {
        const open = state.resourceNodes.filter(n => n.type === 'materials' && !state.buildings.some(b => b.type === 'drill' && dist(b, n) <= 1)).sort((a, b) => dist(a, home) - dist(b, home))[0];
        return open && [open.col, open.row];
    }
    function think() {
        const R = state.resources;
        const robber = state.thieves.find(t => !state.colonists.some(c => c.chase === t.id));
        if (robber) tapThief(robber);
        // Stages 1 and 2 go up as they can be paid for; the last one is the finale. The trailer times its own.
        if (which === 'letsplay' && clockStage(state) < 2 && canAfford('beacon', state)) return build('beacon', [home.col, home.row + 3]);
        if (state.colonists.length >= bedCount(state) && R.materials >= 10) build('shelter', street());
        else if (count('generator') <= count('drill') && R.materials >= 15) build('generator', street());
        else if (R.materials >= 12 && R.power >= 2) { const at = drillSpot(); if (at) build('drill', at); }
        if (free().length) {
            const want = R.food < 20 ? 'food' : 'materials';
            const n = pile(want, free()[0]) || pile('materials', free()[0]);
            if (n) tap(n.col, n.row);
        }
    }
    function* play(until, speed, most, every = 60) {
        let last = state.currentTick;
        fast = speed > 1;
        for (let i = 0; i < most && !until(); i++) {
            if (pendingPick(state)) { if (live) yield* upgrade(); else api.take(pendingPick(state)[0].id); }
            if (state.currentTick - last >= every) { last = state.currentTick; think(); }
            yield* run(1, speed);
        }
        fast = false;
    }

    // Someone comes for the goods, on camera: look at them, tap them, watch them get caught.
    function* robbery(line) {
        const t = state.thieves[0] || spawnThief(state, api.pathfinder);
        if (!t) return;
        const back = { ...look };
        fast = false; live?.alarm();
        if (line) cap(line);
        cut(t.col, t.row, 0.5);
        for (let i = 0; i < 36; i++) { pan(t.col, t.row); yield* run(1); }
        tapThief(t);
        for (let i = 0; i < 100 && state.thieves.includes(t); i++) { pan(t.col, t.row); yield* run(1); }
        yield* run(20);
        Object.assign(look, back); camera.x = look.x; camera.y = look.y; camera.zoom = look.zoom;
    }

    // The pick screen, on camera: say which one, hold on it, tap it.
    function* take(id, hold) {
        yield* run(hold, 0);
        const b = document.querySelector(`#tutorial-overlay [data-pick="${id}"]`);
        if (b) { const r = b.getBoundingClientRect(); finger(r.left + r.width / 2, r.top + r.height / 2); yield* run(9, 0); }
        api.take(id); yield* run(16);
    }
    function* upgrade() {
        const first = clockStage(state) === 1, line = first ? 'pick' : 'pick2';
        fast = false; yield* say(line);
        yield* take(first ? 'cheap' : 'bits', Math.round(voice[line].s * 24 * 0.75));
    }

    function* ending(lines) {
        const end = document.createElement('div'); end.className = 'film-end';
        const img = document.createElement('img'); img.src = 'sprites/beacon.png';
        const b = document.createElement('b'); b.textContent = 'GASTOWN';
        const s = document.createElement('span'); s.textContent = lines[0];
        const u = document.createElement('small'); u.textContent = lines[1];
        end.append(img, b, s, u); document.body.append(end);
        tapEl.hidden = true; cap('');
        live?.end();
        for (let i = 0; i < 110; i++) yield;
    }

    const won = () => state.victoryShown;
    const bricks = pile('materials'), apples = pile('food');

    // A stream edit: jump cuts to faces and machines while the line is being said. A smaller zoom is closer.
    const huddle = () => ['col', 'row'].map(k => state.colonists.reduce((a, c) => a + c[k], 0) / state.colonists.length);
    function* part(id, share) { yield* run(Math.round(voice[id].s * 24 * share)); }
    const closeOn = (b, zoom = 0.36) => cut(b.col, b.row, zoom);

    function* letsplay() {
        cut(...huddle(), 0.36);
        yield* say('hi'); yield* part('hi', 0.5); cut(home.col, home.row, 0.8);
        yield* say('marks'); cut(...huddle(), 0.33);
        yield* say('tap'); cut(home.col, home.row, 0.62); yield* run(44);
        tap(bricks.col, bricks.row); yield* run(30); pan(bricks.col, bricks.row, 0.42); yield* over(); yield* run(36);
        yield* say('bricks'); closeOn(bricks, 0.34); yield* run(96, 0.5); yield* over();
        yield* say('generator'); pan(home.col, home.row, 0.62); yield* run(56);
        card('generator'); yield* run(30);
        place(home.col + 3, home.row + 3); spot = 2; yield* run(14); cut(home.col + 3, home.row + 3, 0.36); yield* over(); yield* run(36);
        pan(home.col, home.row, 0.6);
        yield* play(() => canAfford('drill', state), 1, 400, 9999);
        yield* say('drill'); pan(bricks.col, bricks.row, 0.6); yield* run(40);
        card('drill'); yield* run(30);
        place(bricks.col, bricks.row); yield* run(14); closeOn(bricks); yield* over(); yield* run(72, 0.5);
        if (apples) {
            yield* say('one'); pan(apples.col, apples.row, 0.6); yield* run(56);
            const c = [...state.colonists].sort((a, b) => dist(a, apples) - dist(b, apples))[0];
            const x = c._renderX ?? (c.col + 0.5) * T, y = (c._renderY ?? (c.row + 0.5) * T) - 6;
            finger(...screenAt(x, y)); api.tapAt(x, y); yield* run(30);
            tap(apples.col, apples.row); yield* run(14); closeOn(apples, 0.4); yield* over(); yield* run(36);
        }
        yield* say('shelter'); pan(home.col, home.row, 0.62);
        yield* play(() => canAfford('shelter', state), 1, 300, 9999);
        card('shelter'); yield* run(30);
        place(home.col - 3, home.row + 3); spot = 1; yield* run(14); cut(home.col - 3, home.row + 3, 0.38); yield* over(); yield* run(36);
        yield* say('grow');
        for (const b of state.buildings.slice(-3)) { closeOn(b); yield* run(22); }
        yield* over(); yield* robbery();
        cut(home.col, home.row, 0.7); pan(home.col, home.row, 1.15);
        yield* play(() => state.colonists.length >= 8, 4, 500);
        yield* over();
        yield* say('crazy'); cut(...huddle(), 0.4); yield* part('crazy', 0.55); cut(home.col, home.row, 0.95);
        yield* play(() => clockStage(state) >= 2 && !pendingPick(state), 6, 900);
        yield* say('bar'); pan(home.col, home.row, 0.75);
        yield* play(() => clockProgress(state) >= 0.75, 8, 700);
        yield* say('almost'); cut(...huddle(), 0.38); pan(...huddle(), 0.3); yield* over(); cut(home.col, home.row, 0.85);
        yield* play(() => canAfford('beacon', state), 6, 900);
        yield* play(() => canAfford('beacon', state), 40, 2000);
        yield* say('ready'); cut(...huddle(), 0.34); yield* part('ready', 0.45); pan(home.col, home.row + 3, 0.55); yield* over();
        card('beacon'); whistle(); cut(home.col + 0.5, home.row + 3, 0.4); pan(home.col + 0.5, home.row + 3, 0.6); yield* run(84);
        yield* say('won'); cut(home.col + 0.5, home.row + 3, 0.36); yield* part('won', 0.5); pan(home.col, home.row + 2, 0.75);
        yield* over(); yield* run(48, 0);
        yield* ending(['PLAY IT FREE, RIGHT NOW.', 'GASTOWN.JAYBULB.COM']);
    }

    function* trailer() {
        cut(home.col, home.row, 0.5);
        api.tick(200);   // open at night, lamps on
        cap('VANCOUVER. IT IS RAINING.'); yield* run(66);
        cap('THE STEAM CLOCK HAS STOPPED.'); cut(home.col, home.row, 0.7); yield* run(60);
        cap('ONE TAP SENDS YOUR CREW.'); cut(bricks.col, bricks.row + 1, 0.55); yield* run(18);
        tap(bricks.col, bricks.row); yield* run(78, 0.4);
        build('generator', [home.col + 3, home.row + 3]); spot = 2;
        yield* play(() => canAfford('drill', state), 6, 200, 9999);
        cap('MACHINES WORK ALONE.'); cut(bricks.col, bricks.row, 0.55); yield* run(18);
        card('drill'); yield* run(16); place(bricks.col, bricks.row); yield* run(62, 0.4);
        cap('BEDS BRING MORE HANDS.'); cut(home.col, home.row, 0.9);
        yield* play(() => state.colonists.length >= 7, 5, 110);
        cap('BUILD A STREET THAT RUNS ITSELF.'); pan(home.col, home.row, 1.25);
        yield* play(() => state.resources.materials >= 3000, 8, 130);
        cap('THE CLOCK GOES UP IN STAGES.'); cut(home.col, home.row + 3, 0.6); yield* run(20);
        yield* play(() => canAfford('beacon', state), 8, 200);
        build('beacon', [home.col, home.row + 3]); yield* run(30, 0);
        cap('EACH ONE, KEEP AN UPGRADE.'); yield* take('cheap', 44);
        yield* robbery('THEY WILL ROB YOU.\nTAP THEM.');
        cap('NO TIMER. NOBODY GETS HURT.'); cut(bricks.col - 2, bricks.row + 2, 0.8);
        yield* play(() => false, 8, 80);
        cap(''); yield* play(() => canAfford('beacon', state), 40, 400);
        card('beacon'); yield* run(2, 0); yield* take('bits', 20);
        yield* play(() => canAfford('beacon', state), 40, 600);
        cap('RAISE THE STEAM CLOCK.'); cut(home.col, home.row + 3, 0.6); yield* run(40);
        card('beacon'); whistle(); yield* run(110, 0);
        yield* ending(['FREE IN YOUR BROWSER. ON IPHONE AND MAC.', 'GASTOWN.JAYBULB.COM']);
    }

    const film = (which === 'trailer' ? trailer : letsplay)();
    api.draw();
    return {
        cues,
        step() {
            const r = film.next();
            shot++;
            live?.step(shot);
            if (state.isNight !== wasNight) { wasNight = state.isNight; cues.push({ id: wasNight ? 'night' : 'day', frame: shot }); }
            if (capEl.classList.contains('say') && shot >= talkEnd) cap('');
            api.draw();
            return !r.done;
        },
        get tick() { return state.currentTick; },
    };
}
