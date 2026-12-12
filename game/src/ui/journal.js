// Journal screen (E): looking back at what you know. For now: the full message log.

import { ui, esc, clock_text } from "./ctx.js";

export const handlers = {};

export function render()
{
    const lines = ui.state.log.map((l) => `<p class="${l.kind}"><b>${clock_text(l.clock)}</b> ${esc(l.text)}</p>`).join("");
    return `<div class="journal"><section class="panel scroll-end"><h3>訊息紀錄</h3>${lines}</section></div>`;
}
