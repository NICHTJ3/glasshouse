// Landscape review UI. Run: bun run scripts/ui.ts (zero dependencies).
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PORT = 4310;
const ROOT = join(process.cwd(), ".landscape");

const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : null);
const json = (p: string) => {
  const t = read(p);
  if (t === null) return null;
  try { return JSON.parse(t); } catch { return null; }
};
const dirs = (p: string) =>
  existsSync(p) ? readdirSync(p).filter((n) => statSync(join(p, n)).isDirectory()) : [];
const votes = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => json(join(dir, f))).filter(Boolean)
    : [];
const safe = (s: string) => /^[\w.-]+$/.test(s) && s !== "." && s !== "..";

function gitDiff(repo: string, base: string): string {
  if (!/^[\w][\w./-]*$/.test(base)) return "# invalid base ref";
  try {
    const r = Bun.spawnSync(["git", "-C", repo, "diff", "-U3", `${base}...HEAD`], { stdout: "pipe", stderr: "pipe" });
    return r.exitCode === 0 ? r.stdout.toString() : `# git diff failed: ${r.stderr.toString()}`;
  } catch (e) {
    return `# git unavailable: ${e}`;
  }
}

function repoPath(ticket: string, repo: string): string {
  const wt = join(ROOT, ticket, "worktrees", repo);
  return existsSync(wt) ? wt : join(process.cwd(), repo);
}

function state() {
  return dirs(ROOT).filter((id) => id.toLowerCase() !== "tend").map((id) => {
    const base = join(ROOT, id);
    const slices = json(join(base, "slices.json")) ?? [];
    return {
      id,
      docs: {
        context: read(join(base, "01-context.md")),
        prd: read(join(base, "02-prd.md")),
        requirements: read(join(base, "03-requirements.md")),
        tickets: read(join(base, "03b-tickets.md")),
      },
      checklist: json(join(base, "checklist.json")) ?? [],
      threads: json(join(base, "threads.json")) ?? [],
      votes: votes(join(base, "votes")),
      slices: slices.map((s: any) => ({
        ...s,
        verification: read(join(base, "slices", s.id, "04-verification.md")),
        votes: votes(join(base, "slices", s.id, "votes")),
        threads: json(join(base, "slices", s.id, "threads.json")) ?? [],
        diff: gitDiff(repoPath(id, s.repo), s.base ?? "main"),
      })),
    };
  });
}

// Agents append replies to threads.json directly (author, role "agent"). This endpoint writes human messages.
async function thread(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || !safe(String(b.ticket ?? "")) || String(b.ticket).toLowerCase() === "tend" || !["docs", "code"].includes(b.phase)) return new Response("bad request", { status: 400 });
  let dir = join(ROOT, b.ticket);
  if (b.phase === "code") {
    if (!safe(String(b.sliceId ?? ""))) return new Response("bad sliceId", { status: 400 });
    dir = join(dir, "slices", b.sliceId);
  }
  const file = join(dir, "threads.json");
  const all: any[] = json(file) ?? [];
  const body = typeof b.body === "string" ? b.body.trim() : "";
  const msg = { author: "human", role: "human", body, at: new Date().toISOString() };
  let t: any;
  if (b.threadId) {
    t = all.find((x) => x.id === b.threadId);
    if (!t) return new Response("no such thread", { status: 404 });
    if (body) t.messages.push(msg);
    if (typeof b.resolved === "boolean") t.status = b.resolved ? "resolved" : "open";
  } else {
    if (!body || typeof b.target !== "string" || !b.target) return new Response("bad request", { status: 400 });
    t = { id: "T" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), target: b.target, phase: b.phase, status: "open", messages: [msg] };
    all.push(t);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(all, null, 2));
  return Response.json(t);
}

