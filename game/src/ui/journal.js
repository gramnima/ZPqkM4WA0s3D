// Journal screen (E): looking back at what you know. For now: the full message log,
// grouped by day, filtered by kind or by text. Tasks, people, clues and factions will be more tabs here.

import { day_of } from "../game.js";
import { ui, esc, clock_text, button } from "./ctx.js";

const KIND_FILTERS =
[
    { id: "all", label: "全部", kinds: null },
    { id: "good", label: "收穫", kinds: ["good"] },
    { id: "warn", label: "警告", kinds: ["warn", "bad"] },
    { id: "hurt", label: "受傷", kinds: ["hurt"] },
];

let kind_filter = "all";
let text_filter = "";

export const handlers =
{
    journal_kind: (d) => { kind_filter = d.id; },
    journal_search: () =>
    {
        text_filter = document.getElementById("journal_text")?.value.trim() ?? "";
    },
    journal_clear: () => { text_filter = ""; },
};

export function render()
{
    const kinds = KIND_FILTERS.find((f) => f.id === kind_filter)?.kinds;
    const lines = ui.state.log.filter((l) => (!kinds || kinds.includes(l.kind)) && (!text_filter || l.text.includes(text_filter)));
    let body = "";
    let day = -1;
    for (const l of lines)
    {
        if (day_of(l.clock) !== day)
        {
            day = day_of(l.clock);
            body += `<h4>第 ${day + 1} 天</h4>`;
        }
        body += `<p class="${l.kind}"><b>${clock_text(l.clock)}</b> ${esc(l.text)}</p>`;
    }
    const tabs = KIND_FILTERS.map((f) => button("journal_kind", f.label, { id: f.id }, { cls: f.id === kind_filter ? "small on" : "small" })).join("");
    return `<div class="journal"><section class="panel">
        <h3>訊息紀錄 <small class="dim">${lines.length} / ${ui.state.log.length} 則</small></h3>
        <div class="choices journal-tools">${tabs}
            <input id="journal_text" type="search" placeholder="搜尋文字" value="${esc(text_filter)}">
            ${button("journal_search", "搜尋", {}, { cls: "small" })}
            ${text_filter ? button("journal_clear", "清除", {}, { cls: "small" }) : ""}
        </div>
        <div class="journal-lines scroll-end">${body || "<p class=\"dim\">沒有符合的訊息.</p>"}</div>
    </section></div>`;
}
