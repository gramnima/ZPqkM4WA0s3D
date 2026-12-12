// Turn-based combat (draft §9): no range or position, every action targets unit -> part.
// CTB scheduling: each unit fills a gauge by its speed and acts at GAUGE_MAX, keeping the overflow.
// Combat takes 0 hr. Stamina is only spent by actions.

import
{
    GAUGE_MAX, BASE_HIT, HIT_PER_SPEED, LUCK_HIT, MIN_HIT, MAX_HIT, MIN_DAMAGE, DAMAGE_SPREAD,
    GUARD_FLAT, RETREAT_BASE, RETREAT_PER_EXTRA_ENEMY, LUCK_RETREAT, MOB_ACTION_STAMINA, MOB_FLEE_CHANCE,
    PLAYER_ACTIONS,
} from "./config.js";
import { is_broken, part_scale, damage_part, stamina_scale, eff_speed, move_part, core_down } from "./body.js";
import { clamp, pct, add_log, equip_attack, equip_defense } from "./util.js";

const RETREAT_WORDS = ["逃", "撤", "離"];
const GUARD_WORDS = ["格擋", "防衛", "閃避", "護住", "警戒", "持盾", "阻隔"];
const IDLE_WORDS = ["談判", "交易", "搬運", "採集", "展示", "呼援", "飛行", "攀附", "移動", "奔跑", "運送", "使用道具", "持工具"];

// world.json actions are names only; their effect is read from the name until mobs.behavior is rewritten.
function classify(action)
{
    if (IDLE_WORDS.some((w) => action.includes(w)))
    {
        return null;
    }
    if (RETREAT_WORDS.some((w) => action.includes(w)))
    {
        return "retreat";
    }
    if (GUARD_WORDS.some((w) => action.includes(w)))
    {
        return "guard";
    }
    return "attack";
}

export function active_enemies(state)
{
    return state.combat.enemies.filter((e) => !e.down && !e.fled);
}

function units(state)
{
    return [state.player, ...active_enemies(state)];
}

function next_actor(list)
{
    for (;;)
    {
        const ready = list.filter((u) => u.gauge >= GAUGE_MAX);
        if (ready.length)
        {
            // Tie-breaker: fuller gauge, then the player, then listing order.
            ready.sort((a, b) => b.gauge - a.gauge || (b.side === "player") - (a.side === "player"));
            ready[0].gauge -= GAUGE_MAX;
            return ready[0];
        }
        for (const u of list)
        {
            u.gauge += Math.max(0.5, eff_speed(u));
        }
    }
}

// The next n actors if nobody's speed changes.
export function preview_order(state, n)
{
    const clones = units(state).map((u) => ({ ...u, gauge: u.gauge, ref: u }));
    const order = [];
    for (let i = 0; i < n; i++)
    {
        order.push(next_actor(clones).ref);
    }
    return order;
}

export function start_combat(state, enemies, origin)
{
    state.player.gauge = 0;
    state.player.guard_bonus = 0;
    state.combat = { enemies, origin, place: state.place, result: null, turn_ready: false };
    const names = [...new Set(enemies.map((e) => e.name.replace(/ \d+$/, "")))].join(", ");
    add_log(state, `遭遇 ${names} (${enemies.length}).`, "warn");
    advance_to_player(state);
}

function check_end(state)
{
    const c = state.combat;
    if (core_down(state.player))
    {
        c.result = "dead";
    }
    else if (!active_enemies(state).length)
    {
        c.result = "won";
    }
    return c.result !== null;
}

function advance_to_player(state)
{
    const c = state.combat;
    c.turn_ready = false;
    while (!check_end(state))
    {
        const actor = next_actor(units(state));
        actor.guard_bonus = 0;
        if (actor.side === "player")
        {
            c.turn_ready = true;
            return;
        }
        mob_turn(state, actor);
    }
}

// Attack sent from a part, and defense of a part before guarding: shown on the gear screen too.
export function attack_value(unit, part, power)
{
    return (unit.base.attack + equip_attack(unit, part.id)) * power * part_scale(part) * stamina_scale(unit);
}

export function defense_value(unit, part)
{
    return (unit.base.defense + equip_defense(unit, part.id)) * stamina_scale(unit);
}

