// Inspect card (shared): one card for places, enemies and items, opened from any screen.

import { item_def } from "../util.js";
import { ui, esc, expand_refs, button, item_text } from "./ctx.js";

export const handlers =
{
    inspect: (d, prev) =>
    {
        ui.popup = { kind: d.kind, id: d.id };
        ui.armed = prev;    // looking at something does not cancel a pending choice
    },
    popup_close: (d, prev) =>
    {
        ui.popup = null;
        ui.armed = prev;
    },
};

export function active()
{
    return !!ui.popup;
}

function card_body(kind, id)
{
    const state = ui.state;
    if (kind === "node")
    {
        const node = state.map.nodes[id];
        return `<h3>${esc(id)}</h3><p class="dim">${esc(expand_refs(node.description) || "沒有描述.")}</p>`;
    }
    if (kind === "enemy")
    {
        const unit = state.combat?.enemies.find((e) => String(e.uid) === String(id));
        return unit ? `<h3>${esc(unit.name)}</h3>` : "<p class=\"dim\">看不到了.</p>";
    }
    if (kind === "item")
    {
        return `<h3>${esc(id)}</h3><p class="dim">${item_text(item_def(id))}</p>`;
    }
    return "";
}

export function render()
{
    const { kind, id } = ui.popup;
    return `<div class="card">${card_body(kind, id)}<p>${button("popup_close", "關閉", {}, { cls: "small" })}</p></div>`;
}
