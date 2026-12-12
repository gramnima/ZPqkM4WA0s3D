// Run state, the global clock and the node verbs (draft §3, §8):
// travel, rest and search take time and step hour by hour; trade and item use take 0 hr.

import
{
    START_PLACE, GOAL_PLACE, RUN_LENGTH_HOURS, START_HOUR, START_COINS, START_ITEMS, START_EQUIP,
    DAY_START_HOUR, BASE_NIGHT_HOURS, NIGHT_GROWTH_PER_DAY, MAX_NIGHT_HOURS, NIGHT_DANGER_MULT,
    INFLATION_PER_DAY, SELL_RATIO, HEAL_SERVICE_VALUE, KNOWLEDGE_EXACT_DANGER, KNOWLEDGE_SEE_SHORTCUT,
    SHORTCUT_FIND_CHANCE, TRAVEL_STAMINA_PER_HOUR, SEARCH_STAMINA_PER_HOUR, REST_STAMINA_PER_HOUR,
    REGEN_PER_REST_HOUR, BROKEN_LEGS_TRAVEL_MULT, SEARCH_FIND_CHANCE, REST_DANGER_MULT, REST_MAX_HOURS, LOOT_CHANCE,
    LUCK_LOOT, LINGER_HOURS, RARITY_WEIGHT, FIRE_ENCOUNTER_MULT, MOB_STATS, PLAYER_BASE, PLAYER_PARTS, SUBNODE_TYPES,
} from "./config.js";
import { make_rng } from "./rng.js";
import { build_map, make_mob_units, mob_matches_place, mob_matches_time, node_danger, place_of, node_label } from "./world.js";
import { is_broken, regen_part, repair_part, stamina_scale, move_part, stage_of } from "./body.js";
import { start_combat, end_player_turn } from "./combat.js";
import { add_log, item_def, pct } from "./util.js";

export function new_run(world, seed)
{
    const rng = make_rng(seed);
    const player =
    {
        uid: 0,
        side: "player",
        name: "你",
        base: { ...PLAYER_BASE },
        stamina: PLAYER_BASE.max_stamina,
        parts: PLAYER_PARTS.map((p) => ({ ...p, actions: [...p.actions], loot: [], d: 1 })),
        equip: { ...START_EQUIP },
        gauge: 0,
        guard_bonus: 0,
        down: false,
    };
    const state =
    {
        seed, rng, world, player,
        map: build_map(world, rng),
        clock: START_HOUR,
        place: START_PLACE,
        prev_place: null,
        visited: new Set([START_PLACE]),
        found_shortcuts: new Set(),
        coins: START_COINS,
        bag: [...START_ITEMS],
        ground: {},
        lingering: {},
        torch_hours: 0,
        log: [],
        combat: null,
        pending: null,
        over: null,
    };
    add_log(state, `第 1 天 ${START_HOUR}:00. 你從${START_PLACE}出發, 要在冰季封路前抵達${GOAL_PLACE}.`);
    return state;
}

// ---- Time ----

export function day_of(clock)
{
    return Math.floor(clock / 24);
}

export function hour_of(clock)
{
    return clock % 24;
}

export function night_hours(clock)
{
    return Math.min(MAX_NIGHT_HOURS, BASE_NIGHT_HOURS + day_of(clock) * NIGHT_GROWTH_PER_DAY);
}

export function is_night(clock)
{
    const h = hour_of(clock);
    return h < DAY_START_HOUR || h >= DAY_START_HOUR + 24 - night_hours(clock);
}

function advance_hour(state)
{
    state.clock++;
    if (state.torch_hours > 0)
    {
        state.torch_hours--;
        if (state.torch_hours === 0)
        {
            add_log(state, "火把熄滅了.");
        }
    }
    for (const [place, group] of Object.entries(state.lingering))
    {
        if (group.until <= state.clock)
        {
            delete state.lingering[place];
        }
    }
    if (state.clock >= RUN_LENGTH_HOURS)
    {
        state.over = { win: false, text: "冰季封住了所有道路. 你沒能趕到." };
    }
}

export function busy(state)
{
    return !!(state.combat || state.pending || state.over);
}

// ---- Nodes: a settlement, or a sub-node inside a wild region ----

export function label(state, id)
{
    return node_label(state.map.nodes[id]);
}