function resolve_attack(state, attacker, act_part, power, target, target_part, verb)
{
    const hit = clamp(
        BASE_HIT + (eff_speed(attacker) - eff_speed(target)) * HIT_PER_SPEED + (attacker.base.lucky - target.base.lucky) * LUCK_HIT,
        MIN_HIT, MAX_HIT);
    if (!state.rng.chance(hit))
    {
        add_log(state, `${attacker.name} ${verb} ${target.name} 的${target_part.name}, 落空.`);
        return;
    }
    const atk = attack_value(attacker, act_part, power);
    const def = defense_value(target, target_part) + target.guard_bonus;
    // atk^2 / (atk + def): defense softens hits but never zeroes them.
    const dmg = Math.max(MIN_DAMAGE, atk * atk / (atk + def)) * state.rng.range(1 - DAMAGE_SPREAD, 1 + DAMAGE_SPREAD);
    const before = target_part.d;
    const broke = damage_part(target_part, dmg / target_part.hp);
    const kind = target.side === "player" ? "hurt" : "";
    add_log(state, `${attacker.name} ${verb} ${target.name} 的${target_part.name}: ${pct(before)} -> ${pct(target_part.d)}.`, kind);
    if (!broke)
    {
        return;
    }
    if (target_part.core)
    {
        target.down = true;
        add_log(state, `${target.name} 的${target_part.name}損毀, 倒下了.`, "bad");
        return;
    }
    add_log(state, `${target.name} 的${target_part.name}損毀: 動作 ${target_part.actions.join(", ") || "無"} 失效.`, "bad");
    if (target.equip?.[target_part.id])
    {
        add_log(state, `${target.equip[target_part.id]} 失效.`, "bad");
    }
}

function try_retreat(unit, chance, state)
{
    if (state.rng.chance(chance))
    {
        return true;
    }
    add_log(state, `${unit.name} 想撤退, 失敗了.`);
    return false;
}

function mob_turn(state, mob)
{
    const options = [];
    for (const part of mob.parts)
    {
        if (is_broken(part))
        {
            continue;
        }
        for (const action of part.actions)
        {
            const kind = classify(action);
            if (kind)
            {
                options.push({ action, kind, part });
            }
        }
    }
    const hurt = mob.parts.some((p) => is_broken(p) || (p.core && p.d <= 0.7)) || mob.stamina <= 0;
    const wants_out = hurt || !mob.hostile;
    const retreat = options.find((o) => o.kind === "retreat");
    const attacks = options.filter((o) => o.kind === "attack");
    const guards = options.filter((o) => o.kind === "guard");
    mob.stamina = Math.max(0, mob.stamina - MOB_ACTION_STAMINA);

    const flee_roll = MOB_FLEE_CHANCE[mob.hostile ? "hostile" : "neutral"];
    if (retreat && (!attacks.length || (wants_out && state.rng.chance(flee_roll))))
    {
        const chance = clamp(RETREAT_BASE * (0.5 + 0.5 * part_scale(retreat.part)) * stamina_scale(mob), 0.05, 0.95);
        if (try_retreat(mob, chance, state))
        {
            mob.fled = true;
            add_log(state, `${mob.name} ${retreat.action}, 離開了戰鬥.`, "warn");
        }
        return;
    }
    if (guards.length && (!attacks.length || state.rng.chance(0.15)))
    {
        const g = state.rng.pick(guards);
        mob.guard_bonus = GUARD_FLAT * part_scale(g.part) * stamina_scale(mob);
        add_log(state, `${mob.name} ${g.action}.`);
        return;
    }
    if (!attacks.length)
    {
        add_log(state, `${mob.name} 無法行動.`);
        return;
    }
    const pick = state.rng.pick(attacks);
    const target_part = state.rng.weighted(state.player.parts.map((p) => [p, p.hit_weight]));
    resolve_attack(state, mob, pick.part, 1, state.player, target_part, pick.action);
}

export function player_action_part(state, action)
{
    return state.player.parts.find((p) => p.actions.includes(action)) ?? null;
}

export function retreat_chance(state)
{
    const p = state.player;
    const legs = move_part(p);
    const extra = Math.max(0, active_enemies(state).length - 1);
    return clamp(
        RETREAT_BASE * (0.5 + 0.5 * (legs ? part_scale(legs) : 1)) * stamina_scale(p) + p.base.lucky * LUCK_RETREAT - extra * RETREAT_PER_EXTRA_ENEMY,
        0.05, 0.95);
}

// action: a PLAYER_ACTIONS key. target_uid / part_id only for attacks.
export function player_action(state, action, target_uid, part_id)
{
    const c = state.combat;
    const p = state.player;
    const def = PLAYER_ACTIONS[action];
    const part = player_action_part(state, action);
    if (!c?.turn_ready || !def || !part || is_broken(part))
    {
        return;
    }
    if (def.kind === "attack")
    {
        const target = active_enemies(state).find((e) => e.uid === target_uid);
        const target_part = target?.parts.find((x) => x.id === part_id);
        if (!target_part)
        {
            return;
        }
        resolve_attack(state, p, part, def.power, target, target_part, action);
    }
    else if (def.kind === "guard")
    {
        p.guard_bonus = (GUARD_FLAT + equip_defense(p, part.id)) * part_scale(part) * stamina_scale(p);
        add_log(state, `你舉起手臂格擋 (+${p.guard_bonus.toFixed(1)} 防禦, 到你下次行動).`);
    }
    const escaped = def.kind === "retreat" && try_retreat(p, retreat_chance(state), state);
    p.stamina = Math.max(0, p.stamina - def.stamina);
    if (escaped)
    {
        c.result = "retreat";
        c.turn_ready = false;
        return;
    }
    advance_to_player(state);
}

// Using an item in combat takes the player's turn.
export function end_player_turn(state)
{
    if (state.combat?.turn_ready)
    {
        advance_to_player(state);
    }
}
