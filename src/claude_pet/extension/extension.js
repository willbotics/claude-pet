import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const USAGE_API = 'https://api.anthropic.com/api/oauth/usage';
const USAGE_PAGE = 'https://claude.ai/settings/usage';
const POLL_SECONDS = 300;
const BAR_CELLS = 10;            // usage bars: 10 mini sprites, 10% each
const MINI_GAP = 2;              // px between mini sprites
const STACK_CHARS = 12;          // width of the █░ bars in the by-product list
const NAME_W = 8;                // name column width in the menu
const MAX_BLUR = 6;              // blur radius at the faintest point of a breath
const LIVELY_POINTS = 4;         // weekly-% points eaten in a day that make the pet lively
const STATE_FILE = GLib.build_filenamev([GLib.get_user_data_dir(), 'claude-usage-pet.json']);
const ASK_TIMEOUT_S = 120;       // give up on a question after 2 minutes
const ASK_MAX_CHARS = 700;       // longest answer shown in the menu
const ASK_PROMPT = 'You are a tiny pixel pet living in a GNOME top bar menu, being fed questions by your owner. ' +
    'Answer helpfully in at most 60 words, plain text, no markdown. You may add one short *pet action* at the end.';

// What the caption says when you press a button.
const REACT = {
    pet: ['*purr*', '*happy wiggle*', '♥', '*leans in*'],
    play: ['wheee!', 'zoom zoom', '*boing boing*', 'again!'],
    wake: ['*yawn* hi!', 'i\'m up i\'m up', 'missed you'],
    fed: ['nom!', '*crunch*', 'tasty tokens', 'more pls'],
};
const CHEW = ['nom', 'nom nom', 'nom nom nom', '*chomp*'];
const CRUMBS = 5;                // token crumbs falling while it eats
const pickOne = list => list[Math.floor(Math.random() * list.length)];

const WARN = '#ffb000', CRIT = '#ff6b4a', DIM = '#4f9e63';

// Work hours: hunger only builds up inside them. Override with "work": {"start": 8.5, "end": 17, "days": [1,2,3,4,5]}
// in the save file (days: 1 = Monday ... 7 = Sunday). Dec 24 to Jan 1 never count as work.
const WORK = {start: 9, end: 17, days: [1, 2, 3, 4, 5]};
const HUNGER = [[150, 'struggling'], [90, 'hungry'], [45, 'peckish']];   // work minutes without Claude
const DROWSY_DAYS = 2;           // this many calendar days without Claude (a weekend, a day off) and it's drowsy
const GREY = '#6f7a73';
const TINT = {peckish: 0.2, hungry: 0.55, struggling: 0.8};      // how far the colour drains towards grey
const TILT = {peckish: -6, hungry: -14, struggling: -38, drowsy: -25};

// Daily quests: one from each group, picked by the date so everyone gets the same three.
const QUESTS = [
    [{id: 'ask', text: 'feed it a question', ok: t => t.asks >= 1},
        {id: 'ask3', text: 'feed it 3 questions', ok: t => t.asks >= 3}],
    [{id: 'pet', text: 'pet it 3 times', ok: t => t.pets >= 3},
        {id: 'play', text: 'play with it twice', ok: t => t.plays >= 2}],
    [{id: 'early', text: 'use claude before 10:00', ok: t => t.early},
        {id: 'late', text: 'use claude after 14:00', ok: t => t.late},
        {id: 'eat', text: 'eat 3% of your week', ok: t => t.points >= 3}],
];
const QUEST_XP = 10, ALL_QUESTS_XP = 15;

// Friday postcard: from 15:00 on your last workday of the week until Monday. One line from the pet
// for a great week (fed 4+ workdays), an okay one (2-3) or a quiet one. Only shareable stats, never usage %.
const POSTCARD_HOUR = 15;
const POSTCARD_W = 30;           // text width inside the box
const POSTCARD = {
    bones: ['rattled through a whole week of tokens. bones feel strong.', 'good crunchy week. saved some room for monday.', 'quiet week. i polished my teeth and waited for you.'],
    glorp: ['absorbed SO many tokens. i am 4% larger. no regrets.', 'wobbled happily most days. a respectable ooze.', 'went a bit crusty without you. come back and squish.'],
    lumen: ['flew to every screen you lit up this week. bright week!', 'found your light most days. a cosy flutter.', 'circled the lamp alone. it was dim. i saved you a glow.'],
    spore: ['grew a whole new ring this week. thriving in the dark.', 'steady growth. a sensible fungal pace.', 'went dormant for a bit. spores ready when you are.'],
    unit7: ['WEEKLY REPORT: OPTIMAL. FUEL 100%. BEEP OF JOY.', 'WEEKLY REPORT: NOMINAL. MINOR IDLE CYCLES.', 'WEEKLY REPORT: LOW POWER MODE. AWAITING OPERATOR.'],
    boo: ['haunted your terminal all week. it was spooky good.', 'floated about most days. a pleasant little haunting.', 'it was very quiet. even for a ghost. boo?'],
};

// Santa hat, Dec 16 to Dec 26. Bottom row (the white brim) sits on the creature's top row.
const HAT = ['.........WW.', '.......RRWW.', '.....RRRR...', '....RRRRR...', '...RRRRRRR..', '..WWWWWWWW..'];
const HAT_RED = '#e3262e';
const hatSeason = (dt = GLib.DateTime.new_now_local()) =>
    dt.get_month() === 12 && dt.get_day_of_month() >= 16 && dt.get_day_of_month() <= 26;

// ---------- sprites (12 x 10, '#' lit) ----------

const MAPS = {
    bones: ['...######...', '..########..', '.##########.', '.##########.', '.##..##..##.', '.##..##..##.', '.####..####.', '..########..', '...######...', '...#.##.#...'],
    glorp: ['....####....', '..########..', '.##########.', '.##.####.##.', '.##.####.##.', '############', '#####..#####', '############', '############', '.#.##.##.##.'],
    lumen: ['..#......#..', '...#....#...', '##..####..##', '###.#..#.###', '####.##.####', '.##########.', '..###..###..', '..##....##..', '...#....#...', '............'],
    spore: ['...######...', '.##..####.#.', '############', '##.####..###', '############', '....####....', '...#.##.#...', '...######...', '...######...', '..########..'],
    unit7: ['.....##.....', '.....##.....', '.##########.', '.#..####..#.', '.#..####..#.', '.##########.', '.###....###.', '.##########.', '..##....##..', '..##....##..'],
    boo: ['...######...', '..########..', '.##########.', '.##..##..##.', '.##..##..##.', '.##########.', '.####..####.', '.##########.', '.##########.', '.#.##..##.#.'],
    egg: ['....####....', '...######...', '..########..', '..########..', '.##########.', '.##########.', '.##########.', '.##########.', '..########..', '...######...'],
};
const SPR_W = 12, SPR_H = 10;

const PETS = {
    bones: {name: 'Bones', kind: 'skull', color: '#7cfc9a'},
    glorp: {name: 'Glorp', kind: 'slime', color: '#ff7ad9'},
    lumen: {name: 'Lumen', kind: 'moth', color: '#ffc94d'},
    spore: {name: 'Spore', kind: 'mushroom', color: '#ff6b5a'},
    unit7: {name: 'Unit-7', kind: 'bot', color: '#5ee7ff'},
    boo: {name: 'Boo', kind: 'ghost', color: '#b9a7ff'},
};
const PET_ORDER = ['bones', 'glorp', 'lumen', 'spore', 'unit7', 'boo'];

// How the creature breathes in each mood: ms per breath, faintest and brightest opacity.
const BREATH = {
    egg: {ms: 4000, lo: 0.3, hi: 1},
    new: {ms: 4000, lo: 0.3, hi: 1},
    lively: {ms: 2600, lo: 0.45, hi: 1},
    normal: {ms: 4000, lo: 0.3, hi: 1},
    peckish: {ms: 4000, lo: 0.3, hi: 1},
    hungry: {ms: 5500, lo: 0.25, hi: 0.85},
    struggling: {ms: 7500, lo: 0.15, hi: 0.6},
    asleep: {ms: 7000, lo: 0.15, hi: 0.7},      // outside work hours: resting, nothing builds up
    drowsy: {ms: 10000, lo: 0.06, hi: 0.4},     // days without Claude: needs waking up
};
// It gets visibly bigger every level: pixel size of the 12x10 sprite in the strip (lv 1 -> 36x30, lv 8+ -> 96x80).
const LEVEL_CELL = [3, 3, 4, 5, 6, 7, 7, 7, 8];   // index = level
const cellForLevel = lv => LEVEL_CELL[Math.min(lv, LEVEL_CELL.length - 1)];