// Modifiers of a region sub-node's type; settlements have none.
function type_mods(state, id)
{
    const node = state.map.nodes[id];
    return node.type ? SUBNODE_TYPES[node.type] : { danger: 1, find: 1, loot: 0, rest_danger: 1 };
}

// ---- Economy ----

function inflation(state)
{
    return Math.pow(1 + INFLATION_PER_DAY, day_of(state.clock));
}

export function buy_price(state, name)
{
    return Math.ceil(item_def(name).value * inflation(state));
}

export function sell_price(state, name)
{
    return Math.floor(item_def(name).value * SELL_RATIO * inflation(state));
}

export function heal_price(state)
{
    return Math.ceil(HEAL_SERVICE_VALUE * inflation(state));
}

export function trade_open(state)
{
    const def = state.map.nodes[state.place].def;
    return !!def.shop && !is_night(state.clock);
}

// ---- Bag (1 item = 1 slot, plus a weight limit) ----

export function bag_weight(state)
{
    const carried = [...state.bag, ...Object.values(state.player.equip)];
    return carried.reduce((sum, name) => sum + item_def(name).weight, 0);
}

function take_reason(state, name)
{
    if (state.bag.length >= state.player.base.bag_slots)
    {
        return "背包格數已滿";
    }
    if (bag_weight(state) + item_def(name).weight > state.player.base.max_weight)
    {
        return "超過負重";
    }
    return null;
}

// Returns true when the item left the ground or shop: coins convert at once.
function take_item(state, name)
{
    const def = item_def(name);
    if (def.kind === "coins")
    {
        const amount = state.rng.int(def.min, def.max);
        state.coins += amount;
        add_log(state, `${name}裡有 ${amount} 枚銅幣.`, "good");
        return true;
    }
    const reason = take_reason(state, name);
    if (reason)
    {
        add_log(state, `${reason}, 拿不了${name}.`, "warn");
        return false;
    }
    state.bag.push(name);
    return true;
}

function ground_at(state, place)
{
    return (state.ground[place] ??= []);
}

export function pick_up(state, index)
{
    const ground = ground_at(state, state.place);
    if (state.combat || state.over || !ground[index])
    {
        return;
    }
    if (take_item(state, ground[index]))
    {
        ground.splice(index, 1);
    }
}

export function drop_item(state, index)
{
    if (state.combat || state.over || !state.bag[index])
    {
        return;
    }
    ground_at(state, state.place).push(state.bag.splice(index, 1)[0]);
}

// Full bag: leave one bag item on the ground and take a ground item in its place.
// The item left behind goes to the front of the ground list. Returns true when swapped.
export function swap_with_ground(state, bag_index, ground_index)
{
    const ground = ground_at(state, state.place);
    const want = ground[ground_index];
    if (state.combat || state.over || !state.bag[bag_index] || !want)
    {
        return false;
    }
    const left = state.bag.splice(bag_index, 1)[0];
    if (!take_item(state, want))
    {
        state.bag.splice(bag_index, 0, left);
        return false;
    }
    ground.splice(ground_index, 1);
    ground.unshift(left);
    add_log(state, `放下${left}, 拿起${want}.`);
    return true;
}

// ---- Items (0 hr; in combat it takes the turn) ----

export function item_needs_part(name)
{
    const kind = item_def(name).kind;
    return kind === "heal" || kind === "repair";
}

export function use_item(state, index, part_id)
{
    if (state.over || state.pending || (state.combat && !state.combat.turn_ready))
    {
        return;
    }
    const name = state.bag[index];
    const def = item_def(name);
    const p = state.player;
    const part = p.parts.find((x) => x.id === part_id);
    if (def.kind === "food")
    {
        p.stamina = Math.min(p.base.max_stamina, p.stamina + def.stamina);
        add_log(state, `吃了${name}, 精力 +${def.stamina}.`, "good");
    }
    else if (def.kind === "heal" && part)
    {
        const before = part.d;
        regen_part(part, def.amount);
        add_log(state, `用${name}處理${part.name}: ${pct(before)} -> ${pct(part.d)} (段內回復, 上限 ${pct(stage_of(before).cap)}).`, "good");
    }
    else if (def.kind === "repair" && part)
    {
        const before = part.d;
        repair_part(part, def.amount);
        add_log(state, `用${name}修復${part.name}: ${pct(before)} -> ${pct(part.d)}.`, "good");
    }
    else if (def.kind === "light")
    {
        state.torch_hours = def.hours;
        add_log(state, `點起${name}, 可燒 ${def.hours} hr. 夜裡怕火的會退開, 趨光的會靠近.`);
    }
    else if (def.kind === "equip")
    {
        const old = p.equip[def.slot];
        p.equip[def.slot] = name;
        state.bag.splice(index, 1);
        if (old)
        {
            state.bag.push(old);
        }
        add_log(state, `裝備${name}${old ? `, 換下${old}` : ""}.`);
        end_player_turn(state);
        return;
    }
    else
    {
        return;
    }
    state.bag.splice(index, 1);
    end_player_turn(state);
}

