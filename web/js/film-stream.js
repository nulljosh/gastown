// The let's play dressed as a livestream: a webcam box with our pixel streamer, a pretend chat made of the crew,
// big captions a few words at a time, and a punch-in when the streamer shouts. Film only.
const LOUD = new Set(['hi', 'pick', 'grow', 'won']);
const POPS = { pick: 'PICK ONE', tap: 'THEY ALL WENT', generator: 'LAUNCH IT', drill: 'COOKING', grow: 'ZERG IT', won: "LET'S GOOO" };
const REPLIES = {
    hi: ['hi chat', 'its raining', 'LUL'],
    marks: ['boss??', 'do what', 'we are waiting'],
    tap: ['on it', 'W', 'ALL of us?', 'ok ok'],
    bricks: ['bing', 'bong', 'bricks lol'],
    generator: ['LAUNCH IT', 'no hands', 'W gen'],
    drill: ['he hired a drill', 'we are cooked', 'W drill'],
    one: ['not me', 'LMAO', 'apples man'],
    shelter: ['new guy', 'thats the prompt', 'bed W'],
    pick: ['bunks!!', 'CHEAP RIGS', 'backs', 'W pick'],
    pick2: ['HARD BITS', 'boilers??', 'drills W'],
    grow: ['SWARM', 'ZERG IT', 'zerg', 'ZERG', 'SWARM IT'],
    crazy: ['lowkey fire', 'you are crazy', 'W street'],
    bar: ['live update board', 'CREEPING', 'its moving'],
    almost: ['...', 'shh', 'nobody talk'],
    ready: ['not fired pls', 'DO IT', 'trust'],
    won: ['LETS GOOO', 'W', 'W', 'WWWW', 'WE built that', 'he yelled'],
};
const FILLER = ['W', 'LUL', 'bro', 'cooking', '??', 'chat is this real', 'KEKW', 'W', 'its still raining'];
const COLOURS = ['#ffde5a', '#86b4ff', '#9ceeb0', '#f8a682', '#f0f6ff'];

