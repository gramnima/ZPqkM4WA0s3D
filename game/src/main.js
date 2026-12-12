import { load_world } from "./world.js";
import { mount } from "./ui.js";

try
{
    mount(await load_world());
}
catch (err)
{
    document.getElementById("node").textContent = `無法載入 world.json: ${err.message}`;
}
