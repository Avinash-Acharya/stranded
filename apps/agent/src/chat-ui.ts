// KB §14b.2 block 5: "one static HTML page served by the agent Worker,
// WebSocket chat, Hibernation API from the first line... No auth, no
// Next.js, no styling." Genuinely throwaway - no imports, no build step, no
// streaming-chunk handling. Renders purely from `cf_agent_chat_messages`
// broadcasts (the server's full-transcript push, sent on every persist
// point), which is also what makes a second tab see updates for free.
export const CHAT_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Stranded (dev)</title></head>
<body>
<div id="log"></div>
<form id="f">
  <input id="input" autocomplete="off" placeholder="Say something..." />
  <button type="submit">Send</button>
</form>
<script>
  const log = document.getElementById("log");
  const form = document.getElementById("f");
  const input = document.getElementById("input");
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  // Block 7: forward this page's own ?token= onto the WS so the throwaway
  // page keeps demoing the full loop now that resolveIdentity() requires a
  // real capability token. Open this page as /?token=<minted>.
  const token = new URLSearchParams(location.search).get("token");
  const ws = new WebSocket(
    proto + "//" + location.host + "/" + (token ? "?token=" + encodeURIComponent(token) : ""),
  );

  function render(messages) {
    log.innerHTML = "";
    for (const m of messages) {
      const text = (m.parts || [])
        .filter((p) => p.type === "text")
        .map((p) => p.text)
        .join("");
      const line = document.createElement("div");
      line.textContent = m.role + ": " + text;
      log.appendChild(line);
    }
  }

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === "cf_agent_chat_messages") render(msg.messages);
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    ws.send(
      JSON.stringify({
        type: "cf_agent_use_chat_request",
        id: crypto.randomUUID(),
        init: {
          method: "POST",
          body: JSON.stringify({
            messages: [
              {
                id: crypto.randomUUID(),
                role: "user",
                parts: [{ type: "text", text }],
              },
            ],
          }),
        },
      }),
    );
  });
</script>
</body>
</html>`;