export function stream({ state, canvas }) {
    const css = document.createElement('style');
    css.textContent = `
        .st { position:fixed; z-index:62; font-family:'Gastown Sans',sans-serif; font-weight:700; pointer-events:none; }
        .st-cam { left:14px; bottom:14px; width:224px; border:3px solid #ffde5a; border-radius:14px; background:#1b2452; overflow:hidden; box-shadow:0 6px 0 #0a0c1c; }
        .st-cam img { display:block; width:192px; margin:8px auto 0; image-rendering:pixelated; }
        .st-live { position:absolute; left:8px; top:8px; padding:3px 9px; border-radius:7px; background:#e84048; color:#fff; font-size:13px; letter-spacing:.06em; }
        .st-chat { right:12px; bottom:14px; width:270px; height:250px; display:flex; flex-direction:column; justify-content:flex-end; overflow:hidden;
            padding:10px 12px; border-radius:14px; background:rgba(10,12,28,.78); color:#f0f6ff; font-size:15px; line-height:1.55; letter-spacing:.02em; }
        .st-chat div { white-space:nowrap; }
        .st-cap { left:50%; bottom:162px; transform:translateX(-50%); width:720px; text-align:center; font-size:52px; line-height:1.1; color:#fff;
            text-transform:uppercase; -webkit-text-stroke:9px #0a0c1c; paint-order:stroke fill; }
        .st-pop { left:50%; top:30%; font-size:104px; color:#ffde5a; white-space:nowrap; -webkit-text-stroke:14px #0a0c1c; paint-order:stroke fill; }`;
    document.head.append(css);
    const el = cls => { const e = document.createElement('div'); e.className = `st ${cls}`; document.body.append(e); return e; };
    const cam = el('st-cam'), chat = el('st-chat'), cap = el('st-cap'), pop = el('st-pop');
    const face = document.createElement('img'), live = document.createElement('span');
    live.className = 'st-live';
    cam.append(face, live);
    face.src = 'sprites/streamer_0.png';

    let line = null, popAt = -99, shakeAt = -99, shot = 0, known = state.colonists.length;
    const queue = [];
    const post = (who, text) => {
        const row = document.createElement('div'), name = document.createElement('span');
        const i = state.colonists.indexOf(who);
        name.style.color = COLOURS[i % COLOURS.length];
        name.textContent = `${who.name}: `;
        row.append(name, text);
        chat.append(row);
        while (chat.children.length > 12) chat.firstChild.remove();
    };
    const anyone = () => state.colonists[Math.floor(Math.random() * state.colonists.length)];

    // Captions come a few words at a time, timed by how long each bunch is in the sentence
    function bunches(text) {
        const out = [];
        for (const word of text.split(/\s+/)) {
            const last = out[out.length - 1];
            if (last && last.words < 3 && !/[.?!]$/.test(last.text)) { last.text += ` ${word}`; last.words++; }
            else out.push({ text: word, words: 1 });
        }
        return out;
    }

    return {
        alarm() {
            pop.textContent = 'THIEF!'; popAt = shot; shakeAt = shot;
            ['MY BRICKS', 'who is that', 'get him boss', 'W dog', 'not the bricks'].forEach((reply, i) => queue.push({ at: shot + 6 + i * 9, reply }));
        },
        say(id, text, frames) {
            line = { id, at: shot, frames, bunches: bunches(text) };
            cap.style.bottom = id.startsWith('pick') ? '18px' : '';   // under the pick screen, not over it
            if (POPS[id]) { pop.textContent = POPS[id]; popAt = shot + (id === 'won' ? 0 : Math.round(frames * .55)); }
            if (LOUD.has(id)) shakeAt = shot;
            (REPLIES[id] || []).forEach((reply, i) => queue.push({ at: shot + 20 + i * 11, reply }));
        },
        step(frame) {
            shot = frame;
            while (state.colonists.length > known) { post(state.colonists[known], 'im here boss'); known++; }
            if (queue.length && queue[0].at <= shot) post(anyone(), queue.shift().reply);
            else if (shot % 53 === 20) post(anyone(), FILLER[Math.floor(Math.random() * FILLER.length)]);

            const t = line ? shot - line.at : 0;
            const talking = !!line && t < line.frames - 6;
            if (talking) {
                const total = line.bunches.reduce((a, b) => a + b.text.length + 2, 0);
                let past = 0;
                const now = line.bunches.find(b => (past += b.text.length + 2) / total > t / line.frames) || line.bunches[line.bunches.length - 1];
                cap.textContent = now.text;
            } else cap.textContent = '';

            face.src = `sprites/streamer_${talking && Math.floor(shot / 3) % 2 === 0 ? 1 : 0}.png`;
            const hype = talking && LOUD.has(line.id);
            face.style.transform = hype ? `translate(${(shot % 4) - 2}px, ${((shot >> 1) % 3) - 1}px) scale(1.08)` : `translateY(${talking ? (shot >> 2) % 2 : 0}px)`;
            live.textContent = `LIVE  ${state.colonists.length}`;

            const p = shot - popAt;
            pop.hidden = p < 0 || p > 30;
            pop.style.transform = `translate(-50%, -50%) rotate(-4deg) scale(${p < 5 ? 1.6 - p * .12 : 1})`;

            // the punch-in: the world only, so the buttons stay put
            const s = shot - shakeAt, k = s >= 0 && s < 26 ? 1 - s / 26 : 0;
            canvas.style.transform = k ? `scale(${1 + .16 * k}) translate(${Math.sin(s * 2.3) * 9 * k}px, ${Math.cos(s * 3.1) * 7 * k}px)` : '';
        },
        end() {
            for (const e of [cam, chat, cap, pop]) e.hidden = true;
            canvas.style.transform = '';
        },
    };
}
