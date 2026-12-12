// Combat screen (C): a modal over everything while a fight runs.

import { PLAYER_ACTIONS, KNOWLEDGE_SEE_CORE, KNOWLEDGE_SEE_LOOT } from "../config.js";
import { finish_combat } from "../game.js";
import { is_broken } from "../body.js";
import { active_enemies, preview_order, player_action, player_action_part, retreat_chance } from "../combat.js";
import { pct } from "../util.js";
import { ui, esc, button, part_bar, meter, inspect_button, render_body, render_bag } from "./ctx.js";

export const handlers =
{
    combat_action: (d) =>
    {
        if (PLAYER_ACTIONS[d.action].kind === "attack")
        {
            ui.armed = { kind: "attack", action: d.action };
        }
        else
        {
            player_action(ui.state, d.action);
        }
    },
    target_enemy: (d, prev) =>
    {
        if (prev?.kind === "attack")
        {
            player_action(ui.state, prev.action, Number(d.uid), d.part);
        }
    },
    finish: () => finish_combat(ui.state),
};

export function active()
{
    return !!ui.state.combat;
}

function render_enemy(e)
{
    const state = ui.state;
    const k = state.player.base.knowledge;
    const can_target = ui.armed?.kind === "attack" && state.combat.turn_ready;
    const parts = e.parts.map((part) =>
    {
        const core = k >= KNOWLEDGE_SEE_CORE && part.core ? " <em>核心</em>" : "";
        const loot = k >= KNOWLEDGE_SEE_LOOT && part.loot.length ? `<small class="dim"> 掉落: ${esc(part.loot.join(", "))}</small>` : "";
        const body = `<div class="row"><span>${esc(part.name)}${core}</span><span>${pct(part.d)}</span></div>
            ${part_bar(part.d)}<div class="dim small-text">${esc(part.actions.join(", "))}${loot}</div>`;
        return can_target
            ? `<button class="part target" data-act="target_enemy" data-uid="${e.uid}" data-part="${esc(part.id)}">${body}</button>`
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
        html += `<div class="result"><h3>${text}</h3>${button("finish", "繼續", {}, { cls: "accent" })}</div>`;
    }
    else
    {
        const order = preview_order(state, 6).map((u) => u.side === "player" ? "<b>你</b>" : esc(u.name)).join(" → ");
        const actions = Object.entries(PLAYER_ACTIONS).map(([name, def]) =>
        {
            const part = player_action_part(state, name);
            const off = !part || is_broken(part);
            const extra = def.kind === "retreat" ? ` ${pct(retreat_chance(state))}` : "";
            const cls = ui.armed?.action === name ? "accent" : "";
            return button("combat_action", `${name}${extra} <small>精力 ${def.stamina}</small>`, { action: name }, { cls, disabled: off, title: part ? part.name : "" });
        }).join("");
        const hint = ui.armed?.kind === "attack" ? `<p class="accent-text">選擇目標部位. ${button("cancel", "取消", {}, { cls: "small" })}</p>` : "<p class=\"dim\">輪到你行動.</p>";
        html += `<div class="player-actions"><p class="dim">之後順序: ${order}</p>${hint}<div class="choices">${actions}</div>
            <p class="dim">精力 ${Math.round(p.stamina)} . 命中, 傷害與撤退都受部位與精力影響.</p></div>`;
    }
    const tail = state.log.slice(-8).map((l) => `<p class="${l.kind}">${esc(l.text)}</p>`).join("");
    return `<div class="combat">
        <div class="combat-main">${html}<div class="combat-log">${tail}</div></div>
        <aside class="panel"><h3>身體</h3>${render_body()}<h3>背包 <small class="dim">使用物品會用掉這次行動</small></h3>${render_bag(true)}</aside>
    </div>`;
}
