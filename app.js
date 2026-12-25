const VERSION='1.04';
const $=s=>document.querySelector(s),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let db,S,view='home',unlocked=false,out,reg,editing=false,sel=null,cur=null,ac,token=0;
const req=r=>new Promise((y,n)=>{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
const store=(n,m='readonly')=>db.transaction(n,m).objectStore(n);
const save=()=>req(store('kv','readwrite').put(S,'state')).catch(e=>alert('Could not save: '+e));
const team=()=>S.teams.find(t=>t.id===S.team);
const newTeam=name=>({id:uid(),name,players:[]});
const audio=()=>{if(!ac||ac.state==='closed'){ac=new AudioContext();out=null}if(ac.state!=='running')ac.resume();return ac};
const fresh=()=>{ac?.close().catch(()=>{});ac=null;return audio()};
const session=t=>{if(navigator.audioSession)navigator.audioSession.type=t};
const cache=new Map();
async function decode(id){const f=await req(store('files').get(id));return new OfflineAudioContext(2,1,44100).decodeAudioData(await f.arrayBuffer())}
// keeps only the part that plays, so a phone can hold a whole roster in memory
async function clip(id,start=0,len=600){
  if(!id)return null;const k=[id,start,len].join();
  if(!cache.has(k)){const b=await decode(id),r=b.sampleRate,a=Math.min(Math.floor(start*r),b.length-1),n=Math.max(1,Math.min(Math.floor(len*r),b.length-a));
    const o=new AudioBuffer({numberOfChannels:b.numberOfChannels,length:n,sampleRate:r});
    for(let c=0;c<b.numberOfChannels;c++)o.copyToChannel(b.getChannelData(c).subarray(a,a+n),c);cache.set(k,o)}
  return cache.get(k)}
const parts=p=>Promise.all([clip(p.song,p.start,p.len),clip(p.intro)]);
async function preload(){for(const p of team().players)await parts(p).catch(()=>{})}
let mtHalt=()=>{};
function stop(hard){
  mtHalt();
  if(!cur)return;const c=cur,t=ac.currentTime,d=(hard||c.stopping)?.03:1.5;
  c.stopping=true;c.m.gain.cancelScheduledValues(t);c.m.gain.setValueAtTime(c.m.gain.value,t);c.m.gain.linearRampToValueAtTime(0,t+d);
  c.end=Math.min(c.end,t+d);c.src.forEach(s=>s.stop(t+d));if(hard)cur=null}
async function play(p,mode,lineup){
  const my=++token;stop(true);session('playback');fresh();
  let [song,voice]=await parts(p);
  if(mode==='song'||(!mode&&p.mon===false))voice=mode?null:voice,song=mode?song:null;if(mode==='voice'||(!mode&&p.von===false))song=mode?null:song,voice=mode?voice:null;
  if(my!==token)return;
  if(!song&&!voice)return alert('No audio yet. Add it in the Players menu.');
  const t=ac.currentTime+.05,off=song&&voice?p.off:0,va=t+Math.max(0,-off),sa=t+Math.max(0,off);
  if(!out){out=ac.createGain();out.connect(ac.destination)}out.gain.value=S.master??1;
  const m=ac.createGain();m.connect(out);const src=[];let end=t;
  const node=(buf,at,to)=>{const s=ac.createBufferSource();s.buffer=buf;s.connect(to);s.start(at);src.push(s);end=Math.max(end,at+buf.duration)};
  const gain=(v,to)=>{const g=ac.createGain();g.gain.value=v;g.connect(to);return g};
  if(voice)node(voice,va,gain(p.vvol,m));
  if(song){const f=gain(1,m),d=gain(p.vol,f),se=sa+song.duration,fd=Math.min(p.fade,song.duration);
    f.gain.setValueAtTime(1,se-fd);f.gain.linearRampToValueAtTime(0,se);
    d.gain.setValueAtTime(p.vol,t);
    if(voice){const a=Math.max(sa,va),b=va+voice.duration;if(b>a&&p.soft!==false){d.gain.setTargetAtTime(p.vol*p.duck,a,.05);d.gain.setTargetAtTime(p.vol,b,.2)}}
    node(song,sa,d)}
  cur={m,src,t,end,name:p.name,id:p.id,lineup};render()}
const active=()=>team().players.filter(p=>!p.out);
const selected=()=>{const L=active();return L.find(p=>p.id===sel)||L[0]};
const time=x=>Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0');
setInterval(()=>{
  if(cur&&(!ac||ac.currentTime>=cur.end)){const c=cur;cur=null;
    if(c.lineup){const L=active(),i=L.findIndex(p=>p.id===c.id);sel=L[(i+1)%L.length]?.id}render()}
  const x=cur?Math.max(0,ac.currentTime-cur.t):0,p=view==='team'&&selected();
  $('#prog').value=cur?x/(cur.end-cur.t):0;$('#t1').textContent=time(x);$('#t2').textContent=time(cur?cur.end-cur.t:0);
  $('#title').textContent=cur?'Now playing: '+cur.name:p?'Up next: '+p.name:'Add players in the Players menu'},200);
const unlock=()=>{if(unlocked)return true;
  if(!S.pin){S.pin=prompt('Create an admin PIN. Share it only with people who may edit.')||'';if(!S.pin)return false;save()}
  else if(prompt('Admin PIN')!==S.pin)return false;return unlocked=true};
const icon=d=>`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${d}</svg>`;
const MIC=icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'),
NOTE=icon('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
MUTE=icon('<path d="M11 5L6 9H3v6h3l5 4z"/><path stroke="#ff3b4e" d="M3 3l18 18"/>');
const btns=a=>a.map(x=>`<button>${x}</button>`).join('');
function render(){
  const home=view==='home',plist=view==='players',t=team();
  document.body.className=view;
  $('#plus').hidden=view==='team';$('#plus').textContent=home?'+ Team':'+ Player';
  $('#ver').textContent='Version '+VERSION;$('#nav').hidden=home;$('#now').hidden=view!=='team';$('#volrow').hidden=!plist;$('#vol').value=S.master??1;
  $('#head').innerHTML=home?'<h2>Teams</h2>':`<button class="card" id="back" aria-label="All teams"><span>‹ ${esc(t.name)}</span><span>🥎</span></button>`;
  $('#tools').innerHTML=home?'<button>Import Team</button>':'';
  $('#nl').className=view==='team'?'y':'';$('#np').className=plist?'y':'';
  if(home){$('#list').innerHTML=S.teams.map(x=>`<div class="p" data-id="${x.id}"><button class="go"><span>${esc(x.name)}</span></button><button data-a="menu" aria-label="Team options">⋯</button></div>`).join('');return}
  const s=selected(),hi=cur?.lineup?cur.id:s?.id,L=plist?t.players:active();
  let n=0;
  $('#list').innerHTML=L.map(p=>`<div class="p ${p.out?'out':''} ${!plist&&p.id===hi?'next':''}" data-id="${p.id}">${plist?'<span class="grip">≡</span>':''}<button class="go"><i>${p.out?'–':++n}</i><b>${esc(p.num)}</b><span>${esc(p.name)}${p.out?' (bench)':''}</span><em>${p.intro||p.song?`<u>${p.intro?MIC:''}</u><u>${p.song?NOTE:''}</u>`:MUTE}</em></button></div>`).join('')}
const find=id=>team().players.find(p=>p.id===id);
const open=id=>{stop(true);S.team=id;view='team';sel=null;cache.clear();save();render();preload()};
const dl=(html)=>{const d=$('#dl');d.innerHTML=html+'<div class="bar"><button data-x>Close</button></div>';if(!d.open)d.showModal();d.onclick=e=>{if('x' in e.target.dataset)d.close()};return d};
function offer(blob,name){
  const f=new File([blob],name,{type:blob.type}),d=dl(`<p>${esc(name)} is ready.</p><button class="y" id="give">Save or share file</button>`);
  $('#give').onclick=()=>{if(navigator.canShare?.({files:[f]}))return navigator.share({files:[f]}).catch(()=>{});
    const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;d.append(a);a.click()}}
async function deleteTeam(x){
  if(prompt('Enter the admin PIN to delete this team')!==S.pin)return alert('Wrong PIN. Nothing was deleted.');
  if(!confirm('Are you sure you want to delete '+x.name+'? Its players, songs and intros will be removed from this phone.'))return;
  const ids=t=>t.players.flatMap(p=>[p.song,p.intro]).filter(Boolean);
  S.teams=S.teams.filter(t=>t!==x);const keep=new Set(S.teams.flatMap(ids));
  if(!S.teams.length)S.teams.push(newTeam('My team'));
  if(S.team===x.id)S.team=S.teams[0].id;await save();
  for(const id of ids(x))if(!keep.has(id))store('files','readwrite').delete(id);
  $('#dl').close();render()}
function settings(){
  dl('<h2>Settings</h2><div class="col">'+btns(['Refresh app','Back up all teams','Change PIN','Backup/Restore Instructions'])+'</div>');
  $('#dl .col').onclick=e=>{const x=e.target.textContent;
    if(x==='Refresh app'){$('#dl').close();return refresh()}
    if(x.startsWith('Backup/'))return dl(HELP);
    if(!unlock())return;
    if(x==='Back up all teams')backup(S.teams);
    if(x==='Change PIN'){const n=prompt('New admin PIN');if(n){S.pin=n;save();alert('PIN changed.')}}}}
function teamMenu(x){
  dl(`<h2>${esc(x.name)}</h2><div class="bar"><button id="ren">Rename</button><button id="dt">Download full team</button><button id="rm" class="red">Delete team</button></div>`);
  $('#rm').onclick=()=>deleteTeam(x);
  $('#ren').onclick=()=>{const n=prompt('Team name',x.name);if(n){x.name=n;save();render()}$('#dl').close()};
  $('#dt').onclick=()=>backup([x])}
const HELP=`<h2>Backup and restore</h2><p><b>Back up</b> makes one file holding your teams, lineups, names, numbers, timing settings, songs and intros. It is not stored on a server. Keep a copy in the Files app, iCloud Drive or email.</p>
<p><b>To back up</b></p><ol><li>Tap the ⚙ Settings button.</li><li>Tap Back up all teams, enter your PIN, then tap Save or share file.</li><li>Choose Save to Files, or AirDrop it to the other iPhone.</li></ol>
<p><b>To restore</b></p><ol><li>Install Diamond DJ on the iPhone and open it from the home screen.</li><li>On the Teams page, tap Import Team and enter your PIN.</li><li>Choose the backup file and confirm.</li></ol>
<p>Importing replaces teams that are in the file and leaves your other teams alone.</p>
<p><b>One team:</b> tap ⋯ beside it, then Download full team. <b>One song or intro:</b> edit the player, then tap Save song or Save intro.</p>`;
$('#list').onclick=async e=>{
  const row=e.target.closest('.p');if(!row||e.target.closest('.grip'))return;const id=row.dataset.id;
  if(view==='home'){if(!e.target.closest('[data-a]'))return open(id);if(unlock())teamMenu(S.teams.find(x=>x.id===id));return}
  if(view==='players')return editor(find(id));
  stop(true);token++;sel=id;render()};
$('#gear').onclick=settings;
$('#head').onclick=e=>{if(e.target.closest('#back')){stop(true);token++;view='home';render()}};
$('#plus').onclick=()=>{if(!unlock())return;
  if(view==='home'){const n=prompt('New team name');if(!n)return;const t=newTeam(n);S.teams.push(t);open(t.id);return}
  const p={id:uid(),name:'',num:'',start:0,len:15,off:0,duck:.25,vol:1,vvol:1,fade:1.5,isNew:true};team().players.push(p);editor(p)};
$('#vol').oninput=e=>{S.master=+e.target.value};$('#vol').onchange=save;
$('#stop').onclick=()=>{token++;stop()};
$('#go').onclick=()=>{const p=selected();if(p){sel=p.id;play(p,undefined,true).catch(x=>alert('Could not play that file: '+x.message))}};
$('#nl').onclick=()=>{view='team';render()};$('#np').onclick=()=>{if(unlock()){stop(true);view='players';render()}};
// drag the ≡ handle to reorder
$('#list').onpointerdown=e=>{const g=e.target.closest('.grip');if(!g)return;e.preventDefault();const row=g.parentElement,list=$('#list');row.classList.add('drag');
  const move=ev=>{const other=[...list.children].find(c=>{const r=c.getBoundingClientRect();return c!==row&&ev.clientY>r.top&&ev.clientY<r.bottom});
    if(other){const r=other.getBoundingClientRect();list.insertBefore(row,ev.clientY<r.top+r.height/2?other:other.nextSibling)}};
  const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
    team().players=[...list.children].map(c=>find(c.dataset.id));save();render()};
  addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up)};
async function refresh(){
  $('#pull').hidden=false;$('#pull').textContent='Checking for a new version…';
  try{await reg.update();const w=reg.installing||reg.waiting;
    if(w)await new Promise(r=>{const c=()=>{if(w.state==='activated'||w.state==='redundant')r()};w.addEventListener('statechange',c);c();setTimeout(r,15000)});
    location.reload()}
  catch(e){$('#pull').textContent='No connection. Still on version '+VERSION;setTimeout(()=>$('#pull').hidden=true,2500)}}
const sliders=[['start','Song starts at (seconds into the song)',0,15,.1],['len','Song plays for (seconds)',3,90,.5],['duck','Song volume under the announcement',0,1,.05],['vol','Song volume',0,1.5,.05],['vvol','Announcement volume',0,1.5,.05],['fade','Fade out (seconds)',0,5,.1]];
function editor(o){
  const p={...o},d=$('#dlg');let rec;
  const sw=(id,t,on)=>`<label><input type="checkbox" id="${id}" ${on?'checked':''}> ${t}</label>`;
  d.innerHTML=`<div class="bar top"><button data-m="">🎤🎵 ▶</button><button data-m="voice">🎤 ▶</button><button data-m="song">🎵 ▶</button></div><div class="row">Name<input type="text" id="nm" value="${esc(p.name)}"></div><div class="row">Number<input type="text" id="no" inputmode="numeric" value="${esc(p.num)}"></div><div class="grid">
${sw('out','Benched',p.out)}${sw('von','Play voice',p.von!==false)}${sw('mon','Play music',p.mon!==false)}${sw('soft','Soften music',p.soft!==false)}</div>
<label>Song MP3 <small id="hs">${p.song?'Saved':'None'}</small></label><input type="file" id="fs">
<label>Announcement <small id="hi">${p.intro?'Saved':'None'}</small></label><input type="file" id="fi"><div class="bar"><button id="rec">Record</button><button id="ss">Save song</button><button id="si">Save intro</button></div>
<div class="mt"><b>Music Testing</b><div id="mn"></div><div id="mc">0:00.0</div><div class="s"><input type="range" id="ms" min="0" max="1" step="0.1" value="0" aria-label="Song position"></div>
<div class="bar"><button data-j="-5">−5 s</button><button id="mp" class="y">▶ Play</button><button data-j="5">+5 s</button></div><div class="bar"><button id="m0">⏮ Restart</button><button id="mset">Set start here</button></div></div>
<label>Order: drag the voice or music block <b id="voff"></b></label><div id="tl2"><div id="bv">Voice</div><div id="bm">Music</div></div><div class="bar"><button data-o="-.1">◀ Music earlier</button><button data-o=".1">Music later ▶</button></div>
${sliders.map(([k,t,a,z,s])=>`<label>${t}: ${k==='start'?`<input type="number" id="vstart" inputmode="decimal" min="0" step="0.1" value="${p.start}">`:`<b id="v${k}">${p[k]}</b>`}</label><div class="s"><button data-k="${k}" data-d="-1">−</button><input type="range" id="${k}" min="${a}" max="${z}" step="${s}" value="${p[k]}"><button data-k="${k}" data-d="1">+</button></div>${k==='start'?'<div class="bar"><button data-w="-15">◀ Earlier 15 s</button><button data-w="15">Later 15 s ▶</button></div>':''}`).join('')}
<div class="bar foot"><button id="halt">Stop</button><button id="ok" class="y">Save</button><button id="no2">Cancel</button><button id="del">Delete</button></div>`;
  let vd=4;
  const lines=()=>{const q=100/20,v=Math.max(0,-p.off),m=Math.max(0,p.off);
    $('#bv').style.cssText=`left:${v*q}%;width:${Math.min(vd*q,100-v*q)}%`;$('#bm').style.cssText=`left:${m*q}%;width:${Math.min(p.len*q,100-m*q)}%`;
    $('#voff').textContent=p.off>0?`(voice leads by ${p.off.toFixed(1)} s)`:p.off<0?`(music leads by ${(-p.off).toFixed(1)} s)`:'(together)'};
  const shift=x=>{p.off=Math.round(Math.max(-15,Math.min(15,x))*10)/10;lines()};
  const win=v=>{const r=$('#start'),a=Math.max(0,Math.floor(v/15)*15);r.min=a;r.max=a+15;r.value=v};
  let buf=null,src=null,pos=0,at=0,timer,load=0;
  const now=()=>src?Math.min(buf.duration,pos+ac.currentTime-at):pos;
  const show=()=>{if(!d.open)return;const x=now();$('#mc').textContent=Math.floor(x/60)+':'+(x%60).toFixed(1).padStart(4,'0')+(buf?' / '+time(buf.duration):'');$('#ms').value=x;$('#mp').textContent=src?'❚❚ Pause':'▶ Play'};
  const pause=()=>{load++;clearInterval(timer);if(src){pos=now();src.onended=null;src.stop();src=null}if($('#mc'))show()};
  const playAt=async x=>{stop(true);token++;const my=++load;if(!p.song)return alert('Add a song first.');session('playback');fresh();
    try{buf||=await decode(p.song)}catch(e){return alert('Could not play that file: '+e.message)}
    if(my!==load)return;pos=x>=buf.duration?0:x;$('#ms').max=buf.duration;src=ac.createBufferSource();src.buffer=buf;const g=ac.createGain();g.gain.value=(S.master??1)*p.vol;g.connect(ac.destination);src.connect(g);at=ac.currentTime;src.start(0,pos);
    src.onended=()=>{src=null;pos=0;clearInterval(timer);show()};timer=setInterval(show,100);show()};
  const jump=x=>{const on=!!src;pause();pos=Math.max(0,buf?Math.min(x,buf.duration):x);on?playAt(pos):show()};
  const songName=()=>{const id=p.song;if(!id)return $('#mn').textContent='No song added yet';req(store('files').get(id)).then(f=>$('#mn').textContent=f.name||'Saved song')};
  const resetTest=()=>{pause();buf=null;pos=0;songName();show()};
  const length=()=>p.intro&&clip(p.intro).then(b=>{vd=b.duration;lines()}).catch(()=>{});
  const set=k=>{p[k]=+$('#'+k).value;if(k==='start')$('#vstart').value=p[k];else $('#v'+k).textContent=p[k];lines()};
  sliders.forEach(([k])=>$('#'+k).oninput=()=>set(k));
  $('#vstart').oninput=e=>{const v=parseFloat(e.target.value);if(!(v>=0))return;p.start=v;win(v)};
  const put=async(f,key,hint)=>{const id=uid();try{await req(store('files','readwrite').put(f,id));await decode(id);p[key]=id;$(hint).textContent='Added';if(key==='song')resetTest();length()}catch(x){alert('That file could not be added: '+x.message)}};
  $('#fs').onchange=e=>put(e.target.files[0],'song','#hs');$('#fi').onchange=e=>put(e.target.files[0],'intro','#hi');
  $('#rec').onclick=async()=>{
    if(rec)return rec.stop();
    try{session('play-and-record');const s=await navigator.mediaDevices.getUserMedia({audio:true}),c=[];rec=new MediaRecorder(s);
      rec.ondataavailable=e=>c.push(e.data);
      rec.onstop=async()=>{s.getTracks().forEach(t=>t.stop());session('playback');const type=rec.mimeType;rec=null;$('#rec').textContent='Record';await put(new Blob(c,{type}),'intro','#hi')};
      rec.start();$('#rec').textContent='Stop recording'}catch(x){alert('Microphone not available: '+x.message)}};
  d.onclick=async e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.k;
    if(b.id==='mp')src?pause():playAt(pos);
    if(b.id==='m0'){pause();playAt(0)}
    if(b.dataset.j)jump(now()+ +b.dataset.j);
    if(b.id==='mset'){p.start=Math.round(now()*10)/10;win(p.start);$('#vstart').value=p.start}
    if(b.dataset.o)shift(p.off+ +b.dataset.o);
    if(b.dataset.w){p.start=Math.max(0,Math.round((p.start+ +b.dataset.w)*10)/10);win(p.start);$('#vstart').value=p.start}
    if(b.id==='ss'||b.id==='si'){const id=b.id==='ss'?p.song:p.intro;if(!id)return alert('Nothing to save yet.');const f=await req(store('files').get(id));
      offer(f,($('#nm').value||'player')+(b.id==='ss'?'-song.':'-intro.')+(f.type.includes('mp4')?'m4a':'mp3'))}
    if(k){const r=$('#'+k);r.value=+r.value+r.step*b.dataset.d;set(k)}
    if('m' in b.dataset){audio();play({...p,name:$('#nm').value,von:$('#von').checked,mon:$('#mon').checked,soft:$('#soft').checked},b.dataset.m||undefined).catch(x=>alert(x.message))}
    if(b.id==='halt')stop();
    if(b.id==='ok'){Object.assign(o,p,{name:$('#nm').value,num:$('#no').value,out:$('#out').checked,von:$('#von').checked,mon:$('#mon').checked,soft:$('#soft').checked});await save();close();preload()}
    if(b.id==='no2'){if(o.isNew)remove();close()}
    if(b.id==='del'&&confirm('Delete '+o.name+'?')){remove();close()}};
  const remove=()=>{const L=team().players;L.splice(L.indexOf(o),1);save()};
  const close=()=>{rec?.stop();stop(true);delete o.isNew;save();d.close();render()};
  d.oncancel=e=>e.preventDefault();d.showModal();d.scrollTop=0;win(p.start);lines();length();mtHalt=pause;resetTest();$('#ms').oninput=e=>jump(+e.target.value);
  for(const id of ['bv','bm'])$('#'+id).onpointerdown=e=>{const el=e.target,x=e.clientX,o=p.off,pps=$('#tl2').clientWidth/20,dir=id==='bm'?1:-1;el.setPointerCapture(e.pointerId);
    el.onpointermove=ev=>shift(o+dir*(ev.clientX-x)/pps);el.onpointerup=el.onpointercancel=()=>el.onpointermove=null}}