// XP. Care (pet/play) is capped per day so clicking can't replace using it.
const XP = {pet: 1, play: 2, wake: 5, question: 5, perPoint: 3, firstMeal: 10};
const CARE_XP_PER_DAY = 30;
// Total XP needed to reach a level: 50, 150, 300, 500, 750, ... (each level needs 50 more than the last)
const xpForLevel = lv => 25 * lv * (lv - 1);
const levelForXp = xp => {
    let lv = 1;
    while (xp >= xpForLevel(lv + 1)) lv++;
    return lv;
};
const stageForLevel = lv => (lv < 3 ? 'hatchling' : lv < 5 ? 'kid' : lv < 8 ? 'teen' : 'grown');
const LEVEL_SHOW_MS = 1400;      // flash and sparkle burst on level up
const CROWN = ['#.#.#', '#####'];

// ---------- helpers ----------

const KIND = {
    session: ['session', 'current session · 5h'],
    weekly_all: ['weekly', 'all models · 7d'],
    weekly_opus: ['opus', 'opus · 7d'],
    weekly_sonnet: ['sonnet', 'sonnet · 7d'],
};

function describeKind(kind) {
    if (KIND[kind]) return KIND[kind];
    const words = kind.split('_');
    return [(words.slice(1).join('-') || words[0]).slice(0, NAME_W - 1), words.join(' ')];
}

function resetText(iso) {
    const dt = iso ? GLib.DateTime.new_from_iso8601(iso, null) : null;
    if (!dt) return '';
    const mins = Math.max(0, Math.round((dt.to_unix() - GLib.get_real_time() / 1e6) / 60));
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    const rel = d > 0 ? `${d}d${h}h` : h > 0 ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m`;
    return `resets in ${rel} · ${dt.to_local().format('%a %H:%M').toLowerCase()}`;
}

const clamp = (p, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, p));
const fill = (pct, n, on, off) => {
    const k = Math.round(clamp(pct) / 100 * n);
    return on.repeat(k) + off.repeat(n - k);
};
const pad = (s, n) => (s.length >= n ? s.slice(0, n - 1) + ' ' : s + ' '.repeat(n - s.length));
const label = (text, style, extra = {}) => new St.Label({text, style_class: style, ...extra});
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const today = () => GLib.DateTime.new_now_local().format('%F');
const RULE = '─'.repeat(30);

function daysBetween(a, b) {   // 'YYYY-MM-DD' strings
    const d = s => {
        const [y, m, dd] = s.split('-').map(Number);
        return GLib.DateTime.new_local(y, m, dd, 12, 0, 0);
    };
    return Math.round(d(b).difference(d(a)) / 86400e6);
}

const dateOf = s => {   // 'YYYY-MM-DD' -> local noon that day
    const [y, m, d] = s.split('-').map(Number);
    return GLib.DateTime.new_local(y, m, d, 12, 0, 0);
};
const holidayBreak = dt => (dt.get_month() === 12 && dt.get_day_of_month() >= 24) ||
    (dt.get_month() === 1 && dt.get_day_of_month() === 1);
const isWorkday = (dt, work) => work.days.includes(dt.get_day_of_week()) && !holidayBreak(dt);

// Workdays strictly between two dates (how many a streak would have skipped).
function workdaysBetween(a, b, work) {
    let n = 0;
    for (let dt = dateOf(a).add_days(1), i = 0; dt.format('%F') < b && i < 400; dt = dt.add_days(1), i++)
        if (isWorkday(dt, work)) n++;
    return n;
}

// Blend a hex colour towards another, k = 0..1
function mix(a, b, k) {
    const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b);
    const h = v => Math.round(v * 255).toString(16).padStart(2, '0');
    return `#${h(r1 + (r2 - r1) * k)}${h(g1 + (g2 - g1) * k)}${h(b1 + (b2 - b1) * k)}`;
}

// Draws a small pixel map ('#', or R/W for the hat) with its top-left at (x0, y0).
function paintPixels(cr, map, x0, y0, cell, colors, alpha = 1) {
    for (const [ch, color] of Object.entries(colors)) {
        const [r, g, b] = rgb(color);
        cr.setSourceRGBA(r, g, b, alpha);
        map.forEach((row, y) => [...row].forEach((c, x) => {
            if (c === ch) cr.rectangle(x0 + x * cell, y0 + y * cell, cell, cell);
        }));
        cr.fill();
    }
}

// Draws a 12x10 sprite at (ox, oy). fillPct: how much is lit from the bottom up.
function paintSprite(cr, map, ox, oy, cell, color, fillPct, alpha, glow = 0) {
    const [r, g, b] = rgb(color);
    const litFrom = SPR_H - (SPR_H * fillPct / 100);
    for (const pass of glow > 0 ? ['glow', 'body'] : ['body']) {
        for (let y = 0; y < SPR_H; y++) {
            const rowLit = Math.max(0, Math.min(1, (y + 1) - litFrom));   // partial top row
            for (let x = 0; x < SPR_W; x++) {
                if (map[y][x] !== '#') continue;
                const px = ox + x * cell, py = oy + y * cell;
                if (pass === 'glow') {
                    if (rowLit <= 0) continue;
                    cr.setSourceRGBA(r, g, b, 0.18 * alpha);
                    cr.rectangle(px - glow, py - glow, cell + 2 * glow, cell + 2 * glow);
                    cr.fill();
                    continue;
                }
                cr.setSourceRGBA(r, g, b, 0.2);
                cr.rectangle(px, py, cell, cell);
                cr.fill();
                if (rowLit > 0) {
                    const lh = Math.round(cell * rowLit) || 1;
                    cr.setSourceRGBA(r, g, b, alpha);
                    cr.rectangle(px, py + cell - lh, cell, lh);
                    cr.fill();
                }
            }
        }
    }
}

// ---------- the pet's saved state (one small JSON file) ----------

class PetStore {
    constructor() {
        this._load();
    }

    _load() {
        this.s = {};
        try {
            const [, bytes] = GLib.file_get_contents(STATE_FILE);
            this.s = JSON.parse(new TextDecoder().decode(bytes)) ?? {};
        } catch (e) { /* no pet yet */ }
        this._mtime = this._fileTime();
        this._moodAt = 0;
        this._migrate();
    }

    _fileTime() {
        try {
            return Gio.File.new_for_path(STATE_FILE).query_info('time::modified,time::modified-usec', Gio.FileQueryInfoFlags.NONE, null)
                .get_modification_date_time().to_unix_usec();
        } catch (e) {
            return 0;
        }
    }

    // If the save file was changed from outside (restored backup, edited by hand), pick that up.
    reloadIfChanged() {
        if (this._fileTime() === this._mtime) return false;
        this._load();
        return true;
    }

    save() {
        this._moodAt = 0;
        try { GLib.file_set_contents(STATE_FILE, JSON.stringify(this.s)); } catch (e) { logError(e); }
        this._mtime = this._fileTime();
    }

    get pet() { return PETS[this.s.pet] ? this.s.pet : null; }

    hatch(id, name) {
        this.s = {v: 3, pet: id, name: name || PETS[id].name, hatched: today(), days: {}, fedDays: 0, xp: 0, seenLevel: 1,
            streak: {n: 0, last: null}, work: this.s.work};
        this.save();
    }

    // Older saves have no XP: give them what their feeding history would have earned.
    _migrate() {
        if (!this.pet) return;
        if (typeof this.s.xp !== 'number') {
            const points = Object.values(this.s.days ?? {}).reduce((a, b) => a + b, 0);
            this.s.xp = Math.round(points * XP.perPoint + (this.s.fedDays ?? 0) * XP.firstMeal);
            this.s.seenLevel = this.level;
        }
        if (!this.s.streak) {   // v3: rebuild the workday streak from the feeding history (no bonus XP)
            this.s.streak = {n: 0, last: null};
            for (const d of Object.keys(this.s.days ?? {}).sort())
                if (this.s.days[d] > 0) this._countStreak(d);
            if (this.s.lastFed === today()) this.s.lastAte ??= GLib.DateTime.new_now_local().to_unix();
        }
        this._week();   // remember the level this week started at
        if (this.s.v === 3) return;
        this.s.v = 3;
        this.save();
    }

