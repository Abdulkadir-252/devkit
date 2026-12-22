import "./style.css";
import { h } from "./ui/dom.ts";
import { TOOLS, type Tool } from "./ui/views.ts";

const nav = document.getElementById("nav")!;
const main = document.getElementById("main")!;

function buildNav(): void {
  const groups = [...new Set(TOOLS.map((t) => t.group))];
  nav.replaceChildren(
    ...groups.map((group) =>
      h("div", { class: "group" }, h("p", { class: "group-title" }, group),
        h("ul", {}, ...TOOLS.filter((t) => t.group === group).map((t) => h("li", {}, h("a", { href: `#/${t.id}`, "data-id": t.id }, t.name)))),
      ),
    ),
  );
}

function show(tool: Tool): void {
  document.title = `${tool.name} — DevKit`;
  for (const a of nav.querySelectorAll("a")) {
    if (a.dataset.id === tool.id) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  const body = h("div", { class: "tool-body" });
  main.replaceChildren(h("h1", {}, tool.name), h("p", { class: "lead" }, tool.summary), body);
  tool.render(body);
}

function route(): void {
  const id = location.hash.replace(/^#\/?/, "");
  const tool = TOOLS.find((t) => t.id === id) ?? TOOLS[0]!;
  show(tool);
}

// Theme: follow the system until the user picks one, then remember it.
const themeBtn = document.getElementById("theme")!;
const saved = localStorage.getItem("devkit-theme");
if (saved) document.documentElement.dataset.theme = saved;
themeBtn.addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("devkit-theme", next);
});

buildNav();
window.addEventListener("hashchange", () => {
  route();
  main.focus();
});
route();