const b64=f=>new Promise(y=>{const r=new FileReader();r.onload=()=>y(r.result);r.readAsDataURL(f)});
async function backup(teams){
  const files={};for(const t of teams)for(const p of t.players)for(const id of [p.song,p.intro])if(id)files[id]=await b64(await req(store('files').get(id)));
  const name=(teams.length>1?'diamond-dj-backup':teams[0].name.replace(/[^\w]+/g,'-'))+'-'+new Date().toISOString().slice(0,10)+'.json';
  offer(new Blob([JSON.stringify({S:{teams,pin:S.pin},files})],{type:'application/json'}),name)}
function restore(){
  const i=document.createElement('input');i.type='file';
  i.onchange=async()=>{try{const d=JSON.parse(await i.files[0].text());if(!d.S?.teams||!confirm('Restore '+d.S.teams.map(t=>t.name).join(', ')+'? Matching teams on this phone are replaced.'))return;
    for(const [id,u] of Object.entries(d.files)){const blob=await (await fetch(u)).blob();await req(store('files','readwrite').put(blob,id))}
    for(const t of d.S.teams){const k=S.teams.findIndex(x=>x.id===t.id);if(k<0)S.teams.push(t);else S.teams[k]=t}
    S.teams=S.teams.filter(t=>t.players.length||t.name!=='My team');S.team=d.S.teams[0].id;S.pin||=d.S.pin;await save();cache.clear();render();alert('Restore complete.')}catch(x){alert('Restore failed: '+x.message)}};
  i.click()}
$('#tools').onclick=e=>{if(e.target.textContent==='Import Team'&&unlock())restore()};
for(const d of [$('#dlg'),$('#dl')])if(!d.showModal){d.className='shim';d.showModal=()=>d.setAttribute('open','');d.close=()=>d.removeAttribute('open');Object.defineProperty(d,'open',{get:()=>d.hasAttribute('open')})}
(async()=>{
  const o=indexedDB.open('diamonddj',1);o.onupgradeneeded=()=>{o.result.createObjectStore('kv');o.result.createObjectStore('files')};db=await req(o);
  S=await req(store('kv').get('state'));
  if(!S){const t=newTeam('My team');S={teams:[t],team:t.id,pin:''}}
  render();navigator.storage?.persist?.();
  addEventListener('pointerdown',()=>{audio();preload()},{once:true});
  navigator.serviceWorker?.register('sw.js',{updateViaCache:'none'}).then(r=>reg=r)})();
