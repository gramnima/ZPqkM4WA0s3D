// Combat screen (C): a modal over everything while a fight runs.
// Mouse: pick an action, then a target part. Keys: number picks an action, arrows move the target
// cursor (left/right between enemies, up/down between parts), Enter confirms or continues.

import { PLAYER_ACTIONS, KNOWLEDGE_SEE_CORE, KNOWLEDGE_SEE_LOOT } from "../config.js";
import { finish_combat, use_item } from "../game.js";
import { is_broken } from "../body.js";
import { active_enemies, preview_order, player_action, player_action_part, retreat_chance } from "../combat.js";
import { item_def, pct } from "../util.js";
import { ui, esc, button, part_bar, meter, inspect_button, render_body, render_bag } from "./ctx.js";
import { add_commands, label_of } from "./keys.js";

const ACTION_NAMES = Object.keys(PLAYER_ACTIONS);

function can_act()
{
    const c = ui.state.combat;
    return !!c && c.turn_ready && !c.result && !ui.popup;
}

function action_usable(name)
{
    const part = player_action_part(ui.state, name);
    return !!part && !is_broken(part);
}

// Attacks arm a target cursor on the first enemy's first part; other actions run at once.
function choose_action(name)
{
    if (!can_act() || !action_usable(name))
    {
        return;
    }
    if (PLAYER_ACTIONS[name].kind === "attack")
    {
        const first = active_enemies(ui.state)[0];
        ui.armed = { kind: "attack", action: name, uid: first?.uid, part: first?.parts[0].id };
    }
    else
    {
        player_action(ui.state, name);
    }
}

function move_cursor(d_unit, d_part)
{
    const a = ui.armed;
    if (a?.kind !== "attack")
    {
        return;
    }
    const enemies = active_enemies(ui.state);
    let unit_index = Math.max(0, enemies.findIndex((e) => e.uid === a.uid));
    unit_index = (unit_index + d_unit + enemies.length) % enemies.length;
    const unit = enemies[unit_index];
    const old_part = unit.uid === a.uid ? unit.parts.findIndex((p) => p.id === a.part) : 0;
    const part_index = (Math.max(0, old_part) + d_part + unit.parts.length) % unit.parts.length;
    ui.armed = { ...a, uid: unit.uid, part: unit.parts[part_index].id };
}

function confirm()
{
    const c = ui.state.combat;
    if (c?.result)
    {
        finish_combat(ui.state);
        return;
    }
    const a = ui.armed;
    if (a?.kind === "attack" && can_act())
    {
        ui.armed = null;
        player_action(ui.state, a.action, a.uid, a.part);
    }
}

function torch_index()
{
    return ui.state.bag.findIndex((name) => item_def(name).kind === "light");
}

export const handlers =
{
    combat_action: (d) => choose_action(d.action),
    target_enemy: (d, prev) =>
    {
        if (prev?.kind === "attack")
        {
            player_action(ui.state, prev.action, Number(d.uid), d.part);
        }
    },
    combat_torch: () => use_item(ui.state, torch_index()),
    finish: () => finish_combat(ui.state),
};

add_commands([
    ...ACTION_NAMES.map((name, i) => ({ id: `combat_action_${i + 1}`, label: `戰鬥: ${name}`, group: "戰鬥", key: String(i + 1), when: can_act, run: () => choose_action(name) })),
    { id: "combat_target_left", label: "戰鬥: 上一個敵人", group: "戰鬥", key: "ArrowLeft", when: can_act, run: () => move_cursor(-1, 0) },
    { id: "combat_target_right", label: "戰鬥: 下一個敵人", group: "戰鬥", key: "ArrowRight", when: can_act, run: () => move_cursor(1, 0) },
    { id: "combat_part_up", label: "戰鬥: 上一個部位", group: "戰鬥", key: "ArrowUp", when: can_act, run: () => move_cursor(0, -1) },
    { id: "combat_part_down", label: "戰鬥: 下一個部位", group: "戰鬥", key: "ArrowDown", when: can_act, run: () => move_cursor(0, 1) },
    { id: "combat_confirm", label: "戰鬥: 確定 / 繼續", group: "戰鬥", key: "Enter", when: () => !!ui.state.combat && !ui.popup, run: confirm },
    { id: "combat_torch", label: "戰鬥: 點火把", group: "戰鬥", key: "t", when: () => can_act() && torch_index() >= 0, run: () => use_item(ui.state, torch_index()) },
]);

