import { load_world } from "./world.js";
import { mount } from "./ui/index.js";

try
{
    mount(await load_world());
}
catch (err)
{
    document.getElementById("screen").textContent = `無法載入 world.json: ${err.message}`;
}