    get work() {
        const w = this.s.work ?? {};
        return {start: w.start ?? WORK.start, end: w.end ?? WORK.end, days: Array.isArray(w.days) ? w.days : WORK.days};
    }

    // ---- workday streak: weekends, days you don't work and Dec 24 to Jan 1 never break it ----

    _countStreak(d) {
        const s = this.s.streak ??= {n: 0, last: null};
        if (!isWorkday(dateOf(d), this.work) || s.last === d) return 0;
        s.n = s.last && s.last < d && workdaysBetween(s.last, d, this.work) === 0 ? s.n + 1 : 1;
        s.last = d;
        return s.n;
    }

    get streak() {   // still alive if no workday was skipped since the last one counted (today can still count)
        const s = this.s.streak;
        if (!s?.last) return 0;
        return workdaysBetween(s.last, today(), this.work) === 0 ? s.n : 0;
    }

    // ---- daily quests ----

    get _today() {
        const d = today();
        if (this.s.today?.d !== d) this.s.today = {d, asks: 0, pets: 0, plays: 0, points: this.s.days?.[d] ?? 0, early: false, late: false, done: []};
        return this.s.today;
    }

    count(key, n = 1) {
        if (!this.pet) return;
        this._today[key] += n;
        this.save();
    }

    get quests() {
        const dt = GLib.DateTime.new_now_local();
        const seed = dt.get_year() * 400 + dt.get_day_of_year();
        const t = this._today;
        return QUESTS.map((group, i) => {
            const q = group[(seed * (i + 3) + i * 7) % group.length];
            return {...q, done: t.done.includes(q.id) || q.ok(t)};
        });
    }

    // Pays out quests finished since the last check. Returns their texts.
    claimQuests() {
        if (!this.pet) return [];
        const t = this._today, fresh = this.quests.filter(q => q.done && !t.done.includes(q.id));
        if (!fresh.length) return [];
        t.done.push(...fresh.map(q => q.id));
        this._week().quests += fresh.length;
        this.s.xp = this.xp + fresh.length * QUEST_XP + (t.done.length === QUESTS.length ? ALL_QUESTS_XP : 0);
        this.save();
        return fresh.map(q => q.text);
    }

    // ---- this week, for the Friday postcard ----

    _week(now = GLib.DateTime.new_now_local()) {
        const k = `${now.get_week_numbering_year()}-W${now.get_week_of_year()}`;
        if (this.s.week?.k !== k) {
            this.s.week = {k, pet: this.s.pet, lv: this.level, quests: 0, fed: []};
            this.save();
        }
        return this.s.week;
    }

    get postcard() {
        if (!this.pet) return null;
        const now = GLib.DateTime.new_now_local(), dow = now.get_day_of_week();
        const monday = now.add_days(1 - dow);
        const workdays = [0, 1, 2, 3, 4, 5, 6].map(i => monday.add_days(i)).filter(d => isWorkday(d, this.work));
        if (!workdays.length) return null;   // a week off (like Christmas week): no postcard
        const first = workdays[0], last = workdays[workdays.length - 1];
        const lastDow = last.get_day_of_week();
        if (dow < lastDow || (dow === lastDow && now.get_hour() < POSTCARD_HOUR)) return null;
        const wk = this._week(now);
        const fed = workdays.filter(d => {
            const ds = d.format('%F');
            return wk.fed.includes(ds) || (this.s.days?.[ds] ?? 0) > 0;
        }).length;
        const lv = wk.pet === this.s.pet && wk.lv < this.level ? `lv ${wk.lv} → ${this.level} ↑` : `lv ${this.level}`;
        const day = d => `${d.format('%b').toLowerCase()} ${d.get_day_of_month()}`;
        const kind = fed >= Math.min(4, workdays.length) ? 0 : fed >= 2 ? 1 : 2;
        const n = this.streak;
        const words = `"${POSTCARD[this.pet][kind]}"`.split(' ');
        const quote = [''];
        for (const word of words) {
            const cur = quote[quote.length - 1];
            if (cur && `${cur} ${word}`.length > POSTCARD_W) quote.push(word);
            else quote[quote.length - 1] = cur ? `${cur} ${word}` : word;
        }
        const rows = [
            `postcard from ${this.s.name} the ${PETS[this.pet].kind}`.slice(0, POSTCARD_W),
            `week ${now.get_week_of_year()} · ${day(first)}${first === last ? ''
                : `–${first.get_month() === last.get_month() ? last.get_day_of_month() : day(last)}`}`,
            '',
            `fed      ${'▰'.repeat(fed)}${'▱'.repeat(workdays.length - fed)}  ${fed}/${workdays.length}`,
            `streak   ${n} workday${n === 1 ? '' : 's'}`,
            `level    ${lv}`,
            `quests   ${wk.quests}/${workdays.length * QUESTS.length}`,
            '',
            ...quote,
        ];
        return [`╭${'─'.repeat(POSTCARD_W + 2)}╮`, ...rows.map(r => `│ ${r.padEnd(POSTCARD_W)} │`),
            `╰${'─'.repeat(POSTCARD_W + 2)}╯`].join('\n');
    }

    // ---- holiday hat ----

    get hat() { return hatSeason() && this.s.hatOff !== GLib.DateTime.new_now_local().get_year(); }

    toggleHat() {
        this.s.hatOff = this.hat ? GLib.DateTime.new_now_local().get_year() : null;
        this.save();
    }

    get xp() { return this.s.xp ?? 0; }
    get level() { return levelForXp(this.xp); }

    // Progress through the current level, 0..1
    get levelProgress() {
        const lv = this.level, lo = xpForLevel(lv), hi = xpForLevel(lv + 1);
        return (this.xp - lo) / (hi - lo);
    }

    gain(amount, care = false) {
        if (!this.pet || amount <= 0) return 0;
        if (care) {
            const d = today();
            if (this.s.careDay !== d) { this.s.careDay = d; this.s.careXP = 0; }
            amount = Math.min(amount, CARE_XP_PER_DAY - this.s.careXP);
            if (amount <= 0) return 0;
            this.s.careXP += amount;
        }
        this.s.xp = this.xp + amount;
        this.save();
        return amount;
    }

    // Each creature keeps its own level, name and age. Switching parks the current one in the
    // roster and brings the new one in: back where it was if you've had it before, else fresh at lv 1.
    // Your feeding history (days, lastWeekly) is yours, so it is shared.
    switchTo(id, name) {
        if (id === this.s.pet) {
            this.s.name = name || this.s.name;
            this.save();
            return;
        }
        this.s.roster ??= {};
        this.s.roster[this.s.pet] = {xp: this.xp, seenLevel: this.s.seenLevel ?? this.level, name: this.s.name, hatched: this.s.hatched};
        const back = this.s.roster[id];
        delete this.s.roster[id];
        Object.assign(this.s, back ?? {xp: 0, seenLevel: 1, hatched: today()});
        this.s.pet = id;
        this.s.name = name || back?.name || PETS[id].name;
        this.save();
    }

    // What the picker shows for a creature: its level and name if you've had it, else null.
    known(id) {
        if (id === this.s.pet) return {level: this.level, name: this.s.name};
        const r = this.s.roster?.[id];
        return r ? {level: levelForXp(r.xp ?? 0), name: r.name} : null;
    }

    // Food = how much the weekly usage % rose since the last reading. Any rise in the weekly or the
    // session % also means you just used Claude, which is what keeps it from getting hungry.
    feed(weekly, session) {
        if (!this.pet) return;
        let changed = false, used = false;
        if (typeof weekly === 'number') {
            const last = this.s.lastWeekly;
            this.s.lastWeekly = weekly;
            const delta = typeof last === 'number' ? weekly - last : 0;
            if (delta > 0 && delta < 50) {   // a drop means the week reset; ignore it
                const d = today();
                this.s.days[d] = (this.s.days[d] ?? 0) + delta;
                this._today.points += delta;
                this.s.xp = this.xp + Math.round(delta * XP.perPoint);
                used = true;
            }
            changed ||= delta !== 0 || last === undefined;
        }
        if (typeof session === 'number') {
            const last = this.s.lastSession;
            this.s.lastSession = session;
            used ||= typeof last === 'number' && session > last;
            changed ||= session !== last;
        }
        if (used) this._used();
        if (changed || used) this.save();
    }

