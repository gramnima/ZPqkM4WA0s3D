// Gear screen (B): body and equipment, bag, and what is beside you (ground, shop).

import
{
    busy, trade_open, buy_price, heal_price, item_needs_part, use_item, unequip, buy, sell, buy_heal, pick_up, drop_item,
} from "../game.js";
import { item_def } from "../util.js";
import { ui, esc, button, item_text, inspect_button, render_body, render_bag } from "./ctx.js";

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
    pick: (d) => pick_up(ui.state, Number(d.index)),
    buy: (d) => buy(ui.state, d.name),
    unequip: (d) => unequip(ui.state, d.slot),
    heal_service: () => { ui.armed = { kind: "heal_service" }; },
    target_self: (d, prev) =>
    {
        if (prev?.kind === "item")
        {
            use_item(ui.state, prev.index, d.part);
        }
        else if (prev?.kind === "heal_service")
        {
            buy_heal(ui.state, d.part);
        }
    },
};

export function render()
{
    return `<div class="gear">
        <section class="panel"><h3>身體與裝備</h3>${render_body()}</section>
        <section class="panel"><h3>背包</h3>${render_bag(false)}</section>
        <section class="panel">${render_side()}</section>
    </div>`;
}

function render_side()
{
    const state = ui.state;
    const locked = busy(state);
    const ground = state.ground[state.place] ?? [];
    let html = `<h3>地上</h3>`;
    html += ground.length
        ? `<ul class="items">${ground.map((name, index) =>
            `<li><span>${esc(name)} <small class="dim">${item_text(item_def(name))}</small></span><span>${button("pick", "拿取", { index }, { cls: "small", disabled: locked })} ${inspect_button("item", name)}</span></li>`).join("")}</ul>`
        : `<p class="dim">地上沒有東西.</p>`;

    const def = state.map.nodes[state.place].def;
    if (def.shop)
    {
        if (trade_open(state))
        {
            html += `<h3>商店 <small class="dim">0 hr</small></h3><ul class="items">${def.shop.map((name) =>
                `<li><span>${esc(name)} <small class="dim">${item_text(item_def(name))}</small></span><span>${button("buy", `買 ${buy_price(state, name)}`, { name }, { cls: "small", disabled: locked })} ${inspect_button("item", name)}</span></li>`).join("")}</ul>`;
            if (def.services?.includes("heal"))
            {
                html += `<p>${button("heal_service", `治療一個部位到 100% (${heal_price(state)} 銅幣)`, {}, { disabled: locked })}</p>`;
            }
        }
        else
        {
            html += `<p class="dim">商人只在白晝營業.</p>`;
        }
    }
    return html;
}