async function review(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || !safe(String(b.ticket ?? "")) || String(b.ticket).toLowerCase() === "tend" || !["docs", "code"].includes(b.phase) || !["PASS", "FAIL"].includes(b.vote))
    return new Response("bad request", { status: 400 });
  let dir = join(ROOT, b.ticket, "votes");
  if (b.phase === "code") {
    if (!safe(String(b.sliceId ?? ""))) return new Response("bad sliceId", { status: 400 });
    dir = join(ROOT, b.ticket, "slices", b.sliceId, "votes");
  }
  mkdirSync(dir, { recursive: true });
  const out = {
    reviewer: "human",
    phase: b.phase,
    vote: b.vote,
    blockers: Array.isArray(b.blockers) ? b.blockers : [],
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(join(dir, "human.json"), JSON.stringify(out, null, 2));
  return Response.json(out);
}

Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req) {
    const { pathname } = new URL(req.url);
    // Block DNS rebinding and cross-site writes.
    if (!/^(localhost|127\.0\.0\.1):4310$/.test(req.headers.get("host") ?? "")) return new Response("forbidden", { status: 403 });
    const origin = req.headers.get("origin");
    if (req.method === "POST" && origin && !/^http:\/\/(localhost|127\.0\.0\.1):4310$/.test(origin)) return new Response("forbidden", { status: 403 });
    if (pathname === "/api/state" && req.method === "GET") return Response.json(state());
    if (pathname === "/api/thread" && req.method === "POST") return thread(req);
    if (pathname === "/api/review" && req.method === "POST") return review(req);
    if (pathname === "/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    return new Response("not found", { status: 404 });
  },
});
console.log(`Landscape UI: http://localhost:${PORT}`);

