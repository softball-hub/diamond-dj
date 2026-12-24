const $=s=>document.querySelector(s),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let db,S,tab='players',editing=false,next=0,cur=null,ac;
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
  if(mode==='song')voice=null;if(mode==='voice')song=null;
  if(!song&&!voice)return alert('No audio yet. Tap Edit, then this name, to add it.');
  stop(true);
  const t=ac.currentTime+.05,off=song&&voice?p.off:0,va=t+Math.max(0,-off),sa=t+Math.max(0,off);
  const m=ac.createGain();m.connect(ac.destination);const src=[];let end=t;
  const node=(buf,at,to)=>{const s=ac.createBufferSource();s.buffer=buf;s.connect(to);s.start(at);src.push(s);end=Math.max(end,at+buf.duration)};
  const gain=(v,to)=>{const g=ac.createGain();g.gain.value=v;g.connect(to);return g};
  if(voice)node(voice,va,gain(p.vvol,m));
  if(song){const f=gain(1,m),d=gain(p.vol,f),se=sa+song.duration,fd=Math.min(p.fade,song.duration);
    f.gain.setValueAtTime(1,se-fd);f.gain.linearRampToValueAtTime(0,se);
    d.gain.setValueAtTime(p.vol,t);
    if(voice){const a=Math.max(sa,va),b=va+voice.duration;if(b>a){d.gain.setTargetAtTime(p.vol*p.duck,a,.05);d.gain.setTargetAtTime(p.vol,b,.2)}}
    node(song,sa,d)}
  cur={m,src,t,end,name:(p.num?'#'+p.num+' ':'')+p.name}}
setInterval(()=>{
  if(cur&&ac.currentTime>cur.end)cur=null;
  $('#prog').value=cur?(ac.currentTime-cur.t)/(cur.end-cur.t):0;
  $('#title').textContent=cur?cur.name+'  '+Math.ceil(cur.end-ac.currentTime)+'s':'Tap to play'},200);
function render(){
  $('#team').innerHTML=S.teams.map(t=>`<option value="${t.id}" ${t.id===S.team?'selected':''}>${esc(t.name)}</option>`).join('');
  $('#edit').textContent=editing?'Done':'Edit';
  $('#tl').className=tab==='players'?'y':'';$('#ts').className=tab==='sounds'?'y':'';
  $('#tools').innerHTML=editing?['Add','New team','Rename team','Back up','Restore','Change PIN'].map(x=>`<button>${x}</button>`).join(''):'';
  const L=team()[tab];
  $('#list').innerHTML=L.map((p,i)=>`<div class="p ${p.out?'out':''} ${tab==='players'&&i===next?'next':''}" data-i="${i}">
<button class="go">${tab==='players'?`<span class="num">${esc(p.num)}</span>`:''}<span>${esc(p.name)}<small>${p.out?'Absent':!p.song&&!p.intro?'No audio':''}</small></span></button>
${editing?'<button data-a="up" aria-label="Move up">▲</button><button data-a="dn" aria-label="Move down">▼</button>':tab==='players'?'<button data-a="song">Song</button><button data-a="voice">Voice</button>':''}</div>`).join('')||'<p>Nothing here yet. Tap Edit, then Add.</p>'}
function advance(i){const L=team().players;for(let k=1;k<=L.length;k++){const j=(i+k)%L.length;if(!L[j].out){next=j;break}}}
$('#list').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const L=team()[tab],i=+b.closest('.p').dataset.i,a=b.dataset.a;
  if(a==='up'||a==='dn'){const j=i+(a==='up'?-1:1);if(L[j]){[L[i],L[j]]=[L[j],L[i]];await save()}return render()}
  if(editing)return editor(L[i]);
  try{await play(L[i],a);if(tab==='players'){advance(i);render()}}catch(x){alert('Could not play that file: '+x.message)}};
