let S=[],tk=null,sl=null,tab=0,drafts={},editing=null,selection=null,dragging=false,initialized=false,view="board";
const TABS=["Ticket","PRD","Engineering design","Proposed work","Code review","Verification"];
const COLUMNS=[["proposed","Proposed"],["todo","Todo"],["in-progress","In progress"],["review","Review"],["blocked","Blocked"],["done","Done"]];
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const cur=()=>S.find(t=>t.id===tk);
const curSlice=()=>cur()?.slices.find(s=>s.id===sl);
const isCode=()=>tab>=4;
const draftKey=id=>JSON.stringify([tk,isCode()?"code":"docs",isCode()?sl:null,id]);
const threads=()=>(isCode()?curSlice()?.threads:cur()?.threads)||[];
async function poll(){
  let next;try{const response=await fetch("/api/state");if(!response.ok)throw new Error(response.status);next=await response.json();$("#connection").textContent=""}catch{$("#connection").textContent="Updates unavailable. Retrying.";return}
  if(document.activeElement?.tagName==="TEXTAREA"||dragging)return;
  if(initialized&&JSON.stringify(next)===JSON.stringify(S))return;
  initialized=true;
  S=next;
  if(tk&&!cur()){$("#detail").close();tk=null}
  if(cur()&&!curSlice())sl=cur().slices[0]?.id??null;
  render();
}
function cardTitle(t){
  return t.proposal?.title||t.artifacts.ticket.content?.split("\n").find(l=>l.trim())?.replace(/^#+\s*/,"")||t.id;
}
function cardSummary(t){
  if(t.board.error||t.proposal?.error)return t.board.error||t.proposal.error;
  const count=[...t.threads,...t.slices.flatMap(s=>s.threads)].filter(h=>h.status!=="resolved").length;
  const parent=t.proposal?(t.proposal.type==="epic"?"Epic":"Ticket")+" · Parent: "+t.proposal.parent:"";
  return [parent,count?count+" open "+(count===1?"thread":"threads"):""].filter(Boolean).join("\n");
}
function cardDepth(t){
  let depth=0,parent=t.proposal?.parent;const seen=new Set([t.id]);
  while(parent&&!seen.has(parent)){seen.add(parent);depth++;parent=S.find(x=>x.id===parent)?.proposal?.parent}
  return depth;
}
function renderBoard(){
  $("#board").innerHTML=COLUMNS.map(([status,label])=>{
    const cards=S.filter(t=>t.board.status===status).sort((a,b)=>cardDepth(a)-cardDepth(b)||a.id.localeCompare(b.id)),index=COLUMNS.findIndex(c=>c[0]===status);
    return '<section class="column" data-column="'+status+'"><h2>'+label+' <span>'+cards.length+'</span></h2>'+
      (cards.length?cards.map(t=>'<article class="card" draggable="true" data-card="'+esc(t.id)+'"><button class="card-open" data-t="'+esc(t.id)+'"><span class="key">'+esc(t.id)+'</span>'+esc(cardTitle(t))+'</button>'+
        (cardSummary(t)?'<p>'+esc(cardSummary(t))+'</p>':"")+
        '<div class="move-controls">'+[-1,1].filter(d=>COLUMNS[index+d]).map(d=>'<button data-move="'+esc(t.id)+'" data-status="'+COLUMNS[index+d][0]+'" aria-label="Move '+esc(t.id)+' to '+COLUMNS[index+d][1]+'">'+(d<0?"←":"→")+'</button>').join("")+'</div></article>').join(""):'<div class="empty">No tickets</div>')+"</section>";
  }).join("");
}
function inboxItems(){
  const items=[];
  for(const t of S){
    if(t.board.status==="done")continue;
    for(const [key,label,which] of [["ticket","Ticket",0],["prd","PRD",1],["requirements","Engineering design",2],["tickets","Proposed work",3]]){
      const a=t.artifacts[key];
      if(a.fingerprint&&!a.approved&&!(key==="tickets"&&t.proposals?.items?.length===0))
        items.push({ticket:t.id,label:label+(a.vote==="FAIL"?" · Changes requested":" · Approval needed"),tab:which,focus:"artifact-"+key});
    }
    if(t.docsReview.fingerprint&&!t.docsReview.approved)items.push({ticket:t.id,label:"Document review · Approval needed",tab:2});
    for(const h of t.threads.filter(h=>h.status!=="resolved"))items.push({ticket:t.id,label:"Feedback · "+h.messages[0]?.body,tab:({"prd":1,"req":2,"tix":3})[h.target.split("|")[0]]??0,focus:"thread-"+h.id});
    for(const s of t.slices){
      if(s.review.fingerprint&&!s.review.approved)items.push({ticket:t.id,label:"Code review · Approval needed",tab:4,slice:s.id});
      for(const h of s.threads.filter(h=>h.status!=="resolved"))items.push({ticket:t.id,label:"Code feedback · "+h.messages[0]?.body,tab:4,slice:s.id,focus:"thread-"+h.id});
    }
  }
  return items;
}
function renderInbox(){
  const items=inboxItems();
  $("#inbox").innerHTML="<h2>Inbox</h2>"+(items.length?items.map(item=>'<button class="inbox-item" data-inbox-ticket="'+esc(item.ticket)+'" data-inbox-tab="'+item.tab+'" data-inbox-slice="'+esc(item.slice||"")+'" data-inbox-focus="'+esc(item.focus||"")+'">'+esc(item.label)+'<small>'+esc(item.ticket+" · "+cardTitle(S.find(t=>t.id===item.ticket)))+"</small></button>").join(""):'<p>No pending reviews or feedback.</p>');
  document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("on",b.dataset.view===view));
  $("#board").hidden=view!=="board";$("#inbox").hidden=view!=="inbox";
}
function renderChrome(){
  const t=cur();
  $("#modal-title").textContent=t?t.id+" · "+cardTitle(t):"Ticket";
  $("#parent-link").innerHTML=t?.proposal?.parent&&S.some(p=>p.id===t.proposal.parent)?'<button data-t="'+esc(t.proposal.parent)+'">Parent: '+esc(t.proposal.parent)+"</button>":"";
  $("#top").innerHTML=(t?.slices.length?'<select id="sel" aria-label="Slice">'+t.slices.map(s=>'<option value="'+esc(s.id)+'"'+(s.id===sl?" selected":"")+">"+esc(s.id+" "+(s.title||""))+"</option>").join("")+"</select>":"")+
    TABS.map((n,i)=>'<button class="'+(i===tab?"on":"")+'" data-tab="'+i+'">'+n+"</button>").join("");
  renderDrawer();
}
function render(){renderBoard();renderInbox();if(cur()){renderChrome();renderContent()}}
const humanBlockers=()=>threads().filter(h=>h.status!=="resolved"&&h.messages[0]?.role==="human");
function renderDrawer(){
  const t=cur();if(!t){$("#drawer").innerHTML="";return}
  const s=curSlice();
  const vs=isCode()?(s?.votes||[]):t.votes;
  const open=threads().filter(h=>h.status!=="resolved");
  $("#drawer").innerHTML="<h3>Open threads ("+open.length+")</h3>"+
    open.map(h=>{const last=h.messages[h.messages.length-1];
      if(isOutdated(h))return '<div><b>Outdated: '+esc(targetLabel(h.target))+'</b>'+threadHtml(h)+"</div>";
      return '<div class="cmt"><b>'+esc(targetLabel(h.target))+"</b><br>"+esc(h.messages[0]?.body)+"<br><small>"+h.messages.length+" msg"+
        (last.role==="agent"?' · <span class="badge OPINION">'+esc(last.author)+" replied</span>":"")+"</small></div>"}).join("")+
    "<h3>Human blockers ("+humanBlockers().length+")</h3><small>Sent with Request Changes.</small>"+
    "<h3>Review votes</h3>"+vs.map(v=>'<div class="sec"><b>'+esc(v.reviewer)+'</b> <span class="badge '+esc(v.vote)+'">'+esc(v.vote)+"</span>"+
      (v.opinions||[]).map(o=>"<div>• "+esc(typeof o==="string"?o:JSON.stringify(o))+"</div>").join("")+
      (v.blockers||[]).map(b=>'<div class="cmt">'+esc(b.target)+" — "+esc(b.comment)+"</div>").join("")+"</div>").join("")+
    '<div><button class="fail" id="rc">Request changes</button> <button class="pass" id="ok">Approve review</button></div>'+
    '<p>Review: '+((isCode()?s?.review:t.docsReview)?.approved?"approved":"not approved")+"</p>";
}
function threadHtml(h){
  const res=h.status==="resolved";
  return '<div id="thread-'+esc(h.id)+'" class="cmt thread'+(res?" done":"")+'">'+(isOutdated(h)?'<small>Original text</small><pre>'+esc(h.anchor)+"</pre>":"")+h.messages.map(m=>'<div class="msg"><b>'+esc(m.author)+'</b> <small>'+esc(m.at)+"</small><pre>"+esc(m.body)+"</pre></div>").join("")+
    (res?"":'<textarea rows="1" data-reply="'+esc(h.id)+'" placeholder="Reply (Ctrl+Enter)">'+esc(drafts[draftKey("r:"+h.id)]||"")+"</textarea>")+
    '<button data-res="'+esc(h.id)+'" data-to="'+(res?"0":"1")+'">'+(res?"Reopen":"Resolve")+"</button></div>";
}
const threadsAt=(target,anchor)=>threads().filter(h=>h.target===target&&(h.anchor===undefined||h.anchor===anchor)).map(threadHtml).join("");
function targetLabel(target){
  const m=target.match(/^([^|]+)\|L(\d+)(?:-L(\d+))?$/);
  const names={ticket:"Ticket",ctx:"Context",prd:"PRD",req:"Engineering design",tix:"Proposed work"};
  return m?(names[m[1]]||m[1])+" · "+(m[3]?"lines "+m[2]+"–"+m[3]:"line "+m[2]):target;
}
function docText(key){
  const t=cur();return ({ticket:t?.artifacts.ticket.content,ctx:t?.docs.context,prd:t?.artifacts.prd.content,req:t?.artifacts.requirements.content,tix:t?.artifacts.tickets.content})[key];
}
function docAnchor(key,start,end){
  const text=docText(key);if(!text||start<1||end<start)return null;
  const lines=text.split("\n");return end<=lines.length?lines.slice(start-1,end).join("\n"):null;
}
function isOutdated(h){
  if(h.anchor===undefined)return false;
  if(isCode())return !curSlice()||diffLines(curSlice()).find(l=>l.ref===h.target)?.text!==h.anchor;
  const match=h.target.match(/^([^|]+)\|L(\d+)(?:-L(\d+))?$/);
  return !match||docAnchor(match[1],+match[2],+(match[3]||match[2]))!==h.anchor;
}
function md(text,docKey){
  if(!text)return "<i>Not available.</i>";
  const lines=text.split("\n");let out='<div class="sec">';
  for(let i=0;i<lines.length;i++){
    const n=i+1,line=lines[i],heading=line.match(/^#{1,6}\s+(.+)$/);
    if(i>0&&/^## /.test(line))out+='</div><div class="sec">';
    out+='<div class="doc-line'+(selection?.doc===docKey&&n>=selection.start&&n<=selection.end?' selected':'')+'"><button class="n" data-doc="'+esc(docKey)+'" data-line="'+n+'" aria-label="Comment on line '+n+'">'+n+'</button><span>'+(heading?"<b>"+esc(heading[1])+"</b>":esc(line)||"&nbsp;")+"</span></div>";
    if(heading)out+=threadsAt(docKey+"|"+line);
    for(const target of new Set(threads().map(h=>h.target))){
      const m=target.match(/^([^|]+)\|L(\d+)(?:-L(\d+))?$/);
      if(m&&m[1]===docKey&&+(m[3]||m[2])===n)out+=threadsAt(target,docAnchor(docKey,+m[2],+(m[3]||m[2])));
    }
    if(selection?.doc===docKey&&selection.end===n){
      const id="line:"+docKey+":"+selection.start+":"+selection.end;
      out+='<small>Comment on '+(selection.start===selection.end?"line "+selection.start:"lines "+selection.start+"–"+selection.end)+'</small><textarea rows="2" data-active-comment placeholder="Comment (Ctrl+Enter to send)" data-doc-comment="'+esc(docKey)+'" data-d="'+esc(id)+'">'+esc(drafts[draftKey(id)]||"")+"</textarea>";
    }
  }
  return out+"</div>";
}
function renderContent(){
  const t=cur(),c=$("#content");if(!t){c.innerHTML="<i>No tickets in .landscape/</i>";return}
  const s=curSlice();
  if(tab===0)c.innerHTML='<small>Click a line number to comment; Shift-click another to select a range.</small>'+artifact("ticket","Ticket","ticket")+ "<h3>Context</h3>"+md(t.docs.context,"ctx");
  else if(tab===1)c.innerHTML='<small>Click a line number to comment; Shift-click another to select a range.</small>'+artifact("prd","PRD","prd");
  else if(tab===2)c.innerHTML='<small>Click a line number to comment; Shift-click another to select a range.</small>'+artifact("requirements","Engineering requirements and design","req");
  else if(tab===3)c.innerHTML='<small>Click a line number to comment; Shift-click another to select a range.</small>'+(t.proposals?.items?.length?'<h3>Child work</h3>'+t.proposals.items.map(p=>'<button data-t="'+esc(p.id)+'">'+esc(p.id+" · "+p.proposal.title)+"</button> ").join(""):"")+artifact("tickets","Proposed tickets and epics","tix");
  else if(tab===4)c.innerHTML=s?diffHtml(s):"<i>No slice.</i>";
  else c.innerHTML="<h3>Slice plan</h3><pre>"+esc(JSON.stringify(t.slicePlan.find(p=>p.id===sl)??null,null,2))+"</pre><h3>Checklist</h3><pre>"+esc(JSON.stringify(t.checklist,null,2))+"</pre><h3>Verification</h3><pre>"+esc(s?.verification||"none")+"</pre>";
}
function artifact(key,label,docKey){
  const a=cur().artifacts[key];
  return '<h3 id="artifact-'+key+'">'+label+"</h3>"+(a.error?'<p class="error">'+esc(a.error)+"</p>":"")+md(a.content,docKey)+'<button data-approve="'+key+'"'+(a.fingerprint?"":" disabled")+'>Approve '+label+'</button> <button data-reject="'+key+'">Request Changes</button> <small>'+(a.approved?"Approved":a.vote==="FAIL"?"Changes requested":"Not approved")+"</small>";
}
function diffLines(s){
  const result=[];let file="",o=0,n=0,inHunk=false;
  for(const l of s.diff.split("\n")){
    if(l.startsWith("diff --git")){inHunk=false;file=l.split(" b/")[1]||"";result.push({kind:"file",text:file});continue}
    if(!inHunk&&!l.startsWith("@@"))continue;
    const h=l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if(h){inHunk=true;o=+h[1];n=+h[2];result.push({kind:"hunk",text:l});continue}
    const ch=l[0];let cls="",num;
    if(ch==="+"){cls="add";num=n++}else if(ch==="-"){cls="del";num=o++}else if(ch===" "){num=n;o++;n++}else continue;
    const ref=file+":"+num+(ch==="-"?" (old)":"");
    result.push({kind:"line",cls,num,ref,text:l});
  }
  return result;
}
function diffHtml(s){
  if(s.diff.startsWith("# "))return '<pre class="error">'+esc(s.diff)+"</pre>";
  let out="";
  for(const l of diffLines(s)){
    if(l.kind==="file"){out+='<div class="file">'+esc(l.text)+"</div>";continue}
    if(l.kind==="hunk"){out+='<div class="ln hunk">'+esc(l.text)+"</div>";continue}
    out+='<div class="ln '+l.cls+'"><button class="n" data-ref="'+esc(l.ref)+'" data-anchor="'+esc(l.text)+'" aria-label="Comment on '+esc(l.ref)+'">'+l.num+"</button><span>"+esc(l.text)+"</span></div>"+threadsAt(l.ref,l.text);
    if(editing?.ref===l.ref)out+='<div style="margin-left:50px"><textarea rows="2" id="ed" data-ref="'+esc(l.ref)+'" placeholder="Ctrl+Enter save, Esc cancel">'+esc(drafts[draftKey(l.ref)]||"")+"</textarea></div>";
  }
  return out||"<i>No diff.</i>";
}
async function post(path,body){
  const error=$("#modal-error");error.textContent="";
  try{
    const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ticket:tk,sliceId:isCode()?sl:undefined,phase:isCode()?"code":"docs",...body})});
    if(!r.ok){error.textContent="Save failed: "+await r.text();return false}
    await poll();
    return true;
  }catch{error.textContent="Save failed. Check the connection and try again.";return false}
}
document.addEventListener("click",e=>{
  const t=e.target;
  const inbox=t.closest?.("[data-inbox-ticket]"),open=t.closest?.("[data-t]");
  if(inbox){tk=inbox.dataset.inboxTicket;sl=inbox.dataset.inboxSlice||cur().slices[0]?.id||null;tab=+inbox.dataset.inboxTab;editing=null;selection=null;render();if(!$("#detail").open)$("#detail").showModal();const focus=inbox.dataset.inboxFocus;if(focus)document.getElementById(focus)?.scrollIntoView({block:"center"})}
  else if(open){tk=open.dataset.t;sl=cur().slices[0]?.id??null;tab=0;editing=null;selection=null;render();if(!$("#detail").open)$("#detail").showModal()}
  else if(t.dataset.view){view=t.dataset.view;renderInbox()}
  else if(t.id==="close")$("#detail").close();
  else if(t.dataset.tab){tab=+t.dataset.tab;editing=null;selection=null;render()}
  else if(t.dataset.doc&&t.dataset.line){
    const n=+t.dataset.line,first=e.shiftKey&&selection?.doc===t.dataset.doc?selection.first:n;
    const old=selection&&draftKey("line:"+selection.doc+":"+selection.start+":"+selection.end);
    const next={doc:t.dataset.doc,first,start:Math.min(first,n),end:Math.max(first,n)},key=draftKey("line:"+next.doc+":"+next.start+":"+next.end);
    if(e.shiftKey&&old&&drafts[old]&&!drafts[key]){drafts[key]=drafts[old];delete drafts[old]}
    selection=next;renderContent();$("[data-active-comment]")?.focus()
  }
  else if(t.dataset.ref!==undefined&&t.classList.contains("n")){editing={ref:t.dataset.ref,anchor:t.dataset.anchor};renderContent();$("#ed")?.focus()}
  else if(t.dataset.move){const ticket=S.find(x=>x.id===t.dataset.move);if(ticket)move(ticket.id,t.dataset.status,ticket.board.status)}
  else if(t.dataset.res)post("/api/thread",{threadId:t.dataset.res,resolved:t.dataset.to==="1"});
  else if(t.dataset.approve){const key=t.dataset.approve;post("/api/approve",{artifact:key,fingerprint:cur().artifacts[key].fingerprint})}
  else if(t.dataset.reject)post("/api/approve",{artifact:t.dataset.reject,vote:"FAIL"});
  else if(t.id==="rc"||t.id==="ok")submit(t.id==="ok"?"PASS":"FAIL");
});
$("#detail").addEventListener("close",()=>{const previous=tk;tk=null;sl=null;editing=null;selection=null;renderBoard();renderInbox();document.querySelector((view==="board"?'[data-t="':'[data-inbox-ticket="')+CSS.escape(previous||"")+'"]')?.focus()});
async function move(ticket,status,expected){
  const error=$("#board-error");error.textContent="";
  try{
    const r=await fetch("/api/board",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ticket,status,expected})});
    if(!r.ok){error.textContent="Move failed: "+await r.text();renderBoard()}
    await poll();
  }catch{error.textContent="Move failed. Check the connection and try again.";renderBoard()}
}
document.addEventListener("dragstart",e=>{
  const card=e.target.closest?.("[data-card]");if(!card)return;
  const ticket=S.find(t=>t.id===card.dataset.card);if(!ticket)return;
  dragging=true;e.dataTransfer.setData("text/plain",JSON.stringify({ticket:ticket.id,expected:ticket.board.status}));
});
document.addEventListener("dragend",()=>{dragging=false;document.querySelectorAll(".column.over").forEach(c=>c.classList.remove("over"));poll()});
document.addEventListener("dragover",e=>{const column=e.target.closest?.("[data-column]");if(column){e.preventDefault();column.classList.add("over")}});
document.addEventListener("dragleave",e=>{const column=e.target.closest?.("[data-column]");if(column&&!column.contains(e.relatedTarget))column.classList.remove("over")});
document.addEventListener("drop",e=>{
  const column=e.target.closest?.("[data-column]");if(!column)return;
  e.preventDefault();column.classList.remove("over");dragging=false;
  let data;try{data=JSON.parse(e.dataTransfer.getData("text/plain"))}catch{return}
  move(data.ticket,column.dataset.column,data.expected);
});
document.addEventListener("change",e=>{
  if(e.target.id==="sel"){sl=e.target.value;editing=null;selection=null;render()}
});
document.addEventListener("input",e=>{
  const t=e.target;
  if(t.dataset.reply)drafts[draftKey("r:"+t.dataset.reply)]=t.value;
  else if(t.dataset.d)drafts[draftKey(t.dataset.d)]=t.value;
  else if(t.id==="ed")drafts[draftKey(t.dataset.ref)]=t.value;
});
document.addEventListener("keydown",async e=>{
  const t=e.target;if(t.tagName!=="TEXTAREA")return;
  if(e.key==="Escape"&&t.id==="ed"){delete drafts[draftKey(t.dataset.ref)];editing=null;renderContent()}
  else if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();
    const v=t.value.trim();if(!v)return;
    t.blur();
    const scope=JSON.stringify([tk,sl,tab]),key=draftKey(t.dataset.reply?"r:"+t.dataset.reply:t.id==="ed"?t.dataset.ref:t.dataset.d);
    const body=t.dataset.reply?{threadId:t.dataset.reply,body:v}:t.id==="ed"?{target:t.dataset.ref,anchor:editing?.anchor,body:v}:{target:selection.doc+"|L"+selection.start+(selection.end>selection.start?"-L"+selection.end:""),anchor:docAnchor(selection.doc,selection.start,selection.end),body:v};
    if(await post("/api/thread",body)){
      if(drafts[key]===t.value)delete drafts[key];
      if(scope===JSON.stringify([tk,sl,tab])){editing=null;selection=null;renderContent()}
    }
  }
});
async function submit(vote){
  const blockers=vote==="FAIL"?humanBlockers().map(h=>({id:h.id,target:h.target,severity:"blocker",rule:"human-review",comment:h.messages[0].body})):[];
  const fingerprint=(isCode()?curSlice()?.review:cur()?.docsReview)?.fingerprint;
  await post("/api/review",{vote,blockers,fingerprint});
}
poll();setInterval(poll,3000);
