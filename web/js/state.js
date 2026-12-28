// Game state and models. 2.0: gather with a swarm, build machines, raise the Beacon.

let _nextId = 0;
export function uuid() { return `${++_nextId}-${Math.random().toString(36).slice(2, 8)}`; }

export const ResourceTypes = ['food', 'materials', 'power'];
export const ResourceSymbol = { food: 'F', materials: 'M', power: 'P' };

// Machines run on their own (systems.js machineTick). The Beacon is the win.
export const BuildingType = {
    shelter:   { name: 'Shelter',   cost: { materials: 10 },                desc: 'Beds for 4 more crew',                         size: [2,2] },
    generator: { name: 'Generator', cost: { materials: 15 },                desc: 'Makes power',          size: [2,2] },
    drill:     { name: 'Drill',     cost: { materials: 12, power: 2 },      desc: 'Mines a pile for you, burns power', size: [1,1] },
    beacon:    { name: 'Steam Clock',    cost: { materials: 400 },                  desc: 'Three stages. Raise it to win',   size: [2,2] },
    dog:       { name: 'Guard Dog', cost: { materials: 20 },                desc: 'Chases off thieves nearby',   size: [1,1] },
};
export const BuildingTypes = Object.keys(BuildingType);

// The Steam Clock rises in three stages. The first two each let you keep one upgrade of three.
export const CLOCK_STAGES = [{ materials: 400 }, { materials: 2000, power: 250 }, { materials: 5600, power: 750 }];
export const PICKS = [
    [{ id: 'backs', name: 'STRONG BACKS', desc: 'Your crew gathers 50% faster' },
     { id: 'bunks', name: 'BUNK BEDS', desc: 'Every shelter holds 6' },
     { id: 'cheap', name: 'CHEAP RIGS', desc: 'Generators and drills cost half' }],
    [{ id: 'boilers', name: 'BIG BOILERS', desc: 'Generators make 50% more' },
     { id: 'bits', name: 'HARD BITS', desc: 'Drills dig 50% more' },
     { id: 'door', name: 'OPEN DOOR', desc: 'Newcomers twice a day, no food needed' }],
];
export const has = (state, id) => !!state.perks?.includes(id);
export const clock = state => state.buildings.find(b => b.type === 'beacon');
export const clockStage = state => { const b = clock(state); return b ? b.stage ?? CLOCK_STAGES.length : 0; };
// What the next one costs right now; null once the clock is finished.
export function costOf(type, state) {
    if (type === 'beacon') return CLOCK_STAGES[clockStage(state)] || null;
    const cost = BuildingType[type].cost;
    if (!has(state, 'cheap') || (type !== 'generator' && type !== 'drill')) return cost;
    return Object.fromEntries(Object.entries(cost).map(([res, amt]) => [res, Math.ceil(amt / 2)]));
}
// The three on offer, or null when nothing is owed.
export function pendingPick(state) {
    const stage = clockStage(state), n = state.perks?.length || 0;
    return stage >= 1 && stage < CLOCK_STAGES.length && n < Math.min(stage, PICKS.length) ? PICKS[n] : null;
}
export function takePick(state, id) {
    const offer = pendingPick(state);
    if (!offer?.some(p => p.id === id)) return false;
    state.perks.push(id);
    return true;
}

function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

const COLONIST_NAMES = [
    'Alex', 'Jordan', 'Casey', 'Riley', 'Morgan', 'Sam', 'Taylor', 'Avery', 'Quinn', 'Blake',
    'Charlie', 'Drew', 'Emery', 'Finley', 'Harper', 'Jesse', 'Dakota', 'Sage', 'Rowan', 'Phoenix',
    'Kai', 'Reese', 'Ellis', 'Skyler', 'Marley', 'Lennox', 'River', 'Hayden', 'Remy', 'Kit',
];

export function randomColonistName(existing) {
    const used = new Set(existing.map(c => c.name));
    const available = COLONIST_NAMES.filter(n => !used.has(n));
    return available.length ? available[randInt(0, available.length - 1)] : `Agent-${randInt(100,999)}`;
}

export function createColonist(name, col, row) {
    return { id: uuid(), name, col, row, job: 'idle', pathCols: [], pathRows: [], pathIndex: 0, chase: null, back: null };
}

export function createBuilding(type, col, row) {
    return { id: uuid(), type, col, row };
}

export function createResource(type, col, row, maxAmount) {
    return { id: uuid(), type, col, row, remaining: maxAmount, maxAmount, respawnTicks: 60, ticksSinceDepleted: 0 };
}

export function createGameState() {
    return {
        resources: { food: 30, materials: 40, power: 0 },
        colonists: [],
        buildings: [],
        perks: [],
        resourceNodes: [],
        thieves: [],   // not saved: whoever was about is gone on load
        selectedColonistId: null,
        selectedColonistIds: new Set(),
        selectedBuildingId: null,
        isPaused: false,
        currentTick: 0,
        currentHour: 0,
        isNight: false,
        inputMode: 'normal',
        selectedBuildingType: null,
        gameLog: [],
        showBuildMenu: false,
        showSettings: false,
        wallpaperMode: false,
        demoMode: false,
        tutorialStep: 0,
        lastSaveSlot: null,
        autoSaveEnabled: true,
        showSaveIndicator: false,
        toastMessage: null,       // { text, ticks }
    };
}

export function gameLog(state, msg) {
    state.gameLog.push(msg);
    if (state.gameLog.length > 50) state.gameLog.shift();
}

export function selectedColonist(state) {
    if (!state.selectedColonistId) return null;
    return state.colonists.find(c => c.id === state.selectedColonistId) || null;
}

// Victory: the Steam Clock stands at full height.
export function checkVictory(state) {
    return clockStage(state) >= CLOCK_STAGES.length;
}