$('#stop').onclick=()=>stop();
$('#team').onchange=e=>{stop(true);S.team=e.target.value;next=0;cache.clear();save();render();preload()};
$('#tl').onclick=()=>{tab='players';render()};$('#ts').onclick=()=>{tab='sounds';render()};
$('#edit').onclick=()=>{
  if(!editing){if(!S.pin){S.pin=prompt('Create an admin PIN. Share it only with people who may edit.')||'';if(!S.pin)return;save()}
    else if(prompt('Admin PIN')!==S.pin)return}
  editing=!editing;render()};
const sliders=[['start','Song starts at (seconds into the song)',0,15,.1],['len','Song plays for (seconds)',3,90,.5],['off','Order: left = song first, right = announcement first (seconds apart)',-15,15,.1],['duck','Song volume under the announcement',0,1,.05],['vol','Song volume',0,1.5,.05],['vvol','Announcement volume',0,1.5,.05],['fade','Fade out (seconds)',0,5,.1]];
function editor(o){
  const p={...o},d=$('#dlg');let rec;
  d.innerHTML=`<label>Name</label><input type="text" id="nm" value="${esc(p.name)}"><label>Number</label><input type="text" id="no" inputmode="numeric" value="${esc(p.num)}">
<label><input type="checkbox" id="out" ${p.out?'checked':''}> Absent today</label>
<label>Song MP3 <small id="hs">${p.song?'Saved':'None'}</small></label><input type="file" id="fs">
<label>Announcement <small id="hi">${p.intro?'Saved':'None'}</small></label><input type="file" id="fi"><div class="bar"><button id="rec">Record</button></div>
${sliders.map(([k,t,a,z,s])=>`<label>${t}: ${k==='start'?`<input type="number" id="vstart" inputmode="decimal" min="0" step="0.1" value="${p.start}">`:`<b id="v${k}">${p[k]}</b>`}</label><div class="s"><button data-k="${k}" data-d="-1">−</button><input type="range" id="${k}" min="${a}" max="${k==='start'?Math.max(z,Math.ceil(p.start)):z}" step="${s}" value="${p[k]}"><button data-k="${k}" data-d="1">+</button></div>`).join('')}
<div class="bar foot"><button id="test">Test</button><button id="halt">Stop</button><button id="ok" class="y">Save</button><button id="no2">Cancel</button><button id="del">Delete</button></div>`;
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
    if(b.id==='test'){audio();play({...p,name:$('#nm').value}).catch(x=>alert(x.message))}
    if(b.id==='halt')stop();
    if(b.id==='ok'){Object.assign(o,p,{name:$('#nm').value,num:$('#no').value,out:$('#out').checked});await save();close();preload()}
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
$('#tools').onclick=e=>{const x=e.target.textContent;if(e.target.tagName!=='BUTTON')return;
  if(x==='Add'){const p={id:uid(),name:'',num:'',start:0,len:15,off:0,duck:.25,vol:1,vvol:1,fade:1.5,isNew:true};if(tab==='sounds')p.len=30;team()[tab].push(p);editor(p)}
  if(x==='New team'||x==='Rename team'){const n=prompt('Team name',x==='New team'?'':team().name);if(!n)return;
    if(x==='New team'){const t=newTeam(n);S.teams.push(t);S.team=t.id;next=0}else team().name=n;save();render()}
  if(x==='Back up')backup();if(x==='Restore')restore();
  if(x==='Change PIN'){const n=prompt('New admin PIN');if(n){S.pin=n;save()}}};
(async()=>{
  const o=indexedDB.open('diamonddj',1);o.onupgradeneeded=()=>{o.result.createObjectStore('kv');o.result.createObjectStore('files')};db=await req(o);
  S=await req(store('kv').get('state'));
  if(!S){const t=newTeam('My team');S={teams:[t],team:t.id,pin:''}}
  render();navigator.storage?.persist?.();
  addEventListener('pointerdown',()=>{audio();preload()},{once:true});
  navigator.serviceWorker?.register('sw.js')})();
