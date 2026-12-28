let S=[],tk=null,sl=null,tab=-1,drafts={},docModes={},editing=null,selection=null,dragging=false,keyboardDrag=null,boardPointer=false,initialized=false,view="board",pollPromise=null,pendingPoll=false,boardQuery="",fileFilter="all",fileQuery="";
// SHA-256 by patch text. A new render can then show reviewed files collapsed at once.
const fileFingerprints=new Map();
const pendingWrites=new Map(),pendingMoves=new Map();
const TABS=["Work brief","PRD","Engineering design","Proposed work","Work review","Verification"];
const ROUTE_TABS=["brief","prd","design","proposed","review","verification"];
const COLUMNS=[["todo","Todo"],["in-progress","In progress"],["review","Review"],["blocked","Blocked"],["done","Done"]];
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function pullRequestAnchor(url){
  try{
    const parsed=new URL(url);
    if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.hash||!parsed.hostname)return "";
    return '<a href="'+esc(parsed.href)+'" target="_blank" rel="noopener noreferrer">'+esc(parsed.href)+"</a>";
  }catch{return ""}
}
function pullRequestRow(url){
  const link=pullRequestAnchor(url);
  return link?'<div><dt>Pull request</dt><dd>'+link+"</dd></div>":"";
}
const ticketKey=t=>t.workspace?JSON.stringify([t.workspace,t.id]):t.id;
const workLabel=t=>{
  if(!t.workspace)return "Workspace";
  const name=t.workspace.split(/[\\/]/).filter(Boolean).at(-1);
  return S.some(other=>other.workspace&&other.workspace!==t.workspace&&other.workspace.split(/[\\/]/).filter(Boolean).at(-1)===name)?t.workspace:name;
};
const cur=()=>S.find(t=>ticketKey(t)===tk);
const curSlice=()=>cur()?.slices.find(s=>s.id===sl);
function saveRoute(){
  const url=new URL(window.location.href),t=cur();
  for(const key of ["view","workspace","ticket","tab"])url.searchParams.delete(key);
  if(view!=="board")url.searchParams.set("view",view);
  if(t){
    if(t.workspace)url.searchParams.set("workspace",t.workspace);
    url.searchParams.set("ticket",t.id);
    if(tab>=0)url.searchParams.set("tab",ROUTE_TABS[tab]);
  }
  if(url.href!==window.location.href)window.history.pushState(null,"",url);
}
function restoreRoute(){
  const params=new URL(window.location.href).searchParams;
  view=params.get("view")==="inbox"?"inbox":"board";
  const matches=S.filter(t=>t.id===params.get("ticket")&&(!params.has("workspace")||t.workspace===params.get("workspace")));
  tk=matches.length===1?ticketKey(matches[0]):null;
  sl=cur()?.slices[0]?.id??null;
  tab=ROUTE_TABS.indexOf(params.get("tab"));
  editing=null;selection=null;
  $("#modal-status").textContent="";$("#modal-error").textContent="";
  render();
  if(tk){if(!$("#detail").open)$("#detail").showModal()}
  else if($("#detail").open)$("#detail").close();
}
window.addEventListener("popstate",()=>{if(initialized)restoreRoute()});
const isCode=()=>tab>=4;
const writeKey=kind=>JSON.stringify([tk,kind]);
const writeAttrs=(kind,action)=>' data-write-key="'+esc(writeKey(kind))+'" data-write-action="'+action+'"';
const reviewKind=()=>isCode()?"review:"+sl:"review:docs";
const inlineKind=()=>isCode()?"inline:"+sl:"inline:docs";
const generalTarget=()=>isCode()?"slice":(["ticket","prd","req","tix"][tab]||"work")+"|general";
const generalKind=()=>isCode()?"message:"+sl+":slice":"message:"+generalTarget();
function applyPending(){
  document.querySelectorAll("[data-write-key]").forEach(button=>{
    const pending=pendingWrites.get(button.dataset.writeKey);
    if(pending){
      if(!button.dataset.pendingOriginal){button.dataset.pendingOriginal=button.disabled?"disabled":"enabled";button.dataset.pendingText=button.textContent}
      button.disabled=true;button.setAttribute("aria-busy","true");
      if(button.dataset.writeAction===pending.action)button.textContent=pending.label;
    }else if(button.dataset.pendingOriginal){
      button.disabled=button.dataset.pendingOriginal==="disabled";button.textContent=button.dataset.pendingText;
      delete button.dataset.pendingOriginal;delete button.dataset.pendingText;button.removeAttribute("aria-busy");
    }
  });
}
const draftKey=id=>JSON.stringify([tk,isCode()?"code":"docs",isCode()?sl:null,id]);
const threads=()=>tab===-1?[...(cur()?.threads||[]),...(cur()?.slices||[]).flatMap(s=>(s.threads||[]).map(h=>({...h,sliceId:s.id})))]:(isCode()?curSlice()?.threads:cur()?.threads)||[];
const threadScope=id=>{const h=threads().find(item=>item.id===id);return h?.sliceId?{phase:"code",sliceId:h.sliceId}:isCode()?{phase:"code",sliceId:sl}:{phase:"docs"}};
function poll(){
  if(pollPromise){pendingPoll=true;return pollPromise}
  pollPromise=(async()=>{try{
    const response=await fetch("/api/state");if(!response.ok)throw new Error(response.status);
    const next=await response.json();
    if(boardPointer)return;
    if(["TEXTAREA","SELECT"].includes(document.activeElement?.tagName)||dragging||window.getSelection()?.isCollapsed===false){
      $("#connection").textContent="Updates paused while editing or selecting text.";return;
    }
    const unavailable=response.headers?.get("x-landscape-unavailable");
    $("#connection").textContent=unavailable?"Unavailable workspaces: "+decodeURIComponent(unavailable).replace(/\n/g,", "):"";
    if(initialized&&JSON.stringify(next)===JSON.stringify(S))return;
    const firstLoad=!initialized;
    initialized=true;
    S=next;
    if(firstLoad){restoreRoute();return}
    if(tk&&!cur()){$("#detail").close();tk=null}
    if(cur()&&!curSlice())sl=cur().slices[0]?.id??null;
    const active=document.activeElement,contentScroll=$("#content").scrollTop,drawerScroll=$("#drawer").scrollTop,commitsOpen=$("#commit-list")?.open,focusId=active?.id,caret=active?.tagName==="INPUT"?[active.selectionStart,active.selectionEnd]:null;
    render();
    $("#content").scrollTop=contentScroll;$("#drawer").scrollTop=drawerScroll;
    if(commitsOpen&&$("#commit-list"))$("#commit-list").open=true;
    if(focusId){const restored=document.getElementById(focusId);restored?.focus({preventScroll:true});if(caret&&restored?.setSelectionRange)restored.setSelectionRange(...caret)}
  }catch{$("#connection").textContent="Updates unavailable. Retrying."}})().finally(()=>{
    pollPromise=null;
    if(pendingPoll){pendingPoll=false;return poll()}
  });
  return pollPromise;
}
function cardTitle(t){
  return t.proposal?.title||t.artifacts.ticket.content?.split("\n").find(l=>l.trim())?.replace(/^#+\s*/,"")||t.id;
}
function cardSummary(t){
  if(t.board.error||t.proposal?.error)return t.board.error||t.proposal.error;
  const count=[...t.threads,...t.slices.flatMap(s=>s.threads)].filter(h=>h.status!=="resolved").length;
  const parent=t.proposal?(t.proposal.type==="epic"?"Epic":"Ticket")+" · Parent: "+t.proposal.parent:"";
  return [t.board.status==="blocked"?t.board.reason:"",parent,count?count+" open "+(count===1?"thread":"threads"):""].filter(Boolean).join("\n");
}
const canApproveReview=(t,s)=>t.board.status==="review"&&!!s.review?.fingerprint&&!s.review.approved&&!!s.ship?.candidateFingerprint;
// Cleanup removes the worktree of shipped work, so Done reports no missing or pending code approval.
const isDone=t=>t.board.status==="done";
function cardIndicators(t){
  const items=[];
  const slices=t.slices||[];
  if(t.board.status==="blocked"){
    items.push("Blocked");
  }else if(t.board.status==="done"){
    const approval=slices.length&&slices.every(s=>s.ship?.approved)?"Push approved":slices.length&&slices.every(s=>s.review?.approved)?"Review approved":t.docsReview?.approved?"Documents approved":"";
    if(approval)items.push(approval);
  }else{
    if(slices.some(s=>s.ship?.fingerprint&&!s.ship.approved))items.push("Push approval needed");
    else if(slices.some(s=>canApproveReview(t,s)))items.push("Review needed");
    else if(slices.length&&slices.every(s=>s.ship?.approved))items.push("Push approved");
    else if(slices.length&&slices.every(s=>s.review?.approved))items.push("Review approved");
    else if(Object.entries(t.artifacts).some(([key,a])=>key!=="ticket"&&a.fingerprint&&!a.approved&&!(key==="tickets"&&t.proposals?.items?.length===0)))items.push("Document approval needed");
    else if(t.docsReview?.fingerprint&&!t.docsReview.approved)items.push("Document review needed");
    else if(t.board.status==="review"&&slices.some(s=>s.review?.blocker||s.ship?.blocker))items.push("Review blocked");
    else if(t.docsReview?.approved)items.push("Documents approved");
    else items.push("Review not ready");
  }
  const open=[...t.threads,...t.slices.flatMap(s=>s.threads)].filter(h=>h.status!=="resolved");
  if(open.some(h=>h.messages.at(-1)?.role==="agent"))items.push("Agent replied");
  else if(open.some(h=>h.messages.at(-1)?.role==="human"))items.push("Waiting for agent");
  return items;
}
function cardDepth(t){
  let depth=0,parent=t.proposal?.parent;const seen=new Set([t.id]);
  while(parent&&!seen.has(parent)){seen.add(parent);depth++;parent=S.find(x=>x.workspace===t.workspace&&x.id===parent)?.proposal?.parent}
  return depth;
}
function renderBoard(){
  $("#board").innerHTML=COLUMNS.map(([status,label])=>{
    const cards=S.filter(t=>t.board.status===status&&(t.id+" "+cardTitle(t)+" "+workLabel(t)).toLowerCase().includes(boardQuery.toLowerCase())).sort((a,b)=>cardDepth(a)-cardDepth(b)||a.id.localeCompare(b.id));
    return '<section class="column" data-column="'+status+'"><h2>'+label+' <span>'+cards.length+'</span></h2>'+
      (cards.length?cards.map(t=>'<article class="card" draggable="'+(!pendingMoves.has(ticketKey(t)))+'" tabindex="0"'+(pendingMoves.has(ticketKey(t))?' aria-busy="true"':"")+' aria-label="'+esc(t.id+" in "+workLabel(t))+'. Press Space to move this card." data-card="'+esc(ticketKey(t))+'"><button class="card-open" data-t="'+esc(ticketKey(t))+'"><span class="key">'+esc(workLabel(t)+" · "+t.id)+'</span>'+esc(cardTitle(t))+'</button>'+
        (cardIndicators(t).length?'<div class="card-indicators">'+cardIndicators(t).map(label=>'<span>'+esc(label)+'</span>').join("")+'</div>':"")+
        (cardSummary(t)?'<p>'+esc(cardSummary(t))+'</p>':"")+
        (pendingMoves.has(ticketKey(t))?'<p class="move-pending" role="status">Moving to '+esc(pendingMoves.get(ticketKey(t)))+'…</p>':"")+
        '</article>').join(""):'<div class="empty">No work items</div>')+"</section>";
  }).join("");
}
function inboxItems(){
  const items=[];
  for(const t of S){
    if(t.board.status==="done"||t.board.status==="proposed")continue;
    for(const [key,label,which] of [["prd","PRD",1],["requirements","Engineering design",2],["tickets","Proposed work",3]]){
      const a=t.artifacts[key];
      if(a.fingerprint&&!a.approved&&!(key==="tickets"&&t.proposals?.items?.length===0))
        items.push({ticket:ticketKey(t),label:label+(a.vote==="FAIL"?" · Changes requested":" · Approval needed"),tab:which,focus:"artifact-"+key});
    }
    if(t.docsReview.fingerprint&&!t.docsReview.approved)items.push({ticket:ticketKey(t),label:"Document review · Approval needed",tab:2});
    for(const h of t.threads.filter(h=>h.status!=="resolved"))items.push({ticket:ticketKey(t),label:"Feedback · "+h.messages[0]?.body,tab:({"prd":1,"req":2,"tix":3})[h.target.split("|")[0]]??-1,focus:"thread-"+h.id});
    for(const s of t.slices){
      if(s.dirty&&!s.diff.startsWith("# ")&&t.board.status==="review")items.push({ticket:ticketKey(t),label:"Code review · Commit changes before approval",tab:4,slice:s.id});
      if(canApproveReview(t,s))items.push({ticket:ticketKey(t),label:"Code review · Approval needed",tab:4,slice:s.id});
      if(s.ship?.fingerprint&&!s.ship.approved)items.push({ticket:ticketKey(t),label:"Push and PR · Approval needed",tab:4,slice:s.id});
      for(const h of s.threads.filter(h=>h.status!=="resolved"))items.push({ticket:ticketKey(t),label:"Code feedback · "+h.messages[0]?.body,tab:4,slice:s.id,focus:"thread-"+h.id});
    }
  }
  return items;
}
function renderInbox(){
  const items=inboxItems();
  $("#inbox").innerHTML="<h2>Inbox</h2>"+(items.length?items.map(item=>{const t=S.find(t=>ticketKey(t)===item.ticket);return '<button class="inbox-item" data-inbox-ticket="'+esc(item.ticket)+'" data-inbox-tab="'+item.tab+'" data-inbox-slice="'+esc(item.slice||"")+'" data-inbox-focus="'+esc(item.focus||"")+'">'+esc(item.label)+'<small>'+esc(workLabel(t)+" · "+t.id+" · "+cardTitle(t))+"</small></button>"}).join(""):'<p>No pending reviews or feedback.</p>');
  document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("on",b.dataset.view===view));
  $("#board").hidden=view!=="board";$("#board-tools").hidden=view!=="board";$("#inbox").hidden=view!=="inbox";
}
function renderChrome(){
  const t=cur();
  const available=[true,!!t?.artifacts.prd.content,!!t?.artifacts.requirements.content,!!t?.artifacts.tickets.content,!!t?.slices.length,!!t?.slices.length];
  if(tab>=0&&!available[tab])tab=-1;
  $("#modal-title").textContent=t?workLabel(t)+" · "+t.id+" · "+cardTitle(t):"Ticket";
  const parent=t?.proposal?.parent&&S.find(p=>p.workspace===t.workspace&&p.id===t.proposal.parent);
  $("#parent-link").innerHTML=parent?'<button data-t="'+esc(ticketKey(parent))+'">Parent: '+esc(parent.id)+"</button>":"";
  const navButton=(n,i)=>'<button class="'+(i===tab?"on":"")+'" data-tab="'+i+'"'+(i>=0&&!available[i]?' disabled title="Not available yet"':"")+'>'+n+"</button>";
  $("#top").innerHTML=navButton("Overview",-1)+'<span class="nav-label">DOCUMENTS</span>'+TABS.slice(1,4).map((n,i)=>navButton(n,i+1)).join("")+
    '<span class="nav-label">REVIEW</span>'+TABS.slice(4).map((n,i)=>navButton(n,i+4)).join("");
  renderDrawer();
}
function render(){renderBoard();renderInbox();$("#workspace-stats").innerHTML=[["Active work",S.filter(t=>!["done","proposed"].includes(t.board.status)).length],["Ready for review",S.filter(t=>t.board.status==="review").length],["Open conversations",S.filter(t=>t.board.status!=="proposed").reduce((n,t)=>n+t.threads.filter(h=>h.status!=="resolved").length+t.slices.reduce((m,s)=>m+s.threads.filter(h=>h.status!=="resolved").length,0),0)]].map(([label,n])=>'<div class="stat"><strong>'+n+'</strong><span>'+label+'</span></div>').join("");if(cur()){renderChrome();renderContent()}}
const humanBlockers=()=>threads().filter(h=>h.status!=="resolved"&&h.messages[0]?.role==="human");
function renderDrawer(){
  const t=cur();if(!t){$("#drawer").innerHTML="";return}
  const s=curSlice();
  const review=isCode()?s?.review:t.docsReview;
  const vs=isCode()?(s?.votes||[]):t.votes;
  const open=threads().filter(h=>h.status!=="resolved"),resolved=threads().filter(h=>h.status==="resolved");
  const conversations=list=>list.map(h=>'<div class="thread-heading">'+esc(targetLabel(h.target))+'</div>'+threadHtml(h,"drawer-")).join("");
  $("#drawer").innerHTML='<span class="eyebrow">REVIEW & CONVERSATION</span><h3>Conversation</h3><p class="muted">A Grow session can monitor feedback. Replies arrive when the agent is available.</p><label for="general-comment">Message '+(tab===-1?"about this work item":isCode()?"about this work":"about this document")+'</label><textarea id="general-comment" rows="4" placeholder="Ask a question or leave feedback">'+esc(drafts[draftKey("general:"+tab)]||"")+'</textarea><button class="primary" id="send-comment"'+writeAttrs(generalKind(),"send")+'>Post message</button><small class="composer-hint">Ctrl+Enter to send</small><h3>Conversations <span class="count">'+open.length+'</span></h3>'+
    (open.length?conversations(open):'<div class="conversation-empty">'+(resolved.length?"No open conversations.":"No feedback yet.<br>Start the conversation above.")+'</div>')+
    (resolved.length?'<h3>Resolved <span class="count">'+resolved.length+'</span></h3>'+conversations(resolved):"")+
    (tab<1?"":"<h3>Open feedback ("+humanBlockers().length+")</h3><small>Request changes includes this feedback.</small>"+
    "<h3>Review votes</h3>"+vs.map(v=>'<div class="sec"><b>'+esc(v.reviewer)+'</b> <span class="badge '+esc(v.vote||v.verdict)+'">'+esc(v.vote||v.verdict||"Unknown")+"</span>"+
      (v.opinions||[]).map(o=>"<div>• "+esc(typeof o==="string"?o:JSON.stringify(o))+"</div>").join("")+
      (v.findings||[]).map(f=>"<div>"+esc(typeof f==="string"?f:JSON.stringify(f))+"</div>").join("")+
      (v.blockers||[]).map(b=>'<div class="cmt">'+esc(b.target)+" — "+esc(b.comment)+"</div>").join("")+"</div>").join("")+
    (isCode()?"":'<div><button class="fail" id="rc"'+writeAttrs(reviewKind(),"reject")+'>Request changes</button> <button class="pass" id="ok"'+writeAttrs(reviewKind(),"approve")+(!review?.fingerprint?" disabled":"")+'>Approve document review</button></div>')+
    (isCode()&&isDone(t)&&!review?.approved?"":'<p>Review: '+(review?.approved?"approved":"not approved")+"</p>"+
    (review?.blocker?'<p class="error">'+esc(review.blocker)+"</p>":"")));
  applyPending();
}
function threadHtml(h,prefix=""){
  const res=h.status==="resolved";
  const last=h.messages.at(-1),state=res?"Resolved":last?.role==="agent"?"Agent replied":"No agent reply yet";
  return '<div id="'+prefix+'thread-'+esc(h.id)+'" class="cmt thread'+(res?" done":"")+'"><small>'+state+'</small>'+(isOutdated(h)?'<small>Original text</small><pre>'+esc(h.anchor)+"</pre>":"")+h.messages.map(m=>'<div class="msg"><b>'+esc(m.author)+'</b> <small>'+esc(m.at)+"</small><pre>"+esc(m.body)+"</pre></div>").join("")+
    (res?"":'<textarea rows="2" aria-label="Reply to '+esc(targetLabel(h.target))+'" data-reply="'+esc(h.id)+'" placeholder="Write a reply...">'+esc(drafts[draftKey("r:"+h.id)]||"")+'</textarea><button data-send-reply="'+esc(h.id)+'"'+writeAttrs("thread:"+h.id,"reply")+'>Send reply</button>')+
    '<button data-res="'+esc(h.id)+'" data-to="'+(res?"0":"1")+'"'+writeAttrs("thread:"+h.id,"resolve")+'>'+(res?"Reopen":"Resolve")+"</button></div>";
}
const threadsAt=(target,anchor)=>threads().filter(h=>h.target===target&&(h.anchor===undefined||h.anchor===anchor)).map(h=>threadHtml(h)).join("");
function generalThreads(...targets){
  const html=targets.map(target=>threadsAt(target)).join("");
  return html&&'<section class="general-threads"><h3>General conversation</h3>'+html+"</section>";
}
function targetLabel(target){
  const m=target.match(/^([^|]+)\|L(\d+)(?:-L(\d+))?$/);
  const names={work:"Work item",ticket:"Work brief",ctx:"Context",prd:"PRD",req:"Engineering design",tix:"Proposed work"};
  if(target==="slice")return "Work feedback";
  if(target.endsWith("|general"))return (names[target.split("|")[0]]||"Document")+" feedback";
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
  if(isCode()||h.sliceId){const slice=h.sliceId?cur()?.slices.find(s=>s.id===h.sliceId):curSlice();return !slice||diffLines(slice).find(l=>l.ref===h.target)?.text!==h.anchor}
  const match=h.target.match(/^([^|]+)\|L(\d+)(?:-L(\d+))?$/);
  return !match||docAnchor(match[1],+match[2],+(match[3]||match[2]))!==h.anchor;
}
const docMode=docKey=>docModes[JSON.stringify([tk,docKey])]??"rendered";
function markdownPreview(text){
  if(typeof marked==="undefined"||typeof DOMPurify==="undefined")return '<p class="error">Markdown preview is unavailable. Use source view.</p>';
  const renderer=new marked.Renderer();
  renderer.image=({text:alt})=>esc(alt||"[image]");
  const html=marked.parse(text,{renderer});
  return DOMPurify.sanitize(html,{ALLOWED_TAGS:["a","p","h1","h2","h3","h4","h5","h6","ul","ol","li","code","pre","strong","em","del","blockquote","table","thead","tbody","tr","th","td","hr","br","span"],ALLOWED_ATTR:["href","title"],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false});
}
function md(text,docKey){
  if(!text)return "<i>Not available.</i>";
  const mode=docMode(docKey);
  const toggle='<div class="doc-view-actions"><button data-doc-view="'+esc(docKey)+'" data-mode="'+(mode==="source"?"rendered":"source")+'">'+(mode==="source"?"Rendered view":"Source and comments")+'</button></div>';
  if(mode==="rendered")return toggle+'<div class="sec markdown">'+markdownPreview(text)+"</div>";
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
      out+='<small>Comment on '+(selection.start===selection.end?"line "+selection.start:"lines "+selection.start+"–"+selection.end)+'</small><textarea rows="2" data-active-comment aria-label="Line comment" placeholder="Write your feedback..." data-doc-comment="'+esc(docKey)+'" data-d="'+esc(id)+'">'+esc(drafts[draftKey(id)]||"")+'</textarea><button class="primary" data-send-inline="document"'+writeAttrs(inlineKind(),"send")+'>Post line comment</button>';
    }
  }
  return toggle+out+"</div>";
}
function renderContent(){
  const t=cur(),c=$("#content");if(!t){c.innerHTML="<i>No tickets in .landscape/</i>";return}
  const s=curSlice();
  if(tab===-1)c.innerHTML=overviewHtml(t,s);
  else if(tab===0)c.innerHTML=overviewHtml(t,s);
  else if(tab===1)c.innerHTML='<small>Choose Source and comments to comment on lines. Shift-click to select a range.</small>'+artifact("prd","PRD","prd")+generalThreads("prd|general");
  else if(tab===2)c.innerHTML='<small>Choose Source and comments to comment on lines. Shift-click to select a range.</small>'+artifact("requirements","Engineering requirements and design","req")+generalThreads("req|general");
  else if(tab===3)c.innerHTML='<small>Choose Source and comments to comment on lines. Shift-click to select a range.</small>'+(t.proposals?.items?.length?'<h3>Child work</h3>'+t.proposals.items.map(p=>'<button data-t="'+esc(ticketKey({workspace:t.workspace,id:p.id}))+'">'+esc(p.id+" · "+p.proposal.title)+"</button> ").join(""):"")+artifact("tickets","Proposed tickets and epics","tix")+generalThreads("tix|general");
  else if(tab===4)c.innerHTML=s?diffHtml(s):"<i>No work prepared.</i>";
  else c.innerHTML="<h3>Checklist</h3>"+checklistHtml(t)+"<h3>Verification</h3>"+(s?.verification?'<div class="sec markdown">'+markdownPreview(s.verification)+"</div>":"<p>No verification recorded.</p>");
  if(tab===4&&s&&!s.diff.startsWith("# "))updateReviewedMarkers(s);
  applyPending();
}
function checklistHtml(t){
  const items=(t.checklist||[]).filter(item=>!sl||!item.sliceId||item.sliceId===sl);
  return items.length?'<ul class="checklist">'+items.map(item=>'<li><span class="status-label">'+esc(item.status||"UNKNOWN")+'</span><span>'+esc(item.item)+'</span></li>').join("")+"</ul>":"<p>No checklist recorded.</p>";
}
function overviewHtml(t,s){
  const open=threads().filter(h=>h.status!=="resolved").length;
  const votes=s?.votes||[];
  return '<div class="overview"><section class="overview-main"><h3>Work brief</h3>'+md(t.artifacts.ticket.content,"ticket")+(t.docs.context?'<h3>Context</h3>'+md(t.docs.context,"ctx"):"")+'<p class="eyebrow">WORK</p><h3>'+esc(s?.title||"No work prepared yet")+'</h3><p class="intent">'+esc(s?.intent||"No work intent recorded.")+'</p>'+
    '<h3>Checklist</h3>'+checklistHtml(t)+generalThreads("work|general","ticket|general")+'</section><aside class="overview-status"><h3>Review status</h3><dl><div><dt>Board</dt><dd>'+esc(t.board?.status||"Unknown")+'</dd></div>'+(t.board?.status==="blocked"&&t.board.reason?'<div><dt>Blocker</dt><dd>'+esc(t.board.reason)+'</dd></div>':"")+'<div><dt>Review</dt><dd>'+esc(s?.review?.approved?"Approved":isDone(t)?"No action needed":s?.review?.blocker||"Not approved")+'</dd></div>'+pullRequestRow(s?.pullRequest?.url)+'<div><dt>Open conversations</dt><dd>'+open+'</dd></div></dl>'+
    '<h4>Agent reviews</h4>'+(votes.length?'<ul class="vote-list">'+votes.map(v=>'<li><span>'+esc(v.reviewer)+'</span><strong>'+esc(v.vote||v.verdict||"Unknown")+'</strong></li>').join("")+"</ul>":"<p>No agent reviews recorded.</p>")+'</aside></div>';
}
function artifact(key,label,docKey){
  const a=cur().artifacts[key];
  return '<h3 id="artifact-'+key+'">'+label+"</h3>"+(a.error?'<p class="error">'+esc(a.error)+"</p>":"")+md(a.content,docKey)+'<button data-approve="'+key+'"'+writeAttrs("artifact:"+key,"approve")+(a.fingerprint?"":" disabled")+'>Approve '+label+'</button> <button data-reject="'+key+'"'+writeAttrs("artifact:"+key,"reject")+'>Request Changes</button> <small>'+(a.approved?"Approved":a.vote==="FAIL"?"Changes requested":"Not approved")+"</small>";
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
function diffFiles(s){
  const files=[],patches=s.diff.split(/(?=^diff --git )/m).filter(part=>part.startsWith("diff --git "));
  for(const line of diffLines(s)){
    if(line.kind==="file")files.push({path:line.text,lines:[],patch:patches[files.length]||""});
    else if(files.length)files[files.length-1].lines.push(line);
  }
  return files;
}
const fileKey=path=>JSON.stringify([tk,sl,path]);
const reviewedKey=path=>"landscape.reviewed.v1:"+fileKey(path);
const generatedFile=path=>/(^|\/)(vendor\/|package-lock\.json$|yarn\.lock$|pnpm-lock\.yaml$|[^/]*\.verified\.[^/]+$)/i.test(path);
async function fileFingerprint(file){
  const bytes=new TextEncoder().encode(file.patch);
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  const fingerprint=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  fileFingerprints.set(file.patch,fingerprint);
  return fingerprint;
}
function knownReviewed(file){
  const fingerprint=fileFingerprints.get(file.patch);
  try{return !!fingerprint&&localStorage.getItem(reviewedKey(file.path))===fingerprint}catch{return false}
}
// Reviewed marking is the only control that collapses or expands a file.
function showReviewed(button,reviewed){
  button.setAttribute("aria-pressed",String(reviewed));
  button.textContent=reviewed?"Reviewed":"Mark reviewed";
  button.closest(".diff-file").querySelector(".diff-body").hidden=reviewed;
}
async function updateReviewedMarkers(s){
  const files=diffFiles(s),scope=JSON.stringify([tk,sl]);
  await Promise.all(files.map(async(file,i)=>{
    const button=document.querySelector('[data-review-file="'+i+'"]');
    if(!button)return;
    try{
      const fingerprint=await fileFingerprint(file);
      if(!button.isConnected||scope!==JSON.stringify([tk,sl]))return;
      const reviewed=localStorage.getItem(reviewedKey(file.path))===fingerprint;
      button.dataset.fingerprint=fingerprint;
      showReviewed(button,reviewed);
      button.disabled=false;
    }catch{if(button.isConnected){button.textContent="Review status unavailable";button.disabled=true}}
  }));
  if(scope!==JSON.stringify([tk,sl]))return;
  const count=document.querySelectorAll('[data-review-file][aria-pressed="true"]').length;
  const progress=$("#review-progress");if(progress)progress.textContent=count+" of "+files.length+" files reviewed · Saved in this browser";
  applyFileFilters();
}
function applyFileFilters(){
  const query=fileQuery.toLowerCase();
  document.querySelectorAll(".diff-file").forEach(section=>{
    const reviewed=section.querySelector("[data-review-file]")?.getAttribute("aria-pressed")==="true";
    const generated=generatedFile(section.dataset.filePath);
    const visible=section.dataset.filePath.toLowerCase().includes(query)&&(fileFilter==="all"||(fileFilter==="generated"&&generated)||(fileFilter==="source"&&!generated)||(fileFilter==="unreviewed"&&!reviewed));
    section.hidden=!visible;
    const link=document.querySelector('[data-jump-file="'+section.id.slice("diff-file-".length)+'"]');if(link)link.hidden=!visible;
  });
}
function diffHtml(s){
  const top=shipHtml(s)+generalThreads("slice");
  if(s.diff.startsWith("# "))return top+'<pre class="error">'+esc(s.diff)+"</pre>";
  const files=diffFiles(s);
  let out=top+(s.dirty?'<p class="notice">This diff includes uncommitted changes.'+(isDone(cur())?"":" Commit them before approving the review.")+'</p>':"");
  if(s.untracked?.length)out+='<p>Untracked files are listed below. Stage them to show their contents in the diff.</p><ul>'+s.untracked.map(file=>'<li>'+esc(file)+'</li>').join("")+'</ul>';
  if(s.commits?.length)out+='<details id="commit-list"><summary>Commits ('+s.commits.length+')</summary>'+s.commits.map(c=>'<div class="commit"><code>'+esc(c.hash.slice(0,7))+'</code> '+esc(c.subject)+'</div>').join("")+'</details>';
  if(!files.length)return out+"<p>No changes to show.</p>";
  out+='<div class="changes-heading"><div><h3>Changes</h3><p id="review-progress">Checking review status…</p></div><span>'+files.length+' files</span></div>'+
    '<div class="review-layout"><nav class="file-nav" aria-label="Changed files"><h4>Changed files</h4><label for="file-search">Find a file</label><input id="file-search" type="search" placeholder="Filter files" value="'+esc(fileQuery)+'"><label for="file-filter">Show</label><select id="file-filter">'+[["all","All files"],["source","Source and tests"],["generated","Generated"],["unreviewed","Not reviewed"]].map(([value,label])=>'<option value="'+value+'"'+(fileFilter===value?" selected":"")+'>'+label+'</option>').join("")+'</select>'+
    files.map((file,i)=>'<button data-jump-file="'+i+'" title="'+esc(file.path)+'">'+esc(file.path)+(generatedFile(file.path)?'<small>Generated</small>':"")+"</button>").join("")+'</nav><div class="file-diffs">';
  files.forEach((file,i)=>{
    const reviewed=knownReviewed(file),fingerprint=fileFingerprints.get(file.patch);
    out+='<section class="diff-file" data-file-path="'+esc(file.path)+'" id="diff-file-'+i+'"><div class="diff-file-header"><h4>'+esc(file.path)+'</h4>'+(generatedFile(file.path)?'<small>Generated</small>':"")+
      '<button class="review-file" data-review-file="'+i+'" aria-pressed="'+reviewed+'"'+(fingerprint?' data-fingerprint="'+fingerprint+'">'+(reviewed?"Reviewed":"Mark reviewed"):' disabled>Checking…')+'</button></div><div class="diff-body"'+(reviewed?" hidden":"")+'>';
    if(!file.lines.length)out+='<p class="diff-empty">File contents are not shown in this diff.</p>';
    for(const l of file.lines){
      if(l.kind==="hunk"){out+='<div class="ln hunk">'+esc(l.text)+"</div>";continue}
      out+='<div class="ln '+l.cls+'"><button class="n" data-ref="'+esc(l.ref)+'" data-anchor="'+esc(l.text)+'" aria-label="Comment on '+esc(l.ref)+'">'+l.num+"</button><span>"+esc(l.text)+"</span></div>"+threadsAt(l.ref,l.text);
      if(editing?.ref===l.ref)out+='<div class="inline-composer"><textarea rows="2" id="ed" aria-label="Code line comment" data-ref="'+esc(l.ref)+'" placeholder="Write your feedback...">'+esc(drafts[draftKey(l.ref)]||"")+'</textarea><button class="primary" data-send-inline="code"'+writeAttrs(inlineKind(),"send")+'>Post line comment</button></div>';
    }
    out+="</div></section>";
  });
  return out+"</div></div>";
}
function shipHtml(s){
  const ship=s.ship,draft=ship?.draft;
  return '<section class="ship-review"><h3>Push and pull request</h3><dl><div><dt>Repository</dt><dd>'+esc(ship?.remote||s.repo||"Not specified")+'</dd></div><div><dt>Branch</dt><dd>'+esc(s.branch||"Not specified")+'</dd></div><div><dt>Base</dt><dd>'+esc(s.base||"main")+'</dd></div>'+pullRequestRow(s.pullRequest?.url)+
    (draft?'<div><dt>PR status</dt><dd>'+(draft.draft?"Draft":"Ready for review")+'</dd></div>':"")+'</dl>'+
    (draft?'<h4>'+esc(draft.title)+'</h4><div class="sec markdown">'+markdownPreview(draft.body)+'</div>':'<p>No pull request draft has been prepared.</p>')+
    '<p class="muted">Approval accepts this review and permits the agent to push this branch and create this pull request. It does not merge the pull request.</p>'+
    '<div class="ship-actions"><button class="fail" id="rc"'+writeAttrs(reviewKind(),"reject")+'>Request changes</button> <button class="pass" id="approve-ship"'+writeAttrs(reviewKind(),"approve")+(!s.review?.fingerprint||!ship?.candidateFingerprint||ship.approved||cur()?.board.status==="done"?" disabled":"")+'>Approve and push PR</button><span>'+(ship?.approved?"Approved":isDone(cur())?"No action needed":esc(ship?.blocker||"Not approved"))+'</span></div></section>';
}
async function post(path,body,kind,action,label){
  const key=writeKey(kind),ticket=tk;
  if(pendingWrites.has(key))return false;
  const error=$("#modal-error"),status=$("#modal-status");error.textContent="";status.textContent="Saving…";
  pendingWrites.set(key,{action,label,ticket});applyPending();
  try{
    const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({workspace:cur()?.workspace,ticket:cur()?.id,sliceId:isCode()?sl:undefined,phase:isCode()?"code":"docs",...body})});
    if(!r.ok){if(tk===ticket)error.textContent="Save failed: "+await r.text();return false}
    await poll();
    return true;
  }catch{if(tk===ticket)error.textContent="Save failed. Check the connection and try again.";return false}
  finally{
    pendingWrites.delete(key);applyPending();
    if(tk===ticket)status.textContent=[...pendingWrites.values()].some(p=>p.ticket===ticket)?"Saving…":error.textContent?"":"Saved.";
  }
}
async function sendGeneralComment(){
  const input=$("#general-comment"),raw=input.value,value=raw.trim();if(!value)return;
  const key=draftKey("general:"+tab),scope=JSON.stringify([tk,sl,tab]);
  const target=generalTarget();
  if(await post("/api/thread",{target,body:value},generalKind(),"send","Posting…")){
    if(drafts[key]===raw)delete drafts[key];
    if(scope===JSON.stringify([tk,sl,tab])){input.blur();await poll();renderDrawer()}
  }
}
async function sendReply(id,input){
  if(!input)return;const raw=input.value,value=raw.trim(),key=draftKey("r:"+id),scope=JSON.stringify([tk,sl,tab]);if(!value)return;
  if(await post("/api/thread",{threadId:id,body:value,...threadScope(id)},"thread:"+id,"reply","Sending…")){
    if(drafts[key]===raw)delete drafts[key];
    if(scope===JSON.stringify([tk,sl,tab])){input.blur();await poll();renderDrawer();renderContent()}
  }
}
async function sendInlineComment(t){
  if(!t)return;const raw=t.value,v=raw.trim();if(!v)return;
  const scope=JSON.stringify([tk,sl,tab]),key=draftKey(t.id==="ed"?t.dataset.ref:t.dataset.d);
  const body=t.id==="ed"?{target:t.dataset.ref,anchor:editing?.anchor,body:v}:{target:selection.doc+"|L"+selection.start+(selection.end>selection.start?"-L"+selection.end:""),anchor:docAnchor(selection.doc,selection.start,selection.end),body:v};
  t.blur();
  if(await post("/api/thread",body,inlineKind(),"send","Posting…")){
    if(drafts[key]===raw)delete drafts[key];
    if(scope===JSON.stringify([tk,sl,tab])){editing=null;selection=null;renderDrawer();renderContent()}
  }
}
document.addEventListener("selectionchange",()=>{if(!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName)&&window.getSelection()?.isCollapsed)poll()});
document.addEventListener("pointerdown",e=>{if(e.target.closest?.("[data-t]"))boardPointer=true},true);
window.addEventListener("pointerup",()=>{if(boardPointer)setTimeout(()=>{boardPointer=false;poll()},0)},true);
window.addEventListener("pointercancel",()=>{if(boardPointer){boardPointer=false;poll()}},true);
window.addEventListener("blur",()=>{if(boardPointer){boardPointer=false;poll()}});
document.addEventListener("focusout",e=>{
  if(keyboardDrag?.id===e.target.dataset.card){
    keyboardDrag=null;dragging=false;$("#board-status").textContent="Move cancelled.";poll();
  }else if(["INPUT","TEXTAREA","SELECT"].includes(e.target.tagName))poll();
});
document.addEventListener("click",e=>{
  const t=e.target.closest?.("button")||e.target;
  const inbox=t.closest?.("[data-inbox-ticket]"),open=t.closest?.("[data-t]");
  if(inbox){tk=inbox.dataset.inboxTicket;$("#modal-status").textContent="";$("#modal-error").textContent="";sl=inbox.dataset.inboxSlice||cur().slices[0]?.id||null;tab=+inbox.dataset.inboxTab;editing=null;selection=null;const focus=inbox.dataset.inboxFocus;if(focus?.startsWith("thread-")){const h=cur().threads.find(x=>x.id===focus.slice(7));if(h)docModes[JSON.stringify([tk,h.target.split("|")[0]])]="source"}render();if(!$("#detail").open)$("#detail").showModal();saveRoute();if(focus){const el=document.getElementById(focus);(el&&!el.closest(".diff-body[hidden]")?el:document.getElementById("drawer-"+focus))?.scrollIntoView({block:"center"})}}
  else if(open){tk=open.dataset.t;$("#modal-status").textContent="";$("#modal-error").textContent="";sl=cur().slices[0]?.id??null;tab=-1;editing=null;selection=null;render();if(!$("#detail").open)$("#detail").showModal();saveRoute()}
  else if(t.dataset.view){view=t.dataset.view;renderInbox();saveRoute()}
  else if(t.id==="close")$("#detail").close();
  else if(t.id==="theme"||t.hasAttribute("data-theme-toggle")){const dark=document.documentElement.dataset.theme!=="dark";setTheme(dark?"dark":"light");try{localStorage.setItem("landscape.theme",dark?"dark":"light")}catch{}}
  else if(t.dataset.tab){tab=+t.dataset.tab;editing=null;selection=null;render();saveRoute()}
  else if(t.dataset.jumpFile!==undefined)document.getElementById("diff-file-"+t.dataset.jumpFile)?.scrollIntoView({block:"start"});
  else if(t.dataset.reviewFile!==undefined){
    const file=diffFiles(curSlice())[+t.dataset.reviewFile];
    if(file&&t.dataset.fingerprint)try{
      const reviewed=t.getAttribute("aria-pressed")!=="true";
      if(reviewed)localStorage.setItem(reviewedKey(file.path),t.dataset.fingerprint);
      else localStorage.removeItem(reviewedKey(file.path));
      showReviewed(t,reviewed);
      // Keep the header in view when a reader collapses a file from far down it.
      t.closest(".diff-file").scrollIntoView({block:"nearest"});
      updateReviewedMarkers(curSlice());
    }catch{$("#modal-error").textContent="Review status could not be saved in this browser."}
  }
  else if(t.dataset.docView){docModes[JSON.stringify([tk,t.dataset.docView])]=t.dataset.mode;selection=null;renderContent()}
  else if(t.id==="send-comment")sendGeneralComment();
  else if(t.id==="approve-ship")post("/api/approve-and-ship",{reviewFingerprint:curSlice()?.review?.fingerprint,shipFingerprint:curSlice()?.ship?.candidateFingerprint},reviewKind(),"approve","Saving approval…");
  else if(t.dataset.sendReply)sendReply(t.dataset.sendReply,t.closest(".thread").querySelector("[data-reply]"));
  else if(t.dataset.sendInline)sendInlineComment(t.dataset.sendInline==="code"?$("#ed"):$("[data-active-comment]"));
  else if(t.dataset.doc&&t.dataset.line){
    const n=+t.dataset.line,first=e.shiftKey&&selection?.doc===t.dataset.doc?selection.first:n;
    const old=selection&&draftKey("line:"+selection.doc+":"+selection.start+":"+selection.end);
    const next={doc:t.dataset.doc,first,start:Math.min(first,n),end:Math.max(first,n)},key=draftKey("line:"+next.doc+":"+next.start+":"+next.end);
    if(e.shiftKey&&old&&drafts[old]&&!drafts[key]){drafts[key]=drafts[old];delete drafts[old]}
    selection=next;renderContent();$("[data-active-comment]")?.focus()
  }
  else if(t.dataset.ref!==undefined&&t.classList.contains("n")){editing={ref:t.dataset.ref,anchor:t.dataset.anchor};renderContent();$("#ed")?.focus()}
  else if(t.dataset.res)post("/api/thread",{threadId:t.dataset.res,resolved:t.dataset.to==="1",...threadScope(t.dataset.res)},"thread:"+t.dataset.res,"resolve","Saving…");
  else if(t.dataset.approve){const key=t.dataset.approve;post("/api/approve",{artifact:key,fingerprint:cur().artifacts[key].fingerprint},"artifact:"+key,"approve","Saving approval…")}
  else if(t.dataset.reject)post("/api/approve",{artifact:t.dataset.reject,vote:"FAIL"},"artifact:"+t.dataset.reject,"reject","Saving…");
  else if(t.id==="rc"||t.id==="ok")submit(t.id==="ok"?"PASS":"FAIL");
});
$("#detail").addEventListener("close",()=>{if($("#detail").open)return;const previous=tk;tk=null;sl=null;editing=null;selection=null;renderBoard();renderInbox();saveRoute();Array.from(document.querySelectorAll(view==="board"?"[data-t]":"[data-inbox-ticket]")).find(button=>(view==="board"?button.dataset.t:button.dataset.inboxTicket)===previous)?.focus()});
async function move(ticket,status,expected){
  if(pendingMoves.has(ticket)||status===expected)return;
  const error=$("#board-error");error.textContent="";
  const label=COLUMNS.find(column=>column[0]===status)?.[1]||status;
  const focused=document.activeElement?.dataset.card===ticket;
  pendingMoves.set(ticket,label);renderBoard();
  if(focused)Array.from(document.querySelectorAll("[data-card]")).find(card=>card.dataset.card===ticket)?.focus();
  try{
    const item=S.find(t=>ticketKey(t)===ticket);
    if(!item)throw new Error("Work item is unavailable");
    const r=await fetch("/api/board",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({workspace:item.workspace,ticket:item.id,status,expected})});
    if(!r.ok)error.textContent="Move failed: "+await r.text();
    await poll();
  }catch{error.textContent="Move failed. Check the connection and try again."}
  finally{
    const restore=document.activeElement?.dataset.card===ticket;
    pendingMoves.delete(ticket);renderBoard();
    if(restore)Array.from(document.querySelectorAll("[data-card]")).find(card=>card.dataset.card===ticket)?.focus();
    $("#board-status").textContent=error.textContent||"Move saved.";
  }
}
document.addEventListener("dragstart",e=>{
  const card=e.target.closest?.("[data-card]");if(!card)return;
  if(pendingMoves.has(card.dataset.card)){e.preventDefault();return}
  const ticket=S.find(t=>ticketKey(t)===card.dataset.card);if(!ticket)return;
  dragging=true;e.dataTransfer.setData("text/plain",JSON.stringify({ticket:ticketKey(ticket),expected:ticket.board.status}));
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
  if(e.target.id==="file-filter"){fileFilter=e.target.value;applyFileFilters()}
});
document.addEventListener("input",e=>{
  const t=e.target;
  if(t.id==="board-search"){boardQuery=t.value;renderBoard()}
  else if(t.id==="file-search"){fileQuery=t.value;applyFileFilters()}
  else if(t.id==="general-comment")drafts[draftKey("general:"+tab)]=t.value;
  else if(t.dataset.reply)drafts[draftKey("r:"+t.dataset.reply)]=t.value;
  else if(t.dataset.d)drafts[draftKey(t.dataset.d)]=t.value;
  else if(t.id==="ed")drafts[draftKey(t.dataset.ref)]=t.value;
});
document.addEventListener("keydown",e=>{
  const card=e.target.closest?.("[data-card]");
  if(!card||e.target!==card||pendingMoves.has(card.dataset.card))return;
  const status=$("#board-status");
  if(!keyboardDrag&&(e.key===" "||e.key==="Enter")){
    const ticket=S.find(item=>ticketKey(item)===card.dataset.card);
    if(!ticket)return;
    e.preventDefault();dragging=true;keyboardDrag={id:ticketKey(ticket),expected:ticket.board.status,index:COLUMNS.findIndex(c=>c[0]===ticket.board.status)};
    status.textContent="Card selected. Use left and right arrows to choose a status. Press Enter to move or Escape to cancel.";
  }else if(keyboardDrag?.id===card.dataset.card){
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();keyboardDrag.index=Math.max(0,Math.min(COLUMNS.length-1,keyboardDrag.index+(e.key==="ArrowLeft"?-1:1)));
      status.textContent="Target: "+COLUMNS[keyboardDrag.index][1]+". Press Enter to move or Escape to cancel.";
    }else if(e.key==="Escape"){
      e.preventDefault();keyboardDrag=null;dragging=false;status.textContent="Move cancelled.";poll();
    }else if(e.key==="Enter"||e.key===" "){
      e.preventDefault();const {id,expected,index}=keyboardDrag;keyboardDrag=null;dragging=false;
      status.textContent="Moving card to "+COLUMNS[index][1]+".";
      if(COLUMNS[index][0]!==expected)move(id,COLUMNS[index][0],expected);else poll();
    }
  }
});
document.addEventListener("keydown",async e=>{
  const t=e.target;if(t.tagName!=="TEXTAREA")return;
  if(e.key==="Escape"&&t.id==="ed"){delete drafts[draftKey(t.dataset.ref)];editing=null;renderContent()}
  else if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();
    if(t.id==="general-comment"){await sendGeneralComment();return}
    if(t.dataset.reply){await sendReply(t.dataset.reply,t);return}
    await sendInlineComment(t);
  }
});
async function submit(vote){
  const blockers=vote==="FAIL"?humanBlockers().map(h=>({id:h.id,target:h.target,severity:"blocker",rule:"human-review",comment:h.messages[0].body})):[];
  const fingerprint=(isCode()?curSlice()?.review:cur()?.docsReview)?.fingerprint;
  await post("/api/review",{vote,blockers,fingerprint},reviewKind(),vote==="PASS"?"approve":"reject",vote==="PASS"?"Saving approval…":"Saving…");
}
function setTheme(theme){
  document.documentElement.dataset.theme=theme;
  const label=theme==="dark"?"Switch to light mode":"Switch to dark mode";
  const icon=theme==="dark"?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>':'<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>';
  document.querySelectorAll("#theme,[data-theme-toggle]").forEach(button=>{button.setAttribute("aria-label",label);button.title=label;button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icon+"</svg>"});
}
try{setTheme(localStorage.getItem("landscape.theme")==="dark"?"dark":"light")}catch{setTheme("light")}
poll();setInterval(poll,3000);