export function active()
{
    return !!ui.state.combat;
}

function render_enemy(e)
{
    const state = ui.state;
    const k = state.player.base.knowledge;
    const a = ui.armed;
    const can_target = a?.kind === "attack" && state.combat.turn_ready;
    const parts = e.parts.map((part) =>
    {
        const core = k >= KNOWLEDGE_SEE_CORE && part.core ? " <em>核心</em>" : "";
        const loot = k >= KNOWLEDGE_SEE_LOOT && part.loot.length ? `<small class="dim"> 掉落: ${esc(part.loot.join(", "))}</small>` : "";
        const body = `<div class="row"><span>${esc(part.name)}${core}</span><span>${pct(part.d)}</span></div>
            ${part_bar(part.d)}<div class="dim small-text">${esc(part.actions.join(", "))}${loot}</div>`;
        const cursor = can_target && a.uid === e.uid && a.part === part.id ? " cursor" : "";
        return can_target
            ? `<button class="part target${cursor}" data-act="target_enemy" data-uid="${e.uid}" data-part="${esc(part.id)}">${body}</button>`
            : `<div class="part">${body}</div>`;
    }).join("");
    return `<div class="enemy"><h4>${esc(e.name)} ${inspect_button("enemy", e.uid)}</h4>${meter(e.stamina, e.base.max_stamina, "stamina")}${parts}</div>`;
}

export function render()
{
    const state = ui.state;
    const c = state.combat;
    const p = state.player;
    const enemies = c.result ? c.enemies : active_enemies(state);
    let html = `<div class="enemies">${enemies.map(render_enemy).join("")}</div>`;
    if (c.result)
    {
        const any_down = c.enemies.some((e) => e.down);
        const text = { won: any_down ? "戰鬥勝利." : "對手都逃走了.", retreat: "你撤退了.", dead: "你倒下了." }[c.result];
        html += `<div class="result"><h3>${text}</h3>${button("finish", `繼續 <small>${label_of("combat_confirm")}</small>`, {}, { cls: "accent" })}</div>`;
    }
    else
    {
        const order = preview_order(state, 6).map((u) => u.side === "player" ? "<b>你</b>" : esc(u.name)).join(" → ");
        const actions = ACTION_NAMES.map((name, i) =>
        {
            const def = PLAYER_ACTIONS[name];
            const part = player_action_part(state, name);
            const extra = def.kind === "retreat" ? ` ${pct(retreat_chance(state))}` : "";
            const cls = ui.armed?.action === name ? "accent" : "";
            const key = `<kbd>${label_of(`combat_action_${i + 1}`)}</kbd>`;
            return button("combat_action", `${key} ${name}${extra} <small>精力 ${def.stamina}</small>`, { action: name }, { cls, disabled: !action_usable(name), title: part ? part.name : "" });
        }).join("");
        const torch = torch_index() >= 0
            ? button("combat_torch", `<kbd>${label_of("combat_torch")}</kbd> 點火把 <small>用掉這次行動</small>`, {}, { disabled: !c.turn_ready })
            : "";
        const hint = ui.armed?.kind === "attack"
            ? `<p class="accent-text">選擇目標部位: 點選, 或用方向鍵移動再按 ${label_of("combat_confirm")}. ${button("cancel", "取消", {}, { cls: "small" })}</p>`
            : "<p class=\"dim\">輪到你行動.</p>";
        html += `<div class="player-actions"><p class="dim">之後順序: ${order}</p>${hint}<div class="choices">${actions}${torch}</div>
            <p class="dim">精力 ${Math.round(p.stamina)} . 命中, 傷害與撤退都受部位與精力影響.${state.torch_hours ? ` 火把還能燒 ${state.torch_hours} hr.` : ""}</p></div>`;
    }
    const tail = state.log.slice(-8).map((l) => `<p class="${l.kind}">${esc(l.text)}</p>`).join("");
    return `<div class="combat">
        <div class="combat-main">${html}<div class="combat-log">${tail}</div></div>
        <aside class="panel"><h3>身體</h3>${render_body()}<h3>背包 <small class="dim">使用物品會用掉這次行動</small></h3>${render_bag(true)}</aside>
    </div>`;
}
