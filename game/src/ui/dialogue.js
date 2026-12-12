// Dialogue screen (D): one box for anything that stops you to say something or ask.
// A script is lines shown one at a time, then choices. Lines you have read before
// (remembered across runs) can be fast-forwarded; fast-forward stops at unread lines and at choices.
// For now the only source is the encounter question; VN scenes will feed the same box.

import { answer_pending } from "../game.js";
import { ui, esc, expand_refs, button } from "./ctx.js";
import { add_commands, label_of } from "./keys.js";

const READ_KEY = "sunset_read_lines";

let read = load_read();
let current = null;     // { source, lines: [{ speaker, text }], at, choices: [{ label, act }] }
let skipping = false;

function load_read()
{
    try
    {
        return new Set(JSON.parse(localStorage.getItem(READ_KEY)) ?? []);
    }
    catch
    {
        return new Set();
    }
}

function line_key(line)
{
    return `${line.speaker ?? ""}|${line.text}`;
}

function mark_read(line)
{
    if (!read.has(line_key(line)))
    {
        read.add(line_key(line));
        localStorage.setItem(READ_KEY, JSON.stringify([...read]));
    }
}

// Build the script for whatever is waiting on the player.
function script_for(pending)
{
    const mob = ui.world.mobs.find((m) => m.id === pending.units[0]?.mob_id);
    const lines = [{ speaker: null, text: `你發現了${pending.name} (${pending.units.length}).` }];
    if (mob?.summary)
    {
        lines.push({ speaker: null, text: expand_refs(mob.summary) });
    }
    return {
        source: pending,
        lines,
        at: 0,
        choices: [{ label: "狩獵", act: "hunt" }, { label: "避開", act: "avoid" }],
    };
}

function sync()
{
    const pending = ui.state.pending;
    if (!pending)
    {
        current = null;
        return null;
    }
    if (current?.source !== pending)
    {
        current = script_for(pending);
        if (skipping)
        {
            skip_read();
        }
    }
    return current;
}

function at_end()
{
    return current.at >= current.lines.length - 1;
}

function next_line()
{
    if (!sync() || at_end())
    {
        return;
    }
    mark_read(current.lines[current.at]);
    current.at++;
}

function skip_read()
{
    while (!at_end() && read.has(line_key(current.lines[current.at])))
    {
        current.at++;
    }
}

function toggle_skip()
{
    skipping = !skipping;
    if (skipping && sync())
    {
        skip_read();
    }
}

function choose(index)
{
    if (!sync() || !at_end())
    {
        return;
    }
    const choice = current.choices[index];
    if (choice)
    {
        mark_read(current.lines[current.at]);
        handlers[choice.act]();
    }
}

export const handlers =
{
    hunt: () => answer_pending(ui.state, true),
    avoid: () => answer_pending(ui.state, false),
    dialogue_next: () => next_line(),
    dialogue_skip: () => toggle_skip(),
    dialogue_choose: (d) => choose(Number(d.index)),
};

function in_dialogue()
{
    return !!ui.state.pending && !ui.popup;
}

function has_more()
{
    return in_dialogue() && !!sync() && !at_end();
}

add_commands([
    { id: "dialogue_next", label: "對話: 下一句", group: "對話", key: "Enter", when: has_more, run: next_line },
    { id: "dialogue_next_alt", label: "對話: 下一句 (第二鍵)", group: "對話", key: " ", when: has_more, run: next_line },
    { id: "dialogue_skip", label: "對話: 已讀快轉 開 / 關", group: "對話", key: "s", when: in_dialogue, run: toggle_skip },
    { id: "dialogue_choice_1", label: "對話: 選項 1", group: "對話", key: "1", when: in_dialogue, run: () => choose(0) },
    { id: "dialogue_choice_2", label: "對話: 選項 2", group: "對話", key: "2", when: in_dialogue, run: () => choose(1) },
    { id: "dialogue_choice_3", label: "對話: 選項 3", group: "對話", key: "3", when: in_dialogue, run: () => choose(2) },
]);

export function active()
{
    return !!ui.state.pending;
}

export function render()
{
    const script = sync();
    const shown = script.lines.slice(0, script.at + 1).map((line, i) =>
    {
        const old = i < script.at ? " past" : "";
        const who = line.speaker ? `<b>${esc(line.speaker)}</b> ` : "";
        return `<p class="line${old}">${who}${esc(line.text)}</p>`;
    }).join("");
    const unread = !read.has(line_key(script.lines[script.at]));
    const controls = at_end()
        ? `<div class="choices">${script.choices.map((c, i) =>
            button("dialogue_choose", `<kbd>${label_of(`dialogue_choice_${i + 1}`)}</kbd> ${esc(c.label)}`, { index: i }, { cls: i === 0 ? "accent" : "" })).join("")}</div>`
        : `<div class="choices">${button("dialogue_next", `下一句 <kbd>${label_of("dialogue_next")}</kbd>`, {}, { cls: "accent" })}</div>`;
    const skip = button("dialogue_skip", `已讀快轉: ${skipping ? "開" : "關"} <kbd>${label_of("dialogue_skip")}</kbd>`, {}, { cls: skipping ? "small on" : "small" });
    return `<div class="dialogue">
        ${shown}
        ${controls}
        <div class="row dim small-text"><span>${unread ? "未讀" : "已讀"}</span>${skip}</div>
    </div>`;
}
