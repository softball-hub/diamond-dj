const VERSION='1.01';
const $=s=>document.querySelector(s),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let db,S,view='home',unlocked=false,out,reg,tab='players',editing=false,next=0,cur=null,ac;
const req=r=>new Promise((y,n)=>{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
const store=(n,m='readonly')=>db.transaction(n,m).objectStore(n);
const save=()=>req(store('kv','readwrite').put(S,'state')).catch(e=>alert('Could not save: '+e));
const team=()=>S.teams.find(t=>t.id===S.team);
const newTeam=name=>({id:uid(),name,players:[],sounds:[]});
const audio=()=>{ac||=new AudioContext();if(ac.state!=='running')ac.resume();return ac};
const session=t=>{if(navigator.audioSession)navigator.audioSession.type=t};
const cache=new Map();
async function decode(id){const f=await req(store('files').get(id));return audio().decodeAudioData(await f.arrayBuffer())}
// keeps only the part that plays, so a phone can hold a whole roster in memory
async function clip(id,start=0,len=600){
  if(!id)return null;const k=[id,start,len].join();
  if(!cache.has(k)){const b=await decode(id),r=b.sampleRate,a=Math.min(Math.floor(start*r),b.length-1),n=Math.max(1,Math.min(Math.floor(len*r),b.length-a));
    const o=audio().createBuffer(b.numberOfChannels,n,r);
    for(let c=0;c<b.numberOfChannels;c++)o.copyToChannel(b.getChannelData(c).subarray(a,a+n),c);cache.set(k,o)}
  return cache.get(k)}
const parts=p=>Promise.all([clip(p.song,p.start,p.len),clip(p.intro)]);
async function preload(){for(const p of [...team().players,...team().sounds])await parts(p).catch(()=>{})}
function stop(hard){
  if(!cur)return;const c=cur,t=ac.currentTime,d=(hard||c.stopping)?.03:1.5;
  c.stopping=true;c.m.gain.cancelScheduledValues(t);c.m.gain.setValueAtTime(c.m.gain.value,t);c.m.gain.linearRampToValueAtTime(0,t+d);
  c.end=Math.min(c.end,t+d);c.src.forEach(s=>s.stop(t+d));if(d<1){cur=null}}
async function play(p,mode){
  session('playback');audio();
  let [song,voice]=await parts(p);
  if(mode==='song'||(!mode&&p.mon===false))voice=mode?null:voice,song=mode?song:null;if(mode==='voice'||(!mode&&p.von===false))song=mode?null:song,voice=mode?voice:null;
  if(!song&&!voice)return alert('No audio yet. Tap Edit, then this name, to add it.');
  stop(true);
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
  cur={m,src,t,end,name:(p.num?'#'+p.num+' ':'')+p.name}}
setInterval(()=>{
  if(cur&&ac.currentTime>cur.end)cur=null;
  $('#prog').value=cur?(ac.currentTime-cur.t)/(cur.end-cur.t):0;
  $('#title').textContent=cur?cur.name+'  '+Math.ceil(cur.end-ac.currentTime)+'s':'Tap to play'},200);
const unlock=()=>{if(unlocked)return true;
  if(!S.pin){S.pin=prompt('Create an admin PIN. Share it only with people who may edit.')||'';if(!S.pin)return false;save()}
  else if(prompt('Admin PIN')!==S.pin)return false;return unlocked=true};
const btns=a=>a.map(x=>`<button>${x}</button>`).join('');
function render(){
  const home=view==='home',t=team();
  $('#left').textContent=home?(editing?'Done':'Edit'):'‹ Teams';
  $('#plus').textContent=home?'+ Team':'+';$('#edit').hidden=home;$('#edit').textContent=editing?'Done':'Edit';
  $('#ver').textContent='Version '+VERSION;$('#tabs').hidden=home;$('#volrow').hidden=home;$('#vol').value=S.master??1;
  $('#head').innerHTML=home?'<h2>Teams</h2>':`<h2 class="card">🥎 ${esc(t.name)}</h2>`;
  $('#tools').innerHTML=home&&editing?btns(['Back up','Restore','Change PIN']):'';
  $('#tl').className=tab==='players'?'y':'';$('#ts').className=tab==='sounds'?'y':'';
  if(home){$('#list').innerHTML=S.teams.map(x=>`<div class="p" data-id="${x.id}"><button class="go"><span class="num">🥎</span><span>${esc(x.name)}<small>${x.players.length} players</small></span></button><button data-a="ren" aria-label="Rename">⋯</button></div>`).join('');return}
  $('#list').innerHTML=t[tab].map((p,i)=>`<div class="p ${p.out?'out':''} ${tab==='players'&&i===next?'next':''}" data-i="${i}">
<button class="go"><span>${p.out?'🪑 ':''}${esc(p.name)}<small>${!p.song&&!p.intro?'No audio':''}</small></span><span class="num">${esc(p.num)}</span></button>
${editing?'<button data-a="up" aria-label="Move up">▲</button><button data-a="dn" aria-label="Move down">▼</button>':`<button data-a="open" class="ic" aria-label="Edit player">${p.intro?'🎤':''}${p.song?'🎵':''} ›</button>`}</div>`).join('')||'<p>Nothing here yet. Tap + to add.</p>'}
function advance(i){const L=team().players;for(let k=1;k<=L.length;k++){const j=(i+k)%L.length;if(!L[j].out){next=j;break}}}
const open=id=>{stop(true);S.team=id;view='team';tab='players';editing=false;next=0;cache.clear();save();render();scrollTo(0,0);preload()};
$('#list').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const row=b.closest('.p'),a=b.dataset.a;
  if(view==='home'){const x=S.teams.find(y=>y.id===row.dataset.id);
    if(a!=='ren')return open(x.id);
    if(unlock()){const n=prompt('Team name',x.name);if(n){x.name=n;save();render()}}return}
  const L=team()[tab],i=+row.dataset.i;
  if(a==='up'||a==='dn'){const j=i+(a==='up'?-1:1);if(L[j]){[L[i],L[j]]=[L[j],L[i]];await save()}return render()}
  if(a==='open'){if(unlock())editor(L[i]);return}
  try{await play(L[i]);if(tab==='players'){advance(i);render()}}catch(x){alert('Could not play that file: '+x.message)}};
$('#left').onclick=()=>{if(view==='team'){view='home';editing=false}else if(editing)editing=false;else if(unlock())editing=true;render()};
$('#edit').onclick=()=>{if(editing||unlock()){editing=!editing;render()}};
$('#plus').onclick=()=>{if(!unlock())return;
  if(view==='home'){const n=prompt('New team name');if(!n)return;const t=newTeam(n);S.teams.push(t);open(t.id);return}
  const p={id:uid(),name:'',num:'',start:0,len:tab==='sounds'?30:15,off:0,duck:.25,vol:1,vvol:1,fade:1.5,isNew:true};team()[tab].push(p);editor(p)};
$('#vol').oninput=e=>{S.master=+e.target.value;if(out)out.gain.value=S.master};$('#vol').onchange=save;
$('#stop').onclick=()=>stop();
$('#tl').onclick=()=>{tab='players';render()};$('#ts').onclick=()=>{tab='sounds';render()};
// pull down to check for a new version
let y0=null,pull=0;
addEventListener('touchstart',e=>{y0=scrollY<=0&&!$('#dlg').open&&e.target.type!=='range'?e.touches[0].clientY:null;pull=0},{passive:true});
addEventListener('touchmove',e=>{if(y0===null)return;pull=e.touches[0].clientY-y0;$('#pull').hidden=pull<30;$('#pull').textContent=pull>110?'Release to refresh':'Pull to refresh'},{passive:true});
addEventListener('touchend',()=>{if(y0!==null&&pull>110)refresh();else $('#pull').hidden=true;y0=null});
async function refresh(){
  $('#pull').hidden=false;$('#pull').textContent='Checking for a new version…';
  try{await reg.update();const w=reg.installing||reg.waiting;
    if(w)await new Promise(r=>{const c=()=>{if(w.state==='activated'||w.state==='redundant')r()};w.addEventListener('statechange',c);c();setTimeout(r,15000)});
    location.reload()}
  catch(e){$('#pull').textContent='No connection. Still on version '+VERSION;setTimeout(()=>$('#pull').hidden=true,2500)}}
const sliders=[['start','Song starts at (seconds into the song)',0,15,.1],['len','Song plays for (seconds)',3,90,.5],['off','Order: left = song first, right = announcement first (seconds apart)',-15,15,.1],['duck','Song volume under the announcement',0,1,.05],['vol','Song volume',0,1.5,.05],['vvol','Announcement volume',0,1.5,.05],['fade','Fade out (seconds)',0,5,.1]];
function editor(o){
  const p={...o},d=$('#dlg');let rec;
  const sw=(id,t,on)=>`<label><input type="checkbox" id="${id}" ${on?'checked':''}> ${t}</label>`;
  d.innerHTML=`<div class="bar"><button data-m="">🎤🎵 ▶</button><button data-m="voice">🎤 ▶</button><button data-m="song">🎵 ▶</button></div><label>Name</label><input type="text" id="nm" value="${esc(p.name)}"><label>Number</label><input type="text" id="no" inputmode="numeric" value="${esc(p.num)}">
${sw('out','Benched',p.out)}${sw('von','Play voice',p.von!==false)}${sw('mon','Play music',p.mon!==false)}${sw('soft','Soften music during voice',p.soft!==false)}
<label>Song MP3 <small id="hs">${p.song?'Saved':'None'}</small></label><input type="file" id="fs">
<label>Announcement <small id="hi">${p.intro?'Saved':'None'}</small></label><input type="file" id="fi"><div class="bar"><button id="rec">Record</button></div>
${sliders.map(([k,t,a,z,s])=>`<label>${t}: ${k==='start'?`<input type="number" id="vstart" inputmode="decimal" min="0" step="0.1" value="${p.start}">`:`<b id="v${k}">${p[k]}</b>`}</label><div class="s"><button data-k="${k}" data-d="-1">−</button><input type="range" id="${k}" min="${a}" max="${k==='start'?Math.max(z,Math.ceil(p.start)):z}" step="${s}" value="${p[k]}"><button data-k="${k}" data-d="1">+</button></div>`).join('')}
<div class="bar foot"><button id="halt">Stop</button><button id="ok" class="y">Save</button><button id="no2">Cancel</button><button id="del">Delete</button></div>`;
  const set=k=>{p[k]=+$('#'+k).value;if(k==='start')$('#vstart').value=p[k];else $('#v'+k).textContent=p[k]};
  sliders.forEach(([k])=>$('#'+k).oninput=()=>set(k));
  $('#vstart').oninput=e=>{const v=parseFloat(e.target.value);if(!(v>=0))return;const r=$('#start');r.max=Math.max(15,Math.ceil(v));r.value=v;p.start=v};
  const put=async(f,key,hint)=>{const id=uid();try{await req(store('files','readwrite').put(f,id));await decode(id);p[key]=id;$(hint).textContent='Added'}catch(x){alert('That file could not be added: '+x.message)}};
  $('#fs').onchange=e=>put(e.target.files[0],'song','#hs');$('#fi').onchange=e=>put(e.target.files[0],'intro','#hi');
  $('#rec').onclick=async()=>{
    if(rec)return rec.stop();
    try{session('play-and-record');const s=await navigator.mediaDevices.getUserMedia({audio:true}),c=[];rec=new MediaRecorder(s);
      rec.ondataavailable=e=>c.push(e.data);
      rec.onstop=async()=>{s.getTracks().forEach(t=>t.stop());session('playback');const type=rec.mimeType;rec=null;$('#rec').textContent='Record';await put(new Blob(c,{type}),'intro','#hi')};
      rec.start();$('#rec').textContent='Stop recording'}catch(x){alert('Microphone not available: '+x.message)}};
  d.onclick=async e=>{const b=e.target,k=b.dataset.k;
    if(k){const r=$('#'+k);r.value=+r.value+r.step*b.dataset.d;set(k)}
    if('m' in b.dataset){audio();play({...p,name:$('#nm').value,von:$('#von').checked,mon:$('#mon').checked,soft:$('#soft').checked},b.dataset.m||undefined).catch(x=>alert(x.message))}
    if(b.id==='halt')stop();
    if(b.id==='ok'){Object.assign(o,p,{name:$('#nm').value,num:$('#no').value,out:$('#out').checked,von:$('#von').checked,mon:$('#mon').checked,soft:$('#soft').checked});await save();close();preload()}
    if(b.id==='no2'){if(o.isNew)remove();close()}
    if(b.id==='del'&&confirm('Delete '+o.name+'?')){remove();close()}};
  const remove=()=>{const L=team()[tab];L.splice(L.indexOf(o),1);save()};
  const close=()=>{rec?.stop();stop(true);delete o.isNew;save();d.close();render()};
  d.oncancel=e=>e.preventDefault();d.showModal()}
const b64=f=>new Promise(y=>{const r=new FileReader();r.onload=()=>y(r.result);r.readAsDataURL(f)});
async function backup(){
  const files={};for(const t of S.teams)for(const p of [...t.players,...t.sounds])for(const id of [p.song,p.intro])if(id)files[id]=await b64(await req(store('files').get(id)));
  const f=new File([JSON.stringify({S,files})],'diamond-dj-backup.json',{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.textContent='Save backup file';a.className='y';a.style.padding='12px';
  a.onclick=e=>{if(navigator.canShare?.({files:[f]})){e.preventDefault();navigator.share({files:[f]}).catch(()=>{})}};
  $('#tools').append(a)}
function restore(){
  const i=document.createElement('input');i.type='file';i.accept='.json';
  i.onchange=async()=>{try{const d=JSON.parse(await i.files[0].text());if(!d.S?.teams||!confirm('Replace everything on this phone with the backup?'))return;
    for(const [id,u] of Object.entries(d.files))await req(store('files','readwrite').put(await (await fetch(u)).blob(),id));
    S=d.S;await save();cache.clear();next=0;render();preload()}catch(x){alert('Restore failed: '+x.message)}};
  i.click()}
$('#tools').onclick=e=>{const x=e.target.textContent;if(e.target.tagName!=='BUTTON'||!unlock())return;
  if(x==='Back up')backup();if(x==='Restore')restore();
  if(x==='Change PIN'){const n=prompt('New admin PIN');if(n){S.pin=n;save()}}};
(async()=>{
  const o=indexedDB.open('diamonddj',1);o.onupgradeneeded=()=>{o.result.createObjectStore('kv');o.result.createObjectStore('files')};db=await req(o);
  S=await req(store('kv').get('state'));
  if(!S){const t=newTeam('My team');S={teams:[t],team:t.id,pin:''}}
  render();navigator.storage?.persist?.();
  addEventListener('pointerdown',()=>{audio();preload()},{once:true});
  navigator.serviceWorker?.register('sw.js',{updateViaCache:'none'}).then(r=>reg=r)})();
