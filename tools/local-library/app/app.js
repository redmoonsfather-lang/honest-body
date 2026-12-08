'use strict';
const $=id=>document.getElementById(id);
const localFile=location.protocol==='file:'||Boolean(window.MEMORY_TIMELINE_DEMO_AUDIO);
const DAY=86400000,SH=28800000;
const clock=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const dayLabel=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'long',day:'numeric',weekday:'short'});
const typeNames={heart_rate:'心率',stress:'压力评分',sleep:'睡眠',activity:'运动',workout:'运动',cycle:'恢复周期',summary:'区间汇总'};
const state={space:'demo',voices:[],health:[],days:[],date:'',kind:'voice',selected:null,segment:null,focusTime:null,query:'',limit:60,busy:false,transcription:false,zoom:true};
let chartHits=[],currentAudio=null,requestGeneration=0,libraryNote='',formType='audio',searchTimer;
const routes=['搜索','时间列表','活动区间','心率采样','会议回顾','音量变化'];
const statsCache=new Map(),confirmed=new Set();let pathNo=0,lastPath='',entry='时间列表';
function routeFor(r){return r.kind==='heart_rate'&&sample(r)?'心率采样':['activity','workout'].includes(r.kind)?'活动区间':'时间列表'}
function startPath(route,key){const full=state.space+'/'+route+'/'+key;if(lastPath!==full){pathNo++;lastPath=full}entry=route}
function statsKey(){return 'memory-timeline-library:found:v1:'+state.space}
function statsData(){const k=statsKey();if(!statsCache.has(k)){let entries=[];try{entries=JSON.parse(localStorage.getItem(k)||'[]')}catch{}statsCache.set(k,Array.isArray(entries)?entries.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.day)&&routes.includes(x.entry)&&Number.isInteger(x.count)&&x.count>0):[])}return statsCache.get(k)}
function confirmPhrase(v,s){const today=day(Date.now()),episode=[state.space,today,pathNo,v.uid,s.offset].join('/');if(confirmed.has(episode))return;const rows=statsData(),row=rows.find(x=>x.day===today&&x.entry===entry);if(row)row.count++;else rows.push({day:today,entry,count:1});confirmed.add(episode);try{localStorage.setItem(statsKey(),JSON.stringify(rows))}catch{}}
function statsDialog(){const rows=statsData().slice().sort((a,b)=>b.day.localeCompare(a.day)||a.entry.localeCompare(b.entry));$('statsTitle').textContent=(state.space==='demo'?'演示':'个人')+'找回记录';const host=$('statsRows');host.replaceChildren();if(!rows.length)host.append(el('p','caption','还没有主动确认的找回记录。'));
 for(const row of rows){const item=el('div','statsrow');item.append(el('span','',row.day),el('span','',row.entry),el('strong','',row.count+' 次'));host.append(item)}$('downloadStats').disabled=!rows.length;$('statsDialog').showModal()}
