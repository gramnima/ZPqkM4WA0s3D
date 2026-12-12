// Shared UI state and HTML helpers. Screens read ui.state and return HTML strings;
// index.js re-renders everything after each click or key.

import { new_run, day_of, hour_of, busy, bag_weight, trade_open, sell_price } from "../game.js";
import { stage_of, is_broken } from "../body.js";
import { item_def, pct } from "../util.js";

export const STAGE_CLASS = { "完好": "s0", "輕傷": "s1", "重傷": "s2", "損毀": "s3" };

export const ui =
{
    world: null,
    state: null,
    armed: null,        // { kind: "attack", action } | { kind: "item", index } | { kind: "heal_service" }
    screen: "explore",  // explore | gear | journal | system
    popup: null,        // { kind, id } for the inspect card
};

export function random_seed()
{
    return Math.floor(Math.random() * 1e9);
}

export function start_run(seed)
{
    ui.state = new_run(ui.world, seed);
    ui.armed = null;
    ui.screen = "explore";
    ui.popup = null;
}

// Combat, a pending question or the end of the run hold the player in place.
export function locked()
{
    return busy(ui.state);
}

export function esc(text)
{
    return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
}

// world.json text refs: {{char:f}} {{mob:m5}} {{place:城市}}
export function expand_refs(text)
{
    return String(text ?? "").replace(/\{\{(\w+):([^}]+)\}\}/g, (_, type, id) =>
    {
        if (type === "char")
        {
            return ui.world.chars.find((c) => c.id === id)?.name ?? id;
        }
        if (type === "mob")
        {
            return ui.world.mobs.find((m) => m.id === id)?.name ?? id;
        }
        return id;
    });
}

export function clock_text(clock)
{
    return `D${day_of(clock) + 1} ${String(hour_of(clock)).padStart(2, "0")}:00`;
}

export function button(act, label, data = {}, opts = {})
{
    const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");
    const cls = opts.cls ? ` class="${opts.cls}"` : "";
    const title = opts.title ? ` title="${esc(opts.title)}"` : "";
    return `<button data-act="${act}"${attrs}${cls}${title}${opts.disabled ? " disabled" : ""}>${label}</button>`;
}

export function inspect_button(kind, id, label = "檢視")
{
    return button("inspect", label, { kind, id }, { cls: "small ghost" });
}

export function part_bar(d)
{
    const stage = stage_of(d);
    return `<div class="bar ${STAGE_CLASS[stage.name]}"><i style="width:${Math.round(d * 100)}%"></i></div>`;
}

export function meter(value, max, cls)
{
    return `<div class="bar ${cls}"><i style="width:${Math.round(100 * Math.max(0, value) / max)}%"></i></div>`;
}

export function item_text(def)
{
    const bits = [];
    if (def.stamina)
    {
        bits.push(`精力+${def.stamina}`);
    }
    if (def.kind === "heal")
    {
        bits.push(`段內+${pct(def.amount)}`);
    }
    if (def.kind === "repair")
    {
        bits.push(`跨段+${pct(def.amount)}`);
    }
    if (def.kind === "light")
    {
        bits.push(`${def.hours} hr`);
    }
    if (def.attack)
    {
        bits.push(`攻+${def.attack}`);
    }
    if (def.defense)
    {
        bits.push(`防+${def.defense}`);
    }
    bits.push(`${def.weight}kg`);
    return bits.join(" ");
}

export function picking_part()
{
    return ui.armed?.kind === "item" || ui.armed?.kind === "heal_service";
}

// Body parts with their equipment. While an item or service waits for a part, each part gets a pick button.
export function render_body()
{
    const state = ui.state;
    const p = state.player;
    const picking = picking_part();
    const parts = p.parts.map((part) =>
    {
        const stage = stage_of(part.d);
        const gear = p.equip[part.id];
        const pick = picking ? button("target_self", "選擇", { part: part.id }, { cls: "small accent" }) : "";
        const off = gear && !busy(state) ? button("unequip", "卸下", { slot: part.id }, { cls: "small" }) : "";
        return `<div class="part">
            <div class="row"><span>${esc(part.name)}${part.core ? " <em>核心</em>" : ""}</span><span>${pct(part.d)} ${stage.name}</span></div>
            ${part_bar(part.d)}
            <div class="row dim"><span>${esc(part.actions.join(", ") || "-")}</span><span>${gear ? `${esc(gear)}${is_broken(part) ? " (失效)" : ""} ${off}` : ""}</span></div>
            ${pick}
        </div>`;
    }).join("");
    const hint = picking ? `<p class="accent-text">選擇部位 ${button("cancel", "取消", {}, { cls: "small" })}</p>` : "";
    return `${hint}${parts}`;
}

export function render_bag(in_combat)
{
    const state = ui.state;
    const p = state.player;
    const head = `<p class="dim">${state.bag.length}/${p.base.bag_slots} 格 . 負重 ${bag_weight(state).toFixed(1)}/${p.base.max_weight}</p>`;
    if (!state.bag.length)
    {
        return `${head}<p class="dim">背包是空的.</p>`;
    }
    const trading = !in_combat && trade_open(state) && !busy(state);
    return `${head}<ul class="items">${state.bag.map((name, index) =>
    {
        const def = item_def(name);
        const usable = ["food", "heal", "repair", "light", "equip"].includes(def.kind);
        const use_label = def.kind === "equip" ? "裝備" : "使用";
        const can_use = usable && (!in_combat || state.combat.turn_ready) && !state.pending && !state.over;
        return `<li><span>${esc(name)} <small class="dim">${item_text(def)}</small></span><span>
            ${usable ? button("use", use_label, { index }, { cls: "small", disabled: !can_use }) : ""}
            ${in_combat ? "" : button("drop", "丟下", { index }, { cls: "small" })}
            ${trading ? button("sell", `賣 ${sell_price(state, name)}`, { index }, { cls: "small" }) : ""}
            ${inspect_button("item", name)}
        </span></li>`;
    }).join("")}</ul>`;
}
