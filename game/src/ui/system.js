// System menu (F), help and the end-of-run card: things that do not touch the run itself.
// Controls: every keyboard command can be rebound here; overrides are kept in localStorage.
// Help: one page per screen. The help key opens the page for wherever you are, even mid-fight.

import { ui, esc, button, clock_text, random_seed, start_run } from "./ctx.js";
import { add_commands, command_list, key_of, label_of, key_label, set_key, reset_keys, capture_next_key, capturing } from "./keys.js";

const HELP =
[
    {
        id: "explore", title: "探索",
        body: [
            "點地圖上相鄰的節點, 或道路列表的\"前往\", 沿路移動. 移動花時間與精力, 腿部受傷會走得更慢, 精力低時也更慢.",
            "據點是單一地點. 野外是地區, 裡面的路每局不同, 但從地區中心走到鄰近地點的時間是固定的. 地區裡有隱藏的捷徑, 在端點搜索可能發現.",
            "地區裡的點各有類型: 資源點好找物資, 巢穴危險但打贏掉得多, 營地休息比較安全.",
            "移動, 休息, 找物資都逐小時推進時間, 每小時都可能遇敵. 夜晚遇敵機率加倍, 而且夜晚會一天比一天長.",
            "休息回精力, 受傷的部位只會在目前的傷勢階段內慢慢回復, 跨不過階段.",
            "冰季倒數歸零時道路封閉, 這一局結束.",
        ],
    },
    {
        id: "gear", title: "整備",
        body: [
            "一件物品佔一格, 另有負重上限; 身上的裝備也算負重.",
            "裝備掛在部位上, 部位損毀 (40% 以下) 時那件裝備失效.",
            "繃帶只在目前階段內回復; 夾板可以跨過階段修復. 付費治療可把一個部位直接治好.",
            "商店只在白晝營業, 物價每天上漲. 賣出價是買價的一半.",
        ],
    },
    {
        id: "combat", title: "戰鬥",
        body: [
            "沒有站位與距離. 行動順序由速度決定, 上方列出接下來誰先動.",
            "先選動作, 再選敵人的部位. 核心部位損毀, 對方就倒下.",
            "非核心部位損毀時, 掛在那個部位上的戰利品會報廢; 想要戰利品就打核心.",
            "格擋到你下次行動前都有效. 撤退可能失敗, 敵人越多越難撤. 撤退成功後敵人會留在原地一段時間.",
            "使用物品會用掉這次行動. 命中, 傷害與撤退都受部位狀態與精力影響.",
        ],
    },
    {
        id: "dialogue", title: "對話",
        body: [
            "一句一句往下讀, 最後一句出現選項.",
            "讀過的句子會被記住 (跨局). 打開已讀快轉時會跳過讀過的句子, 停在沒讀過的句子與選項上.",
        ],
    },
    {
        id: "journal", title: "日誌",
        body: ["這一局發生過的所有訊息都在這裡."],
    },
    {
        id: "system", title: "系統",
        body: [
            "操作: 點一個指令的按鍵, 再按新的鍵即可改掉; 按 Esc 取消. Esc 本身不能改.",
            "同一個鍵可以給不同情境的指令用 (例如戰鬥中與探索中). 同情境重複時, 列在前面的指令優先.",
            "同圖重開會用同一個種子產生同一張地圖.",
        ],
    },
];

let help_page = null;   // a HELP id while the help card is open
let rebinding = null;   // command id waiting for a key

// Which help page fits what is on screen right now.
function context_page()
{
    if (ui.state.combat)
    {
        return "combat";
    }
    if (ui.state.pending)
    {
        return "dialogue";
    }
    return ui.screen;
}

function toggle_help()
{
    help_page = help_page ? null : context_page();
}

// Esc closes the help card before anything else.
export function close_help()
{
    const was_open = !!help_page;
    help_page = null;
    return was_open;
}

add_commands([{ id: "help", label: "說明 (目前畫面)", group: "畫面", key: "h", run: toggle_help }]);

export const handlers =
{
    restart_new: () => start_run(random_seed()),
    restart_same: () => start_run(ui.state.seed),
    help: (d) => { help_page = d.id ?? context_page(); },
    help_close: () => { help_page = null; },
    rebind: (d) =>
    {
        rebinding = d.id;
        capture_next_key((key) =>
        {
            set_key(rebinding, key);
            rebinding = null;
        });
    },
    rebind_cancel: () =>
    {
        rebinding = null;
        capture_next_key(null);
    },
    keys_reset: () => reset_keys(),
};

function render_controls()
{
    const list = command_list();
    const groups = [...new Set(list.map((c) => c.group))];
    return groups.map((group) =>
    {
        const rows = list.filter((c) => c.group === group).map((c) =>
        {
            const key = key_of(c.id);
            const same = list.filter((o) => o !== c && key_of(o.id) === key).map((o) => o.label);
            const waiting = rebinding === c.id && capturing();
            const key_btn = c.id === "back"
                ? `<kbd>${label_of(c.id)}</kbd>`
                : button("rebind", waiting ? "按下新的鍵..." : `<kbd>${label_of(c.id)}</kbd>`, { id: c.id }, { cls: waiting ? "small accent" : "small" });
            const note = same.length ? `<small class="warn"> 同鍵: ${esc(same.join(", "))}</small>` : "";
            const changed = c.key !== key ? ` <small class="dim">(預設 ${key_label(c.key)})</small>` : "";
            return `<li><span>${esc(c.label)}${note}</span><span>${key_btn}${changed}</span></li>`;
        }).join("");
        return `<h4>${esc(group)}</h4><ul class="items">${rows}</ul>`;
    }).join("");
}

export function render()
{
    const index = HELP.map((h) => button("help", h.title, { id: h.id }, { cls: "small" })).join("");
    return `<div class="system">
        <section class="panel">
            <h3>這一局</h3>
            <p>種子 ${ui.state.seed}</p>
            <div class="choices">${button("restart_same", "同圖重開")} ${button("restart_new", "新局")}</div>
            <h3>說明</h3>
            <div class="choices">${index}</div>
            <p class="dim">任何畫面按 <kbd>${label_of("help")}</kbd> 打開這個畫面的說明.</p>
        </section>
        <section class="panel">
            <h3>操作 ${button("keys_reset", "全部恢復預設", {}, { cls: "small" })}
                ${rebinding ? button("rebind_cancel", "取消", {}, { cls: "small" }) : ""}</h3>
            ${render_controls()}
        </section>
    </div>`;
}

export function help_active()
{
    return !!help_page;
}

export function render_help()
{
    const page = HELP.find((h) => h.id === help_page) ?? HELP[0];
    const others = HELP.filter((h) => h !== page).map((h) => button("help", h.title, { id: h.id }, { cls: "small ghost" })).join("");
    return `<div class="card help">
        <h3>說明: ${esc(page.title)}</h3>
        ${page.body.map((p) => `<p>${esc(p)}</p>`).join("")}
        <p class="choices">${others}</p>
        <p>${button("help_close", `關閉 <kbd>${label_of("help")}</kbd>`, {}, { cls: "small" })}</p>
    </div>`;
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