    // You just used Claude: first meal of the day, streak, quest flags, hunger reset.
    _used() {
        const now = GLib.DateTime.new_now_local(), d = now.format('%F');
        this.s.lastAte = now.to_unix();
        if (this.s.lastFed !== d) {
            this.s.fedDays = (this.s.fedDays ?? 0) + 1;
            this.s.xp = this.xp + XP.firstMeal;
        }
        this.s.lastFed = d;
        const wk = this._week(now);
        if (!wk.fed.includes(d)) wk.fed.push(d);
        const n = this._countStreak(d);
        if (n > 1) this.s.xp = this.xp + 2 * Math.min(n, 10);   // a little streak bonus, once a day
        const hr = now.get_hour() + now.get_minute() / 60;
        if (hr < 10) this._today.early = true;
        if (hr >= 14) this._today.late = true;
        const keep = Object.keys(this.s.days).sort().slice(-14);
        this.s.days = Object.fromEntries(keep.map(k => [k, this.s.days[k]]));
    }

    _atWork(now) {
        const w = this.work, hr = now.get_hour() + now.get_minute() / 60;
        return isWorkday(now, w) && hr >= w.start && hr < w.end;
    }

    // Minutes of today's work time since it last ate (or was woken).
    hungerMinutes(now = GLib.DateTime.new_now_local()) {
        if (!this._atWork(now)) return 0;
        const w = this.work;
        const start = GLib.DateTime.new_local(now.get_year(), now.get_month(), now.get_day_of_month(),
            Math.floor(w.start), Math.round((w.start % 1) * 60), 0).to_unix();
        const since = Math.max(start, this.s.lastAte ?? 0, this.s.wokeAt ?? 0);
        return Math.max(0, (now.to_unix() - since) / 60);
    }

    // Days since it last ate, counted in calendar days.
    get daysHungry() { return daysBetween(this.s.lastFed ?? this.s.hatched ?? today(), today()); }

    // Read every animation frame, so worked out at most once a second (and again after any change).
    get mood() {
        if (this._moodAt && Date.now() - this._moodAt < 1000) return this._mood;
        this._mood = this._workOutMood();
        this._moodAt = Date.now();
        return this._mood;
    }

    _workOutMood() {
        if (!this.pet) return 'egg';
        const t = today(), now = GLib.DateTime.new_now_local();
        if (!this.s.lastFed && daysBetween(this.s.hatched ?? t, t) === 0) return 'new';
        if (this.daysHungry >= DROWSY_DAYS && this.s.helpedOn !== t) return 'drowsy';
        const eaten = this.s.days?.[t] ?? 0;
        const awake = eaten >= LIVELY_POINTS ? 'lively' : 'normal';
        if (now.to_unix() - Math.max(this.s.lastAte ?? 0, this.s.wokeAt ?? 0) < 45 * 60) return awake;
        if (!this._atWork(now)) return 'asleep';
        const mins = this.hungerMinutes(now);
        return HUNGER.find(([m]) => mins >= m)?.[1] ?? awake;
    }

    get stage() { return stageForLevel(this.level); }

    get age() { return daysBetween(this.s.hatched ?? today(), today()) + 1; }

    // Woken up after days away: counts as attention for today, so it starts fresh.
    help() {
        this.s.helpedOn = today();
        this.s.wokeAt = GLib.DateTime.new_now_local().to_unix();
        this.save();
    }

    // A question asked through the feed button: a direct snack of 1 point.
    snack() {
        if (!this.pet) return;
        const d = today();
        this.s.days[d] = (this.s.days[d] ?? 0) + 1;
        this.s.xp = this.xp + XP.question;
        this._today.asks++;
        this._used();
        this.save();
    }
}

// ---------- the indicator ----------

