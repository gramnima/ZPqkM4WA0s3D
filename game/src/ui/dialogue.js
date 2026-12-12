// Dialogue screen (D): anything that stops you to ask a question. For now: the hunt prompt.

import { answer_pending } from "../game.js";
import { ui, esc, button } from "./ctx.js";

export const handlers =
{
    hunt: () => answer_pending(ui.state, true),
    avoid: () => answer_pending(ui.state, false),
};

export function active()
{
    return !!ui.state.pending;
}

export function render()
{
    const pending = ui.state.pending;
    return `<div class="dialogue">
        <p>你發現了${esc(pending.name)} (${pending.units.length}).</p>
        <div class="choices">${button("hunt", "狩獵", {}, { cls: "accent" })} ${button("avoid", "避開")}</div>
    </div>`;
}