const PAGE = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Landscape</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0d1117;color:#c9d1d9;font:14px system-ui,sans-serif;display:flex;height:100vh}
#side{width:220px;border-right:1px solid #30363d;padding:10px;overflow:auto}
#main{flex:1;display:flex;flex-direction:column;min-width:0}
#top{padding:8px 12px;border-bottom:1px solid #30363d;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#content{flex:1;overflow:auto;padding:12px}
#drawer{width:320px;border-left:1px solid #30363d;padding:10px;overflow:auto}
button,select,textarea{background:#21262d;color:#c9d1d9;border:1px solid #30363d;border-radius:6px;padding:5px 10px;font:inherit}
button{cursor:pointer}button.on{background:#1f6feb}button.pass{background:#238636}button.fail{background:#da3633}
.tk{padding:6px;border-radius:6px;cursor:pointer}.tk.on{background:#161b22}
textarea{width:100%;display:block;margin:4px 0}
pre{margin:0;font:12px ui-monospace,monospace}
.sec{border:1px solid #30363d;border-radius:6px;margin-bottom:10px;padding:8px}
.ln{display:flex;font:12px ui-monospace,monospace;white-space:pre-wrap}.ln:hover{background:#161b22}
.ln .n{width:44px;color:#6e7681;text-align:right;padding-right:6px;cursor:pointer;flex:none;user-select:none}
.add{background:#12261e}.del{background:#2d1517}.hunk{color:#58a6ff;background:#0c2d6b33}
.file{font-weight:bold;margin:12px 0 4px}.cmt{background:#1c2128;border-left:3px solid #d29922;padding:4px 8px;margin:2px 0 2px 50px}
.thread.done{opacity:.55}.msg pre{white-space:pre-wrap;margin:2px 0 6px}.cmt button{font-size:11px;padding:2px 8px}
.badge{padding:1px 6px;border-radius:10px;font-size:11px}.PASS{background:#238636}.FAIL,.VETO{background:#da3633}.OPINION{background:#9e6a03}
h3{margin:12px 0 6px}
</style></head><body>
<div id="side"></div>
<div id="main"><div id="top"></div><div id="content"></div></div>
<div id="drawer"></div>
<script>
let S=[],tk=null,sl=null,tab=0,drafts={},editing=null;
const TABS=["PRD & Spec","Generated Tickets","Hunk Diff Review","Checklist & Verification"];
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const cur=()=>S.find(t=>t.id===tk);
const curSlice=()=>cur()?.slices.find(s=>s.id===sl);
const isCode=()=>tab>=2;
const threads=()=>(isCode()?curSlice()?.threads:cur()?.threads)||[];
async function poll(){
  try{S=await (await fetch("/api/state")).json()}catch{return}
  if(!tk||!cur())tk=S[0]?.id??null;
  if(cur()&&!curSlice())sl=cur().slices[0]?.id??null;
  // skip content redraw while a draft is being typed
  if(document.activeElement?.tagName==="TEXTAREA"){renderChrome();return}
  render();
}
function renderChrome(){
  $("#side").innerHTML="<b>Tickets</b>"+S.map(t=>'<div class="tk '+(t.id===tk?"on":"")+'" data-t="'+esc(t.id)+'">'+esc(t.id)+"</div>").join("");
  const t=cur();
  $("#top").innerHTML=(t?'<select id="sel">'+t.slices.map(s=>'<option value="'+esc(s.id)+'"'+(s.id===sl?" selected":"")+">"+esc(s.id+" "+(s.title||""))+"</option>").join("")+"</select>":"")+
    TABS.map((n,i)=>'<button class="'+(i===tab?"on":"")+'" data-tab="'+i+'">'+n+"</button>").join("");
  renderDrawer();
}
function render(){renderChrome();renderContent()}
const humanBlockers=()=>threads().filter(h=>h.status!=="resolved"&&h.messages[0]?.role==="human");
function renderDrawer(){
  const t=cur();if(!t){$("#drawer").innerHTML="";return}
  const s=curSlice();
  const vs=isCode()?(s?.votes||[]):t.votes;
  const open=threads().filter(h=>h.status!=="resolved");
  $("#drawer").innerHTML="<h3>Open threads ("+open.length+")</h3>"+
    open.map(h=>{const last=h.messages[h.messages.length-1];
      return '<div class="cmt"><b>'+esc(h.target)+"</b><br>"+esc(h.messages[0]?.body)+"<br><small>"+h.messages.length+" msg"+
        (last.role==="agent"?' · <span class="badge OPINION">'+esc(last.author)+" replied</span>":"")+"</small></div>"}).join("")+
    "<h3>Human blockers ("+humanBlockers().length+")</h3><small>Sent with Request Changes.</small>"+
    "<h3>Board &amp; voices</h3>"+vs.map(v=>'<div class="sec"><b>'+esc(v.reviewer)+'</b> <span class="badge '+esc(v.vote)+'">'+esc(v.vote)+"</span>"+
      (v.opinions||[]).map(o=>"<div>• "+esc(typeof o==="string"?o:JSON.stringify(o))+"</div>").join("")+
      (v.blockers||[]).map(b=>'<div class="cmt">'+esc(b.target)+" — "+esc(b.comment)+"</div>").join("")+"</div>").join("")+
    '<div><button class="fail" id="rc">Request Changes (FAIL)</button> <button class="pass" id="ok">Approve &amp; Sign Off (PASS)</button></div>';
}
function threadHtml(h){
  const res=h.status==="resolved";
  return '<div class="cmt thread'+(res?" done":"")+'">'+h.messages.map(m=>'<div class="msg"><b>'+esc(m.author)+'</b> <span class="badge '+(m.role==="agent"?"OPINION":"PASS")+'">'+esc(m.role)+"</span> <small>"+esc(m.at)+"</small><pre>"+esc(m.body)+"</pre></div>").join("")+
    (res?"":'<textarea rows="1" data-reply="'+esc(h.id)+'" placeholder="Reply (Ctrl+Enter)">'+esc(drafts["r:"+h.id]||"")+"</textarea>")+
    '<button data-res="'+esc(h.id)+'" data-to="'+(res?"0":"1")+'">'+(res?"Reopen":"Resolve")+"</button></div>";
}
const threadsAt=target=>threads().filter(h=>h.target===target).map(threadHtml).join("");
function md(text,docKey){
  if(!text)return "<i>Not available.</i>";
  return text.split(/^(?=## )/m).map((sec,i)=>{
    const id=docKey+"#"+i,target=docKey+"|"+((sec.match(/^##? .*/)||[""])[0]);
    return '<div class="sec"><pre>'+esc(sec)+"</pre>"+threadsAt(target)+'<textarea rows="2" placeholder="New comment on section (Ctrl+Enter save)" data-sec="'+esc(target)+'" data-d="'+esc(id)+'">'+esc(drafts[id]||"")+"</textarea></div>";
  }).join("");
}
function renderContent(){
  const t=cur(),c=$("#content");if(!t){c.innerHTML="<i>No tickets in .landscape/</i>";return}
  const s=curSlice();
  if(tab===0)c.innerHTML="<h3>Context</h3>"+md(t.docs.context,"ctx")+"<h3>PRD</h3>"+md(t.docs.prd,"prd")+"<h3>Requirements</h3>"+md(t.docs.requirements,"req");
  else if(tab===1)c.innerHTML=md(t.docs.tickets,"tix");
  else if(tab===2)c.innerHTML=s?diffHtml(s):"<i>No slice.</i>";
  else c.innerHTML=(s?.intent?"<h3>Intent</h3><pre>"+esc(s.intent)+"</pre>":"")+"<h3>Checklist</h3><pre>"+esc(JSON.stringify(t.checklist.filter?.(i=>!s||!i.sliceId||i.sliceId===s.id)??t.checklist,null,2))+"</pre><h3>Verification</h3><pre>"+esc(s?.verification||"none")+"</pre>";
}
function diffHtml(s){
  let out="",file="",o=0,n=0,inHunk=false;
  for(const l of s.diff.split("\n")){
    if(l.startsWith("diff --git")){inHunk=false;file=l.split(" b/")[1]||"";out+='<div class="file">'+esc(file)+"</div>";continue}
    if(!inHunk&&!l.startsWith("@@"))continue;
    const h=l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if(h){inHunk=true;o=+h[1];n=+h[2];out+='<div class="ln hunk">'+esc(l)+"</div>";continue}
    const ch=l[0];let cls="",num;
    if(ch==="+"){cls="add";num=n++}else if(ch==="-"){cls="del";num=o++}else if(ch===" "){num=n;o++;n++}else continue;
    const ref=file+":"+num+(ch==="-"?" (old)":"");
    out+='<div class="ln '+cls+'"><span class="n" data-ref="'+esc(ref)+'">'+num+"</span><span>"+esc(l)+"</span></div>"+threadsAt(ref);
    if(editing===ref)out+='<div style="margin-left:50px"><textarea rows="2" id="ed" data-ref="'+esc(ref)+'" placeholder="Ctrl+Enter save, Esc cancel">'+esc(drafts[ref]||"")+"</textarea></div>";
  }
  return out||"<i>No diff.</i>";
}
async function post(path,body){
  const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ticket:tk,sliceId:isCode()?sl:undefined,phase:isCode()?"code":"docs",...body})});
  if(!r.ok)alert("Save failed: "+r.status);
  await poll();
}
document.addEventListener("click",e=>{
  const t=e.target;
  if(t.dataset.t){tk=t.dataset.t;sl=cur().slices[0]?.id??null;render()}
  else if(t.dataset.tab){tab=+t.dataset.tab;render()}
  else if(t.dataset.ref!==undefined&&t.classList.contains("n")){editing=t.dataset.ref;renderContent();$("#ed")?.focus()}
  else if(t.dataset.res)post("/api/thread",{threadId:t.dataset.res,resolved:t.dataset.to==="1"});
  else if(t.id==="rc"||t.id==="ok")submit(t.id==="ok"?"PASS":"FAIL");
});
document.addEventListener("change",e=>{if(e.target.id==="sel"){sl=e.target.value;render()}});
document.addEventListener("input",e=>{
  const t=e.target;
  if(t.dataset.reply)drafts["r:"+t.dataset.reply]=t.value;
  else if(t.dataset.d)drafts[t.dataset.d]=t.value;
  else if(t.id==="ed")drafts[t.dataset.ref]=t.value;
});
document.addEventListener("keydown",e=>{
  const t=e.target;if(t.tagName!=="TEXTAREA")return;
  if(e.key==="Escape"&&t.id==="ed"){delete drafts[t.dataset.ref];editing=null;renderContent()}
  else if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();
    const v=t.value.trim();if(!v)return;
    t.blur();
    if(t.dataset.reply){delete drafts["r:"+t.dataset.reply];post("/api/thread",{threadId:t.dataset.reply,body:v})}
    else if(t.id==="ed"){delete drafts[t.dataset.ref];editing=null;post("/api/thread",{target:t.dataset.ref,body:v})}
    else{delete drafts[t.dataset.d];post("/api/thread",{target:t.dataset.sec,body:v})}
  }
});
async function submit(vote){
  const blockers=vote==="FAIL"?humanBlockers().map(h=>({id:h.id,target:h.target,severity:"blocker",rule:"human-review",comment:h.messages[0].body})):[];
  await post("/api/review",{vote,blockers});
}
poll();setInterval(poll,3000);
</script></body></html>`;