export function unequip(state, slot)
{
    const name = state.player.equip[slot];
    if (!name || busy(state))
    {
        return;
    }
    if (state.bag.length >= state.player.base.bag_slots)
    {
        add_log(state, "背包格數已滿, 卸不下來.", "warn");
        return;
    }
    delete state.player.equip[slot];
    state.bag.push(name);
}

// ---- Trade (0 hr) ----

export function buy(state, name)
{
    const def = state.map.nodes[state.place].def;
    if (busy(state) || !trade_open(state) || !def.shop.includes(name))
    {
        return;
    }
    const price = buy_price(state, name);
    if (state.coins < price)
    {
        add_log(state, "銅幣不夠.", "warn");
        return;
    }
    if (take_item(state, name))
    {
        state.coins -= price;
        add_log(state, `買了${name}, ${price} 銅幣.`);
    }
}

export function sell(state, index)
{
    const name = state.bag[index];
    if (busy(state) || !trade_open(state) || !name)
    {
        return;
    }
    const price = sell_price(state, name);
    state.bag.splice(index, 1);
    state.coins += price;
    add_log(state, `賣掉${name}, 得 ${price} 銅幣.`);
}

export function buy_heal(state, part_id)
{
    const def = state.map.nodes[state.place].def;
    const part = state.player.parts.find((p) => p.id === part_id);
    if (busy(state) || !trade_open(state) || !def.services?.includes("heal") || !part)
    {
        return;
    }
    const price = heal_price(state);
    if (state.coins < price)
    {
        add_log(state, "銅幣不夠.", "warn");
        return;
    }
    state.coins -= price;
    add_log(state, `付了 ${price} 銅幣治療${part.name}: ${pct(part.d)} -> 100%.`, "good");
    part.d = 1;
}

// ---- Map knowledge ----

