// System menu (F) and the end-of-run card: things that do not touch the run itself.

import { ui, esc, button, clock_text, random_seed, start_run } from "./ctx.js";

export const handlers =
{
    restart_new: () => start_run(random_seed()),
    restart_same: () => start_run(ui.state.seed),
};

export function render()
{
    return `<div class="system"><section class="panel">
        <h3>這一局</h3>
        <p>種子 ${ui.state.seed}</p>
        <div class="choices">${button("restart_same", "同圖重開")} ${button("restart_new", "新局")}</div>
    </section></div>`;
}

export function over_active()
{
    return !!ui.state.over;
}

export function render_over()
{
    const state = ui.state;
    const o = state.over;
    return `<div class="over ${o.win ? "win" : "lose"}"><h2>${o.win ? "抵達" : "結束"}</h2><p>${esc(o.text)}</p>
        <p class="dim">${clock_text(state.clock)} . 種子 ${state.seed}</p>
        ${button("restart_same", "同圖重開")} ${button("restart_new", "新局", {}, { cls: "accent" })}</div>`;
}
