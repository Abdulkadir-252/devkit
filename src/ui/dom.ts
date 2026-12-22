type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | ((e: Event) => void) | undefined>;

/**
 * Tiny element builder. Text always goes in through text nodes, never innerHTML,
 * so pasted input (a hostile JWT, a Dockerfile) can never inject markup.
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") el.addEventListener(key.replace(/^on/, "").toLowerCase(), value);
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, String(value));
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) el.append(child);
  return el;
}

let fieldCounter = 0;
export const uid = (prefix: string) => `${prefix}-${++fieldCounter}`;

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  const id = control.id || uid("f");
  control.id = id;
  return h("div", { class: "field" }, h("label", { for: id }, label), control, hint ? h("p", { class: "hint" }, hint) : null);
}

export function copyButton(getText: () => string, label = "Copy"): HTMLButtonElement {
  const btn = h("button", { type: "button", class: "ghost small" }, label);
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getText());
      btn.textContent = "Copied ✓";
    } catch {
      btn.textContent = "Copy failed";
    }
    setTimeout(() => (btn.textContent = label), 1500);
  });
  return btn;
}

export function errorBox(message: string): HTMLElement {
  return h("div", { class: "alert error", role: "alert" }, message);
}

export function table(rows: Array<[string, string | Node]>): HTMLTableElement {
  return h(
    "table",
    { class: "kv" },
    h("tbody", {}, ...rows.map(([k, v]) => h("tr", {}, h("th", { scope: "row" }, k), h("td", {}, v)))),
  );
}

/** Re-render `target` whenever any of `inputs` changes, debounced. */
export function live(inputs: HTMLElement[], render: () => void, delay = 120): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(render, delay);
  };
  for (const input of inputs) {
    input.addEventListener("input", schedule);
    input.addEventListener("change", schedule);
  }
  render();
}