const ClaudeIndicator = GObject.registerClass(
class ClaudeIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'Claude Usage');
        this._store = new PetStore();
        this._pick = 'bones';
        this._nameText = null;
        this._switching = false;   // picker open to change creature, keeping its history

        // ---- top bar: the creature (or an egg) filling up with session % ----
        this.add_style_class_name('cc-panel-button');
        this._pbox = new St.BoxLayout({style_class: 'cc-pbox', y_align: Clutter.ActorAlign.CENTER});
        this._sprite = new St.DrawingArea({style_class: 'cc-skull', y_align: Clutter.ActorAlign.CENTER});
        this._sprite.connect('repaint', area => this._paintPanel(area));
        this._pbox.add_child(this._sprite);
        this.add_child(this._pbox);
        this._fillPct = 0;
        this._sev = '';
        this._blinkOn = true;
        this._blinkTimer = null;

        // ---- click menu: terminal readout on the left, the creature on the right ----
        this.menu.actor.add_style_class_name('cc-pointer');
        this.menu.box.add_style_class_name('cc-menu');
        this._cardItem = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        this._cardItem.add_style_class_name('cc-card-item');
        const row = new St.BoxLayout({style_class: 'cc-row', x_expand: true});
        const left = new St.BoxLayout({vertical: true, style_class: 'cc-left'});
        this._card = new St.BoxLayout({vertical: true, style_class: 'cc-card', x_expand: true});
        this._picker = new St.BoxLayout({vertical: true, style_class: 'cc-card', x_expand: true});
        this._chatBox = new St.BoxLayout({vertical: true, style_class: 'cc-chat', x_expand: true});
        left.add_child(this._card);
        left.add_child(this._chatBox);
        left.add_child(this._picker);
        left.add_child(this._button('> refresh now', 'cc-action', () => this._refresh()));
        left.add_child(this._button('> change creature', 'cc-action', () => {
            if (!this._store.pet) return;
            this._switching = !this._switching;
            this._pick = this._store.pet;
            this._nameText = null;
            this._renderPicker(true);
        }));
        this._hatBtn = this._button('', 'cc-action', () => {   // only shown Dec 16 to Dec 26
            this._store.toggleHat();
            this._render();
            this._hold(2000);
            this._hop();
            this._say(this._store.hat ? 'ho ho ho!' : '*shakes head*');
        });
        left.add_child(this._hatBtn);
        left.add_child(this._button('> open usage page', 'cc-action', () => {
            try { Gio.AppInfo.launch_default_for_uri(USAGE_PAGE, null); } catch (e) { logError(e); }
            this.menu.close();
        }));
        row.add_child(left);

        // The strip: the creature slowly blurs in and out, with two small buttons under it.
        const strip = new St.BoxLayout({vertical: true, style_class: 'cc-strip', y_expand: true, clip_to_allocation: true});
        this._ghost = new St.DrawingArea({style_class: 'cc-ghost', x_align: Clutter.ActorAlign.CENTER});
        this._ghost.connect('repaint', area => this._paintGhost(area));
        this._ghost.set_pivot_point(0.5, 0.5);
        this._ghostBlur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, brightness: 1});
        this._ghost.add_effect(this._ghostBlur);
        this._caption = label('', 'cc-caption', {x_align: Clutter.ActorAlign.CENTER});
        this._xpLabel = label('', 'cc-caption cc-xp', {x_align: Clutter.ActorAlign.CENTER});
        this._levelShowUntil = 0;
        this._buttons = new St.BoxLayout({style_class: 'cc-petbtns', x_align: Clutter.ActorAlign.CENTER});
        strip.add_child(new St.Widget({y_expand: true}));
        strip.add_child(this._ghost);
        strip.add_child(this._caption);
        strip.add_child(this._xpLabel);
        strip.add_child(this._buttons);
        strip.add_child(new St.Widget({y_expand: true}));
        row.add_child(strip);
        this._cardItem.add_child(row);
        this.menu.addMenuItem(this._cardItem);

        // Breathing runs on the compositor's frame clock, only while the menu is open.
        this._breath = new Clutter.Timeline({actor: this._ghost, duration: 4000, repeat_count: -1});
        this._breath.connect('new-frame', () => this._breathe(this._breath.get_progress()));

        this._holdUntil = 0;         // the creature stays sharp until then, to show a reaction
        this._captionTimer = null;
        this._chat = {open: false, q: null, a: null, err: false, busy: false};
        this._askText = '';
        this._proc = null;
        this._askTimer = null;
        this._afterAskTimer = null;

        this._http = new Soup.Session({timeout: 15, user_agent: 'claude-usage-indicator'});
        this._cancellable = new Gio.Cancellable();
        this._data = null;
        this._error = null;
        this._plan = null;
        this._lastFetch = 0;
        this._inFlight = false;

        this.menu.connect('open-state-changed', (_m, open) => {
            if (!open) {
                this._breath.stop();
                this._card.destroy_all_children();   // free the menu's widgets while it's closed
                this._picker.destroy_all_children();
                this._chatBox.destroy_all_children();
                this._switching = false;
                this._chat.open = this._chat.busy;   // keep the box if an answer is still on its way
                return;
            }
            this._store.reloadIfChanged();
            this._render();
            this._breathe(0);
            this._breath.start();
            if (Date.now() - this._lastFetch > 60_000) this._refresh();
        });

        this._render();
        this._refresh();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, POLL_SECONDS, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    get _color() { return this._store.pet ? PETS[this._store.pet].color : '#e8e0c8'; }
    get _map() { return MAPS[this._store.pet ?? 'egg']; }
    get _tilt() { return TILT[this._store.mood] ?? 0; }
    // Hunger drains the colour towards grey; the menu theme keeps the creature's own colour.
    get _bodyColor() { return mix(this._color, GREY, TINT[this._store.mood] ?? 0); }
    _ink(sev, base) { return sev === 'critical' ? CRIT : sev === 'warning' ? WARN : base; }

    // ---------- data ----------

    _readCreds() {
        const path = GLib.build_filenamev([GLib.get_home_dir(), '.claude', '.credentials.json']);
        const [, bytes] = GLib.file_get_contents(path);
        return JSON.parse(new TextDecoder().decode(bytes)).claudeAiOauth;
    }

    _refresh() {
        if (this._inFlight) return;   // one request at a time, however often it's asked for
        let creds;
        try {
            creds = this._readCreds();
            this._plan = creds.subscriptionType ?? null;
        } catch (e) {
            this._error = 'no claude code login in ~/.claude/.credentials.json';
            this._render();
            return;
        }
        const msg = Soup.Message.new('GET', USAGE_API);
        msg.request_headers.append('Authorization', `Bearer ${creds.accessToken}`);
        msg.request_headers.append('anthropic-beta', 'oauth-2025-04-20');
        this._inFlight = true;
        this._http.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancellable, (sess, res) => {
            this._inFlight = false;
            try {
                const bytes = sess.send_and_read_finish(res);
                const status = msg.get_status();
                if (status === 401 || status === 403)
                    throw new Error('login expired: run `claude` once to refresh it');
                if (status !== 200)
                    throw new Error(`usage api returned http ${status}`);
                this._data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                this._error = null;
                this._lastFetch = Date.now();
                this._store.feed(this._weeklyPct(), this._sessionPct());
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                this._error = e.message;
            }
            this._render();
        });
    }

    _weeklyPct() {
        const ls = this._limits();
        return (ls.find(l => l.tag === 'weekly') ?? ls.find(l => l.group === 'weekly'))?.pct;
    }

    _sessionPct() {
        const ls = this._limits();
        return ls.find(l => l.group === 'session')?.pct;
    }

    _limits() {
        const d = this._data;
        if (!d) return [];
        if (Array.isArray(d.limits) && d.limits.length) {
            return d.limits.map(l => {
                const [tag, name] = describeKind(l.kind);
                return {tag, name, group: l.group, pct: l.percent_precise ?? l.percent ?? 0, resets: l.resets_at};
            });
        }
        const out = [];
        const add = (key, kind, group) => {
            if (!d[key]) return;
            const [tag, name] = describeKind(kind);
            out.push({tag, name, group, pct: d[key].utilization ?? 0, resets: d[key].resets_at});
        };
        add('five_hour', 'session', 'session');
        add('seven_day', 'weekly_all', 'weekly');
        add('seven_day_opus', 'weekly_opus', 'weekly');
        add('seven_day_sonnet', 'weekly_sonnet', 'weekly');
        return out;
    }

    _severity(pct) {
        const meter = this._data?.meter ?? {};
        if (pct >= (meter.critical ?? 90)) return 'critical';
        if (pct >= (meter.warning ?? 75)) return 'warning';
        return '';
    }

    // The whole menu takes the creature's colour (see the cc-theme-* rules in stylesheet.css).
    _applyTheme() {
        const want = `cc-theme-${this._store.pet ?? 'egg'}`;
        if (this._theme === want) return;
        if (this._theme) this.menu.box.remove_style_class_name(this._theme);
        this.menu.box.add_style_class_name(want);
        this._theme = want;
    }

    _render() {
        this._applyTheme();
        this._hatBtn.visible = !!this._store.pet && hatSeason();
        this._hatBtn.child.text = this._store.hat ? '> take hat off' : '> put hat on';
        this._renderPanel();
        if (this.menu.isOpen) {
            this._renderCard();
            this._renderStrip();
            this._renderChat();
            this._renderPicker();
            this._questsDone();   // usage can finish a quest too
            this._checkLevel();   // XP from usage can arrive any time
        }
    }

    // ---------- top bar ----------

    _renderPanel() {
        const limits = this._limits();
        const session = limits.find(l => l.group === 'session') ?? limits[0];
        this._sev = session ? this._severity(session.pct) : '';
        this._fillPct = session ? clamp(session.pct) : 0;
        this._pbox.opacity = this._error ? 120 : 255;
        this._sprite.style = this._store.pet && this._store.hat ? 'height: 28px;' : null;   // room for the hat
        this._setBlink(this._sev === 'critical' && !this._error);
        this._sprite.queue_repaint();
    }

    _setBlink(on) {   // at 90%+ the lit part pulses
        if (on && !this._blinkTimer) {
            this._blinkTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
                this._blinkOn = !this._blinkOn;
                this._sprite.queue_repaint();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!on && this._blinkTimer) {
            GLib.source_remove(this._blinkTimer);
            this._blinkTimer = null;
            this._blinkOn = true;
        }
    }

    _paintPanel(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const hat = this._store.pet && this._store.hat;
        let cell = Math.max(1, Math.floor(Math.min(w / SPR_W, h / SPR_H)));
        const hc = Math.max(1, Math.floor(cell / 2));
        if (hat) cell = Math.max(1, Math.floor(Math.min(w / SPR_W, (h - HAT.length * hc) / SPR_H)));
        const hatH = hat ? HAT.length * hc : 0;
        const ox = Math.floor((w - cell * SPR_W) / 2), oy = Math.floor((h - cell * SPR_H - hatH) / 2) + hatH;
        paintSprite(cr, this._map, ox, oy, cell, this._ink(this._sev, this._bodyColor), this._fillPct,
            this._blinkOn ? 1 : 0.45, Math.max(1, Math.round(cell / 2)));
        if (hat) this._paintHat(cr, w / 2, oy, hc);
        cr.$dispose();
    }

    // Santa hat with its brim resting on top of a sprite whose top row is at headY, centred on cx.
    _paintHat(cr, cx, headY, hc) {
        paintPixels(cr, HAT, Math.round(cx - 6 * hc), headY - HAT.length * hc, hc, {R: HAT_RED, W: '#ffffff'});
    }

    // ---------- menu: terminal readout ----------

    _line(box, text, extra = '') {
        const l = label(text, `cc-line ${extra}`.trim(), {x_expand: true});
        if (extra.includes('cc-wrap')) l.clutter_text.line_wrap = true;
        box.add_child(l);
        return l;
    }

    _renderCard() {
        const box = this._card;
        box.destroy_all_children();
        this._line(box, `$ claude-usage${this._plan ? ` --plan ${this._plan.toLowerCase()}` : ''}`, 'cc-cmd');
        this._line(box, RULE, 'cc-dim');
        if (this._error) this._line(box, `! ${this._error}`, 'critical cc-wrap');
        const card = this._store.postcard;
        if (card) {
            this._line(box, card);
            const copy = this._button('> copy postcard', 'cc-petbtn', () => {
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, `\`\`\`\n${card}\n\`\`\``);
                copy.child.text = '✓ copied, paste it in chat';
                this._say('*licks stamp*');
            });
            copy.x_align = Clutter.ActorAlign.START;
            box.add_child(copy);
            this._line(box, RULE, 'cc-dim');
        }

        const limits = this._limits();
        if (!limits.length && !this._error) this._line(box, 'fetching…', 'cc-dim');
        for (const l of limits) {
            const sev = this._severity(l.pct);
            const row = new St.BoxLayout({style_class: 'cc-barrow', x_expand: true});
            row.add_child(label(pad(l.tag, NAME_W), `cc-line ${sev}`.trim(), {y_align: Clutter.ActorAlign.CENTER}));
            row.add_child(this._spriteBar(l.pct, this._ink(sev, this._color)));
            row.add_child(label(` ${`${Math.round(l.pct)}%`.padStart(4)}`, `cc-line ${sev}`.trim(), {y_align: Clutter.ActorAlign.CENTER}));
            box.add_child(row);
            const reset = resetText(l.resets);
            if (reset) this._line(box, `${' '.repeat(NAME_W)}${reset}`, 'cc-dim');
        }

        const rows = this._data?.seven_day_breakdown?.rows?.filter(r => r.percent > 0) ?? [];
        if (rows.length) {
            this._line(box, RULE, 'cc-dim');
            this._line(box, '# this week by product', 'cc-dim');
            for (const r of rows) {
                const name = pad(String(r.display_name ?? '').toLowerCase(), NAME_W);
                this._line(box, `${name}${fill(r.percent, STACK_CHARS, '█', '░')}  ${`${r.percent}%`.padStart(4)}`);
            }
        }
        const spend = this._data?.spend;
        if (spend?.enabled && spend.limit?.amount_minor > 0) {
            const f = m => (m.amount_minor / 10 ** m.exponent).toFixed(m.exponent);
            this._line(box, RULE, 'cc-dim');
            this._line(box, `extra   ${f(spend.used)} / ${f(spend.limit)} ${spend.limit.currency.toLowerCase()}`);
        }
        if (this._store.pet) {
            this._line(box, RULE, 'cc-dim');
            const n = this._store.streak;
            this._line(box, `# today · streak ${n} workday${n === 1 ? '' : 's'}`, 'cc-dim');
            for (const q of this._store.quests)
                this._line(box, `${q.done ? '[x]' : '[ ]'} ${q.text}`, q.done ? 'cc-dim' : '');
        }
        this._line(box, RULE, 'cc-dim');
        if (this._lastFetch) {
            const t = GLib.DateTime.new_from_unix_local(Math.floor(this._lastFetch / 1000)).format('%H:%M');
            this._line(box, `# updated ${t}`, 'cc-dim');
        }
    }

    // A row of mini sprites; each is 10%, the edge one fills partway from the bottom.
    _spriteBar(pct, ink) {
        const map = this._map;
        const area = new St.DrawingArea({
            width: BAR_CELLS * (SPR_W + MINI_GAP) - MINI_GAP, height: SPR_H,
            y_align: Clutter.ActorAlign.CENTER,
        });
        area.connect('repaint', a => {
            const cr = a.get_context();
            const [w, h] = a.get_surface_size();
            const cell = Math.max(1, Math.floor(h / SPR_H));
            const step = Math.round(w / BAR_CELLS);
            for (let i = 0; i < BAR_CELLS; i++)
                paintSprite(cr, map, i * step, 0, cell, ink, clamp(clamp(pct) / (100 / BAR_CELLS) - i, 0, 1) * 100, 1);
            cr.$dispose();
        });
        return area;
    }

    // ---------- the creature strip ----------

    _renderStrip() {
        const mood = this._store.mood;
        this._breath.set_duration(BREATH[mood].ms);
        this._ghost.rotation_angle_z = this._tilt;   // droops as it gets hungry, nods off when drowsy
        this._ghost.queue_repaint();
        if (!this._captionTimer) this._caption.text = this._captionDefault();
        this._renderXp();

        this._buttons.destroy_all_children();
        if (!this._store.pet) return;
        this._buttons.add_child(this._button('pet', 'cc-petbtn', () => this._petIt()));
        if (mood === 'drowsy') {
            this._buttons.add_child(this._button('wake', 'cc-petbtn', () => {
                this._store.help();
                this._renderStrip();
                this._hold(3000);
                this._hop();
                this._say(pickOne(REACT.wake));
                this._gain(XP.wake);
            }));
        } else {
            this._buttons.add_child(this._button('play', 'cc-petbtn', () => this._play()));
        }
        this._buttons.add_child(this._button('feed', 'cc-petbtn', () => {
            this._chat.open = true;
            this._renderChat(true);
        }));
    }

    _renderXp() {
        if (!this._store.pet) {
            this._xpLabel.text = '';
            return;
        }
        const n = 8, k = Math.floor(this._store.levelProgress * n);
        this._xpLabel.text = `lv ${this._store.level} ${'▰'.repeat(k)}${'▱'.repeat(n - k)}`;
    }

    // Plays the level-up show for any levels gained since it was last seen (also ones earned while closed).
    _checkLevel() {
        const st = this._store;
        if (!st.pet || !this.menu.isOpen) return;
        const lv = st.level, seen = st.s.seenLevel ?? lv;
        if (lv <= seen) return;
        const evolved = stageForLevel(seen) !== stageForLevel(lv);
        st.s.seenLevel = lv;
        st.save();
        this._levelUp(lv, evolved ? st.stage : null);
    }

    _levelUp(lv, stage) {
        this._hold(LEVEL_SHOW_MS + 3000);
        this._levelShowUntil = Date.now() + LEVEL_SHOW_MS;
        const rot = this._reset();   // spin while swelling up, then spring back to size
        this._ghost.ease({
            scale_x: 1.5, scale_y: 1.5, rotation_angle_z: rot + 360, duration: 520, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                this._ghost.rotation_angle_z = rot;
                this._ghost.ease({scale_x: 1, scale_y: 1, duration: 800, mode: Clutter.AnimationMode.EASE_OUT_ELASTIC});
            },
        });
        this._sayQueue = [...(stage ? [`evolved: ${stage}!`] : []), ...(this._sayQueue ?? [])];
        this._say(`LEVEL UP · lv ${lv}`, 2400);
        this._renderXp();
    }

    // Small XP gain from a button: maybe levels up.
    _gain(amount, care) {
        const quests = this._questsDone();
        if (this._store.gain(amount, care) || quests) {
            this._renderXp();
            this._checkLevel();
        }
    }

    // Pays out any quest just finished and says so after the current reaction. Returns true if any.
    _questsDone() {
        const done = this._store.claimQuests();
        if (!done.length) return false;
        this._sayQueue = [...(this._sayQueue ?? []), ...done.map(() => `quest done +${QUEST_XP}`)];
        if (this._store.quests.every(q => q.done)) this._sayQueue.push(`all 3! +${ALL_QUESTS_XP}`);
        if (this.menu.isOpen) {
            this._renderCard();
            if (!this._captionTimer) this._say(this._sayQueue.shift());
        }
        return true;
    }

    _paintGhost(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const scale = w / this._ghost.width || 1;   // HiDPI
        const stage = this._store.pet ? this._store.stage : 'kid';
        const cell = Math.max(1, Math.round((this._store.pet ? cellForLevel(this._store.level) : 5) * scale));
        const ox = Math.floor((w - cell * SPR_W) / 2);
        const hat = this._store.pet && this._store.hat;   // the hat replaces the crown while it's on
        const hc = hat ? Math.max(1, Math.min(Math.round(cell * 0.75), Math.floor((h - cell * SPR_H) / HAT.length))) : 0;
        const oy = hat ? Math.floor((h - cell * SPR_H - HAT.length * hc) / 2) + HAT.length * hc
            : Math.floor((h - cell * SPR_H) / 2) + (stage === 'grown' ? cell : 0);   // room for the crown
        const now = GLib.get_monotonic_time() / 1000;
        const showing = Date.now() < this._levelShowUntil;
        const flash = showing && Math.floor(now / 140) % 2 === 0;
        const body = this._bodyColor;
        const ink = flash ? '#ffffff' : body;
        // aura: older creatures glow further out, following their outline
        const aura = {hatchling: 0.5, kid: 0.5, teen: 1, grown: 1.5}[stage];
        if (aura > 0.5) {
            paintSprite(cr, this._map, ox, oy, cell, body, 100, 0.5, Math.round(cell * aura));
            cr.setSourceRGBA(0x05 / 255, 0x08 / 255, 0x06 / 255, 1);   // keep eyes and gaps dark
            this._map.forEach((row, y) => {
                const first = row.indexOf('#'), last = row.lastIndexOf('#');
                for (let x = first + 1; x < last; x++)
                    if (row[x] !== '#') cr.rectangle(ox + x * cell, oy + y * cell, cell, cell);
            });
            cr.fill();
        }
        paintSprite(cr, this._map, ox, oy, cell, ink, 100, 1, Math.max(1, Math.round(cell / 2)));
        const pix = (map, x0, y0, color, a = 1) => {
            const [r, g, b] = rgb(color);
            cr.setSourceRGBA(r, g, b, a);
            map.forEach((row, y) => [...row].forEach((ch, x) => {
                if (ch === '#') cr.rectangle(x0 + x * cell, y0 + y * cell, cell, cell);
            }));
            cr.fill();
        };
        if (hat) this._paintHat(cr, w / 2, oy, hc);
        const mood = this._store.mood;
        if (mood === 'asleep' || mood === 'drowsy') {   // z z Z drifting up from its head
            const [r, g, b] = rgb(body);
            const zc = Math.max(1, Math.round(cell / 2));
            for (let k = 0; k < 3; k++) {
                const p = (now / (mood === 'drowsy' ? 3200 : 2400) + k / 3) % 1;
                const c = zc * (p < 0.5 ? 1 : 2);
                cr.setSourceRGBA(r, g, b, Math.min(1, 2 * (1 - p)) * 0.9);
                ['###', '.#.', '###'].forEach((row, y) => [...row].forEach((ch, x) => {
                    if (ch === '#') cr.rectangle(Math.round(ox + cell * (SPR_W - 1) + p * cell * 3 + x * c), Math.round(oy - p * cell * 6 + y * c), c, c);
                }));
                cr.fill();
            }
        }
        if (stage === 'grown') {   // a crown, and a sparkle orbiting it
            if (!hat) pix(CROWN, ox + Math.floor((SPR_W - 5) / 2) * cell, oy - 2 * cell, '#ffd24a');
            const a = now / 900, rx = cell * 8, ry = cell * 6;
            const [r, g, b] = rgb('#fff6c8');
            cr.setSourceRGBA(r, g, b, 0.9);
            cr.rectangle(Math.round(w / 2 + Math.cos(a) * rx), Math.round(oy + cell * 5 + Math.sin(a) * ry), cell, cell);
            cr.fill();
        }
        if (showing) {   // level-up burst: sparks flying outward
            const p = 1 - (this._levelShowUntil - Date.now()) / LEVEL_SHOW_MS;
            const [r, g, b] = rgb(this._color);
            for (let k = 0; k < 12; k++) {
                const ang = k * Math.PI / 6 + p;
                const rad = (0.2 + 0.8 * p) * Math.min(w, h) / 2;
                cr.setSourceRGBA(k % 2 ? 1 : r, k % 2 ? 1 : g, k % 2 ? 1 : b, 1 - p);
                cr.rectangle(Math.round(w / 2 + Math.cos(ang) * rad), Math.round(h / 2 + Math.sin(ang) * rad), cell, cell);
                cr.fill();
            }
        }
        if (this._chat.busy) {   // crumbs drop from under it while it eats
            const [r, g, b] = rgb(this._color);
            const t = GLib.get_monotonic_time() / 1000;
            const top = oy + cell * SPR_H, size = Math.max(2, Math.round(cell * 0.7));
            for (let k = 0; k < CRUMBS; k++) {
                const p = (t / 900 + k / CRUMBS) % 1;
                const drift = ((k * 7) % 5 - 2) / 2;   // -1 .. 1, fixed per crumb
                const x = w / 2 + drift * cell * 3 + drift * p * cell * 2;
                const y = top + p * Math.max(cell * 2, h - top - size);
                cr.setSourceRGBA(r, g, b, 1 - p);
                cr.rectangle(Math.round(x), Math.round(y), size, size);
                cr.fill();
            }
        }
        cr.$dispose();
    }

    // Eating: a squash-and-stretch chomp about 3 times a second, crumbs, and a nom caption.
    _chew() {
        const t = GLib.get_monotonic_time() / 1000;
        const c = Math.abs(Math.sin(t / 170 * Math.PI / 2));
        const g = this._ghost;
        g.scale_y = 1 - 0.16 * c;
        g.scale_x = 1 + 0.1 * c;
        g.translation_y = 4 * c;
        g.queue_repaint();
        const text = CHEW[Math.floor(t / 600) % CHEW.length];
        if (!this._captionTimer && this._caption.text !== text) this._caption.text = text;
    }

    // Sharp and bright at the start of each breath, blurred and dim halfway, then back.
    _breathe(progress) {
        if (this._chat.busy) this._chew();
        else if (Date.now() < this._levelShowUntil + 100 || (this._store.pet && this._store.stage === 'grown') ||
            ['asleep', 'drowsy'].includes(this._store.mood))
            this._ghost.queue_repaint();
        const b = BREATH[this._store.mood];
        const held = this._chat.busy || Date.now() < this._holdUntil;   // also covers the level-up show
        const clear = held ? 1 : (1 + Math.cos(progress * 2 * Math.PI)) / 2;
        const radius = (1 - clear) * MAX_BLUR;
        this._ghost.opacity = held ? 255 : Math.round(255 * (b.lo + (b.hi - b.lo) * clear));
        if ('radius' in this._ghostBlur) this._ghostBlur.radius = radius;
        else this._ghostBlur.sigma = radius;   // GNOME 45 and older
        this._ghostBlur.enabled = radius > 0.3;
    }

    // Hold the creature sharp for a while; the breath picks up again afterwards.
    _hold(ms) {
        this._holdUntil = Date.now() + ms;
        this._breathe(0);
    }

    _captionDefault() {
        const st = this._store;
        if (!st.pet) return 'hatching…';
        const name = st.s.name;
        switch (st.mood) {
        case 'drowsy': return `${name} · zzz… ${st.daysHungry} days`;
        case 'asleep': return `${name} · zzz`;
        case 'peckish': return `${name} · peckish`;
        case 'hungry': return `${name} · hungry…`;
        case 'struggling': return `${name} · help…`;
        default: return st.hat && st.mood === 'lively' ? `${name} · ho ho ho` : `${name} · day ${st.age}`;
        }
    }

    _say(text, ms = 2500) {
        this._caption.text = text;
        if (this._captionTimer) GLib.source_remove(this._captionTimer);
        this._captionTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._captionTimer = null;
            const next = this._sayQueue?.shift();
            if (next) this._say(next, 2600);
            else this._caption.text = this._chat.busy ? 'chewing…' : this._captionDefault();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Run a list of [props, ms] eases one after another.
    _moves(steps) {
        const [step, ...rest] = steps;
        if (!step) return;
        this._ghost.ease({
            ...step[0], duration: step[1], mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            onComplete: () => this._moves(rest),
        });
    }

    _reset() {
        this._ghost.remove_all_transitions();
        this._ghost.translation_x = this._ghost.translation_y = 0;
        this._ghost.scale_x = this._ghost.scale_y = 1;
        this._ghost.rotation_angle_z = this._tilt;
        return this._ghost.rotation_angle_z;
    }

    _hop() {
        this._reset();
        this._moves([[{translation_y: -12}, 150], [{translation_y: 0}, 180], [{translation_y: -6}, 110], [{translation_y: 0}, 130]]);
    }

    _petIt() {
        this._hold(3000);
        const rot = this._reset();
        this._moves([[{translation_y: -12}, 150], [{translation_y: 0}, 180], [{rotation_angle_z: rot + 8}, 160],
            [{rotation_angle_z: rot - 8}, 260], [{rotation_angle_z: rot}, 160]]);
        this._say(pickOne(REACT.pet));
        this._store.count('pets');
        this._gain(XP.pet, true);
    }

    // Play: it runs around the strip, jumping and spinning.
    _play() {
        this._hold(4000);
        this._reset();
        this._moves([
            [{translation_x: -22, rotation_angle_z: -12}, 260],
            [{translation_x: -22, translation_y: -14, rotation_angle_z: 0}, 160],
            [{translation_y: 0}, 160],
            [{translation_x: 22, rotation_angle_z: 12}, 420],
            [{translation_x: 22, translation_y: -14, rotation_angle_z: 0}, 160],
            [{translation_y: 0}, 160],
            [{translation_x: 0, translation_y: -18, rotation_angle_z: 360}, 420],
            [{translation_y: 0}, 220],
            [{rotation_angle_z: 0}, 1],
        ]);
        this._say(pickOne(REACT.play), 3000);
        this._store.count('plays');
        this._gain(XP.play, true);
    }

    // ---------- feed: ask claude a question ----------

    _renderChat(focus = false) {
        const box = this._chatBox;
        box.destroy_all_children();
        if (!this._chat.open || !this._store.pet) return;
        const c = this._chat;
        if (c.q) this._line(box, `> ${c.q}`, 'cc-dim cc-wrap');
        if (c.busy) this._line(box, `${this._store.s.name} is chewing on it…`, 'cc-dim');
        else if (c.a) {
            const a = this._line(box, c.a, `cc-wrap${c.err ? ' critical' : ''}`);
            if (!c.err) a.style = `color: ${this._color};`;
        }
        if (c.busy) return;
        this._line(box, c.q ? 'ask another:' : 'ask a question:', 'cc-dim');
        const entry = new St.Entry({style_class: 'cc-entry', text: this._askText, can_focus: true, x_expand: true,
            hint_text: 'feed me a question…'});
        entry.clutter_text.set_max_length(400);
        entry.clutter_text.connect('text-changed', t => { this._askText = t.get_text(); });
        entry.clutter_text.connect('activate', () => this._ask(this._askText.trim()));
        box.add_child(entry);
        if (focus) entry.grab_key_focus();
    }

    _claudeBin() {
        const home = GLib.get_home_dir();
        const found = GLib.find_program_in_path('claude');
        if (found) return found;
        for (const p of [[home, '.local', 'bin', 'claude'], [home, '.claude', 'local', 'claude']]) {
            const path = GLib.build_filenamev(p);
            if (GLib.file_test(path, GLib.FileTest.IS_EXECUTABLE)) return path;
        }
        return null;
    }

    _ask(q) {
        if (!q || this._chat.busy) return;
        const bin = this._claudeBin();
        this._chat = {open: true, q, a: null, err: false, busy: !!bin};
        this._askText = '';
        if (!bin) {
            Object.assign(this._chat, {a: '! the `claude` command was not found', err: true});
            this._renderChat(true);
            return;
        }
        this._hold(1000);
        this._caption.text = 'chewing…';
        this._renderChat();
        try {
            // No tools, no MCP servers, nothing saved. The question goes in on stdin.
            const launcher = new Gio.SubprocessLauncher({
                flags: Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
            });
            launcher.set_cwd(GLib.get_tmp_dir());
            this._proc = launcher.spawnv([bin, '-p', '--tools', '', '--strict-mcp-config', '--no-session-persistence',
                '--disable-slash-commands', '--append-system-prompt', ASK_PROMPT]);
        } catch (e) {
            this._answer(`! ${e.message}`, true);
            return;
        }
        const proc = this._proc;
        this._askTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, ASK_TIMEOUT_S, () => {
            this._askTimer = null;
            proc.force_exit();
            return GLib.SOURCE_REMOVE;
        });
        proc.communicate_utf8_async(q, this._cancellable, (pr, res) => {
            if (this._askTimer) GLib.source_remove(this._askTimer);
            this._askTimer = null;
            this._proc = null;
            try {
                const [, out, err] = pr.communicate_utf8_finish(res);
                const text = (out ?? '').trim();
                if (!pr.get_successful() || !text) {
                    const why = (err ?? '').trim().split('\n').pop() || 'no answer';
                    this._answer(`! ${why}`, true);
                    return;
                }
                this._answer(text.length > ASK_MAX_CHARS ? `${text.slice(0, ASK_MAX_CHARS)}…` : text, false);
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                this._answer(`! ${e.message}`, true);
            }
        });
    }

    _answer(text, err) {
        Object.assign(this._chat, {a: text, err, busy: false});
        this._reset();   // stop chewing
        this._ghost.queue_repaint();
        if (!err) {
            this._store.snack();
            // The usage numbers lag a little; look again in 30 s so the bars catch up.
            if (this._afterAskTimer) GLib.source_remove(this._afterAskTimer);
            this._afterAskTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
                this._afterAskTimer = null;
                this._refresh();
                return GLib.SOURCE_REMOVE;
            });
        }
        if (!this.menu.isOpen) return;
        this._renderStrip();
        this._renderChat(true);
        if (!err) {
            this._hold(3000);
            this._hop();
            this._say(pickOne(REACT.fed));
            this._questsDone();
            this._renderXp();
            this._checkLevel();
        } else {
            this._caption.text = this._captionDefault();
        }
    }

    // ---------- first launch: pick a creature ----------

    _renderPicker(focus = false) {
        const box = this._picker;
        box.destroy_all_children();
        if (this._store.pet && !this._switching) return;
        const sel = PETS[this._pick];
        const switching = !!this._store.pet;
        this._line(box, switching ? '$ pet --change' : '$ pet --hatch', 'cc-cmd');
        const known = switching ? this._store.known(this._pick) : null;
        const current = this._pick === this._store.pet;
        this._line(box, !switching ? 'something is wriggling in your top bar. who hatches?'
            : current ? `${known.name} is your creature now, at lv ${known.level}. pick another?`
                : known ? `${known.name} the ${sel.kind} is waiting for you at lv ${known.level}.`
                    : `a new ${sel.kind} starts fresh at lv 1. ${this._store.s.name} keeps lv ${this._store.level} and waits for you.`,
        'cc-dim cc-wrap');
        for (let r = 0; r < 2; r++) {
            const row = new St.BoxLayout({style_class: 'cc-gridrow'});
            for (const id of PET_ORDER.slice(r * 3, r * 3 + 3)) {
                const p = PETS[id];
                const inner = new St.BoxLayout({vertical: true, x_expand: true});
                const icon = new St.DrawingArea({width: SPR_W * 3, height: SPR_H * 3, x_align: Clutter.ActorAlign.CENTER});
                icon.connect('repaint', a => {
                    const cr = a.get_context();
                    const [w, h] = a.get_surface_size();
                    const c = Math.max(1, Math.floor(Math.min(w / SPR_W, h / SPR_H)));
                    paintSprite(cr, MAPS[id], Math.floor((w - c * SPR_W) / 2), Math.floor((h - c * SPR_H) / 2), c, p.color, 100, 1);
                    cr.$dispose();
                });
                inner.add_child(icon);
                const nm = label(p.name, 'cc-line', {x_align: Clutter.ActorAlign.CENTER});
                nm.style = `color: ${p.color};`;
                inner.add_child(nm);
                const k = switching ? this._store.known(id) : null;
                if (k) {
                    const lv = label(`lv ${k.level}`, 'cc-caption cc-xp', {x_align: Clutter.ActorAlign.CENTER});
                    lv.style = `color: ${p.color};`;
                    inner.add_child(lv);
                }
                const btn = new St.Button({child: inner, style_class: 'cc-pick', x_expand: true, can_focus: true});
                if (id === this._pick) btn.style = `border-color: ${p.color};`;
                btn.connect('clicked', () => {
                    this._pick = id;
                    this._nameText = null;
                    this._renderPicker();
                });
                row.add_child(btn);
            }
            box.add_child(row);
        }
        const defName = known?.name ?? sel.name;
        this._line(box, `${sel.name} the ${sel.kind}. name it:`, 'cc-dim');
        const entry = new St.Entry({style_class: 'cc-entry', text: this._nameText ?? defName, can_focus: true, x_expand: true});
        entry.clutter_text.set_max_length(16);
        entry.clutter_text.connect('text-changed', t => { this._nameText = t.get_text(); });
        box.add_child(entry);
        if (focus) entry.grab_key_focus();
        const name = () => (this._nameText ?? defName).trim() || defName;
        const go = this._button(switching ? '> switch' : '> hatch', 'cc-hatch', () => {
            if (switching) {
                this._store.switchTo(this._pick, name());
                this._switching = false;
            } else {
                this._store.hatch(this._pick, name());
                this._store.feed(this._weeklyPct(), this._sessionPct());   // remember today's starting point
            }
            this._nameText = null;
            this._render();
            this._hold(3000);
            this._hop();
        });
        go.style = `background-color: ${sel.color};`;
        box.add_child(go);
        if (switching) {
            box.add_child(this._button('> cancel', 'cc-action', () => {
                this._switching = false;
                this._renderPicker();
            }));
        }
    }

    _button(text, cls, fn) {
        const btn = new St.Button({
            child: new St.Label({text, x_align: Clutter.ActorAlign.START, x_expand: true}),
            style_class: cls, x_expand: cls === 'cc-action' || cls === 'cc-hatch', can_focus: true,
        });
        btn.connect('clicked', fn);
        return btn;
    }

    destroy() {
        for (const t of [this._timer, this._captionTimer, this._askTimer, this._afterAskTimer])
            if (t) GLib.source_remove(t);
        this._timer = this._captionTimer = this._askTimer = this._afterAskTimer = null;
        this._proc?.force_exit();
        this._proc = null;
        this._setBlink(false);
        this._breath?.stop();
        this._breath = null;
        this._cancellable.cancel();
        this._http.abort();
        super.destroy();
    }
});

export default class ClaudeUsageExtension extends Extension {
    enable() {
        this._indicator = new ClaudeIndicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator, 0, 'right');
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
