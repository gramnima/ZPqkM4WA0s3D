// Body parts: continuous durability 0.0 ~ 1.0 with a four-stage ratchet (draft §6).
// Performance scales linearly with durability; natural regen never crosses a stage cap;
// a part at or below BROKEN_AT is broken (actions, equipment and loot lost; core = down).

import { BROKEN_AT, STAGES, STAMINA_FLOOR, MOVE_PART_IDS } from "./config.js";

export function stage_of(d)
{
    return STAGES.find((s) => d > s.above);
}

export function is_broken(part)
{
    return part.d <= BROKEN_AT;
}

export function part_scale(part)
{
    return is_broken(part) ? 0 : part.d;
}

// Returns true when this hit broke the part.
export function damage_part(part, loss)
{
    const was_broken = is_broken(part);
    part.d = Math.max(0, part.d - loss);
    return !was_broken && is_broken(part);
}

// Natural recovery: capped by the current stage, so it never crosses into a better stage.
export function regen_part(part, amount)
{
    const cap = stage_of(part.d).cap;
    part.d = Math.max(part.d, Math.min(cap, part.d + amount));
}

// Special recovery (rare item or paid service): crosses stages.
export function repair_part(part, amount)
{
    part.d = Math.min(1, part.d + amount);
}

export function stamina_scale(unit)
{
    const ratio = Math.max(0, unit.stamina) / unit.base.max_stamina;
    return STAMINA_FLOOR + (1 - STAMINA_FLOOR) * ratio;
}

export function move_part(unit)
{
    return unit.parts.find((p) => MOVE_PART_IDS.includes(p.id)) ?? null;
}

// Speed is halved at most by a ruined moving part, then scaled by stamina.
export function eff_speed(unit)
{
    const legs = move_part(unit);
    const legs_scale = legs ? 0.5 + 0.5 * part_scale(legs) : 1;
    return unit.base.speed * legs_scale * stamina_scale(unit);
}

export function core_down(unit)
{
    return unit.parts.some((p) => p.core && is_broken(p));
}