function downloadStats(){const rows=statsData().slice().sort((a,b)=>a.day.localeCompare(b.day)||a.entry.localeCompare(b.entry));const contents='\uFEFF日期,入口,次数\r\n'+rows.map(x=>[x.day,x.entry,x.count].join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([contents],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=(state.space==='demo'?'演示':'个人')+'找回统计.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const tms=s=>typeof s==='string'&&/(Z|[+-]\d\d:?\d\d)$/i.test(s)&&Number.isFinite(Date.parse(s))?Date.parse(s):null;
const day=t=>new Date(t+SH).toISOString().slice(0,10);
const midnight=d=>Date.parse(d+'T00:00:00+08:00');
const fmt=(t,sec=true)=>Number.isFinite(t)?(sec?clock.format(t):clock.format(t).slice(0,5)):'时间未知';
const num=x=>x!==null&&x!==''&&x!==undefined&&Number.isFinite(Number(x))?Number(x):null;
const hit=(a,b)=>!!a&&!!b&&a[0]<b[1]&&b[0]<a[1];
const contains=(interval,t)=>!!interval&&Number.isFinite(t)&&t>=interval[0]&&t<interval[1];
const sample=r=>['heart_rate','stress'].includes(r.kind)&&r.end===null&&r.precision==='sample';
function el(tag,cls='',text=''){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==null&&text!=='')n.textContent=String(text);return n}
function button(cls,label,fn){const n=el('button',cls,label);n.type='button';n.addEventListener('click',fn);return n}
function banner(text){$('banner').textContent=text;$('banner').hidden=!text}
function dualTab(a,b,first){a.setAttribute('aria-pressed',String(first));b.setAttribute('aria-pressed',String(!first))}
function pointSpan(r){if(!r.anchored)return null;if(r.end!==null&&r.end>r.start)return [r.start,r.end];if(sample(r))return [r.start,r.start+1];return null}
function clipSpan(r){if(!r.media||r.start===null)return null;const lo=r.start+r.mediaOffset*1000;const hi=r.mediaDuration!==null?lo+r.mediaDuration*1000:r.end;return Number.isFinite(hi)&&hi>lo?[lo,hi]:null}
function phraseSpan(r,s){if(!r.anchored)return null;const lo=r.start+s.offset*1000;return [lo,s.endOffset!==null?r.start+s.endOffset*1000:lo+1]}
function clean(row,isVoice,i){
 const start=tms(row.start),end=tms(row.end);
 const anchored=start!==null&&row.anchored!==false&&row.matchable!==false&&(!row.end||end!==null&&end>=start)&&!/(时区不明|无绝对锚点|绝对时间未知|unknown timezone|unanchored)/i.test(row.timeBasis||'');
 let r={...row,start,end,anchored,uid:(isVoice?'v':'h')+i,category:isVoice?'voice':'health',precisionSeconds:num(row.precisionSeconds)||0};
 if(isVoice){r.title=String(row.title||'未命名录音');r.mediaOffset=num(row.mediaOffset)||0;r.mediaDuration=num(row.mediaDuration);r.segments=(row.segments||[]).filter(s=>num(s.offset)!==null&&num(s.offset)>=0).map(s=>({offset:Number(s.offset),endOffset:num(s.endOffset)>Number(s.offset)?Number(s.endOffset):null,text:String(s.text||''),speaker:String(s.speaker||'')})).sort((a,b)=>a.offset-b.offset)}
 return r;
}
function metric(r){return [r.value,r.unit].filter(v=>v!==undefined&&v!==null&&v!=='').join(' ')}
function title(r){if(r.category==='voice')return r.title;let name=r.label||typeNames[r.kind]||'身体记录';if(r.kind==='heart_rate'||r.kind==='stress')return name+(metric(r)?' · '+metric(r):'');return name}
function spanText(r){if(!r.anchored)return '时间待核';const seconds=r.precisionSeconds<60;let t=fmt(r.start,seconds);if(r.end!==null&&r.end>r.start)t+=' – '+(day(r.start)!==day(r.end)?day(r.end)+' ':'')+fmt(r.end,seconds);return t}
function scope(r){if(r.kind==='cycle')return '整个恢复周期';if(r.kind==='activity'||r.kind==='workout')return '整场运动';if(r.kind==='sleep')return '整个睡眠时段';return '整个区间'}
function metricDetail(r){
 const m=r.metrics||{};const pairs=[['Average HR (bpm)','平均心率'],['Max HR (bpm)','最高心率'],['Resting heart rate (bpm)','静息心率']];
 return pairs.filter(p=>m[p[0]]!==undefined&&m[p[0]]!=='').map(p=>p[1]+' '+m[p[0]]+' bpm').join(' · ');
}
function allDates(rows){
 const list=new Set();for(const r of rows){if(!r.anchored){list.add('?');continue}const b=pointSpan(r);let d=midnight(day(r.start));const last=midnight(day(b?b[1]-1:r.start));for(let i=0;d<=last&&i<3660;i++,d+=DAY)list.add(day(d));}
 return Array.from(list).sort((a,b)=>a==='?'?1:b==='?'?-1:b.localeCompare(a));
}
function onDay(r){if(state.date==='?')return !r.anchored;if(!r.anchored||!state.date)return false;const lo=midnight(state.date);return pointSpan(r)?hit(pointSpan(r),[lo,lo+DAY]):day(r.start)===state.date}
function contextFor(v,span=pointSpan(v)){return state.health.filter(h=>hit(span,pointSpan(h))).sort((a,b)=>{const score=x=>sample(x)?0:x.kind==='activity'?1:x.kind==='cycle'?4:2;return score(a)-score(b)||a.start-b.start})}
function currentRows(){return (state.kind==='voice'?state.voices:state.health).filter(onDay).sort((a,b)=>(a.start??0)-(b.start??0))}
function chooseLanding(){
 let best=null,rank=-1;
 const detailed=state.health.filter(r=>r.kind==='activity'||r.kind==='workout'||r.kind==='heart_rate'||r.kind==='stress');
 for(const v of state.voices){if(!v.anchored)continue;const win=clipSpan(v);let score=win?3:1;if(win){if(detailed.some(h=>sample(h)&&hit(pointSpan(h),win)))score+=2;if(detailed.some(h=>!sample(h)&&hit(pointSpan(h),win)))score+=3}
 if(score>rank||score===rank&&v.start>best.start){best=v;rank=score}}
 return best;
}
function install(data,preferId){
 state.voices=(data.voices||[]).map((r,i)=>clean(r,true,i));state.health=(data.health?.records||[]).map((r,i)=>clean(r,false,i));libraryNote=data.health?.note||'';
 state.days=allDates([...state.voices,...state.health]);state.query='';$('query').value='';state.limit=60;state.segment=null;state.focusTime=null;
 let pick=state.voices.find(v=>v.id===(preferId||data.featuredVoiceId))||chooseLanding()||state.health.find(h=>h.anchored)||state.voices[0]||state.health[0]||null;
 state.date=pick?(pick.anchored?day(pick.start):'?'):'';state.kind=pick?.category||'voice';state.selected=pick;
 startPath('时间列表',pick?.uid||'');
 $('date').replaceChildren();for(const d of state.days){const opt=el('option','',d==='?'?'时间待核':dayLabel.format(midnight(d)));opt.value=d;$('date').append(opt)}
 if(!state.days.length){$('date').append(el('option','','暂无日期'));$('date').disabled=true}else{$('date').disabled=false;$('date').value=state.date}
 repaint();
}
async function rpc(path,options){
 const res=await fetch(path,options);let body;try{body=await res.json()}catch{throw Error('本地服务没有返回可读结果。')}
 if(!res.ok||body?.ok===false||body?.error)throw Error(body.error||'请求失败（'+res.status+'）');return body;
}
function offlineHint(){return '请在源码包中运行 python server.py，打开本机服务后即可导入或采集。'}
async function loadSpace(space,preferId){
 const gen=++requestGeneration;state.space=space;banner('');currentAudio?.pause();currentAudio=null;
 for(const b of document.querySelectorAll('[data-space]'))b.setAttribute('aria-pressed',String(b.dataset.space===space));
 $('spaceLabel').textContent=space==='demo'?'示例数据':'本机私有资料';$('headline').textContent=space==='demo'?'演示时间线':'我的时间线';
 $('detail').replaceChildren(el('p','empty','正在读取记录…'));$('list').replaceChildren();
 let data;
 try{
 if(localFile){if(space==='demo'&&window.DEMO_LIBRARY)data=window.DEMO_LIBRARY;else if(space==='personal'){data={};banner(offlineHint())}else throw Error('找不到本地演示数据。请将 app 和 demo 目录一起解压。')}
 else data=await rpc('/api/library?space='+space);
 }catch(e){if(gen!==requestGeneration)return;if(space==='demo'&&window.DEMO_LIBRARY){data=window.DEMO_LIBRARY;banner('使用离线演示数据。')}else {data={};banner(e.message)}}
 if(gen===requestGeneration)install(data,preferId);
}
function select(r,opts={}){
 if(!r)return;if(opts.entry)startPath(opts.entry,r.uid+(opts.segment?'/'+opts.segment.offset:''));state.selected=r;state.kind=r.category;state.segment=opts.segment??null;state.focusTime=opts.time??null;
 if(!onDay(r)){state.date=r.anchored?day(opts.time??r.start):'?';$('date').value=state.date}
 repaint();if(opts.scroll&&innerWidth<=650)$('detail').scrollIntoView({behavior:'smooth',block:'start'});
 if(opts.play)playAt(r,opts.time??(r.start+r.mediaOffset*1000));
}
function changeDay(d){if(!d)return;state.date=d;$('date').value=d;state.query='';$('query').value='';state.limit=60;state.segment=null;state.focusTime=null;let rows=currentRows();if(!rows.length){state.kind=state.kind==='voice'?'health':'voice';rows=currentRows()}state.selected=rows[0]||null;startPath('时间列表',d);repaint()}
function repaint(){dualTab($('voicesTab'),$('healthTab'),state.kind==='voice');const idx=state.days.indexOf(state.date);$('prev').disabled=idx<0||idx>=state.days.length-1;$('next').disabled=idx<=0;renderList();renderDetail();draw();
 $('coverage').textContent=[state.space==='demo'?'演示空间':'我的记录',state.voices.length+' 条语音',state.health.length+' 条身体记录',libraryNote].filter(Boolean).join(' · ')}
function searchRows(){
 const q=state.query.toLocaleLowerCase();const results=[];for(const r of state.voices){if(r.title.toLocaleLowerCase().includes(q))results.push({r});for(const s of r.segments)if(s.text.toLocaleLowerCase().includes(q)||s.speaker.toLocaleLowerCase().includes(q))results.push({r,s})}
 for(const r of state.health)if((title(r)+' '+(typeNames[r.kind]||'')).toLocaleLowerCase().includes(q))results.push({r});return results;
}
function renderList(){
 const q=state.query,rows=q?searchRows():currentRows().map(r=>({r}));$('listtitle').textContent=q?'搜索结果':'当日记录';
 const list=$('list');list.replaceChildren();if(!rows.length){list.append(el('p','empty',q?'没有找到相关话题或原话。':state.kind==='voice'?'这一天暂无语音。':'这一天暂无身体记录。'));return}
 for(const {r,s} of rows.slice(0,state.limit)){
 const at=s&&r.start!==null?r.start+s.offset*1000:null;const n=button('item'+(state.selected===r&&(!s||state.segment===s)?' selected':''),'',()=>select(r,{segment:s,time:at,scroll:true,entry:q?'搜索':routeFor(r)}));
 n.append(el('div','meta',(q&&r.anchored?day(r.start)+'  ':'')+(at!==null?fmt(at):spanText(r))),el('strong','',title(r)));if(s)n.append(el('div','snippet',s.text));else if(r.category==='voice')n.append(el('div','meta',r.media?'有原声':'仅文字或记录信息'));else n.append(el('div','meta',sample(r)?'带时刻采样':scope(r)+'汇总'));list.append(n);
 }
 if(rows.length>state.limit)list.append(button('more','查看更多（共 '+rows.length+' 项）',()=>{state.limit+=60;renderList()}));
}
function section(parent,label){const s=el('div','section');s.append(el('h3','',label));parent.append(s);return s}
function choice(parent,label,sub,cb){const n=button('choice','',cb);n.append(el('span','',label));if(sub)n.append(el('span','meta',sub));parent.append(n);return n}
function mediaUrl(raw){if(!raw)return '';const path=String(raw);if(window.MEMORY_TIMELINE_DEMO_AUDIO?.[path])return window.MEMORY_TIMELINE_DEMO_AUDIO[path];if(path.startsWith('/demo/')&&localFile)return '..'+path;const resolved=new URL(path,document.baseURI);return resolved.origin===location.origin?resolved.href:''}
function playAt(r,moment){
 if(contains(clipSpan(r),moment))playOffset((moment-r.start)/1000-r.mediaOffset);
}
function playOffset(pos){
 if(!currentAudio||!Number.isFinite(pos)||pos<0)return;
 const player=currentAudio;
 const seek=()=>{
   if(player!==currentAudio)return;
   if(Number.isFinite(player.duration)&&pos>=player.duration){banner('原声节选未覆盖这一句。');return}
   player.currentTime=pos;
   player.play().catch(()=>banner('播放未开始，可在播放器中点播放。'));
 };
 if(player.readyState>=1)seek();else player.addEventListener('loadedmetadata',seek,{once:true});
}
function appendMeetingReview(box, recording) {
 const sectionHost = section(box, '会议回顾');
 sectionHost.id = 'meeting-review';
 const candidates = recording.segments.map(segment => ({
   segment, cues: meetingCues(segment.text)
 })).filter(row => row.cues.length);
 if (!candidates.length) {
   sectionHost.append(el('p','caption','本段转写未命中复问、承诺或数量措辞。'));
   return;
 }
 sectionHost.append(el('p','caption','按原句措辞找到 '+candidates.length+' 个候选片段。点选查看原句和同期采样。'));
 function appendRow(row) {
   const {segment, cues} = row;
   const audioPosition = segment.offset - recording.mediaOffset;
   const covered = Boolean(recording.media) && audioPosition >= 0 &&
     (recording.mediaDuration === null || audioPosition < recording.mediaDuration);
   const at = recording.anchored ? fmt(recording.start + segment.offset * 1000) : '+' + segment.offset.toFixed(1) + ' 秒';
   const label = [at, cues.join(' / '), covered ? '回听原声' : '此句仅有转写'].join(' · ');
   const item = choice(sectionHost, segment.text, label, () => {
     const time = recording.anchored ? recording.start + segment.offset * 1000 : null;
     select(recording, {segment, time, entry:'会议回顾'});
     if (covered) playOffset(audioPosition);
   });
   item.classList.add('candidate');
   if (state.segment === segment) {
     item.setAttribute('aria-current','true');
     const span = phraseSpan(recording,segment);
     const points = state.health.filter(h => h.anchored && h.kind === 'heart_rate' &&
       sample(h) && num(h.value) !== null && contains(span,h.start));
     const first = points.sort((a,b) => a.start - b.start)[0];
     const summary = first ? '句内首个心率点　'+fmt(first.start)+' · '+metric(first)+'（共 '+points.length+' 个）'
       : '原句时间内无带时间戳的心率点';
     item.append(el('small','meta',summary));
   }
 }
 const selectedIndex = candidates.findIndex(row => row.segment === state.segment);
 const visibleCount = Math.max(5, selectedIndex + 1);
 candidates.slice(0,visibleCount).forEach(appendRow);
 if (candidates.length > visibleCount) {
   const more = button('more','展开其余 '+(candidates.length-visibleCount)+' 句',() => {
     more.remove();
     candidates.slice(visibleCount).forEach(appendRow);
   });
   sectionHost.append(more);
 }
}
const volumeResults = new WeakMap();
function appendSoundReview(box, recording) {
 if (!recording.media) return;
 const personal = state.space === 'personal' && !localFile && recording.id;
 if (!personal && !Array.isArray(recording.levelCues)) return;
 const host = section(box, '录音音量变化');
 function show(rows) {
   host.replaceChildren(el('h3', '', '录音音量变化'));
   host.append(el('p','caption', rows.length
     ? '这些位置连续两秒比前文响了至少 6 dB。点选可听前后原话，核对说话声和环境声。'
     : '这段原声没有达到筛选条件的持续音量上升。'));
   for (const row of rows) {
     const offset = recording.mediaOffset + row.second;
     const time = recording.anchored ? recording.start + offset * 1000 : null;
     const segment = recording.segments.find(s => s.offset <= offset && s.endOffset !== null && offset < s.endOffset);
     const label = (time === null ? '+' + offset + ' 秒' : fmt(time)) + '　比前文高 ' + row.deltaDb + ' dB';
     choice(host, label, segment ? segment.text : '回听这一处的原声', () => {
       select(recording, {segment, time, entry:'音量变化'});
       playOffset(row.second);
     });
   }
 }
 if (volumeResults.has(recording)) {show(volumeResults.get(recording));return;}
 const find = button('action','找声音变大的片段', async () => {
   find.disabled = true;find.textContent = '正在这台电脑上分析…';
   try {
     const rows = personal
       ? (await rpc('/api/sound-cues?' + new URLSearchParams({id:recording.id}), {method:'POST'})).points
       : recording.levelCues;
     volumeResults.set(recording,rows);
     if (host.isConnected) show(rows);
   } catch (error) {
     if (host.isConnected) {find.disabled = false;find.textContent = '重试音量分析';banner(error.message);}
   }
 });
 host.append(find);
}

function voiceDetail(box,r){
 const audioSpan=clipSpan(r),cur=state.focusTime;
 const chosen=state.segment,selectedSpan=chosen?phraseSpan(r,chosen):(cur!==null?[cur,cur+1]:pointSpan(r));
 box.append(el('span','tag','语音记录'),el('h2','',r.title),el('p','meta',[(r.anchored?day(r.start):''),spanText(r),r.source].filter(Boolean).join(' · ')));
 if(r.timeBasis&&/(分钟|截图|估|未知|不明|待核)/.test(r.timeBasis))box.append(el('p','caption',r.timeBasis));
 if(r.media){const p=el('div','player');currentAudio=document.createElement('audio');currentAudio.controls=true;currentAudio.preload='metadata';currentAudio.src=mediaUrl(r.media);p.append(currentAudio);box.append(p);
 if(contains(audioSpan,cur)){const a=currentAudio;a.addEventListener('loadedmetadata',()=>{if(a===currentAudio)a.currentTime=Math.max(0,(cur-r.start)/1000-r.mediaOffset)},{once:true})}
 if(audioSpan){const want=cur!==null?cur:audioSpan[0];if(contains(audioSpan,want)){const b=button('action',cur===null?'播放原声':'回听此处',()=>playAt(r,want));const act=el('div','actions');act.append(b,el('span','meta','可回听 '+fmt(audioSpan[0])+' – '+fmt(audioSpan[1])));box.append(act)}else box.append(el('p','caption','所选时刻超出已有原声节选，播放器仍可播放保留的部分。'))}
 else if(chosen)box.append(button('action','回听此句（+'+chosen.offset.toFixed(1)+' 秒）',()=>playOffset(chosen.offset-r.mediaOffset)));
 }else box.append(el('p','caption','本地没有这条记录的音频。'));
 appendSoundReview(box,r);
 if(r.segments.length){
 appendMeetingReview(box,r);
 const sec=section(box,'逐句转写');
 const all=r.segments;const selectedIndex=chosen?all.indexOf(chosen):all.findIndex(s=>contains(phraseSpan(r,s),cur));
 const first=Math.max(0,selectedIndex-3);const page=all.slice(first,Math.max(first+30,selectedIndex+1));
 function addPhrase(s){const lo=r.start!==null?r.start+s.offset*1000:null;
 const n=button('phrase'+((chosen===s||(!chosen&&contains(phraseSpan(r,s),cur)))?' selection':''),'',()=>{state.segment=s;state.focusTime=lo;renderList();renderDetail();draw();if(contains(clipSpan(r),lo))playAt(r,lo);else if(r.start===null)playOffset(s.offset-r.mediaOffset)});
 n.append(el('div','meta',[lo!==null?fmt(lo):'+'+s.offset+' 秒',s.speaker,contains(audioSpan,lo)?'可回听':''].filter(Boolean).join(' · ')),el('span','',s.text));sec.append(n)}
 page.forEach(addPhrase);if(all.length>page.length){const b=button('more','显示全部 '+all.length+' 句',()=>{sec.replaceChildren(el('h3','','逐句转写'));all.forEach(addPhrase)});sec.append(b)}
 }else box.append(el('p','caption','尚无逐句字幕。'));
 if(state.space==='personal'&&!localFile&&r.id&&r.media){
 const actions=el('div','actions'),upload=document.createElement('input');upload.type='file';upload.accept='.srt,.vtt';upload.hidden=true;
 upload.onchange=async()=>{const f=upload.files[0];if(!f)return;try{await uploadBinary('/api/import/transcript',{id:r.id,filename:f.name},f);await loadSpace('personal',r.id);banner('字幕已更新。')}catch(e){banner(e.message)}};
 actions.append(button('action',r.segments.length?'替换字幕':'添加字幕',()=>upload.click()),upload);
 if(state.transcription){const convert=button('action',r.segments.length?'重新本地转写':'本地转写',async()=>{convert.disabled=true;banner('正在这台电脑上转写…');try{await rpc('/api/transcribe?'+new URLSearchParams({id:r.id}),{method:'POST'});await loadSpace('personal',r.id);banner('本地转写完成。')}catch(e){banner(e.message)}finally{convert.disabled=false}});actions.append(convert)}
 box.append(actions);
 }
 if(chosen){const ep=[state.space,day(Date.now()),pathNo,r.uid,chosen.offset].join('/'),done=confirmed.has(ep);const ack=el('div','actions'),origin=el('span','meta',(done?'已记录入口：':'本次入口：')+entry);const b=button('action',done?'已记下':'找回了',()=>{confirmPhrase(r,chosen);b.textContent='已记下';b.disabled=true;origin.textContent='已记录入口：'+entry});b.disabled=done;ack.append(b,origin);box.append(ack)}
 const nearby=contextFor(r,selectedSpan);
 const ctx=chosen?nearby.filter(sample):nearby;
 const sec=section(box,chosen?'原句时间内的采样':cur!==null?'所选时刻的身体记录':'录音期间的身体记录');
 if(!ctx.length){sec.append(el('p','caption',chosen?'这句话期间没有带时间戳的身体采样。':'此时段没有可对齐的身体记录。'));return}
 if(!ctx.some(h=>h.kind==='heart_rate'&&sample(h)))sec.append(el('p','caption','这个时段没有带时刻的心率采样。'));
 let displayed=0;
 for(const h of ctx.slice(0,12)){displayed++;const sub=sample(h)?fmt(h.start)+' · 采样点':spanText(h)+' · '+[scope(h),metricDetail(h)].filter(Boolean).join(' · ');choice(sec,title(h),sub,()=>select(h,{scroll:true,entry:routeFor(h)}))}
 if(ctx.length>displayed)sec.append(el('p','caption','共 '+ctx.length+' 条，按日期切换“身体”可查看其他记录。'));
}
function healthDetail(box,h){
 const interval=pointSpan(h);const isPoint=sample(h);
 box.append(el('span','tag',typeNames[h.kind]||'身体记录'),el('h2','',title(h)),el('p','meta',[(h.anchored?day(h.start):''),spanText(h),h.source].filter(Boolean).join(' · ')));
 if(!isPoint){const met=metricDetail(h);if(met)box.append(el('p','choice',scope(h)+' · '+met));if(metric(h))box.append(el('p','caption',(h.label||'区间值')+' '+metric(h)));if(h.kind==='activity'||h.kind==='workout'||h.kind==='cycle')box.append(el('p','caption','这些数值适用于'+scope(h)+'，单句心率需独立的时刻采样。'))}
 if(h.timeBasis)box.append(el('p','caption',h.timeBasis));
 const sec=section(box,isPoint?'这一刻的录音':'区间内的录音');if(!interval){sec.append(el('p','caption','时间范围不完整，暂时无法匹配录音。'));return}
 const matches=state.voices.filter(v=>hit(pointSpan(v),interval));if(!matches.length){sec.append(el('p','caption','这个时间没有录音覆盖。'));return}
 for(const v of matches){
 let sentences=v.segments.filter(s=>hit(phraseSpan(v,s),interval));const at=isPoint?h.start:null;
 if(isPoint){choice(sec,v.title,fmt(at)+' · '+(contains(clipSpan(v),at)?'可从这一刻回听':'有同期录音索引'),()=>select(v,{segment:sentences[0],time:at,scroll:true,play:contains(clipSpan(v),at)}));continue}
 if(!sentences.length){const ab=clipSpan(v),over=hit(ab,interval)?Math.max(ab[0],interval[0]):Math.max(v.start,interval[0]);choice(sec,v.title,spanText(v)+(contains(ab,over)?' · 可回听重合部分':' · 已匹配录音时段'),()=>select(v,{time:over,scroll:true}));continue}
 sentences.sort((a,b)=>Number(!contains(clipSpan(v),v.start+a.offset*1000))-Number(!contains(clipSpan(v),v.start+b.offset*1000)));
 for(const s of sentences.slice(0,6)){const when=Math.max(interval[0],v.start+s.offset*1000);choice(sec,s.text,fmt(when)+' · '+v.title+(contains(clipSpan(v),when)?' · 可回听':''),()=>select(v,{segment:s,time:when,scroll:true,play:contains(clipSpan(v),when)}))}
 }
}
function renderDetail(){currentAudio?.pause();currentAudio=null;const box=$('detail');box.replaceChildren();const r=state.selected;if(!r){box.append(el('p','empty',state.space==='personal'?'导入一段录音或 WHOOP 数据，就能在这里查看对应时间。':'选择一条记录以查看详情。'));return}
 if(r.category==='voice')voiceDetail(box,r);else healthDetail(box,r);
}
function switchKind(k){state.kind=k;state.query='';$('query').value='';state.segment=null;state.focusTime=null;state.limit=60;state.selected=currentRows()[0]||null;startPath(state.selected?routeFor(state.selected):'时间列表',k+state.date);repaint()}
function draw(){
 const c=$('chart'),width=c.clientWidth,height=c.clientHeight;if(!width||!height)return;
 const scale=devicePixelRatio||1;c.width=Math.round(width*scale);c.height=Math.round(height*scale);let g=c.getContext('2d');g.scale(scale,scale);chartHits=[];
 const minX=46,maxX=width-15;const range=maxX-minX;const y0=10,y1=height-43,vy=height-32,ay=height-20;
 const hs=state.health.filter(onDay),vs=state.voices.filter(onDay);
 const dayLo=state.date&&state.date!=='?'?midnight(state.date):null;if(dayLo===null){g.fillStyle='#69776c';g.font='13px system-ui';g.fillText('暂无可定位的时间',minX,height/2);$('chartnote').textContent='';return}
 // Let activity or recording times determine the zoom. Long cycle summaries
 // are context and should not force a short voice session into a single pixel.
 const times=[];for(const r of [...vs,...hs.filter(x=>!['cycle','summary','sleep'].includes(x.kind))]){const b=pointSpan(r);if(b)times.push(Math.max(dayLo,b[0]),Math.min(dayLo+DAY,b[1]))}
 let lo=dayLo,hi=dayLo+DAY;if(times.length){let a=Infinity,b=-Infinity;for(const t of times){a=Math.min(a,t);b=Math.max(b,t)}const pad=Math.max(30000,(b-a)*.04);lo=Math.max(dayLo,a-pad);hi=Math.min(dayLo+DAY,b+pad);if(hi-lo<60000){lo=Math.max(dayLo,lo-30000);hi=Math.min(dayLo+DAY,hi+30000)}}
 if(state.zoom&&state.selected&&onDay(state.selected)){const r=state.selected;let target=state.focusTime!==null?[state.focusTime,state.focusTime+1]:r.category==='voice'?(clipSpan(r)||pointSpan(r)):pointSpan(r);if(target){const width=target[1]-target[0],pad=Math.max(width<60000?10000:30000,width*.1);lo=Math.max(dayLo,target[0]-pad);hi=Math.min(dayLo+DAY,target[1]+pad)}}
 const x=t=>minX+(t-lo)/(hi-lo)*range;g.font='10px system-ui';g.lineWidth=1;g.textBaseline='top';
 const ticks=width<480?4:6;
 for(let i=0;i<ticks;i++){let time=lo+(hi-lo)*i/(ticks-1);let xx=x(time);g.strokeStyle='#e6ece5';g.beginPath();g.moveTo(xx,y0);g.lineTo(xx,ay+4);g.stroke();g.textAlign=i===0?'left':i===ticks-1?'right':'center';g.fillStyle='#61746c';g.fillText(fmt(time,hi-lo<3600000),xx,height-11)}
 const points=hs.filter(h=>h.kind==='heart_rate'&&sample(h)&&num(h.value)!==null&&h.start>=lo&&h.start<=hi).sort((a,b)=>a.start-b.start);
 if(points.length){
 let low=Infinity,high=-Infinity;for(const p of points){low=Math.min(low,num(p.value));high=Math.max(high,num(p.value))}low=Math.floor((low-1)/5)*5;high=Math.ceil((high+1)/5)*5;
 g.textAlign='left';g.fillStyle='#786458';g.font='10px system-ui';g.fillText(high+'',4,y0);g.fillText('bpm',4,(y0+y1)/2-4);g.fillText(low+'',4,y1-8);
 for(const yy of [y0,y1]){g.strokeStyle='#ecede8';g.beginPath();g.moveTo(minX,yy);g.lineTo(maxX,yy);g.stroke()}
 const y=p=>y1-((Number(p.value)-low)/(high-low))*(y1-y0);
 const visible=[];let lastX=-Infinity;for(const p of points){const xx=x(p.start);if(xx-lastX>=1.5||state.selected===p){visible.push(p);lastX=xx}}
 g.fillStyle='#b35b42';
 for(const p of visible){const xx=x(p.start),yy=y(p);g.beginPath();g.arc(xx,yy,state.selected===p?4.5:2.25,0,Math.PI*2);g.fill();chartHits.push({x:xx,y:yy,r:p})}
 $('chartnote').textContent=points.length+' 个心率采样 · 点选查看同期语音';
 }else{g.textAlign='left';g.fillStyle='#667a70';g.font='12px system-ui';g.fillText('当日无逐时刻心率',minX+9,y0+14);$('chartnote').textContent=''}
 function bar(r,y,color){const b=pointSpan(r);if(!b||b[1]<=lo||b[0]>=hi)return;const left=x(Math.max(lo,b[0])),right=Math.max(left+3,x(Math.min(hi,b[1])));g.fillStyle=color;g.fillRect(left,y,Math.min(right,maxX)-left,5);chartHits.push({left,right,y:y+2,r})}
 for(const v of vs)bar(v,vy,'#22705a');for(const h of hs.filter(h=>!sample(h)))bar(h,ay,h.kind==='activity'?'#a7864a':'#d7c7a6');
 if(state.focusTime!==null&&state.focusTime>=lo&&state.focusTime<=hi){g.strokeStyle='#214b3e';g.setLineDash([3,3]);g.beginPath();g.moveTo(x(state.focusTime),y0);g.lineTo(x(state.focusTime),ay+4);g.stroke();g.setLineDash([])}
}
function uploadBinary(url,params,body){return rpc(url+'?'+new URLSearchParams(params),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body})}
function family(type){formType=type;dualTab($('audioType'),$('healthType'),type==='audio');$('audioFields').hidden=type!=='audio';$('healthFields').hidden=type!=='health';$('formFeedback').textContent='';$('formFeedback').classList.remove('error')}
function getDuration(file){
 return new Promise(resolve=>{const a=new Audio(),url=URL.createObjectURL(file);let done=false;
 const finish=val=>{if(done)return;done=true;clearTimeout(timer);a.removeAttribute('src');a.load();URL.revokeObjectURL(url);resolve(val)};
 const timer=setTimeout(()=>finish(null),6500);
 a.onloadedmetadata=()=>finish(Number.isFinite(a.duration)&&a.duration>0?a.duration:null);a.onerror=()=>finish(null);a.preload='metadata';a.src=url;});
}
function feedback(text,error=false){$('formFeedback').textContent=text;$('formFeedback').classList.toggle('error',error)}
async function submitImport(event){
 event.preventDefault();if(state.busy)return;state.busy=true;$('submitImport').disabled=true;
 try{
 if(formType==='health'){
 const f=$('healthFile').files[0];if(!f)throw Error('请先选择 WHOOP ZIP 或 CSV。');feedback('正在读取并对齐记录…');
 const params={filename:f.name};if($('tz').value)params.tz=$('tz').value;
 const result=await uploadBinary('/api/import/health',params,f);
 $('dialog').close();await loadSpace('personal');
 if(result.records) {const h=state.health.find(h=>h.kind==='heart_rate'&&sample(h)&&state.voices.some(v=>contains(pointSpan(v),h.start)))||state.health.find(h=>h.anchored);if(h)select(h)}
 banner('身体数据已处理。新增 '+(result.added??result.records??0)+' 条，更新 '+(result.updated??0)+' 条，跳过 '+(result.skippedRows??0)+' 行。');
 }else{
 const f=$('audioFile').files[0],start=$('audioStart').value;if(!f)throw Error('请选择音频文件。');if(!start)throw Error('请填写原始录音的开始时间。');
 let startIso=start.length===16?start+':00+08:00':start+'+08:00';if(tms(startIso)===null)throw Error('录音开始时间不可识别。');feedback('正在读取音频…');
 const duration=await getDuration(f),params={filename:f.name,start:startIso,title:$('audioTitle').value.trim()||f.name};if(duration!==null)params.duration=duration;
 feedback('正在保存到本机…');const result=await uploadBinary('/api/import/audio',params,f);
 const sub=$('audioSubs').files[0];let warning='';if(sub){try{await uploadBinary('/api/import/transcript',{id:result.id,filename:sub.name},sub)}catch(e){warning='录音已保存，字幕导入失败：'+e.message}}
 $('dialog').close();await loadSpace('personal',result.id);banner(warning||'录音已加入我的记录。');
 }
 $('importform').reset();
 }catch(e){feedback(e.message,true)}finally{state.busy=false;$('submitImport').disabled=false}
}
for(const b of document.querySelectorAll('[data-space]'))b.onclick=()=>{if(!state.busy)loadSpace(b.dataset.space)};
$('date').onchange=()=>changeDay($('date').value);
$('prev').onclick=()=>changeDay(state.days[state.days.indexOf(state.date)+1]);$('next').onclick=()=>changeDay(state.days[state.days.indexOf(state.date)-1]);
$('voicesTab').onclick=()=>switchKind('voice');$('healthTab').onclick=()=>switchKind('health');
$('zoom').onclick=()=>{state.zoom=!state.zoom;$('zoom').setAttribute('aria-pressed',String(state.zoom));$('zoom').textContent=state.zoom?'当前片段':'全日视图';draw()};
$('query').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.query=$('query').value.trim();state.limit=60;renderList()},100)};
$('import').onclick=()=>{if(localFile){banner(offlineHint());return}family('audio');$('dialog').showModal()};
$('dialog').addEventListener('cancel',e=>{if(state.busy)e.preventDefault()});
$('dialog').querySelector('.dialogtop').onsubmit=e=>{if(state.busy)e.preventDefault()};
$('audioType').onclick=()=>{if(!state.busy)family('audio')};$('healthType').onclick=()=>{if(!state.busy)family('health')};
$('capture').onclick=e=>{if(localFile){e.preventDefault();banner(offlineHint())}};
$('importform').onsubmit=submitImport;
$('openStats').onclick=statsDialog;$('downloadStats').onclick=downloadStats;
function chartTarget(event){const rect=$('chart').getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;let nearest=null,distance=Infinity;
 for(const h of chartHits){const dx=h.left===undefined?Math.abs(x-h.x):Math.max(0,h.left-x,x-h.right),dy=Math.abs(y-h.y);const d=Math.hypot(dx,dy);
 if(d<=13&&d<distance){distance=d;nearest=h}}
 return nearest;
}
$('chart').addEventListener('click',event=>{const h=chartTarget(event);if(h)select(h.r,{scroll:true,entry:routeFor(h.r)});$('charttip').hidden=true});
$('chart').addEventListener('pointermove',event=>{const h=chartTarget(event),tip=$('charttip');if(!h){tip.hidden=true;return}tip.textContent=[fmt(h.r.start),title(h.r)].join(' · ');tip.hidden=false;
 const rect=$('chartbox').getBoundingClientRect();tip.style.left=Math.max(0,Math.min(rect.width-tip.offsetWidth,event.clientX-rect.left+9))+'px';tip.style.top=Math.max(0,event.clientY-rect.top-32)+'px'});
$('chart').addEventListener('pointerleave',()=>{$('charttip').hidden=true});
new ResizeObserver(draw).observe($('chartbox'));
if(!localFile)rpc('/api/capabilities').then(x=>{state.transcription=!!x.transcription;if(state.space==='personal'&&state.selected)renderDetail()}).catch(()=>{});
loadSpace(new URLSearchParams(location.search).get('space')==='personal'?'personal':'demo');
