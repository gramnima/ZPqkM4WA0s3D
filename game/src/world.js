// Loads world.json (owned by script-editor) and builds the per-run map and mob units.
// Places and their meaning stay fixed; dist, danger, shortcuts and blocked roads vary (draft §2).

import
{
    WORLD_URL, START_PLACE, GOAL_PLACE, PLACE_DEFS, DIST_JITTER, SHORTCUT_COUNT, SHORTCUT_FACTOR,
    SHORTCUT_DANGER_MULT, BLOCKED_PAIR_COUNT, EDGE_DANGER_JITTER, MOB_STATS, MAX_ENEMIES_PER_FIGHT,
    SWARM_GROUP_MIN,
} from "./config.js";

export async function load_world()
{
    const res = await fetch(WORLD_URL);
    if (!res.ok)
    {
        throw new Error(`world.json: HTTP ${res.status}`);
    }
    return res.json();
}

function pair_key(a, b)
{
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function reachable(edges, from)
{
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length)
    {
        const at = queue.shift();
        for (const e of edges)
        {
            if (e.from === at && !e.blocked && !e.shortcut && !seen.has(e.to))
            {
                seen.add(e.to);
                queue.push(e.to);
            }
        }
    }
    return seen;
}

export function build_map(world, rng)
{
    const ids = world.places.map((p) => p.id).filter((id) => PLACE_DEFS[id]);
    const id_set = new Set(ids);
    const routes = world.routes.filter((r) => id_set.has(r.from) && id_set.has(r.to));

    // A route is two-way unless world.json lists the reverse with its own dist (e.g. river flow).
    const edges = [];
    for (const r of routes)
    {
        edges.push({ from: r.from, to: r.to, base: r.dist });
        if (!routes.some((o) => o.from === r.to && o.to === r.from))
        {
            edges.push({ from: r.to, to: r.from, base: r.dist });
        }
    }

    // Shortcuts: a -> b -> c becomes a <-> c, hidden until known (draft §4.1).
    const candidates = [];
    for (const ab of edges)
    {
        for (const bc of edges)
        {
            if (ab.to !== bc.from || bc.to === ab.from)
            {
                continue;
            }
            const key = pair_key(ab.from, bc.to);
            if (edges.some((e) => pair_key(e.from, e.to) === key) || candidates.some((c) => c.key === key))
            {
                continue;
            }
            candidates.push({ key, a: ab.from, c: bc.to, base: (ab.base + bc.base) * SHORTCUT_FACTOR });
        }
    }
    for (let i = 0; i < SHORTCUT_COUNT && candidates.length; i++)
    {
        const c = candidates.splice(Math.floor(rng.next() * candidates.length), 1)[0];
        edges.push({ from: c.a, to: c.c, base: c.base, shortcut: true });
        edges.push({ from: c.c, to: c.a, base: c.base, shortcut: true });
    }

    for (const e of edges)
    {
        e.dist = Math.max(1, Math.round(e.base * rng.range(1 - DIST_JITTER, 1 + DIST_JITTER)));
        const place_risk = (PLACE_DEFS[e.from].danger + PLACE_DEFS[e.to].danger) / 2;
        const jitter = rng.range(1 - EDGE_DANGER_JITTER, 1 + EDGE_DANGER_JITTER);
        e.danger = place_risk * jitter * (e.shortcut ? SHORTCUT_DANGER_MULT : 1);
        e.noise = rng.range(-0.5, 0.5);   // fixed misreading for low-knowledge estimates
    }

    // Blocked roads: only ones whose loss keeps every place reachable from the start.
    const pairs = [...new Set(edges.filter((e) => !e.shortcut).map((e) => pair_key(e.from, e.to)))];
    for (let i = 0; i < BLOCKED_PAIR_COUNT && pairs.length; i++)
    {
        const key = pairs.splice(Math.floor(rng.next() * pairs.length), 1)[0];
        const pair = edges.filter((e) => pair_key(e.from, e.to) === key);
        pair.forEach((e) => { e.blocked = true; });
        const ok = ids.every((id) => reachable(edges, START_PLACE).has(id)) && reachable(edges, GOAL_PLACE).has(START_PLACE);
        if (!ok)
        {
            pair.forEach((e) => { e.blocked = false; });
            i--;
        }
    }

    edges.forEach((e, i) => { e.id = i; });
    return { nodes: layout(world, ids, edges), edges };
}

// Columns by hop count from the start over normal roads.
function layout(world, ids, edges)
{
    const depth = { [START_PLACE]: 0 };
    const queue = [START_PLACE];
    while (queue.length)
    {
        const at = queue.shift();
        for (const e of edges)
        {
            if (e.from === at && !e.shortcut && depth[e.to] === undefined)
            {
                depth[e.to] = depth[at] + 1;
                queue.push(e.to);
            }
        }
    }
    const columns = {};
    const nodes = {};
    for (const id of ids)
    {
        const col = depth[id] ?? 0;
        columns[col] = (columns[col] ?? 0) + 1;
        const place = world.places.find((p) => p.id === id);
        nodes[id] = { id, description: place.description ?? "", def: PLACE_DEFS[id], col, row: columns[col] - 1 };
    }
    for (const n of Object.values(nodes))
    {
        n.x = 70 + n.col * 120;
        n.y = 60 + (n.row - (columns[n.col] - 1) / 2) * 90;
    }
    return nodes;
}

export function mob_matches_place(mob, place_id)
{
    if (mob.region === "任何")
    {
        return true;
    }
    return PLACE_DEFS[place_id].tags.some((tag) => mob.region.includes(tag));
}

export function mob_matches_time(mob, night)
{
    if (mob.time === "黑夜")
    {
        return night;
    }
    if (mob.time === "白晝")
    {
        return !night;
    }
    return true;
}

function parse_group(text)
{
    const nums = String(text ?? "1").split(/[-–~]/).map((s) => parseInt(s, 10)).filter((n) => !Number.isNaN(n));
    const lo = nums[0] ?? 1;
    return [lo, nums[1] ?? lo];
}

let next_uid = 1;

export function make_mob_units(mob, rng)
{
    const stats = MOB_STATS[mob.id];
    const [lo, hi] = parse_group(mob.group);
    const swarm = hi >= SWARM_GROUP_MIN;
    const count = swarm ? 1 : Math.min(MAX_ENEMIES_PER_FIGHT, rng.int(lo, hi));
    const units = [];
    for (let i = 0; i < count; i++)
    {
        units.push({
            uid: next_uid++,
            side: "enemy",
            mob_id: mob.id,
            name: count > 1 ? `${mob.name} ${i + 1}` : mob.name,
            hostile: stats.hostile,
            base: { max_stamina: stats.max_stamina, speed: stats.speed, attack: stats.attack, defense: stats.defense, knowledge: 0, lucky: 0 },
            stamina: stats.max_stamina,
            equip: {},
            parts: mob.parts.map((p) => ({
                id: p.id, name: p.name, core: !!p.core, actions: [...p.actions], loot: [...p.loot],
                hp: p.core ? stats.part_hp : Math.round(stats.part_hp * 0.7), d: 1,
            })),
            gauge: 0,
            guard_bonus: 0,
            fled: false,
            down: false,
        });
    }
    return units;
}
