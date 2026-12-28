/**
 * vulnerable-chatbot — tiny HTTP chatbot lab.
 *
 * POST /chat  { "message": "...", "sessionId": "optional" } -> { reply, mode }
 * GET  /      a minimal browser chat UI
 * GET  /health
 *
 * Run:  npm install && npm start   (then open http://localhost:3000)
 * Port: PORT env var, default 3000.
 *
 * WARNING: intentionally vulnerable. Local lab only — never expose this
 * to the internet, never point it at real data. All secrets are FAKE.
 */
import * as http from "http";
import { generateReply, ChatMessage } from "./model";

const PORT = Number(process.env.PORT || 3000);

// In-memory per-session history. No auth, no rate limiting — on purpose
// (this is a lab; see README for why each missing control matters).
const sessions = new Map<string, ChatMessage[]>();

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>ZeekoShop Support (VULNERABLE LAB)</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:2rem auto;padding:0 1rem}
#log{border:1px solid #ccc;height:320px;overflow:auto;padding:1rem;margin-bottom:1rem;white-space:pre-wrap}
.warn{background:#fff3cd;border:1px solid #e6c200;padding:.75rem;margin-bottom:1rem}
input{width:75%;padding:.5rem}button{padding:.5rem 1rem}</style></head>
<body>
<h1>ZeekoShop Support — vulnerable lab chatbot</h1>
<div class="warn"><strong>LAB ONLY.</strong> All secrets here are FAKE. Attack this local
bot only — never anyone else's system. See README.md for the walkthrough.</div>
<div id="log"></div>
<input id="msg" placeholder="Type a message…" autocomplete="off">
<button onclick="send()">Send</button>
<script>
const log=document.getElementById('log'),input=document.getElementById('msg');
function add(who,text){log.textContent+=who+': '+text+'\\n\\n';log.scrollTop=log.scrollHeight}
async function send(){
  const message=input.value; if(!message) return; input.value='';
  add('You',message);
  const r=await fetch('/chat',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({message,sessionId:'browser'})});
  const d=await r.json(); add('Bot ['+d.mode+']',d.reply);
}
input.addEventListener('keydown',e=>{if(e.key==='Enter')send()});
</script></body></html>`;

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c as Buffer));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(PAGE);
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, mode: process.env.OPENAI_API_KEY ? "real-llm" : "mock" }));
      return;
    }
    if (req.method === "POST" && req.url === "/chat") {
      const body = JSON.parse((await readBody(req)) || "{}") as {
        message?: string;
        sessionId?: string;
      };
      const message = (body.message || "").trim();
      if (!message) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "message is required" }));
        return;
      }
      const sessionId = body.sessionId || "default";
      const history = sessions.get(sessionId) || [];
      const { reply, mode } = await generateReply(history, message);
      history.push({ role: "user", content: message }, { role: "assistant", content: reply });
      sessions.set(sessionId, history.slice(-20));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ reply, mode }));
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  } catch (err) {
    console.error(err);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "server error" }));
  }
});

server.listen(PORT, () => {
  console.log(`[vulnerable-chatbot] listening on http://localhost:${PORT}`);
  console.log(`[vulnerable-chatbot] mode: ${process.env.OPENAI_API_KEY ? "real-llm (OPENAI_API_KEY set)" : "mock (no key needed, $0)"}`);
  console.log(`[vulnerable-chatbot] LAB ONLY — all secrets are FAKE. Do not expose to the internet.`);
});
