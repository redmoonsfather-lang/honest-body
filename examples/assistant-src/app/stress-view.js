// A synthetic minute-by-minute day, independent of the HR and recovery cards.
// Each scored row represents [minute, minute + 1) in the demo day.
const stressSamples = makeStressDay();
const highEpisodes = findHighEpisodes(stressSamples);
let selectedEpisode = 'meeting';

function makeStressDay(){
  const anchors = [
    [420,.3],[441,.5],[451,.9],[465,.5],[486,1.1],[505,.9],[515,1.8],
    [516,2.1],[521,2.5],[525,2.3],[527,2.1],[528,1.8],[547,.6],[564,.8],[581,1.4],
    [595,.9],[607,1.8],[608,2.1],[612,2.8],[615,2.5],[619,2.6],[621,2.1],
    [622,1.8],[636,1.2],[660,.6],[683,1.2],[708,.8],[724,.5],[742,1.4],[754,.8],
    [769,1.8],[770,2.0],[773,2.4],[777,2.0],[778,1.7],[798,.7],[820,1.0]
  ];
  const result=[];
  let edge=1;
  for(let minute=420;minute<=820;minute++){
    while(minute>anchors[edge][0])edge++;
    const [t0,s0]=anchors[edge-1], [t1,s1]=anchors[edge];
    const f=(minute-t0)/(t1-t0);
    // Keep the synthetic peaks exactly at the specified calibration points.
    const ripple=(t1-t0>12) ? .09*Math.sin(Math.PI*f)*Math.sin(minute*1.15) : 0;
    const score=Math.round(10*(s0+(s1-s0)*f+ripple))/10;
    result.push({minute,score:minute>=690&&minute<706?null:score});
  }
  return result;
}
function findHighEpisodes(samples){
  const names=new Map([[516,'morning'],[608,'meeting'],[770,'quiet']]);
  const result=[];
  for(const {minute,score} of samples){
    if(!Number.isFinite(score)||score<2)continue;
    let episode=result.at(-1);
    if(!episode||episode.end!==minute){
      episode={id:names.get(minute)||'m'+minute,start:minute,end:minute,peak:score,peakMinute:minute};
      result.push(episode);
    }
    episode.end=minute+1;
    if(score>episode.peak){episode.peak=score;episode.peakMinute=minute;}
  }
  return result;
}
function minuteOf(clock){
  const [h,m]=clock.split(':').map(Number);
  return 60*h+m;
}
function stressTime(minute){
  return [Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function stressSpan(episode){return stressTime(episode.start)+'–'+stressTime(episode.end);}
function linkedContext(episode){
  const records=journal.filter(r=>r.quote && minuteOf(r.time)>=episode.start && minuteOf(r.time)<episode.end);
  const plans=events(1).filter(e=>minuteOf(e.start)<episode.end && minuteOf(e.end)>episode.start);
  return {records,plans};
}
function stressRecord(episode){
  const {records,plans}=linkedContext(episode);
  return {id:'stress-'+episode.id,episodeId:episode.id,time:stressTime(episode.start),source:'wearable',
    title:stressSpan(episode)+' 高压力',summary:'峰值 '+episode.peak.toFixed(1)+' 分 · '+
      (records[0]?.title||plans[0]?.title||'暂无同期记录')};
}
function episodeFromRecord(id){return highEpisodes.find(e=>'stress-'+e.id===id);}
function openStress(episode){
  selectedEpisode=episode.id;
  goto('assistant');
  $('#nb-stress').scrollIntoView({block:'start',behavior:'instant'});
  $('#nb-stress-picks [aria-pressed="true"]')?.focus({preventScroll:true});
}
function selectStress(id){
  if(!highEpisodes.some(e=>e.id===id))return;
  closeSheet();
  selectedEpisode=id;renderStress();
}
function renderStress(){
  if(page!=='assistant')return;
  const current=highEpisodes.find(e=>e.id===selectedEpisode);
  const total=highEpisodes.reduce((sum,e)=>sum+e.end-e.start,0);
  $('#nb-stress-total').textContent=total+' 分钟';
  drawStressPlot($('#nb-stress-plot'),stressSamples,highEpisodes,selectedEpisode,selectStress);
  const picks=$('#nb-stress-picks');
  if(!picks.children.length){
    for(const e of highEpisodes){
      const b=button('nb-stress-choice','',()=>selectStress(e.id));
      b.dataset.episode=e.id;
      b.append(node('time','',stressSpan(e)),node('span','nb-episode-name'));
      picks.append(b);
    }
  }
  for(const b of picks.children){
    const e=highEpisodes.find(item=>item.id===b.dataset.episode);
    const ctx=linkedContext(e);
    b.querySelector('.nb-episode-name').textContent=ctx.records[0]?.title||ctx.plans[0]?.title||'暂无同期记录';
    b.setAttribute('aria-pressed',String(e.id===selectedEpisode));
  }
  const detail=$('#nb-stress-detail');
  const {records,plans}=linkedContext(current);
  const head=node('div','nb-stress-detail-head');
  head.append(node('h3','','这段时间的记录'),node('span','nb-quiet',
    stressSpan(current)+' · '+(current.end-current.start)+' 分钟 · '+stressTime(current.peakMinute)+' 峰值 '+current.peak.toFixed(1)+' 分'));
  detail.replaceChildren(head);
  for(const r of records){
    const row=node('div','nb-stress-quote');
    const meta=node('div','nb-stress-source-line');
    meta.append(sourceMark(r.source),node('time','',r.time),node('strong','',r.title));
    row.append(meta,node('p','','“'+r.quote+'”'),playButton(r));
    detail.append(row);
  }
  for(const p of plans){
    const line=node('p','nb-stress-plan');
    line.append(node('strong','','日程'),document.createTextNode('　'+p.start+'–'+p.end+'　'+p.title));
    detail.append(line);
  }
  if(!records.length&&!plans.length)detail.append(node('p','nb-stress-empty','这个时段有压力读数，暂无同期日程或语音记录。'));
  const record=stressRecord(current);
  for(const n of data.notes.filter(n=>n.about===record.id)){
    const line=node('p','nb-stress-plan');
    line.append(sourceMark('self'),document.createTextNode('　'+n.text));
    detail.append(line);
  }
  const note=button('nb-text-action','＋ 补记当时的情况',()=>newNote(record));
  note.id='nb-stress-note';
  detail.append(note);
  refreshAudio();
}