function pair_key(a, b)
{
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function edge_known(state, e)
{
    return !e.shortcut || state.player.base.knowledge >= KNOWLEDGE_SEE_SHORTCUT || state.found_shortcuts.has(pair_key(e.from, e.to));
}

// Fog: you see roads out of places you have been to.
export function visible_edges(state)
{
    return state.map.edges.filter((e) => edge_known(state, e) && state.visited.has(e.from));
}

export function exits(state)
{
    return visible_edges(state).filter((e) => e.from === state.place);
}

export function danger_text(state, e)
{
    if (state.player.base.knowledge >= KNOWLEDGE_EXACT_DANGER)
    {
        return `${(e.danger * 100).toFixed(1)}%/hr`;
    }
    const guess = e.danger * (1 + e.noise);
    return guess < 0.04 ? "低" : guess < 0.08 ? "中" : "高";
}

export function travel_cost(state, e)
{
    const legs = move_part(state.player);
    const leg_mult = is_broken(legs) ? BROKEN_LEGS_TRAVEL_MULT : 1 + (1 - legs.d);
    const hours = Math.max(1, Math.round(e.dist * leg_mult / stamina_scale(state.player)));
    return { hours, stamina: hours * TRAVEL_STAMINA_PER_HOUR };
}

// ---- Encounters ----

function hour_risk(state, base)
{
    return base * (is_night(state.clock) ? NIGHT_DANGER_MULT : 1);
}

function encounter(state, origin)
{
    const night = is_night(state.clock);
    const torch = night && state.torch_hours > 0;
    const pool = state.world.mobs
        .filter((m) => MOB_STATS[m.id] && mob_matches_place(m, place_of(state.map.nodes[state.place])) && mob_matches_time(m, night))
        .map((m) => [m, (RARITY_WEIGHT[m.rarity] ?? 1) * (torch ? FIRE_ENCOUNTER_MULT[m.id] ?? 1 : 1)]);
    const mob = state.rng.weighted(pool);
    if (!mob)
    {
        return;
    }
    const units = make_mob_units(mob, state.rng);
    if (MOB_STATS[mob.id].hostile)
    {
        start_combat(state, units, origin);
        return;
    }
    state.pending = { units, origin, name: mob.name };
    add_log(state, `你發現了${mob.name} (${units.length}). 要狩獵嗎?`);
}

export function answer_pending(state, hunt)
{
    const pending = state.pending;
    if (!pending)
    {
        return;
    }
    state.pending = null;
    if (hunt)
    {
        start_combat(state, pending.units, pending.origin);
    }
    else
    {
        add_log(state, `你避開了${pending.name}.`);
    }
}

function check_goal(state)
{
    if (state.place === GOAL_PLACE && !busy(state))
    {
        state.over = { win: true, text: `你在第 ${day_of(state.clock) + 1} 天抵達${GOAL_PLACE}. (原型終點: 結局尚未實作)` };
    }
}

// Enemies left behind at a place fight you again when you come back.
function arrive(state, origin)
{
    state.visited.add(state.place);
    const group = state.lingering[state.place];
    if (group)
    {
        delete state.lingering[state.place];
        add_log(state, "之前的敵人還在這裡.", "warn");
        start_combat(state, group.units, origin);
        return true;
    }
    return false;
}

// ---- Node verbs ----

export function travel(state, edge_id)
{
    const e = state.map.edges[edge_id];
    if (busy(state) || !e || e.blocked || e.from !== state.place || !edge_known(state, e))
    {
        return;
    }
    const cost = travel_cost(state, e);
    let safe = 1;
    for (let i = 0; i < cost.hours && !state.over; i++)
    {
        advance_hour(state);
        safe *= 1 - hour_risk(state, e.danger);
    }
    if (state.over)
    {
        return;
    }
    state.player.stamina = Math.max(0, state.player.stamina - cost.stamina);
    state.prev_place = state.place;
    state.place = e.to;
    add_log(state, `走了 ${cost.hours} hr, 抵達${label(state, e.to)}.`);
    if (!arrive(state, e.from) && state.rng.chance(1 - safe))
    {
        encounter(state, e.from);
    }
    check_goal(state);
}

// Steps hour by hour. Stops on an encounter, and otherwise when day and night flip;
// a goal (rest until morning or until rested) replaces the flip rule with its own check.
function step_hours(state, hours, per_hour, goal = null)
{
    const night_at_start = is_night(state.clock);
    let done = 0;
    let met = false;
    let flipped = false;
    let reached = false;
    while (done < hours && !state.over)
    {
        advance_hour(state);
        done++;
        met = per_hour();
        flipped = is_night(state.clock) !== night_at_start;
        reached = !!goal && goal.done();
        if (met || reached || (!goal && flipped))
        {
            break;
        }
    }
    return { done, met, flipped: !goal && flipped, reached: reached && goal.text };
}

function after_steps(state, verb, result)
{
    let text = `${verb}了 ${result.done} hr.`;
    if (result.met)
    {
        text += " 被打斷了.";
    }
    else if (result.reached)
    {
        text += ` ${result.reached}`;
    }
    else if (result.flipped)
    {
        text += is_night(state.clock) ? " 天黑了, 停下." : " 天亮了, 停下.";
    }
    add_log(state, text);
    if (result.met && !state.over)
    {
        encounter(state, state.prev_place);
    }
}

// until: null (rest `hours`), "morning" (until day starts) or "rested" (until stamina is full).
// Long rests still cap at REST_MAX_HOURS and are still interrupted by encounters.
export function rest(state, hours, until = null)
{
    if (busy(state))
    {
        return;
    }
    const p = state.player;
    const node_risk = node_danger(state.map.nodes[state.place]) * REST_DANGER_MULT * type_mods(state, state.place).rest_danger;
    const goals =
    {
        morning: { done: () => hour_of(state.clock) === DAY_START_HOUR, text: "天亮了." },
        rested: { done: () => p.stamina >= p.base.max_stamina, text: "精力恢復滿了." },
    };
    const goal = goals[until] ?? null;
    if (goal?.done())
    {
        return;
    }
    const result = step_hours(state, goal ? REST_MAX_HOURS : hours, () =>
    {
        p.stamina = Math.min(p.base.max_stamina, p.stamina + REST_STAMINA_PER_HOUR);
        p.parts.forEach((part) => regen_part(part, REGEN_PER_REST_HOUR));
        return state.rng.chance(hour_risk(state, node_risk));
    }, goal);
    after_steps(state, "休息", result);
}

// Light a torch from the bag without opening the gear screen.
export function light_torch(state)
{
    const index = state.bag.findIndex((name) => item_def(name).kind === "light");
    if (index >= 0)
    {
        use_item(state, index);
    }
}

export function search(state, hours)
{
    if (busy(state))
    {
        return;
    }
    const p = state.player;
    const node = state.map.nodes[state.place];
    const def = node.def;
    const result = step_hours(state, hours, () =>
    {
        const find_chance = (SEARCH_FIND_CHANCE + p.base.lucky * 0.01) * stamina_scale(p) * type_mods(state, state.place).find;
        p.stamina = Math.max(0, p.stamina - SEARCH_STAMINA_PER_HOUR);
        if (state.rng.chance(find_chance))
        {
            const name = state.rng.weighted(Object.entries(def.finds ?? {}));
            if (name)
            {
                const reason = item_def(name).kind === "coins" ? null : take_reason(state, name);
                if (reason)
                {
                    ground_at(state, state.place).push(name);
                    add_log(state, `找到${name}, 但${reason}, 留在地上.`, "warn");
                }
                else
                {
                    add_log(state, `找到${name}.`, "good");
                    take_item(state, name);
                }
            }
        }
        for (const e of state.map.edges)
        {
            const key = pair_key(e.from, e.to);
            if (e.shortcut && e.from === state.place && !edge_known(state, e) && state.rng.chance(SHORTCUT_FIND_CHANCE))
            {
                state.found_shortcuts.add(key);
                add_log(state, `發現一條通往${label(state, e.to)}的捷徑.`, "good");
            }
        }
        return state.rng.chance(hour_risk(state, node_danger(node)));
    });
    after_steps(state, "搜索", result);
}

// ---- After combat ----

function drop_loot(state, unit)
{
    const ground = ground_at(state, state.combat.place);
    const chance = LOOT_CHANCE + state.player.base.lucky * LUCK_LOOT + type_mods(state, state.combat.place).loot;
    for (const part of unit.parts)
    {
        // A broken outer part's loot is ruined; the core's loot comes with the kill.
        if (!part.core && is_broken(part))
        {
            if (part.loot.length)
            {
                add_log(state, `${unit.name} 的${part.name}已損毀, ${part.loot.join(", ")} 報廢.`, "warn");
            }
            continue;
        }
        for (const name of part.loot)
        {
            if (state.rng.chance(chance))
            {
                ground.push(name);
            }
        }
    }
}

export function finish_combat(state)
{
    const c = state.combat;
    if (!c?.result)
    {
        return;
    }
    c.enemies.filter((e) => e.down).forEach((e) => drop_loot(state, e));
    state.combat = null;
    if (c.result === "dead")
    {
        state.over = { win: false, text: "你倒下了. 這一局結束." };
        return;
    }
    if (c.result === "won")
    {
        add_log(state, "戰鬥結束. 戰利品留在地上.", "good");
        check_goal(state);
        return;
    }
    // Retreat: survivors stay at the place with their wounds; you fall back along a road.
    const left = c.enemies.filter((e) => !e.down && !e.fled);
    left.forEach((e) => { e.gauge = 0; e.guard_bonus = 0; });
    state.lingering[c.place] = { units: left, until: state.clock + LINGER_HOURS };
    const roads = exits(state).filter((e) => !e.blocked);
    const road = roads.find((e) => e.to === c.origin) ?? roads.sort((a, b) => a.dist - b.dist)[0];
    const cost = travel_cost(state, road);
    for (let i = 0; i < cost.hours && !state.over; i++)
    {
        advance_hour(state);
    }
    if (state.over)
    {
        return;
    }
    state.player.stamina = Math.max(0, state.player.stamina - cost.stamina);
    state.prev_place = state.place;
    state.place = road.to;
    add_log(state, `你逃回${label(state, road.to)} (${cost.hours} hr). 敵人留在${label(state, c.place)}.`, "warn");
    arrive(state, c.place);
    check_goal(state);
}
