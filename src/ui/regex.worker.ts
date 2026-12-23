import { runRegex } from "../tools/regex.ts";

// Runs off the page's main thread: some patterns never finish, and a worker can be stopped.
self.onmessage = (e: MessageEvent<{ pattern: string; flags: string; text: string }>) => {
  self.postMessage(runRegex(e.data.pattern, e.data.flags, e.data.text));
};
