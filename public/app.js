
let FEE=6;
const S={events:[],cats:[],areas:[],catObjs:[],areaObjs:[]};
const TOK="kasi-token",ORD="kasi-orders",COLS=["#FFC83D","#9BE3C4","#FF9EC4","#B7C9FF"];
const ss=k=>{try{return sessionStorage.getItem(k)}catch(e){return null}};
const ls=k=>{try{return JSON.parse(localStorage.getItem(k)||"[]")}catch(e){return[]}};
async function api(path,o={}){
const h={};if(o.body)h["Content-Type"]="application/json";
const t=ss(TOK);if(t&&path.startsWith("/admin/"))h.Authorization="Bearer "+t;
let r;try{r=await fetch("/api"+path,{method:o.method||"GET",headers:h,body:o.body?JSON.stringify(o.body):undefined})}catch(e){throw new Error("Cannot reach the server. Is the backend running?")}
if(r.status===204)return null;
let j={};try{j=await r.json()}catch(e){}
if(!r.ok){if(r.status===401&&path!=="/admin/login"){try{sessionStorage.removeItem(TOK)}catch(e){}}throw new Error(j.error||"Something went wrong. Please try again.")}
return j}
const sast=iso=>{const s=new Date(new Date(iso).getTime()+72e5).toISOString();return[s.slice(0,10),s.slice(11,16)]};
const norm=(e,i)=>{const[d,tm]=sast(e.startsAt);return{id:e.id,t:e.title,act:e.featuring||"",cat:e.category,area:e.area,venue:e.venue,d,tm,desc:e.description,img:e.poster||"",c:COLS[i%4],status:e.status,organiser:e.organiser||"",tiers:e.tiers.map(t=>({id:t.id,n:t.name,p:t.priceCents/100,rem:t.remaining,cap:t.capacity,sold:t.sold}))}};
async function load(admin){const[m,ev]=await Promise.all([api("/meta"),api(admin?"/admin/events":"/events")]);
S.catObjs=m.categories;S.areaObjs=m.areas;S.cats=m.categories.map(c=>c.name);S.areas=m.areas.map(a=>a.name);FEE=m.feeCents/100;S.mode=m.paymentsMode;S.methods=m.methods||[];S.events=ev.map(norm)}
const EV=()=>S.events;
const fmt=n=>n===0?"Free":"R"+n.toLocaleString("en-ZA");
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dt=d=>new Date(d+"T00:00:00");
const left=(e,i)=>e.tiers[i].rem;
const totalLeft=e=>e.tiers.reduce((a,t)=>a+t.rem,0);
const minP=e=>Math.min(...e.tiers.map(t=>t.p));
function qr(code){const q=qrcode(0,"M");q.addData(code);q.make();return q.createSvgTag({cellSize:1,margin:0,scalable:true}).replace("<svg ",`<svg role="img" aria-label="Ticket QR code ${esc(code)}" style="width:100%;display:block" `)}
const WA="";// put your WhatsApp number here like 27821234567 to show the contact button
const HUES=[[330,265],[20,330],[265,200],[45,350],[160,265],[200,320]];
const bg=e=>{if(e.img)return `background:#1A0F2B url(${e.img}) center/cover`;let h=0;for(const ch of String(e.id))h=(h*31+ch.charCodeAt(0))>>>0;const[a,b]=HUES[h%HUES.length];
return `background:radial-gradient(circle at 76% 20%,hsla(${a},95%,62%,.9),transparent 46%),radial-gradient(circle at 12% 82%,hsla(${b},90%,52%,.8),transparent 56%),repeating-linear-gradient(115deg,rgba(255,255,255,.05) 0 2px,transparent 2px 14px),#160A28`};
const pi=e=>e.img?"":`<i class="pi">${esc((e.act||e.t||"").split(" ").slice(0,2).join(" "))}</i>`;
const cd=e=>{const ms=new Date(e.d+"T"+(e.tm||"00:00"))-Date.now();if(ms<=0)return "Happening now";const h=Math.floor(ms/36e5),d=Math.floor(h/24);return d>=2?`In ${d} days`:d===1?"Tomorrow":h>=1?`In ${h} hours`:"Starting soon"};
const shrink=f=>new Promise((ok,no)=>{const r=new FileReader();r.onerror=no;r.onload=()=>{const im=new Image();im.onerror=no;im.onload=()=>{const s=Math.min(1,640/im.width),c=document.createElement("canvas");c.width=im.width*s;c.height=im.height*s;c.getContext("2d").drawImage(im,0,0,c.width,c.height);ok(c.toDataURL("image/jpeg",.72))};im.src=r.result};r.readAsDataURL(f)});
function card(e){const l=totalLeft(e),d=dt(e.d);
return `<a class="pc" href="#event-${e.id}" style="${bg(e)}">${pi(e)}<span class="pd"><b>${d.getDate()}</b>${d.toLocaleDateString("en-ZA",{month:"short"})}</span>${l<30?`<span class="pl">${l?`Only ${l} left`:"Sold out"}</span>`:""}
<div class="pt"><span class="tag">${esc(e.cat)}</span><h3>${esc(e.t)}</h3>${e.act?`<div class="pa">Featuring ${esc(e.act)}</div>`:""}<div class="pm">${esc(e.venue)}, ${esc(e.area)}</div><div class="pp">${l?"From "+fmt(minP(e)):"Sold out"}</div></div></a>`}
let F={q:"",cat:"All",area:""};
function home(){
F.day=F.day||"";
const upc=EV().filter(e=>new Date(e.d+"T"+e.tm)>Date.now()-108e5&&totalLeft(e)>0).sort((a,b)=>a.d.localeCompare(b.d)),up=upc[0];
const days=[...Array(10)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()+i);return d.toLocaleDateString("en-CA")});
const feat=e=>`<a class="hero2" href="#event-${e.id}" style="${bg(e)}">${pi(e)}<div class="hc"><span class="cd">${cd(e)}</span><h1>${esc(e.t)}</h1><p class="lead" style="color:#EFE6FA;margin-bottom:16px">${e.act?`<b style="color:#F6C6E2">Featuring ${esc(e.act)}</b><br>`:""}${esc(e.venue)}, ${esc(e.area)}</p><span class="btn">Get tickets from ${fmt(minP(e))}</span></div></a>`;
const row=e=>`<a class="row2" href="#event-${e.id}"><span class="th" style="${bg(e)}"></span><div><b>${esc(e.t)}</b><div class="meta">${esc(e.venue)}, ${esc(e.area)}<br>${dt(e.d).toLocaleDateString("en-ZA",{weekday:"short",day:"numeric",month:"short"})}, ${e.tm}</div></div><span class="pr">${fmt(minP(e))}</span></a>`;
document.getElementById("app").innerHTML=`<div class="big"><h1 class="dh">Discover <span>events</span> near you</h1></div>
<div class="search" style="margin-bottom:14px"><input id="q" type="search" placeholder="Search events, artists or venues" aria-label="Search events" value="${esc(F.q)}"><select id="ar" aria-label="Area"><option value="">All areas</option>${S.areas.map(a=>`<option ${F.area===a?"selected":""}>${esc(a)}</option>`).join("")}</select></div>
<div class="chips" role="group" aria-label="Categories">${["All"].concat(S.cats).map(c=>`<button class="chip" aria-pressed="${F.cat===c}" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>
<div id="feat"></div><div id="pop"></div>
<h2 class="sh">All events</h2><div class="days" role="group" aria-label="Pick a day">${[""].concat(days).map(d=>`<button class="day" aria-pressed="${F.day===d}" data-d="${d}">${d?`<small>${dt(d).toLocaleDateString("en-ZA",{weekday:"short"})}</small><b>${dt(d).getDate()}</b>`:"<b>All</b>"}</button>`).join("")}</div><div class="pg" id="list"></div>
<section class="how"><h2>How it works</h2><div class="steps3"><div><b>1</b><h3>Pick your night</h3><p>Browse events near you and choose your tickets.</p></div><div><b>2</b><h3>Pay your way</h3><p>Card, instant EFT or a cash voucher. No account needed.</p></div><div><b>3</b><h3>Show your QR</h3><p>Your ticket lives on your phone. Each code works once, so fake tickets stop at the gate.</p></div></div></section>
<section class="cta"><div><h2>Run a tavern, lounge or event?</h2><p class="lead" style="margin:0">Sell tickets with no fake EFT screenshots and no overcrowding. We set it up for you and pay out fast.</p></div>${WA?`<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(WA)}">Talk to us on WhatsApp</a>`:""}</section>`;
const upd=()=>{const f=F.cat!=="All"||F.area||F.q||F.day;
document.getElementById("feat").innerHTML=f?"":up?feat(up):`<div class="hero2" style="${bg({id:"kasi"})}"><div class="hc"><h1>Tickets for the nights your kasi talks about.</h1><p class="lead" style="color:#EFE6FA;margin:0">New events are coming soon. Check back shortly.</p></div></div>`;
document.getElementById("pop").innerHTML=!f&&upc.length>1?`<h2 class="sh">Popular this week</h2>${upc.slice(1,5).map(row).join("")}`:"";
const l=EV().filter(e=>(F.cat==="All"||e.cat===F.cat)&&(!F.area||e.area===F.area)&&(!F.day||e.d===F.day)&&(e.t+(e.act||"")+e.venue+e.area).toLowerCase().includes(F.q.toLowerCase())).sort((a,b)=>a.d.localeCompare(b.d));
document.getElementById("list").innerHTML=l.length?l.map(card).join(""):`<div class="empty" style="grid-column:1/-1"><h3>${EV().length?"No events match":"No events yet"}</h3><p>${EV().length?"Try another day, area or category, or clear your search.":"New events are coming soon. Check back shortly."}</p></div>`};
upd();
document.getElementById("q").oninput=e=>{F.q=e.target.value;upd()};
document.getElementById("ar").onchange=e=>{F.area=e.target.value;upd()};
const press=(sel,fn)=>document.querySelectorAll(sel).forEach(b=>b.onclick=()=>{fn(b);document.querySelectorAll(sel).forEach(x=>x.setAttribute("aria-pressed",x===b));upd()});
press(".chip",b=>F.cat=b.dataset.c);press(".day",b=>F.day=b.dataset.d)}
let Q={};
function eventPage(id){const e=EV().find(x=>x.id===id);if(!e){location.hash="home";return}
Q={};const d=dt(e.d);
document.getElementById("app").innerHTML=`<a class="back" href="#home">Back to events</a><div class="detail"><div class="poster" style="${bg(e)}">${pi(e)}<span class="pd"><b>${d.getDate()}</b>${d.toLocaleDateString("en-ZA",{month:"short"})}</span></div><div>
<span class="tag">${esc(e.cat)}</span><h1 style="font-size:clamp(32px,5vw,52px);margin-top:8px">${esc(e.t)}</h1>${e.act?`<p style="font-size:20px;font-weight:800;color:var(--sun);margin:0 0 8px">Featuring ${esc(e.act)}</p>`:""}
<p class="lead" style="margin-bottom:12px"><b style="color:var(--ink)">${d.toLocaleDateString("en-ZA",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}, ${e.tm}</b><br>${esc(e.venue)}, ${esc(e.area)}</p>
<p style="max-width:60ch;color:var(--mute)">${esc(e.desc)}</p>
<div class="panel" style="margin-top:20px"><h3>Choose tickets</h3><div id="tiers"></div><div id="sum"></div></div></div></div>`;
const tiers=document.getElementById("tiers");
tiers.innerHTML=e.tiers.map((t,i)=>{const l=left(e,i);return `<div class="tier"><div><b>${esc(t.n)}</b><br><span class="meta">${fmt(t.p)}${l<=0?" · Sold out":l<20?` · <span class="low">${l} left</span>`:""}</span></div>
<div class="step"><button aria-label="Fewer ${esc(t.n)}" data-i="${i}" data-d="-1">-</button><b id="q${i}" aria-live="polite">0</b><button aria-label="More ${esc(t.n)}" data-i="${i}" data-d="1">+</button></div></div>`}).join("");
const sum=()=>{let n=0,sub=0;e.tiers.forEach((t,i)=>{const q=Q[i]||0;n+=q;sub+=q*t.p;document.getElementById("q"+i).textContent=q});
const fee=sub>0?n*FEE:0;
document.getElementById("sum").innerHTML=n?`<div style="margin-top:14px"><div class="row"><span>Tickets (${n})</span><span>${fmt(sub)}</span></div>${fee?`<div class="row"><span>Service fee</span><span>${fmt(fee)}</span></div>`:""}<div class="row t"><span>Total</span><span>${fmt(sub+fee)}</span></div></div><button class="btn" style="width:100%;margin-top:16px" id="buy">Buy tickets</button>`:`<p class="note" style="margin-top:14px">Add at least one ticket to continue. Maximum 8 per order.</p>`;
if(n)document.getElementById("buy").onclick=()=>checkout(e,sub,fee,n)};
tiers.onclick=ev=>{const b=ev.target.closest("button");if(!b)return;const i=+b.dataset.i,q=(Q[i]||0)+ +b.dataset.d,tot=Object.values(Q).reduce((a,c)=>a+c,0);
if(q<0||q>left(e,i)||(+b.dataset.d>0&&tot>=8))return;Q[i]=q;sum()};sum()}
function checkout(e,sub,fee,n){const m=document.getElementById("modal");
m.innerHTML=`<div class="ov" id="ov"><div class="panel" role="dialog" aria-modal="true" aria-label="Checkout"><h3>Checkout</h3><p class="meta" style="margin:0 0 14px">${n} ticket${n>1?"s":""} for ${esc(e.t)}</p>
<div class="f"><label>Full name<input id="nm" autocomplete="name"></label><label>WhatsApp number<input id="ph" inputmode="tel" placeholder="082 123 4567" autocomplete="tel"></label>
<div style="display:grid;gap:8px">${S.methods.map((x,i)=>`<label class="pay"><input type="radio" name="pm" ${i?"":"checked"} value="${x}"> ${x==="Bank transfer"?"Bank transfer (EFT)":x==="Card"&&S.mode==="demo"?"Card (demo)":x==="Card"?"Pay by card":esc(x)}</label>`).join("")||"<p class=\"err\">No payment method is set up yet.</p>"}</div>
<p class="err" id="er"></p><button class="btn" id="pay">Pay ${fmt(sub+fee)}</button><button class="btn alt" id="x">Cancel</button><p class="note">Your tickets are held while you pay: 15 minutes for card, a few hours for bank transfer.</p></div></div></div>`;
document.getElementById("x").onclick=()=>m.innerHTML="";
document.getElementById("pay").onclick=async()=>{const nm=document.getElementById("nm").value.trim(),ph=document.getElementById("ph").value.replace(/\s/g,""),er=document.getElementById("er"),b=document.getElementById("pay");
if(nm.length<2){er.textContent="Enter your full name.";return}
if(!/^(\+27|0)\d{9}$/.test(ph)){er.textContent="Enter a valid South African number, like 0821234567.";return}
er.textContent="";b.disabled=true;b.textContent="Processing payment";
try{const items=e.tiers.map((t,i)=>({ticketTypeId:t.id,qty:Q[i]||0})).filter(x=>x.qty>0);
const method=document.querySelector('input[name="pm"]:checked').value;
const o=await api("/orders",{method:"POST",body:{eventId:e.id,items,buyerName:nm,buyerPhone:ph,paymentMethod:method}});
if(S.mode==="demo"&&o.status!=="paid"&&method!=="Bank transfer")await api("/orders/"+o.orderId+"/pay",{method:"POST"});
try{const L=ls(ORD);L.push(o.orderId);localStorage.setItem(ORD,JSON.stringify(L))}catch(x){}
if(o.checkoutUrl){location.href=o.checkoutUrl;return}
if(o.status!=="paid"&&method==="Bank transfer"){m.innerHTML=`<div class="ov"><div class="panel" role="dialog" aria-modal="true" aria-label="Payment instructions"><h3>Almost done, ${esc(nm.split(" ")[0])}</h3>${bankCard(o)}<button class="btn" id="go" style="margin-top:12px">View my order</button></div></div>`;document.getElementById("go").onclick=()=>{m.innerHTML="";location.hash="tickets"};return}
m.innerHTML=`<div class="ov"><div class="panel" role="dialog" aria-modal="true" aria-label="Payment complete"><h3 class="ok">Payment received</h3><p>Your ${n} ticket${n>1?"s are":" is"} ready, ${esc(nm.split(" ")[0])}.</p><button class="btn" id="go">View my tickets</button></div></div>`;
document.getElementById("go").onclick=()=>{m.innerHTML="";location.hash="tickets"}
}catch(x){er.textContent=x.message;b.disabled=false;b.textContent="Pay "+fmt(sub+fee)}}}
async function tickets(){const O=(await Promise.all(ls(ORD).slice().reverse().map(id=>api("/orders/"+id).then(o=>({...o,id})).catch(()=>null)))).filter(Boolean);
const R=await Promise.all(O.filter(o=>o.status==="paid").map(o=>api("/orders/"+o.id+"/tickets").catch(()=>[])));
const P=O.filter(o=>o.status!=="paid").map(o=>`<div class="panel" style="max-width:420px;margin:0 auto 22px"><h3>${esc(o.title||"Your order")}</h3><p class="meta">${o.qty} ticket${o.qty>1?"s":""}, ${o.status==="pending"?"waiting for your payment":"expired"}</p>${o.status==="pending"&&o.checkoutUrl?`<p>Waiting for your card payment. If you just paid, this updates in a few seconds.</p><a class="btn" href="${esc(o.checkoutUrl)}">Pay by card</a>`:o.status==="pending"&&o.bank?bankCard(o):`<p>This order expired before payment arrived. If you already paid, contact us and quote reference ${esc(o.reference||"")}.</p>`}</div>`).join("");
if(P)setTimeout(()=>{if(location.hash==="#tickets")route()},O.some(o=>o.checkoutUrl&&o.status==="pending")?4000:30000);const T=R.flat().map(x=>{const[d,tm]=sast(x.startsAt);return{code:x.code,eid:x.eventId,t:x.title,tier:x.ticketType,name:x.buyerName,venue:x.venue,d,tm,used:x.status==="used"}});
document.getElementById("app").innerHTML=`<div class="big"><h2>My tickets</h2><p class="lead">Show your code at the gate. Each ticket works once, so a screenshot shared with a friend will not get them in.</p></div>`+P+(T.length?T.map(t=>{const ev=EV().find(x=>x.id===t.eid)||{c:"#FF3D8B"},link=location.href.split("#")[0]+"#event-"+t.eid;
return `<div class="pass"><div class="ph" style="${bg(ev)}"><h3>${esc(t.t)}</h3></div><div class="pb"><div><small>Date</small><b>${dt(t.d).toLocaleDateString("en-ZA",{weekday:"short",day:"numeric",month:"short"})}</b></div><div><small>Starts</small><b>${t.tm}</b></div><div style="grid-column:1/-1"><small>Venue</small><b>${esc(t.venue)}</b></div><div><small>Ticket</small><b>${esc(t.tier)}</b></div><div><small>Holder</small><b>${esc(t.name)}</b></div></div><div class="perf"></div>
<div class="pq"><div class="qr">${qr(t.code)}</div><div class="code">${t.code}</div><p style="margin:8px 0 14px">${t.used?'<span class="badge" style="background:var(--pink)">Already used</span>':'<span class="badge">Valid for entry</span>'}</p><a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t.t+" is on "+t.d+". Get your ticket: "+link)}">Invite a friend on WhatsApp</a></div></div>`}).join(""):P?"":`<div class="empty"><h3>No tickets yet</h3><p>Pick an event and your tickets will show up here.</p><a class="btn" href="#home">Browse events</a></div>`)+`<div style="height:50px"></div>`}
function admin(){
const su=S.me.role==="admin";
const tk=S.events.reduce((a,e)=>a+e.tiers.reduce((x,t)=>x+t.sold,0),0),sales=S.events.reduce((a,e)=>a+e.tiers.reduce((x,t)=>x+t.sold*t.p,0),0);
const sp=(h,k,ph)=>`<div class="panel" style="margin-bottom:18px"><h3>${h}</h3><div id="l${k}" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"></div><div class="search"><input id="n${k}" placeholder="${ph}" aria-label="${ph}"><button class="btn alt" type="button" data-add="${k}" style="padding:10px 16px">Add</button></div></div>`;
document.getElementById("app").innerHTML=`<div class="big"><h2>${su?"Admin":esc(S.me.name)}</h2><p class="lead">${su?"You decide the categories, areas, organisers and events. Everything is saved in your database.":"Create and manage your events. You only see your own events and sales."}</p><a class="btn" href="#scan" style="margin-right:10px">Open gate scanner</a><button class="btn alt" id="lo" type="button">Log out</button></div>
<div class="stats"><div class="stat"><b>${S.events.length}</b>Events</div><div class="stat"><b>${tk}</b>Tickets sold</div><div class="stat"><b>${fmt(sales)}</b>Ticket sales</div></div>
<div class="panel" id="st" style="margin-bottom:24px"></div>
${su?`<div class="panel" id="pay" style="margin-bottom:24px"></div><div class="panel" id="orgs" style="margin-bottom:24px"></div>`:""}
<div class="org" ${su?"":'style="grid-template-columns:1fr"'}>${su?`<div>${sp("Categories","cats","New category, like Pool party")}${sp("Areas","areas","New area, like Sandton")}<p class="err" id="e0"></p></div>`:`<p class="err" id="e0"></p>`}
<div class="panel"><h3>New event</h3><form class="f" id="fm" novalidate>
<label>Event name<input name="t"></label>
<label>Featuring (celebrity or act, optional)<input name="act"></label>
<div class="two"><label>Category<select name="cat" id="fc"></select></label><label>Area<select name="area" id="fa"></select></label></div>
${su?`<label>Organiser<select name="org" id="fo"><option value="">Kasi Tickets (you)</option></select></label>`:""}
<label>Venue<input name="venue"></label>
<div class="two"><label>Date<input type="date" name="d"></label><label>Start time<input type="time" name="tm" value="18:00"></label></div>
<label>About the night (optional)<input name="desc"></label>
<label>Poster image (optional)<input type="file" id="im" accept="image/*"></label>
<b>Ticket types</b>
${[0,1,2].map(i=>`<div class="two" style="grid-template-columns:1.4fr 1fr 1fr"><input name="tn${i}" placeholder="${i?"Optional type":"Type name"}" aria-label="Ticket type ${i+1} name" ${i?"":'value="General"'}><input name="tp${i}" type="number" min="0" inputmode="numeric" placeholder="Price R" aria-label="Ticket type ${i+1} price"><input name="tc${i}" type="number" min="1" inputmode="numeric" placeholder="Tickets" aria-label="Ticket type ${i+1} quantity"></div>`).join("")}
<p class="err" id="er"></p><button class="btn" type="submit" id="sb">Publish event</button></form></div></div>
<h2 style="margin-top:34px">${su?"All events":"Your events"}</h2><p class="err" id="e1"></p><div class="grid" id="evs" style="padding-bottom:30px"></div>
${su?"":`<div class="panel" style="max-width:420px;margin-bottom:60px"><h3>Change password</h3><form class="f" id="pf"><label>Current password<input type="password" name="cur" autocomplete="current-password"></label><label>New password (8 or more characters)<input type="password" name="nw" autocomplete="new-password"></label><p class="err" id="pe2"></p><button class="btn" type="submit">Change password</button></form></div>`}`;
const obj=k=>k==="cats"?S.catObjs:S.areaObjs;
const lst=()=>{["cats","areas"].forEach(k=>{const el=document.getElementById("l"+k);if(el)el.innerHTML=obj(k).length?obj(k).map(v=>`<span class="tg">${esc(v.name)}<button type="button" aria-label="Remove ${esc(v.name)}" data-k="${k}" data-id="${v.id}">×</button></span>`).join(""):`<span class="note">None yet. Add your first below.</span>`});
const fill=(id,k)=>{const el=document.getElementById(id),cur=el.value;el.innerHTML=obj(k).map(v=>`<option value="${v.id}">${esc(v.name)}</option>`).join("");if(cur)el.value=cur};fill("fc","cats");fill("fa","areas")};
const evl=()=>{document.getElementById("evs").innerHTML=S.events.length?S.events.map(e=>{let n=0,cap=0,rev=0;e.tiers.forEach(t=>{n+=t.sold;cap+=t.cap;rev+=t.sold*t.p});const x=e.status==="cancelled";
return `<div class="panel"><a href="#event-${e.id}"><b>${esc(e.t)}</b></a>${x?` <span class="low">Cancelled</span>`:""}${e.act?`<div>Featuring ${esc(e.act)}</div>`:""}<div class="meta">${dt(e.d).toLocaleDateString("en-ZA",{day:"numeric",month:"short",year:"numeric"})}, ${esc(e.venue)}, ${esc(e.area)}${su?`<br>Organiser: ${esc(e.organiser||"Kasi Tickets")}`:""}</div><div class="row"><span>${n} of ${cap} sold</span><span>${fmt(rev)}</span></div><div class="bar"><i style="width:${cap?Math.round(n/cap*100):0}%"></i></div>
<div style="display:flex;gap:8px;margin-top:12px"><button class="btn alt" type="button" data-st="${e.id}" data-to="${x?"published":"cancelled"}" style="padding:8px 14px">${x?"Reopen":"Cancel event"}</button><button class="btn alt" type="button" data-del="${e.id}" style="padding:8px 14px">Delete</button></div></div>`}).join(""):`<div class="empty" style="grid-column:1/-1"><p>No events yet. Fill in the form to publish your first one.</p></div>`};
const re=async()=>{await load(true);lst();evl()};
document.getElementById("lo").onclick=()=>{try{sessionStorage.removeItem(TOK)}catch(x){}S.me=null;location.hash="home"};
document.getElementById("app").onclick=async ev=>{const b=ev.target.closest("button");if(!b||b.id==="lo"||b.id==="sb")return;
const E=document.getElementById(b.dataset.del||b.dataset.st?"e1":"e0");E.textContent="";
try{
if(b.dataset.add){const k=b.dataset.add,inp=document.getElementById("n"+k),v=inp.value.trim();if(!v)return;await api("/admin/"+(k==="cats"?"categories":"areas"),{method:"POST",body:{name:v}});inp.value="";await re()}
else if(b.dataset.k){await api("/admin/"+(b.dataset.k==="cats"?"categories/":"areas/")+b.dataset.id,{method:"DELETE"});await re()}
else if(b.dataset.st){await api("/admin/events/"+b.dataset.st,{method:"PATCH",body:{status:b.dataset.to}});await re()}
else if(b.dataset.del){if(!b.dataset.arm){b.dataset.arm=1;b.textContent="Tap again to delete";return}await api("/admin/events/"+b.dataset.del,{method:"DELETE"});await re()}
}catch(x){E.textContent=x.message;if(!ss(TOK))gate()}};
document.getElementById("fm").onsubmit=async ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.target)),er=document.getElementById("er"),sb=document.getElementById("sb");er.textContent="";
if(f.t.trim().length<3)return er.textContent="Give the event a name.";
if(!f.venue.trim())return er.textContent="Add the venue.";
if(!f.d||f.d<new Date().toISOString().slice(0,10))return er.textContent="Choose a date in the future.";
if(!f.cat||!f.area)return er.textContent=su?"Add at least one category and one area first.":"No categories or areas are set up yet. Ask the main admin.";
const tiers=[];for(let i=0;i<3;i++){const n=f["tn"+i].trim(),p=f["tp"+i],c=f["tc"+i];if(!n&&p===""&&c==="")continue;if(!n||p===""||+p<0||!(+c>=1))return er.textContent="Complete ticket type "+(i+1)+": name, price (0 is free) and number of tickets.";tiers.push({name:n,priceCents:Math.round(+p*100),capacity:+c})}
if(!tiers.length)return er.textContent="Add at least one ticket type.";
sb.disabled=true;sb.textContent="Publishing";
try{const file=document.getElementById("im").files[0];let poster;if(file){try{poster=await shrink(file)}catch(x){throw new Error("That image could not be read. Try a JPG or PNG.")}}
await api("/admin/events",{method:"POST",body:{title:f.t.trim(),featuring:f.act.trim(),description:f.desc.trim(),categoryId:+f.cat,areaId:+f.area,venue:f.venue.trim(),startsAt:f.d+"T"+f.tm+":00+02:00",tiers,poster,organiserId:f.org||undefined}});
await load(true);admin()}catch(x){er.textContent=x.message;sb.disabled=false;sb.textContent="Publish event"}};
const pf=document.getElementById("pf");
if(pf)pf.onsubmit=async ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(pf)),m=document.getElementById("pe2");m.className="err";m.textContent="";
try{await api("/admin/password",{method:"POST",body:{current:f.cur,password:f.nw}});pf.reset();m.className="ok";m.textContent="Password changed."}catch(x){m.textContent=x.message}};
lst();evl();settle();if(su){pay();orgs()}}
async function orgs(){const el=document.getElementById("orgs");if(!el)return;let L;try{L=await api("/admin/organisers")}catch(e){el.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
const fo=document.getElementById("fo");if(fo){const cur=fo.value;fo.innerHTML=`<option value="">Kasi Tickets (you)</option>`+L.filter(o=>o.status==="active").map(o=>`<option value="${o.id}">${esc(o.name)}</option>`).join("");fo.value=cur}
el.innerHTML=`<h3>Organisers</h3><p class="meta">Venues and promoters you invite. Each one sees and edits only their own events.</p>`+(L.length?L.map(o=>`<div class="row" style="gap:12px;flex-wrap:wrap"><span><b>${esc(o.name)}</b> ${o.status==="suspended"?'<span class="low">Suspended</span>':""}<br><span class="meta">${esc(o.email)}${o.phone?", "+esc(o.phone):""}, ${o.events} event(s)</span></span><span><button class="btn alt" type="button" data-os="${o.id}" data-to="${o.status==="active"?"suspended":"active"}" style="padding:6px 14px">${o.status==="active"?"Suspend":"Activate"}</button> <button class="btn alt" type="button" data-op="${o.id}" style="padding:6px 14px">New password</button></span></div>
<details style="margin:0 0 12px"><summary class="meta" style="cursor:pointer">Fee ${o.feePercent}%, minimum ${fmt(o.feeMinCents/100)} per ticket, ${o.freeEvents} free event(s) left. Edit fees and payout details</summary><form class="f" data-ofm="${o.id}" style="margin-top:8px"><div class="two"><label>Fee %<input name="pct" type="number" step="0.1" min="0" max="30" value="${o.feePercent}"></label><label>Minimum per ticket (R)<input name="min" type="number" step="0.5" min="0" value="${o.feeMinCents/100}"></label></div><label>Free events left<input name="free" type="number" min="0" value="${o.freeEvents}"></label><label>Payout details (bank, account number, branch code)<input name="pd" value="${esc(o.payoutDetails||"")}"></label><p class="note">New fees apply to events created from now on. Events already created keep their old terms.</p><button class="btn alt" type="submit" style="padding:8px 14px">Save</button></form></details>`).join(""):`<p class="note">No organisers yet.</p>`)+
`<div id="oc"></div><form class="f" id="of" style="margin-top:14px"><div class="two"><label>Name<input name="name"></label><label>Email<input name="email" type="email"></label></div><label>Phone (optional)<input name="phone"></label><div class="two"><label>Fee %<input name="pct" type="number" step="0.1" min="0" max="30" value="5"></label><label>Minimum per ticket (R)<input name="min" type="number" step="0.5" min="0" value="2"></label></div><div class="two"><label>Free events<input name="free" type="number" min="0" value="1"></label><label>Payout details (optional)<input name="pd"></label></div><p class="err" id="oe"></p><button class="btn" type="submit">Create organiser</button></form>`;
const cred=(who,pw)=>{document.getElementById("oc").innerHTML=`<div class="panel" style="background:#F8F0FB;margin:12px 0"><b>${esc(who)}</b><p style="margin:6px 0">Temporary password, shown once. Copy it now: <b class="ref">${esc(pw)}</b> <button class="btn alt" type="button" data-copy="${esc(pw)}" style="padding:4px 12px">Copy</button></p><p class="note">Send it to them privately. They can change it after logging in.</p></div>`};
el.onclick=async ev=>{const b=ev.target.closest("button[data-os],button[data-op]");if(!b)return;const oe=document.getElementById("oe");oe.textContent="";
try{if(b.dataset.os){await api("/admin/organisers/"+b.dataset.os,{method:"PATCH",body:{status:b.dataset.to}});await orgs()}
else{const r=await api("/admin/organisers/"+b.dataset.op,{method:"PATCH",body:{resetPassword:true}});cred("New password",r.tempPassword)}}catch(x){oe.textContent=x.message}};
el.querySelectorAll("form[data-ofm]").forEach(f=>f.onsubmit=async ev=>{ev.preventDefault();const v=Object.fromEntries(new FormData(f)),oe=document.getElementById("oe");oe.textContent="";
try{await api("/admin/organisers/"+f.dataset.ofm,{method:"PATCH",body:{feePercent:+v.pct,feeMinCents:Math.round(+v.min*100),freeEvents:+v.free,payoutDetails:v.pd}});await orgs()}catch(x){oe.textContent=x.message}});
document.getElementById("of").onsubmit=async ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.target)),oe=document.getElementById("oe");oe.textContent="";
try{const r=await api("/admin/organisers",{method:"POST",body:{name:f.name,email:f.email,phone:f.phone||undefined,feePercent:+f.pct,feeMinCents:Math.round(+f.min*100),freeEvents:+f.free,payoutDetails:f.pd||undefined}});await orgs();cred(r.name+" ("+r.email+")",r.tempPassword)}catch(x){oe.textContent=x.message}}}
async function settle(){const el=document.getElementById("st");if(!el)return;const su=S.me.role==="admin";let L;try{L=await api("/admin/settlements")}catch(e){el.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
const rank={due:0,upcoming:1,cancelled:2,settled:3},LB={due:"Due now",upcoming:"Not due yet",settled:"Settled",cancelled:"Cancelled: refund buyers"};
L.sort((a,b)=>rank[a.status]-rank[b.status]||new Date(a.dueAt)-new Date(b.dueAt));
el.innerHTML=`<h3>${su?"Venue payouts":"Your payouts"}</h3><p class="meta">${su?"Pay each venue by the next business day after its event. Refunds and chargebacks go in as adjustments.":"What you are owed for each event after our fee. We pay by the next business day after your event."}</p><p class="err" id="se2"></p>`+
(L.length?L.map(r=>`<div class="panel" style="box-shadow:none;margin-bottom:12px"><div class="row"><span><b>${esc(r.title)}</b>${su?` <span class="meta">${esc(r.organiser)}</span>`:""}<br><span class="meta">${dt(r.eventDate).toLocaleDateString("en-ZA",{day:"numeric",month:"short",year:"numeric"})}, ${r.tickets} ticket(s), due ${new Date(r.dueAt).toLocaleDateString("en-ZA",{day:"numeric",month:"short"})}</span></span><span class="${r.status==="due"?"low":""}">${LB[r.status]}</span></div>
<div class="row"><span>Ticket sales</span><span>${fmt(r.grossCents/100)}</span></div><div class="row"><span>Our fee${r.feeWaived?" (waived, first event free)":` (${r.feePercent}%, min ${fmt(r.feeMinCents/100)})`}</span><span>-${fmt(r.feeCents/100)}</span></div>${r.adjustmentList.map(a=>`<div class="row"><span>${esc(a.note)}</span><span>${a.amountCents<0?"-":"+"}${fmt(Math.abs(a.amountCents)/100)}</span></div>`).join("")}${r.paidCents?`<div class="row"><span>Already paid</span><span>-${fmt(r.paidCents/100)}</span></div>`:""}<div class="row t"><span>${r.outstandingCents<0?"Venue owes us":"Owed to venue"}</span><span>${fmt(Math.abs(r.outstandingCents)/100)}</span></div>
${su?`${r.payoutDetails?`<p class="note">Pay to: ${esc(r.payoutDetails)}</p>`:`<p class="note">No payout details saved for this venue yet.</p>`}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${r.outstandingCents>0&&r.status!=="cancelled"?`<button class="btn" type="button" data-pay="${r.id}" data-early="${r.status==="upcoming"?"1":""}" style="padding:8px 14px">${r.status==="upcoming"?"Pay early":"Mark paid"} ${fmt(r.outstandingCents/100)}</button>`:""}<button class="btn alt" type="button" data-adj="${r.id}" style="padding:8px 14px">Add adjustment</button></div><div id="aj${r.id}"></div>`:""}</div>`).join(""):`<p class="note">No events with sales yet.</p>`);
el.onclick=async ev=>{const b=ev.target.closest("button");if(!b||!su)return;const m=document.getElementById("se2");m.textContent="";
try{if(b.dataset.pay){if(!b.dataset.arm){b.dataset.arm=1;b.textContent="Tap again to confirm the payout";return}await api("/admin/events/"+b.dataset.pay+"/payout",{method:"POST",body:{early:!!b.dataset.early}});await settle()}
else if(b.dataset.adj){const box=document.getElementById("aj"+b.dataset.adj);box.innerHTML=`<form class="f" style="margin-top:8px"><div class="two"><label>Amount in rand (minus to deduct)<input name="amt" type="number" step="0.01"></label><label>Reason<input name="note"></label></div><button class="btn" type="submit" style="padding:8px 14px">Save adjustment</button></form>`;
box.querySelector("form").onsubmit=async e2=>{e2.preventDefault();const f=Object.fromEntries(new FormData(e2.target));try{await api("/admin/events/"+b.dataset.adj+"/adjustments",{method:"POST",body:{amountCents:Math.round(+f.amt*100),note:f.note}});await settle()}catch(x){m.textContent=x.message}}}}catch(x){m.textContent=x.message}}}
async function gate(after=admin){
if(ss(TOK)){try{S.me=await api("/admin/me");await load(true);return after()}catch(e){}}
document.getElementById("app").innerHTML=`<div class="big" style="max-width:420px;margin:40px auto"><h2>Staff login</h2><p class="lead">For Kasi Tickets staff and event organisers.</p><form class="f" id="lf"><label>Email<input type="email" id="em" autocomplete="username" placeholder="Main admin: leave empty"></label><label>Password<input type="password" id="pw" autocomplete="current-password"></label><p class="err" id="er"></p><button class="btn" type="submit">Log in</button></form></div>`;
document.getElementById("lf").onsubmit=async ev=>{ev.preventDefault();const er=document.getElementById("er");er.textContent="";
try{const em=document.getElementById("em").value.trim(),r=await api("/admin/login",{method:"POST",body:{password:document.getElementById("pw").value,...(em?{email:em}:{})}});try{sessionStorage.setItem(TOK,r.token)}catch(x){}S.me=await api("/admin/me");await load(true);after()}catch(x){er.textContent=x.message}}}
let cam={stream:null,timer:null};
function stopCam(){clearInterval(cam.timer);cam.timer=null;if(cam.stream){cam.stream.getTracks().forEach(t=>t.stop());cam.stream=null}}
function beep(ok){try{const a=new(window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();o.frequency.value=ok?880:220;g.gain.value=.15;o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+(ok?.12:.4))}catch(e){}}
function scanner(){
const evs=S.events.filter(e=>e.status==="published"&&new Date(e.d+"T"+e.tm)>Date.now()-864e5);
document.getElementById("app").innerHTML=`<div class="big"><h2>Gate scanner</h2><p class="lead">Choose tonight’s event, then scan or type each ticket code.</p></div>
<div class="panel" style="max-width:520px;margin-bottom:20px"><div class="f"><label>Event<select id="se">${evs.map(e=>`<option value="${e.id}">${esc(e.t)}, ${dt(e.d).toLocaleDateString("en-ZA",{day:"numeric",month:"short"})}</option>`).join("")}</select></label>
<p class="meta" id="st">${evs.length?"":"No upcoming events. Add one in the admin."}</p>
<video id="vd" class="vid" playsinline muted hidden></video><canvas id="cv" hidden></canvas>
<button class="btn alt" type="button" id="cb">Start camera</button>
<label>Or type the code<input id="cd" autocomplete="off" autocapitalize="characters" placeholder="KT-XXXXX-XXXXX"></label>
<button class="btn" type="button" id="ck">Check in</button></div><div id="rs" role="status" aria-live="assertive"></div></div>
<a class="back" href="#staff">Back to admin</a><div style="height:50px"></div>`;
const ev=()=>document.getElementById("se").value;
const show=(k,t,s)=>{document.getElementById("rs").innerHTML=`<div class="res ${k}"><b>${esc(t)}</b>${s?`<p style="margin:8px 0 0;font-size:18px">${esc(s)}</p>`:""}</div>`;beep(k==="good");try{navigator.vibrate&&navigator.vibrate(k==="good"?80:[120,60,120])}catch(e){}};
const stats=async()=>{if(!ev())return;try{const s=await api("/admin/events/"+ev()+"/stats");document.getElementById("st").textContent=`Checked in ${s.checkedIn} of ${s.sold} tickets sold`}catch(e){}};
const M={already_used:r=>["Already used",r.usedAt?"Scanned at "+new Date(r.usedAt).toLocaleTimeString("en-ZA",{hour:"2-digit",minute:"2-digit"}):""],wrong_event:()=>["Wrong event","This ticket is for another event."],not_paid:()=>["Not paid","This order was never paid."],void:()=>["Cancelled ticket","This ticket is no longer valid."],invalid:()=>["Not a valid ticket","Check the code and try again."]};
let last="",lastT=0;
const check=async(raw,fromCam)=>{let c=String(raw).toUpperCase().replace(/[^A-Z0-9]/g,"");c=/^KT[A-Z0-9]{10}$/.test(c)?`KT-${c.slice(2,7)}-${c.slice(7)}`:String(raw).trim().toUpperCase();
if(!c||!ev())return;if(fromCam&&c===last&&Date.now()-lastT<3000)return;last=c;lastT=Date.now();
let r;try{r=await api("/admin/scan",{method:"POST",body:{code:c,eventId:ev()}})}catch(e){show("bad","Error",e.message);return}
if(r.result==="ok"){show("good","ADMIT",r.ticketType+", "+r.buyerName);stats()}else{const[t,s]=(M[r.result]||M.invalid)(r);show("bad",t,s)}};
document.getElementById("ck").onclick=()=>{const i=document.getElementById("cd");check(i.value);i.value=""};
document.getElementById("cd").onkeydown=e=>{if(e.key==="Enter")document.getElementById("ck").click()};
document.getElementById("se").onchange=()=>{last="";stats()};
document.getElementById("cb").onclick=async()=>{const vd=document.getElementById("vd"),cb=document.getElementById("cb");
if(cam.stream){stopCam();vd.hidden=true;cb.textContent="Start camera";return}
try{cam.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}});vd.srcObject=cam.stream;vd.hidden=false;await vd.play();cb.textContent="Stop camera";
const cv=document.getElementById("cv"),ctx=cv.getContext("2d",{willReadFrequently:true});
cam.timer=setInterval(()=>{if(!vd.videoWidth)return;const w=Math.min(640,vd.videoWidth),h=Math.round(w*vd.videoHeight/vd.videoWidth);cv.width=w;cv.height=h;ctx.drawImage(vd,0,0,w,h);const q=jsQR(ctx.getImageData(0,0,w,h).data,w,h);if(q&&q.data)check(q.data,true)},250)}
catch(e){stopCam();vd.hidden=true;show("bad","Camera not available","Allow camera access, or type the code. On a phone the camera needs a secure (https) address.")}};
stats()}
const LBL={ok:"Ready to confirm",ok_late:"Ready (paid after hold)",confirmed:"Confirmed",already_paid:"Already paid",not_found:"Reference not found",wrong_amount:"Amount too low",sold_out:"Sold out, refund needed",refunded:"Refunded"};
const bankCard=o=>`<div class="bank"><p>Pay <b>${fmt(o.totalCents/100)}</b> by EFT from your banking app. Use this exact reference, or we cannot find your payment.</p><dl><dt>Bank</dt><dd>${esc(o.bank.bank)}</dd><dt>Account name</dt><dd>${esc(o.bank.accountName)}</dd><dt>Account number</dt><dd>${esc(o.bank.accountNumber)}</dd><dt>Account type</dt><dd>${esc(o.bank.accountType)}</dd><dt>Branch code</dt><dd>${esc(o.bank.branchCode)}</dd><dt>Reference</dt><dd><b class="ref">${esc(o.reference)}</b> <button class="btn alt" type="button" data-copy="${esc(o.reference)}" style="padding:4px 12px">Copy</button></dd></dl><p class="note">Your tickets appear on the My tickets page once we see the payment, usually within a few hours.</p></div>`;
function parseCSV(t){const first=t.split(/\r?\n/)[0]||"",dl=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?";":",";const rows=[];let r=[],c="",q=false;
for(let i=0;i<t.length;i++){const ch=t[i];if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
else if(ch==='"')q=true;else if(ch===dl){r.push(c);c=""}else if(ch==="\n"||ch==="\r"){if(ch==="\r"&&t[i+1]==="\n")i++;r.push(c);rows.push(r);r=[];c=""}else c+=ch}
if(c||r.length){r.push(c);rows.push(r)}return rows.filter(x=>x.some(v=>v.trim()))}
function num(v){let s=String(v).replace(/[^\d,.\-]/g,"");if(/,\d{1,2}$/.test(s)&&!/\.\d{1,2}$/.test(s))s=s.replace(/\./g,"").replace(",",".");else s=s.replace(/,/g,"");const n=parseFloat(s);return isNaN(n)?null:n}
function stmt(){const box=document.getElementById("sm"),inp=document.getElementById("sf");
inp.onchange=async()=>{const f=inp.files[0];if(!f)return;const rows=parseCSV(await f.text());if(rows.length<2){box.innerHTML=`<p class="err">That file looks empty.</p>`;return}
const head=rows[0];let g=head.findIndex(h=>/money in|credit|deposit/i.test(h));if(g<0)g=head.findIndex(h=>/amount/i.test(h));if(g<0)g=head.length-1;
box.innerHTML=`<div class="f" style="margin-top:10px"><label>Amount column<select id="ac">${head.map((h,i)=>`<option value="${i}" ${i===g?"selected":""}>${esc(h||"Column "+(i+1))}</option>`).join("")}</select></label></div><div id="sr"></div>`;
const run=async apply=>{const ci=+document.getElementById("ac").value,m=[],sr=document.getElementById("sr");
for(const r of rows.slice(1)){const ref=r.join(" ").match(/KT\d{6}/i),n=num(r[ci]??"");if(ref&&n>0)m.push({reference:ref[0].toUpperCase(),amountCents:Math.round(n*100)})}
if(!m.length){sr.innerHTML=`<p class="note">No payments with a Kasi reference (like KT123456) were found. Check the amount column.</p>`;return}
try{const res=await api("/admin/payments/import",{method:"POST",body:{rows:m,apply}}),good=res.filter(x=>["ok","ok_late","confirmed"].includes(x.result)).length;
sr.innerHTML=res.map(x=>`<div class="row"><span><b>${esc(x.reference)}</b> ${esc(x.buyerName||"")}</span><span>${fmt(x.amountCents/100)}, ${LBL[x.result]||x.result}${x.message?" ("+esc(x.message)+")":""}</span></div>`).join("")+(apply?`<p class="ok">Confirmed ${good} payment(s).</p>`:good?`<button class="btn" id="go2" type="button" style="margin-top:10px">Confirm ${good} payment(s)</button>`:"");
if(apply)plist();else if(good)document.getElementById("go2").onclick=()=>run(true)}catch(x){sr.innerHTML=`<p class="err">${esc(x.message)}</p>`}};
document.getElementById("ac").onchange=()=>run(false);run(false)}}
function pay(){const box=document.getElementById("pay");if(!box)return;
box.innerHTML=`<h3>Payments</h3><p class="meta">${S.mode==="demo"?"Demo mode: buyers are marked paid automatically. Set PAYMENTS_MODE=eft in .env for real EFT payments.":"Confirm an order only when you can see the money in your bank account."}</p><div id="pl"></div><h3 style="margin-top:16px">Import bank statement</h3><p class="meta">Download your statement as CSV and upload it. We match the references and show you what will be confirmed before anything changes.</p><div class="f"><input type="file" id="sf" accept=".csv,text/csv"></div><div id="sm"></div>`;
plist();stmt();
box.onclick=async ev=>{const b=ev.target.closest("[data-conf]");if(!b)return;b.disabled=true;try{await api("/admin/orders/"+b.dataset.conf+"/confirm",{method:"POST"});await plist()}catch(x){b.disabled=false;document.getElementById("pe").textContent=x.message}}}
async function plist(){const el=document.getElementById("pl");if(!el)return;let L;try{L=await api("/admin/orders/pending")}catch(e){el.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
el.innerHTML=`<h3 style="margin-top:10px">Waiting for payment (${L.length})</h3><p class="err" id="pe"></p>`+(L.length?L.map(o=>`<div class="row" style="gap:12px;flex-wrap:wrap"><span><b>${esc(o.reference)}</b> ${esc(o.buyerName)}, ${esc(o.buyerPhone)}<br><span class="meta">${esc(o.title||"")}, ${o.qty} ticket(s)${o.status==="failed"?(o.paid?", PAID but sold out: refund needed":", expired"):""}</span></span><span>${fmt(o.totalCents/100)} <button class="btn alt" data-conf="${o.id}" style="padding:6px 14px;margin-left:8px">Mark paid</button></span></div>`).join(""):`<p class="note">No orders waiting.</p>`)}
document.addEventListener("click",e=>{const b=e.target.closest("[data-copy]");if(b){try{navigator.clipboard.writeText(b.dataset.copy);b.textContent="Copied"}catch(x){}}});
function showErr(m){document.getElementById("app").innerHTML=`<div class="empty" style="margin-top:40px"><h3>We could not load this page</h3><p>${esc(m)}</p><button class="btn" id="rt">Try again</button></div>`;document.getElementById("rt").onclick=route}
async function route(){const app=document.getElementById("app");app.onclick=null;stopCam();const h=location.hash.slice(1)||"home";
document.querySelectorAll("nav a").forEach(a=>{const on=a.dataset.r===h||(h.startsWith("event-")&&a.dataset.r==="home");on?a.classList.add("on"):a.classList.remove("on")});
document.getElementById("modal").innerHTML="";
app.innerHTML=`<p class="lead" style="margin-top:40px">Loading...</p>`;
try{if(h==="staff")await gate();else if(h==="scan")await gate(scanner);else{await load();if(h.startsWith("event-"))eventPage(h.slice(6));else if(h==="tickets")await tickets();else home()}}catch(e){showErr(e.message)}
window.scrollTo(0,0)}
addEventListener("hashchange",route);route();
