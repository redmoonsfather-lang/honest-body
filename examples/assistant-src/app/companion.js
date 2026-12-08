(() => {
  'use strict';
  const root = document.getElementById('nb-companion');
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const audio = $('#nb-audio');
  const sheet = $('#nb-sheet');
  const dates = ['12 月 4 日 · 周五', '12 月 5 日 · 周六', '12 月 6 日 · 周日'];
  const baseEvents = [
    [{id:'draft',title:'梳理访谈提纲',start:'15:00',end:'15:45',sub:'工作安排'}],
    [{id:'kickoff',title:'样品方案讨论',start:'09:30',end:'10:30',sub:'项目会议',record:'meeting'},
     {id:'visit',title:'客户访谈',start:'14:00',end:'15:00',sub:'线上会议',record:'meeting'},
     {id:'design',title:'设计评审',start:'16:00',end:'16:45',sub:'项目会议'}],
    [{id:'library',title:'去图书馆',start:'10:00',end:'11:00',sub:'个人安排'}]
  ];
  const sources = {recorder:'录音导入',band:'随身语音',wearable:'穿戴记录',self:'我的记录'};
  const audios = {recorder:'__RECORDER_AUDIO__',band:'__BAND_AUDIO__'};
  const journal = [
    {id:'meeting',source:'recorder',time:'10:12',title:'样品方案讨论',summary:'确认下午客户访谈的开始时间与时长。',quote:'下午两点和客户聊新版样品，一小时应该够了。',detail:'样品方案讨论 · 录音 42:00 处',duration:6},
    {id:'walk',source:'band',time:'08:42',title:'散步时想到的事',summary:'客户访谈后，想趁记得整理要点。',quote:'客户访谈结束以后，我想留半小时，趁记得把要点写下来。',detail:'晨间散步 · 本人语音备忘',duration:7},
    {id:'sleep',source:'wearable',time:'07:12',title:'昨夜睡眠与恢复',summary:'睡眠 7 小时 24 分钟，今日恢复指数 78%。',detail:'12 月 4 日 23:48 至 12 月 5 日 07:12。HRV 54 ms，静息心率 56 bpm。以上为夜间或恢复周期指标。'}
  ];
  const storeKey='memory-timeline.companion.demo.v1';
  const blank=()=>({plan:0,pref:0,custom:[],notes:[]});
  let data=blank(), page='assistant', day=1, filter='all', activeAudio='', openKind='', returnFocus=null;
  function restore(value){
    if(!value || typeof value!=='object') return;
    const durations=[0,15,30,45];
    data={plan:durations.includes(value.plan)?value.plan:0,pref:durations.includes(value.pref)?value.pref:0,
      custom:Array.isArray(value.custom)?value.custom.filter(e=>e&&[0,1,2].includes(e.day)&&typeof e.title==='string'&&validTime(e.start)&&validTime(e.end)&&e.end>e.start).slice(0,50):[],
      notes:Array.isArray(value.notes)?value.notes.filter(n=>n&&typeof n.text==='string').slice(0,30):[]};
  }
  function validTime(time){return typeof time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time);}
  function save(){
    if(window.openai?.setWidgetState){
      window.openai.setWidgetState({modelContent:null,privateContent:{nbCompanion:data}})?.catch(()=>{});
    } else {
      try{localStorage.setItem(storeKey,JSON.stringify(data));}catch{}
    }
  }
  try{restore(window.openai?.widgetState?.privateContent?.nbCompanion || (!window.openai && JSON.parse(localStorage.getItem(storeKey))));}catch{}
  function node(tag,cls='',value=''){
    const element=document.createElement(tag);
    if(cls)element.className=cls;
    if(value!=='')element.textContent=value;
    return element;
  }
  function button(cls,label,fn){
    const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;
  }
  function sourceMark(source){return node('span','nb-source nb-'+source,sources[source]);}
  function say(message){$('#nb-status').textContent=message;}
  function stopSound(){audio.pause();activeAudio='';refreshAudio();}
  function closeSheet(focus=false){
    stopSound();sheet.hidden=true;openKind='';
    if(focus && returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  }
  function showSheet(title,kind,build,anchor){
    closeSheet();returnFocus=document.activeElement;openKind=kind;
    (anchor||$('[data-page="'+page+'"] .nb-intro')).after(sheet);
    sheet.hidden=false;$('#nb-sheet-title').textContent=title;
    const body=$('#nb-sheet-content');body.replaceChildren();build(body);
    $('.nb-close').focus({preventScroll:true});
    sheet.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function goto(next){
    closeSheet();page=next;
    $$('[data-page]').forEach(s=>{s.hidden=s.dataset.page!==page;});
    $$('[data-nav]').forEach(b=>{if(b.dataset.nav===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    say('');render();
  }
  function endOfPlan(minutes){return '15:'+String(minutes).padStart(2,'0');}
  function events(which){
    const list=baseEvents[which].concat(data.custom.filter(x=>x.day===which));
    if(which===1&&data.plan)list.push({id:'buffer',title:'访谈整理',start:'15:00',end:endOfPlan(data.plan),sub:'已确认的助理建议'});
    return list.sort((a,b)=>a.start.localeCompare(b.start));
  }
  function conflict(which,start,end,ignore=''){return events(which).some(e=>e.id!==ignore&&e.start<end&&e.end>start);}
  function setPlan(minutes){
    if(minutes&&conflict(1,'15:00',endOfPlan(minutes),'buffer')){
      say('15:00 后已有日程。可先在「日程安排」调整新增的事项。');return false;
    }
    data.plan=minutes;save();render();
    say(minutes?'已在 12 月 5 日 15:00 留出 '+minutes+' 分钟。':'已撤销本次访谈整理。');return true;
  }
  function eventRow(e,mini){
    const b=button('nb-event','',()=>showEvent(e));
    b.dataset.tone=e.id==='buffer'?'green':e.id==='visit'?'blue':'grey';
    b.append(node('time','',e.start),node('span','nb-pin'));
    const text=node('div');
    text.append(node('strong','',e.title),node('small','',e.start+'–'+e.end+' · '+(e.sub||'个人安排')));
    b.append(text);
    if(e.id==='visit'&&(mini||day===1))b.append(node('span','nb-mark','下一项'));
    else b.append(node('span','nb-quiet','›'));
    return b;
  }
  function showEvent(e){
    showSheet(e.title,'event',body=>{
      body.append(node('p','',dates[page==='assistant'?1:day]+'　'+e.start+'–'+e.end));
      if(e.record)body.append(button('nb-text-action','查看相关 录音导入 原话 →',()=>showRecord(journal[0])));
      if(e.id==='buffer')body.append(button('nb-text-action','撤销本次安排',()=>{setPlan(0);closeSheet();}));
      if(data.custom.some(x=>x.id===e.id))body.append(button('nb-text-action','移除此项日程',()=>{
        data.custom=data.custom.filter(x=>x.id!==e.id);save();closeSheet();render();say('已移除这项模拟日程。');
      }));
    });
  }
  function snippet(item){
    const b=button('nb-snippet','',()=>showRecord(item));
    const top=node('div','nb-snippet-top');top.append(sourceMark(item.source),node('time','',item.time));
    b.append(top,node('strong','',item.title),node('p','',item.summary));return b;
  }
  function refreshAudio(){
    $$('[data-play]').forEach(b=>{
      b.textContent=b.dataset.play===activeAudio&&!audio.paused?'Ⅱ 暂停':'▷ 听原话 · '+b.dataset.seconds+' 秒';
    });
  }
  function playButton(item){
    const b=button('nb-text-action','▷ 听原话 · '+item.duration+' 秒',async()=>{
      if(activeAudio===item.id&&!audio.paused){audio.pause();return;}
      if(activeAudio!==item.id){audio.src=audios[item.source];activeAudio=item.id;}
      try{await audio.play();}catch{say('当前预览未允许播放音频，可以阅读上方原话。');}
      refreshAudio();
    });b.dataset.play=item.id;b.dataset.seconds=item.duration;return b;
  }
  function reference(body,source,meta,text,record){
    const row=node('div','nb-reference');row.append(source?sourceMark(source):node('strong','','日程'),node('span','nb-meta',meta),node('p','',text));
    if(record)row.append(playButton(record));
    body.append(row);
  }
  function showRecord(item){
    if(item.episodeId){openStress(episodeFromRecord(item.id));return;}
    showSheet(item.title,'record',body=>{
      reference(body,item.source,item.time+' · '+(item.source==='self'?'本人补充':'示例记录'),item.quote?'“'+item.quote+'”':item.detail||item.summary,item.quote?item:null);
      if(item.quote)body.append(node('p','nb-quiet',item.detail+' · 合成原声'));
      if(item.id==='meeting'){
        const point=node('div','nb-reference');
        point.append(node('strong','','同期腕上采样'),node('span','nb-meta','10:12:04 · 82 bpm'),node('p','nb-quiet','独立的腕上心率示例，在这段录音中收到 1 个带时刻的读数。'));
        body.append(point);
      }
      if(item.quote)body.append(button('nb-text-action','补充我当时的想法 →',()=>newNote(item)));
      const during=highEpisodes.find(e=>item.quote && minuteOf(item.time)>=e.start&&minuteOf(item.time)<e.end);
      if(during)body.append(button('nb-text-action','查看同期压力曲线 →',()=>openStress(during)));
      if(item.id==='meeting')body.append(button('nb-text-action','查看下午的客户访谈 →',()=>{day=1;goto('schedule');showEvent(baseEvents[1][1]);}));
      if(item.id==='walk')body.append(button('nb-text-action','查看助理如何参考这段原话 →',()=>{goto('assistant');showEvidence();}));
      if(item.source==='self'&&item.id!=='preference')body.append(button('nb-text-action','移除这条记录',()=>{data.notes=data.notes.filter(n=>n.id!==item.id);save();closeSheet();render();say('已移除。');}));
      if(item.id==='preference')body.append(button('nb-text-action','忘记这项偏好',()=>{data.pref=0;save();closeSheet();render();say('已清除这项偏好，已有日程仍可单独调整。');}));
    });
  }
  function showEvidence(){
    showSheet('这条建议从哪里来','evidence',body=>{
      reference(body,'band','08:42 · 晨间散步','“'+journal[1].quote+'”',journal[1]);
      reference(body,'recorder','10:12 · 样品方案讨论','“'+journal[0].quote+'”',journal[0]);
      for(const n of data.notes.filter(entry=>entry.about==='walk').slice(0,1))reference(body,'self','对晨间片段的补充',n.text);
      reference(body,null,'14:00–15:00 · 客户访谈','日历中已安排这场访谈。整理时段将从访谈结束后开始。');
      const form=node('form','nb-form');
      const label=node('label','','这次留多久');const select=node('select');
      for(const m of [15,30,45]){const opt=node('option','',m+' 分钟');opt.value=m;select.append(opt);}
      select.value=data.plan||data.pref||30;label.append(select);
      const check=node('label','nb-check');const input=node('input');input.type='checkbox';input.checked=Boolean(data.pref);
      check.append(input,document.createTextNode('记住我对访谈后整理时间的偏好'));
      const submit=node('button','nb-primary','确认并加入日程');submit.type='submit';
      form.append(label,check,submit);
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if(!setPlan(Number(select.value)))return;
        data.pref=input.checked?Number(select.value):0;save();closeSheet();render();
        say(input.checked?'已加入日程，并记住你确认的偏好。':'已加入本次日程。');
      });body.append(form);
    },$('.nb-hero'));
  }
  function allRecords(){
    const stressRows=highEpisodes.map(stressRecord);
    const notes=data.notes.map(n=>({id:n.id,source:'self',time:'13:40',title:n.about?'我对「'+(journal.concat(stressRows).find(j=>j.id===n.about)?.title||'生活片段')+'」的补充':'日常随记',summary:n.text}));
    if(data.pref)notes.push({id:'preference',source:'self',time:'13:40',title:'已确认的个人偏好',summary:'客户访谈后，给我留 '+data.pref+' 分钟整理要点。'});
    return notes.concat(journal,stressRows).sort((a,b)=>b.time.localeCompare(a.time));
  }
  function renderLife(){
    $$('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
    const list=allRecords().filter(x=>filter==='all'||x.source===filter);
    $('#nb-life-count').textContent=list.length+' 条记录';
    const target=$('#nb-timeline');target.replaceChildren();
    for(const item of list){
      const b=button('nb-log','',()=>showRecord(item));const text=node('div');
      text.append(sourceMark(item.source),node('strong','',item.title),node('p','',item.summary));
      b.append(node('time','nb-log-time',item.time),text,node('span','nb-log-arrow','↗'));
      target.append(b);
    }
    if(!list.length)target.append(node('p','nb-quiet','还没有本人补充的记录，可点「记一笔」添加。'));
  }
  function labelled(form,name,field){const l=node('label','',name);l.append(field);form.append(l);return field;}
  function newEvent(){
    showSheet('新增日程 · '+dates[day],'add-event',body=>{
      const form=node('form','nb-form');
      const title=labelled(form,'事项',node('input'));title.required=true;title.maxLength=60;
      const times=node('div','nb-times');
      const start=labelled(times,'开始',node('input')),end=labelled(times,'结束',node('input'));start.type=end.type='time';start.required=end.required=true;
      start.value='17:00';end.value='17:30';form.append(times);
      const error=node('p','nb-error');error.setAttribute('role','alert');
      const submit=node('button','nb-primary','保存日程');submit.type='submit';form.append(error,submit);
      form.onsubmit=event=>{
        event.preventDefault();
        if(!title.value.trim()){error.textContent='请输入事项名称。';return;}
        if(end.value<=start.value){error.textContent='结束时间应晚于开始时间。';return;}
        if(conflict(day,start.value,end.value)){error.textContent='这个时间段已有安排，请换一个时段。';return;}
        if(data.custom.length>=50){error.textContent='模拟空间已满，请先移除一项日程。';return;}
        data.custom.push({id:'e'+Date.now(),day,title:title.value.trim(),start:start.value,end:end.value,sub:'我的安排'});
        save();closeSheet();render();say('已加入所选日期的日程。');
      };body.append(form);title.focus({preventScroll:true});
    });
  }
  function newNote(about=null){
    if(about&&!journal.some(j=>j.id===about.id)&&!episodeFromRecord(about.id))about=null;
    showSheet('写下此刻的想法','add-note',body=>{
      const form=node('form','nb-form');const input=labelled(form,about?'关于「'+about.title+'」的本人补充':'本人补充',node('textarea'));input.required=true;input.maxLength=240;
      const submit=node('button','nb-primary','保存记录');submit.type='submit';form.append(submit);
      form.onsubmit=event=>{event.preventDefault();if(!input.value.trim())return;
        if(data.notes.length>=30){say('模拟空间已满，请先移除一条记录。');return;}
        data.notes.unshift({id:'n'+Date.now(),text:input.value.trim(),about:about?.id||''});save();closeSheet();filter='self';goto('life');say('已保存到「我的记录」。');};
      body.append(form);
    },about?.episodeId?$('#nb-stress'):undefined);
  }
  /* STRESS_VIEW */
  function render(){
    const minutes=data.plan||data.pref||30;
    $('#nb-recommend-title').innerHTML=data.plan?'访谈之后，<br>整理时间已留好。':'给访谈之后，<br>留一点整理的时间。';
    const blocked=conflict(1,'15:00',endOfPlan(minutes),'buffer');
    $('#nb-recommend-body').textContent=data.plan?'15:00–'+endOfPlan(minutes)+' 已加入日程。'+(data.pref?'你已确认，今后客户访谈后也偏好留 '+data.pref+' 分钟。':'这次安排只用于今天。')
      :blocked?'早上你提到想在访谈后整理。15:00 后已有其他安排，请先查看日程。':data.pref?'你已确认访谈后偏好留 '+data.pref+' 分钟。今天客户访谈 15:00 结束，之后有空档。':'早上散步时，你提到想趁记得写下要点。今天的客户访谈 15:00 结束，之后半小时正好空着。';
    $('#suggest-add').textContent=data.plan?'撤销本次安排':blocked?'查看日程 ↗':'留出 '+minutes+' 分钟　↗';
    $('#nb-agenda-mini').replaceChildren(...events(1).filter(e=>['kickoff','visit','design','buffer'].includes(e.id)).map(e=>eventRow(e,true)));
    $('#nb-memory-mini').replaceChildren(snippet(journal[0]),snippet(journal[1]));
    const buttons=dates.map((d,i)=>{const b=button('',d.slice(d.indexOf('月')+1).trim(),()=>{day=i;closeSheet();render();say('');});b.setAttribute('aria-pressed',String(i===day));return b;});
    $('#nb-days').replaceChildren(...buttons);$('#nb-day-title').textContent=dates[day];const es=events(day);
    $('#nb-event-count').textContent=es.length+' 项安排';$('#nb-agenda-full').replaceChildren(...es.map(e=>eventRow(e,false)));
    renderLife();
    renderStress();
  }
  $('#suggest-add').onclick=()=>{closeSheet();if(!data.plan&&conflict(1,'15:00',endOfPlan(data.pref||30),'buffer')){day=1;goto('schedule');}else setPlan(data.plan?0:(data.pref||30));};
  $('#suggest-evidence').onclick=()=>openKind==='evidence'?closeSheet(true):showEvidence();
  $('.nb-close').onclick=()=>closeSheet(true);$('#nb-new-event').onclick=newEvent;$('#nb-new-note').onclick=newNote;
  $('#nb-open-health').onclick=()=>{filter='wearable';goto('life');showRecord(journal[2]);};
  $$('[data-nav],[data-goto]').forEach(b=>b.onclick=()=>goto(b.dataset.nav||b.dataset.goto));
  $$('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;closeSheet();renderLife();say('');});
  for(const name of ['play','pause','ended'])audio.addEventListener(name,refreshAudio);
  root.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!sheet.hidden)closeSheet(true);});
  window.addEventListener('openai:set_globals',ev=>{const w=ev.detail?.globals?.widgetState;if(w&&'nbCompanion' in (w.privateContent||{})){restore(w.privateContent.nbCompanion);render();}});
  render();
})();
