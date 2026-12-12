// Loads world.json (owned by script-editor) and builds the per-run map and mob units.
// Places, routes and route hours stay fixed; what lies inside each wild region is random (draft §2).

import
{
    WORLD_URL, START_PLACE, GOAL_PLACE, PLACE_DEFS, SPINE_SEGMENT_HOURS, BRANCH_RANGE, BRANCH_HOURS, CROSS_LINK_RANGE,
    HIDDEN_LINK_CHANCE, SHORTCUT_FACTOR, BRANCH_SPACING, SHORTCUT_DANGER_MULT, BLOCKED_LINK_CHANCE, EDGE_DANGER_JITTER, REGION_SPACING_X,
    REGION_SPACING_Y, SUBNODE_TYPES, MOB_STATS, MAX_ENEMIES_PER_FIGHT, SWARM_GROUP_MIN,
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

// Nodes reachable from `from` over roads that are open and not hidden.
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

// Shortest hours from a to b over open, visible roads (Dijkstra; graphs here are tiny).
function path_hours(edges, a, b)
{
    const dist = new Map([[a, 0]]);
    const open = new Set([a]);
    while (open.size)
    {
        const at = [...open].reduce((best, n) => (dist.get(n) < dist.get(best) ? n : best));
        open.delete(at);
        if (at === b)
        {
            return dist.get(at);
        }
        for (const e of edges)
        {
            if (e.from === at && !e.blocked && !e.shortcut)
            {
                const d = dist.get(at) + e.dist;
                if (d < (dist.get(e.to) ?? Infinity))
                {
                    dist.set(e.to, d);
                    open.add(e.to);
                }
            }
        }
    }
    return Infinity;
}

// `total` hours over `parts` segments, each at least 1, in random proportions.
function split_hours(total, parts, rng)
{
    const out = Array(parts).fill(1);
    for (let left = total - parts; left > 0; left--)
    {
        out[rng.int(0, parts - 1)]++;
    }
    return out;
}

// Reverse hours for a one-way-cost route (e.g. upstream): scale each segment, keep the exact total.
function scale_hours(hours, total)
{
    const sum = hours.reduce((a, b) => a + b, 0);
    const out = hours.map((h) => Math.max(1, Math.round(h * total / sum)));
    out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
    // Rounding may leave the last segment below 1 hour: borrow from the longest one.
    while (out[out.length - 1] < 1)
    {
        const longest = out.indexOf(Math.max(...out.slice(0, -1)));
        out[longest]--;
        out[out.length - 1]++;
    }
    return out;
}

export function node_danger(node)
{
    return node.def.danger * (node.type ? SUBNODE_TYPES[node.type].danger : 1);
}

export function build_map(world, rng)
{
    const ids = world.places.map((p) => p.id).filter((id) => PLACE_DEFS[id]);
    const id_set = new Set(ids);
    const routes = world.routes.filter((r) => id_set.has(r.from) && id_set.has(r.to));

    // Place-level links: a route is two-way unless world.json lists the reverse with its own dist.
    const links = [];
    for (const r of routes)
    {
        const back = routes.find((o) => o.from === r.to && o.to === r.from);
        if (back && links.some((l) => l.a === r.to && l.b === r.from))
        {
            continue;
        }
        links.push({ a: r.from, b: r.to, ab: r.dist, ba: back ? back.dist : r.dist });
    }

    const places = layout_places(world, ids, links);
    const nodes = {};
    const edges = [];
    const add_edge = (from, to, dist, extra = {}) => edges.push({ from, to, dist, ...extra });

    for (const id of ids)
    {
        const def = PLACE_DEFS[id];
        if (!def.region)
        {
            nodes[id] = { id, name: id, region: null, type: null, def, description: places[id].description, x: places[id].x, y: places[id].y };
        }
    }

    const pick_type = () => rng.weighted(Object.entries(SUBNODE_TYPES).map(([name, t]) => [name, t.weight]));
    for (const region of ids.filter((id) => PLACE_DEFS[id].region))
    {
        build_region(region);
    }

    // Settlement to settlement routes stay single edges.
    for (const l of links)
    {
        if (!PLACE_DEFS[l.a].region && !PLACE_DEFS[l.b].region)
        {
            add_edge(l.a, l.b, l.ab);
            add_edge(l.b, l.a, l.ba);
        }
    }

    for (const e of edges)
    {
        const risk = (node_danger(nodes[e.from]) + node_danger(nodes[e.to])) / 2;
        e.danger = risk * rng.range(1 - EDGE_DANGER_JITTER, 1 + EDGE_DANGER_JITTER) * (e.shortcut ? SHORTCUT_DANGER_MULT : 1);
        e.noise = rng.range(-0.5, 0.5);   // fixed misreading for low-knowledge estimates
    }

    // Blocked roads: per region at most one, and only where a detour keeps everything reachable.
    const all_ok = () =>
    {
        const from_start = reachable(edges, START_PLACE);
        return Object.keys(nodes).every((id) => from_start.has(id)) && reachable(edges, GOAL_PLACE).has(START_PLACE);
    };
    for (const region of ids.filter((id) => PLACE_DEFS[id].region))
    {
        if (!rng.chance(BLOCKED_LINK_CHANCE))
        {
            continue;
        }
        const pairs = [...new Set(edges.filter((e) => e.region === region && !e.shortcut).map((e) => pair_key(e.from, e.to)))];
        while (pairs.length)
        {
            const key = pairs.splice(Math.floor(rng.next() * pairs.length), 1)[0];
            const pair = edges.filter((e) => pair_key(e.from, e.to) === key);
            pair.forEach((e) => { e.blocked = true; });
            if (all_ok())
            {
                break;
            }
            pair.forEach((e) => { e.blocked = false; });
        }
    }

    edges.forEach((e, i) => { e.id = i; });
    return { nodes, edges };

    // A region: a hub, one spine per route out (ending at the neighbor), dead-end branches,
    // then cross links between its own sub-nodes, some of them hidden shortcuts.
    function build_region(region)
    {
        const def = PLACE_DEFS[region];
        const center = places[region];
        let count = 0;
        const own = [];
        const new_node = (x, y) =>
        {
            const id = `${region}-${++count}`;
            const type = pick_type();
            nodes[id] = { id, name: type, region, type, def, description: center.description, x, y };
            own.push(id);
            return id;
        };
        const hub = new_node(center.x, center.y);

        for (const l of links.filter((x) => x.a === region || x.b === region))
        {
            const out = l.a === region;
            const neighbor = out ? l.b : l.a;
            const go = out ? l.ab : l.ba;       // hours hub -> neighbor
            const come = out ? l.ba : l.ab;     // hours neighbor -> hub
            const segments = Math.max(1, Math.min(go, come, Math.round(go / SPINE_SEGMENT_HOURS)));
            const hours = split_hours(go, segments, rng);
            const back = scale_hours(hours, come);
            const target = places[neighbor];
            const stops = [hub];
            for (let i = 1; i < segments; i++)
            {
                const t = (i / segments) * 0.8;
                const wobble = rng.range(-18, 18);
                stops.push(new_node(center.x + (target.x - center.x) * t + wobble, center.y + (target.y - center.y) * t - wobble));
            }
            // A neighbor that is itself a region is entered at its hub.
            stops.push(PLACE_DEFS[neighbor].region ? `${neighbor}-1` : neighbor);
            for (let i = 0; i < segments; i++)
            {
                add_edge(stops[i], stops[i + 1], hours[i], { region });
                add_edge(stops[i + 1], stops[i], back[i], { region });
            }
        }

        const branches = rng.int(BRANCH_RANGE[0], BRANCH_RANGE[1]);
        for (let i = 0; i < branches; i++)
        {
            // Of a few random spots around the parent, take the one farthest from the region's other nodes.
            const parent = nodes[rng.pick(own)];
            const spots = Array.from({ length: 8 }, () =>
            {
                const angle = rng.range(0, Math.PI * 2);
                return { x: parent.x + Math.cos(angle) * BRANCH_SPACING, y: parent.y + Math.sin(angle) * BRANCH_SPACING };
            });
            const room = (s) => Math.min(...own.map((id) => Math.hypot(nodes[id].x - s.x, nodes[id].y - s.y)));
            const spot = spots.reduce((best, s) => (room(s) > room(best) ? s : best));
            const child = new_node(spot.x, spot.y);
            const h = rng.int(BRANCH_HOURS[0], BRANCH_HOURS[1]);
            add_edge(parent.id, child, h, { region });
            add_edge(child, parent.id, h, { region });
        }

        const links_wanted = rng.int(CROSS_LINK_RANGE[0], CROSS_LINK_RANGE[1]);
        for (let tries = 0, made = 0; made < links_wanted && tries < 20; tries++)
        {
            const a = rng.pick(own);
            const b = rng.pick(own);
            if (a === b || edges.some((e) => e.from === a && e.to === b))
            {
                continue;
            }
            // Each direction is priced from the in-region path it skips that way (a river is slower upstream).
            const inside = edges.filter((e) => e.region === region);
            const ab = path_hours(inside, a, b);
            const ba = path_hours(inside, b, a);
            if (Math.min(ab, ba) < 2 || !Number.isFinite(ab) || !Number.isFinite(ba))
            {
                continue;
            }
            // A hidden link is a real shortcut; a visible one only makes a loop, never a faster crossing.
            const hidden = rng.chance(HIDDEN_LINK_CHANCE);
            const factor = hidden ? SHORTCUT_FACTOR : rng.range(1, 1.3);
            add_edge(a, b, Math.max(1, Math.round(ab * factor)), { region, cross: true, shortcut: hidden });
            add_edge(b, a, Math.max(1, Math.round(ba * factor)), { region, cross: true, shortcut: hidden });
            made++;
        }
    }
}

// Places in columns by hop count from the start; regions spread their sub-nodes around this point.
function layout_places(world, ids, links)
{
    const depth = { [START_PLACE]: 0 };
    const queue = [START_PLACE];
    while (queue.length)
    {
        const at = queue.shift();
        for (const l of links)
        {
            const next = l.a === at ? l.b : l.b === at ? l.a : null;
            if (next && depth[next] === undefined)
            {
                depth[next] = depth[at] + 1;
                queue.push(next);
            }
        }
    }
    const columns = {};
    const out = {};
    for (const id of ids)
    {
        const col = depth[id] ?? 0;
        columns[col] = (columns[col] ?? 0) + 1;
        const place = world.places.find((p) => p.id === id);
        out[id] = { description: place.description ?? "", col, row: columns[col] - 1 };
    }
    for (const p of Object.values(out))
    {
        p.x = 70 + p.col * REGION_SPACING_X;
        p.y = 60 + (p.row - (columns[p.col] - 1) / 2) * REGION_SPACING_Y;
    }
    return out;
}

// The place a node belongs to: its region, or itself for a settlement.
export function place_of(node)
{
    return node.region ?? node.id;
}

export function node_label(node)
{
    return node.region ? `${node.name} (${node.region})` : node.name;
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
