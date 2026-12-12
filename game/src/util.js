import { ITEMS, DEFAULT_ITEM, LOG_MAX } from "./config.js";
import { is_broken } from "./body.js";

export function clamp(v, lo, hi)
{
    return Math.min(hi, Math.max(lo, v));
}

export function pct(v)
{
    return `${Math.round(v * 100)}%`;
}

export function add_log(state, text, kind = "")
{
    state.log.push({ text, kind, clock: state.clock });
    if (state.log.length > LOG_MAX)
    {
        state.log.shift();
    }
}

export function item_def(name)
{
    return ITEMS[name] ?? DEFAULT_ITEM;
}

// Equipment works only while the part it is mounted on is not broken (draft §7).
function mounted(unit, part_id)
{
    const name = unit.equip?.[part_id];
    if (!name)
    {
        return null;
    }
    const part = unit.parts.find((p) => p.id === part_id);
    return part && !is_broken(part) ? item_def(name) : null;
}

export function equip_attack(unit, part_id)
{
    return mounted(unit, part_id)?.attack ?? 0;
}

export function equip_defense(unit, part_id)
{
    return mounted(unit, part_id)?.defense ?? 0;
}
