// UI entry: the screen bar, screen switching, the modal layer and input dispatch.
// Every click (data-act) or key runs one handler, then the whole UI re-renders.

import { RUN_LENGTH_HOURS } from "../config.js";
import { is_night, night_hours, answer_pending } from "../game.js";
import { stage_of, stamina_scale } from "../body.js";
import { pct } from "../util.js";
import { ui, STAGE_CLASS, esc, clock_text, button, meter, locked, random_seed, start_run } from "./ctx.js";
import { add_commands, handle_key, label_of } from "./keys.js";
import * as explore from "./explore.js";
import * as gear from "./gear.js";
import * as combat_view from "./combat_view.js";
import * as dialogue from "./dialogue.js";
import * as journal from "./journal.js";
import * as system from "./system.js";
import * as inspect from "./inspect.js";

const SCREENS =
[
    { id: "explore", label: "探索", module: explore, key: "m" },
    { id: "gear", label: "整備", module: gear, key: "i" },
    { id: "journal", label: "日誌", module: journal, key: "j" },
    { id: "system", label: "系統", module: system, key: "o" },
];

// Shown over the screen, highest first. Only the first active one renders.
const MODALS =
[
    { active: system.over_active, render: system.render_over, cls: "over-layer" },
    { active: combat_view.active, render: combat_view.render, cls: "combat-layer" },
    { active: dialogue.active, render: dialogue.render, cls: "dialogue-layer" },
];

function go(screen)
{
    if (!locked())
    {
        if (ui.screen === "gear" && screen !== "gear")
        {
            gear.on_leave();
        }
        ui.screen = screen;
        ui.armed = null;
    }
}

function ground_count()
{
    return ui.state.ground[ui.state.place]?.length ?? 0;
}

// Run one handler; a fight or search that leaves new items here opens the loot view.
function run(act, data, prev)
{
    const place = ui.state.place;
    const before = ground_count();
    HANDLERS[act](data, prev);
    if (gear.LOOT_ACTS.includes(act) && ui.state.place === place && ground_count() > before && !locked())
    {
        gear.open_loot(before);
    }
}

// Esc unwinds one step: close the card, drop an armed selection, avoid a pending encounter,
// return to the map, then open the menu.
function back()
{
    if (system.close_help())
    {
        return;
    }
    if (ui.popup)
    {
        ui.popup = null;
    }
    else if (ui.armed)
    {
        ui.armed = null;
    }
    else if (ui.state.pending)
    {
        answer_pending(ui.state, false);
    }
    else if (!locked())
    {
        ui.screen = ui.screen === "explore" ? "system" : "explore";
    }
}

const HANDLERS =
{
    ...explore.handlers,
    ...gear.handlers,
    ...combat_view.handlers,
    ...dialogue.handlers,
    ...journal.handlers,
    ...system.handlers,
    ...inspect.handlers,
    screen: (d) => go(d.id),
    cancel: () => {},
};

add_commands([
    ...SCREENS.map((s) => ({ id: `screen_${s.id}`, label: `開啟${s.label}`, group: "畫面", key: s.key, run: () => go(s.id) })),
    { id: "toggle_map_gear", label: "地圖與整備互換", group: "畫面", key: "Tab", run: () => go(ui.screen === "gear" ? "explore" : "gear") },
    { id: "back", label: "返回 / 選單", group: "畫面", key: "Escape", run: back },
]);

export function mount(world)
{
    ui.world = world;
    start_run(random_seed());
    document.addEventListener("click", on_click);
    document.addEventListener("keydown", on_key);
    document.addEventListener("dragstart", on_drag_start);
    document.addEventListener("dragover", on_drag_over);
    document.addEventListener("drop", on_drop);
    explore.mount_events();
    render();
}

function on_click(ev)
{
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled)
    {
        return;
    }
    const handler = HANDLERS[el.dataset.act];
    if (!handler)
    {
        return;
    }
    const prev = ui.armed;
    ui.armed = null;
    run(el.dataset.act, el.dataset, prev);
    render();
}

// Drag a bag row ([data-drag] = bag index) onto a [data-drop] target: runs the "drop_<kind>" handler.
function on_drag_start(ev)
{
    const row = ev.target.closest?.("[data-drag]");
    if (row)
    {
        ev.dataTransfer.setData("text/plain", row.dataset.drag);
    }
}

function on_drag_over(ev)
{
    if (ev.target.closest?.("[data-drop]"))
    {
        ev.preventDefault();
    }
}

function on_drop(ev)
{
    const target = ev.target.closest?.("[data-drop]");
    const handler = target && HANDLERS[`drop_${target.dataset.drop}`];
    if (!handler)
    {
        return;
    }
    ev.preventDefault();
    ui.armed = null;
    run(`drop_${target.dataset.drop}`, { ...target.dataset, index: ev.dataTransfer.getData("text/plain") }, null);
    render();
}

function on_key(ev)
{
    if (ev.target.closest?.("input, textarea, select"))
    {
        return;
    }
    if (handle_key(ev))
    {
        ev.preventDefault();
        render();
    }
}

function render_top()
{
    const state = ui.state;
    const p = state.player;
    const night = is_night(state.clock);
    const tabs = SCREENS.map((s) =>
        button("screen", `${s.label} <small>${label_of(`screen_${s.id}`)}</small>`, { id: s.id }, { cls: s.id === ui.screen ? "tab on" : "tab", disabled: locked() })).join("");
    const parts = p.parts.map((part) =>
        `<span class="chip ${STAGE_CLASS[stage_of(part.d).name]}" title="${esc(part.name)} ${pct(part.d)}">${esc(part.name)}</span>`).join("");
    const help = button("help", `說明 <small>${label_of("help")}</small>`, {}, { cls: "tab" });
    return `<nav class="tabs">${tabs}${help}</nav>
        <div class="strip">
            <span><b>${clock_text(state.clock)}</b> <span class="${night ? "night" : "day"}">${night ? "黑夜" : "白晝"}</span>
                <small class="dim">夜長 ${night_hours(state.clock)} hr . 封路倒數 ${RUN_LENGTH_HOURS - state.clock} hr</small></span>
            ${state.torch_hours ? `<span class="accent-text">火把 ${state.torch_hours} hr</span>` : ""}
            <span class="stamina-box">精力 ${Math.round(p.stamina)}/${p.base.max_stamina} <small class="dim">x${stamina_scale(p).toFixed(2)}</small>${meter(p.stamina, p.base.max_stamina, "stamina")}</span>
            <span>銅幣 ${state.coins}</span>
            <span>背包 ${state.bag.length}/${p.base.bag_slots}</span>
            <span class="chips">${parts}</span>
        </div>`;
}

function render()
{
    document.getElementById("top").innerHTML = render_top();
    const screen = SCREENS.find((s) => s.id === ui.screen) ?? SCREENS[0];
    document.getElementById("screen").innerHTML = screen.module.render();
    const modal = MODALS.find((m) => m.active());
    const layer = document.getElementById("modal");
    layer.hidden = !modal;
    layer.className = modal?.cls ?? "";
    layer.innerHTML = modal ? modal.render() : "";
    // The inspect card floats above everything, combat included.
    const card = document.getElementById("card");
    card.hidden = !inspect.active();
    card.innerHTML = inspect.active() ? inspect.render() : "";
    const help = document.getElementById("help");
    help.hidden = !system.help_active();
    help.innerHTML = system.help_active() ? system.render_help() : "";
    document.querySelectorAll(".scroll-end").forEach((el) => { el.scrollTop = el.scrollHeight; });
}
