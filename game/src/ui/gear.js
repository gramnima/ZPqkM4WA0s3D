// Gear screen (B), three columns:
//   left   body with gear mounted on each part, and the five stats;
//   middle the bag, always;
//   right  whatever is beside you: the ground (fresh loot on top after a fight or search) or the shop.
// Picking up, taking loot, buying and selling are the same move: between the bag and the right column.

import
{
    busy, trade_open, buy_price, heal_price, item_needs_part, use_item, unequip, buy, sell, buy_heal,
    pick_up, drop_item, swap_with_ground,
} from "../game.js";
import { item_def } from "../util.js";
import { ui, esc, button, item_text, inspect_button, render_body, render_bag, BAG_FILTERS } from "./ctx.js";

// Handlers after which new items on the ground open the loot view.
export const LOOT_ACTS = ["finish", "search"];

function ground()
{
    return ui.state.ground[ui.state.place] ?? [];
}

// Keep the loot marker on the same items when something before it leaves the ground.
function took_from_ground(index)
{
    if (ui.loot_start !== null && index < ui.loot_start)
    {
        ui.loot_start--;
    }
}

function pick(index)
{
    const before = ground().length;
    pick_up(ui.state, index);
    if (ground().length < before)
    {
        took_from_ground(index);
    }
}

// Use an item on a part: heal and repair need one; gear only fits its own slot.
function use_on(index, part_id)
{
    const def = item_def(ui.state.bag[index]);
    if (def.kind === "equip" && def.slot !== part_id)
    {
        return;
    }
    use_item(ui.state, index, part_id);
}

export const handlers =
{
    use: (d) =>
    {
        const index = Number(d.index);
        if (item_needs_part(ui.state.bag[index]))
        {
            ui.armed = { kind: "item", index };
        }
        else
        {
            use_item(ui.state, index);
        }
    },
    drop: (d) => drop_item(ui.state, Number(d.index)),
    sell: (d) => sell(ui.state, Number(d.index)),
    pick: (d) => pick(Number(d.index)),
    pick_all: () =>
    {
        // Take fresh loot in order; what does not fit stays and keeps its place.
        let i = ui.loot_start ?? 0;
        while (i < ground().length)
        {
            const before = ground().length;
            pick_up(ui.state, i);
            if (ground().length === before)
            {
                i++;
            }
        }
    },
    swap_start: (d) => { ui.armed = { kind: "swap", ground_index: Number(d.index) }; },
    swap_pick: (d, prev) =>
    {
        // The item left behind is put in front of the ground list, before any fresh loot.
        if (prev?.kind === "swap" && swap_with_ground(ui.state, Number(d.index), prev.ground_index) && ui.loot_start !== null)
        {
            took_from_ground(prev.ground_index);
            ui.loot_start++;
        }
    },
    buy: (d) => buy(ui.state, d.name),
    unequip: (d) => unequip(ui.state, d.slot),
    heal_service: () => { ui.armed = { kind: "heal_service" }; },
    target_self: (d, prev) =>
    {
        if (prev?.kind === "item")
        {
            use_on(prev.index, d.part);
        }
        else if (prev?.kind === "heal_service")
        {
            buy_heal(ui.state, d.part);
        }
    },
    // Dragging a bag row onto a body part.
    drop_part: (d) => use_on(Number(d.index), d.part),
    bag_filter: (d) => { ui.bag_filter = d.id; },
    side: (d) => { ui.side = d.id; },
};

// Called by index.js when a loot act left new items on the ground.
export function open_loot(start)
{
    ui.screen = "gear";
    ui.side = "ground";
    ui.loot_start = start;
}

export function on_leave()
{
    ui.loot_start = null;
}

export function render()
{
    const filters = BAG_FILTERS.map((f) => button("bag_filter", f.label, { id: f.id }, { cls: f.id === ui.bag_filter ? "small on" : "small" })).join("");
    return `<div class="gear">
        <section class="panel"><h3>身體與裝備 <small class="dim">把物品拖到部位上使用</small></h3>${render_body({ stats: true })}</section>
        <section class="panel"><h3>背包</h3><div class="choices filters">${filters}</div>${render_bag(false, { filter: ui.bag_filter })}</section>
        <section class="panel">${render_side()}</section>
    </div>`;
}

function render_side()
{
    const state = ui.state;
    const def = state.map.nodes[state.place].def;
    const shop = !!def.shop;
    const side = shop ? ui.side : "ground";
    const tabs = shop
        ? `<div class="choices side-tabs">${button("side", "地上", { id: "ground" }, { cls: side === "ground" ? "tab on" : "tab" })}${button("side", trade_open(state) ? "商店" : "商店 (打烊)", { id: "shop" }, { cls: side === "shop" ? "tab on" : "tab" })}</div>`
        : "";
    return tabs + (side === "shop" ? render_shop() : render_ground());
}

function item_row(name, actions)
{
    return `<li><span>${esc(name)} <small class="dim">${item_text(item_def(name))}</small></span><span>${actions} ${inspect_button("item", name)}</span></li>`;
}

function render_ground()
{
    const state = ui.state;
    const locked = busy(state);
    const items = ground();
    const full = state.bag.length >= state.player.base.bag_slots;
    const start = ui.loot_start ?? items.length;
    const row = (name, index) =>
    {
        const coins = item_def(name).kind === "coins";
        const swap = full && !coins && !locked ? button("swap_start", "換", { index }, { cls: "small", title: "選一件背包物品留在地上" }) : "";
        return item_row(name, `${button("pick", "拿取", { index }, { cls: "small", disabled: locked || (full && !coins) })} ${swap}`);
    };
    const loot = items.slice(start).map((name, i) => row(name, start + i)).join("");
    const rest = items.slice(0, start).map((name, i) => row(name, i)).join("");
    let html = "";
    if (loot)
    {
        html += `<h3>戰利品 ${button("pick_all", "全部拿取", {}, { cls: "small accent", disabled: locked })}</h3><ul class="items loot">${loot}</ul>`;
    }
    if (ui.armed?.kind === "swap")
    {
        html += `<p class="accent-text">在背包選一件換掉 ${button("cancel", "取消", {}, { cls: "small" })}</p>`;
    }
    html += `<h3>地上</h3>${rest ? `<ul class="items">${rest}</ul>` : `<p class="dim">${loot ? "沒有其他東西." : "地上沒有東西."}</p>`}`;
    if (full && items.length)
    {
        html += `<p class="dim">背包滿了: 用"換"把背包裡的一件留在這裡.</p>`;
    }
    return html;
}

function render_shop()
{
    const state = ui.state;
    const def = state.map.nodes[state.place].def;
    if (!trade_open(state))
    {
        return `<p class="dim">商人只在白晝營業.</p>`;
    }
    const locked = busy(state);
    let html = `<h3>商店 <small class="dim">0 hr . 賣東西用背包的"賣"</small></h3><ul class="items">${def.shop.map((name) =>
        item_row(name, button("buy", `買 ${buy_price(state, name)}`, { name }, { cls: "small", disabled: locked }))).join("")}</ul>`;
    if (def.services?.includes("heal"))
    {
        html += `<h3>服務</h3><p>${button("heal_service", `治療一個部位到 100% (${heal_price(state)} 銅幣)`, {}, { disabled: locked })}</p>`;
    }
    return html;
}
