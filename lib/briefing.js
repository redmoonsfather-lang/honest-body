(function (root, factory) {
  const pressure = typeof module !== "undefined" && module.exports
    ? require("./stress.js") : root.MemoryPressure;
  const api = factory(pressure);
  root.MemoryBrief = api;
  root.MemoryBriefSample = api.sample;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis, function (pressure) {
  "use strict";
  const finite = Number.isFinite;
  const sampleId = "prototype-return-review-v1";
  const sampleTitle = "返回键试用复盘";
  // Subtitle starts and ends come from the actual boundaries of the composed PCM.
  const script = [
    [.5,7.29,"研究员","我把昨天三场试用的录屏放好了。我们先看，大家是在哪一步停下来的。"],
    [7.89,13.91,"研究员","有两位试用者找不到返回键，只好退出页面，再从首页重新进去。"],
    [14.51,19.24,"设计师","我看到了，第三位从列表进来，浏览的顺序稍微有些不同。"],
    [19.84,27.37,"设计师","好，就定这个方案，把返回键固定在左上角，页面滚动也一直保留。原型今天改完。"],
    [27.97,32.83,"研究员","对了，下一场会议还是用这里的屏幕，线我先留在桌上。"],
    [33.43,40.94,"研究员","我来约周五复测，还是请这三位试用者完成同一个任务，看看能不能自己返回列表。"],
    [41.54,45.76,"设计师","行，我把这次的录屏和链接一起放到共享文件夹里。"]
  ];
  const sampleSegments=script.map(([start,end,speaker,text],index)=>({
    id:"brief-"+(index+1),recordingId:sampleId,recordingTitle:sampleTitle,
    start,end,speaker,text,self:false
  }));
  const summaries = {
    "brief-2": "两位试用者找不到返回键，只好退出并重新进入。",
    "brief-4": "返回键固定在左上角，滚动时保留，今天改完原型。",
    "brief-6": "研究员约周五请原三位试用者按同一任务复测返回操作。"
  };
  // A fictional 4 Hz instrument channel. Separate attack and recovery times
  // give each event its own shape. Speech timestamps come from the PCM.
  const demoPoints = [];
  const ease=(t,from,to)=>{
    const u=Math.max(0,Math.min(1,(t-from)/(to-from)));
    return u*u*(3-2*u);
  };
  let noiseState=120526, drift=0;
  for (let i=0;i<=185;i++) {
    noiseState=(Math.imul(noiseState,1664525)+1013904223)>>>0;
    drift=.84*drift+.055*(noiseState/4294967296-.5);
    const t=i/4;
    const beforeDiscussion=ease(t,1.75,4.25)-ease(t,6.25,8.75);
    const elevatedFloor=ease(t,13.5,15.5)-ease(t,18.5,21.5);
    const pause=ease(t,26.5,29.5)-ease(t,30.75,33.75);
    const closing=ease(t,39,40.75)-ease(t,44,46.25);
    const baseline=.84+.16*Math.sin(.43*t)+.20*Math.sin(.18*t+1.7)
      +.08*Math.cos(1.19*t)+drift-.52*beforeDiscussion
      +elevatedFloor*(.63+.10*Math.sin(2.6*t))-.96*pause+.49*closing;
    demoPoints.push({t,value:baseline});
  }
  const responses=[
    {start:6.00,crest:11.00,height:2.22,attackPower:1.85,recovery:2.5},
    {start:15.25,crest:23.50,height:2.95,attackPower:1.55,recovery:4.25},
    {start:34.25,crest:37.25,height:2.57,attackPower:.78,recovery:.95}
  ];
  for(const {start,crest,height,attackPower,recovery} of responses) {
    const lift=height-demoPoints[Math.round(crest*4)].value;
    for(const point of demoPoints) {
      if(point.t<start)continue;
      const response=point.t<=crest
        ? Math.pow((point.t-start)/(crest-start),attackPower)
        : Math.exp(-(point.t-crest)/recovery);
      point.value+=lift*response;
    }
  }
  demoPoints.forEach(point=>{point.value=Number(point.value.toFixed(2));});
  const sample={id:sampleId,title:sampleTitle,date:"2026-12-05",
    startMs:Date.parse("2026-12-05T15:10:00+08:00"),utcOffsetMinutes:480,synthetic:true,
    audioEnvelope:[0,77,48,86,36,35,77,57,2,0,49,55,70,90,77,25,70,29,0,51,43,29,92,53,33,13,78,43,25,99,38,35,23,15,0,74,100,68,81,90,62,70,69,68,84,56,28,0,52,72,64,59,69,70,68,72,61,70,64,65,79,32,0,74,69,60,12,31,33,83,33,34,52,39,24,6,50,39,68,47,0,64,50,32,21,62,25,99,31,45,38,44,32,5,65,35,22,45,50,2,26,68,66,84,75,94,50,87,67,83,47,0],
    duration:46.26,audioUrl:"assets/briefing.wav",audioWaveImage:"assets/briefing-wave.png",heart:[],intervals:[],segments:sampleSegments,
    pressure:{points:demoPoints,ranges:[],scaleMin:0,scaleMax:3,unit:"分",source:"独立合成演示压力",synthetic:true,maxGapSeconds:.65},
    recordings:[{id:sampleId,title:sampleTitle,start:0,end:46.26,
      highlightSegmentIds:Object.keys(summaries),overviewSourceIds:Object.keys(summaries),
      overview:"两人找不到返回键。设计师今天把按钮固定在左上角，研究员约原来的三人周五复测。"}]};

  const hasText=s=>!!s && !s.untranscribed && typeof s.text==="string" && s.text.trim().length>0;
  const norm=v=>String(v || "").replace(/\s+/g," ").trim();
  function evidenceWeight(sentence) {
    let score=0;
    if (/(决定|确定|同意|结论|选择|定下|就定|计划|确认)/.test(sentence)) score+=3;
    if (/(负责|复测|复查|我来|我会|约好|安排|截止|周[一二三四五六日天]|明天|今天|下周)/.test(sentence)) score+=2;
    if (/(问题|找不到|失败|不能|还没|尚未|原因|缺少|无法|错误|建议|需要)/.test(sentence)) score+=2;
    if (/\d|[一二三四五六七八九十]+[位人天份件次轮周]/.test(sentence)) score++;
    return score;
  }
  function shortClause(sentence) {
    const text=sentence.trim();
    const intro=/^(关于这件事|说到这里|先说一件事|我补充一句|我再补充一下|我简单说一下)[，,]/u;
    if(intro.test(text))return shortClause(text.slice(text.search(/[，,]/u)+1));
    // Keep qualifications inside the same sentence attached to their claim.
    if(/如果|除非|前提|但是|不过|否则|可能|未必|暂定|只有|尚未|前面说错|再决定|再考虑|再判断|才会/.test(text))return text;
    const clauses=text.match(/[^，,]+[，,]?/gu)||[text];
    if (text.length>=24 && clauses.length>=3 && /^(再从|然后|接着|看看|看一看|顺便|比如|例如)/.test(clauses.at(-1))) {
      return clauses.slice(0,-1).join("").replace(/[，,]$/u,"");
    }
    return text;
  }
  // Verbatim, contiguous excerpts preserve negation, qualifiers, and ownership.
  // Titles/briefs for unknown recordings are not sent to a model or cloud service.
  function extractive(text) {
    const original=norm(text);
    if (!original) return "";
    const clean=original.replace(/^(?:(?:嗯+|呃+|哦+|那个|对了|你看)[，,、\s]+)+/u,"") || original;
    const pieces=clean.match(/[^。！？；\n!?]+[。！？；!?]?/gu)||[clean];
    if (/(更正|纠正|准确地说|前面说错|只是猜测|并未确定)/.test(original))return original;
    if (pieces.length===1) return shortClause(clean);
    const ranked=pieces.map((value,i)=>({value,i,weight:evidenceWeight(value)})).sort((a,b)=>b.weight-a.weight || a.i-b.i);
    const chosen=ranked[0];
    if(!chosen.weight && clean.length<=58)return clean;
    const prev=pieces[chosen.i-1],next=pieces[chosen.i+1];
    if (prev && (/^(所以|因此|但|不过|才|就)/.test(chosen.value) || /如果|假如|除非|前提|只要/.test(prev))) return prev+chosen.value;
    if (next && (/^(但|不过|除非|前提|暂时|可能)/.test(next) || /如果|假如|除非|只要/.test(chosen.value))) return chosen.value+next;
    return shortClause(chosen.value);
  }
  function audioPiece(data,segment,from,to) {
    const specific=segment && segment.audioUrl;
    const url=specific || data.audioUrl;
    if (!url || !finite(from) || !finite(to)) return null;
    const base=specific?(finite(segment.audioStart)?segment.audioStart:segment.start):0;
    const duration=specific?(finite(segment.clipDuration)?segment.clipDuration:segment.end-base):data.duration;
    const start=Math.max(0,from-base),end=Math.min(duration,to-base);
    if (!(end>start))return null;
    return {url,base,start,end,complete:start<=from-base+.001 && end>=to-base-.001};
  }
  function playWindow(card,point=null) {
    const a=card?.audio;
    if(!a || (!finite(a.start)) || !(a.end>a.start))return null;
    if(typeof point==="number") {
      const observed=card.points.find(p=>p.t===point);
      if(!observed)return null;
      point=observed;
    }
    if(point===null || point===undefined || point.kind!=="peak" && point.kind!=="point") return {...a};
    if(point.precisionSeconds>=60 || card.matched==="ambiguous")return {...a};
    if(!card.points.some(p=>p.kind===point.kind && p.t===point.t))return null;
    const t=point.t-a.base;
    if(t<a.start || t>=a.end)return null;
    return {...a,start:t};
  }
  function displayCardSegment(data,s) {
    const quote=hasText(s)?s.text:"";
    return {segmentId:s.id,start:s.start,end:s.end,speaker:s.speaker||"",quote,
      audio:audioPiece(data,s,s.start,s.end)};
  }
  function recordingLookup(data) {
    const meta=new Map((data.recordings || []).map(r=>[String(r.id),r]));
    const fileKeys=new Map();
    function key(s) {
      if(s?.recordingId !== undefined && s.recordingId !== null && s.recordingId!=="")return String(s.recordingId);
      if(s?.sessionId)return String(s.sessionId);
      if(data.audioUrl)return String(data.id);
      // Some historical datasets share a date while containing unrelated standalone
      // audio clips. A date, speaker or nearby timestamp is insufficient for merging.
      if(s?.audioUrl){if(!fileKeys.has(s.audioUrl))fileKeys.set(s.audioUrl,"clip-"+(fileKeys.size+1));return fileKeys.get(s.audioUrl);}
      return s?"segment-"+s.id:String(data.id);
    }
    const extents=new Map();
    for(const s of data.segments||[]){
      const id=key(s);
      const prior=extents.get(id);
      if(prior){prior.start=Math.min(prior.start,s.start);prior.end=Math.max(prior.end,s.end);}
      else extents.set(id,{start:s.start,end:s.end});
    }
    function info(s) {
      const recordingId=key(s),m=meta.get(recordingId) || {};
      const title=m.title || s?.recordingTitle || (data.audioUrl?data.title:s?.audioUrl?"录音节选":"转写片段");
      const full=data.audioUrl && recordingId===String(data.id);
      const extent=extents.get(recordingId);
      return {recordingId,meta:m,title:title||"本地录音",start:m.start??s?.recordingStart??(full?0:extent?.start??0),
        end:m.end??s?.recordingEnd??(full?data.duration:extent?.end??data.duration)};
    }
    return {key,info};
  }
  function pointFor(m,a) {
    return {key:m.key,t:m.t,value:m.value,unit:a.unit,kind:m.kind,source:m.source||a.source,
      precisionSeconds:m.precisionSeconds||0,relief:m.relief??null};
  }
  function rangeFor(m,a) {
    return {key:m.key,start:m.start,end:m.end,min:m.min,max:m.max,unit:a.unit,kind:"range",
      precisionSeconds:m.precisionSeconds || m.end-m.start,source:m.source||a.source,
      centerTime:m.centerTime,displayTime:m.displayTime,peakValue:m.peakValue,screenX:m.screenX,
      uncertaintySeconds:m.uncertaintySeconds};
  }
  function validDemoLine(data,s) {
    const index=sampleSegments.findIndex(el=>el.id===s.id);
    return data.synthetic===true && data.id===sampleId && index>=0 && s.text===script[index][3] && s.start===script[index][0] && s.end===script[index][1];
  }
  function build(data,day,options={}) {
    const a=pressure.analyze(data,{...options,date:day || data.date});
    const ref=recordingLookup(data),sets=new Map(),unmatched=[];
    const eligible=a.items.filter(m=>m.kind==="range"?m.max>=a.threshold:m.value>=a.threshold);
    const timeline=(data.segments||[]).slice().sort((x,y)=>x.start-y.start);
    let cursor=0,active=[];
    function paired(m) {
      const from=m.kind==="range"?m.start:m.t;
      const to=m.kind==="range"?m.end:m.t+(m.precisionSeconds>=60?m.precisionSeconds:.00001);
      active=active.filter(s=>s.end>from);
      while(cursor<timeline.length && timeline[cursor].start<to) {
        const s=timeline[cursor++];
        if(s.end>from)active.push(s);
      }
      return pressure.match({...data,segments:active},m);
    }
    function group(s) {
      const info=ref.info(s);
      if(!sets.has(info.recordingId))sets.set(info.recordingId,{id:info.recordingId,recordingId:info.recordingId,title:info.title,meta:info.meta,
        start:info.start,end:info.end,cards:new Map()});
      return sets.get(info.recordingId);
    }
    function push(card,m) {
      if(m.kind==="range"){
        if(!card.windows.some(r=>r.key===m.key))card.windows.push(rangeFor(m,a));
      }else if(!card.points.some(r=>r.key===m.key))card.points.push(pointFor(m,a));
    }
    function unmatchedItem(m,reason,alternatives,raw=null) {
      const f=m.kind==="range"?rangeFor(m,a):pointFor(m,a);
      const audio=raw?audioPiece(data,null,Math.max(raw.from,m.kind==="range"?m.start:m.t-2),
        Math.min(raw.to,m.kind==="range"?m.start+12:m.t+8)):null;
      return {...f,id:m.key,matched:alternatives?.length>1?"ambiguous":"unmatched",points:m.kind==="range"?[]:[f],windows:m.kind==="range"?[f]:[],
        audio,playable:!!audio,quote:"",summary:"",summaryKind:"unavailable",reason,alternatives:alternatives||[]};
    }
    function addNormal(s,m,mode) {
      const g=group(s),key="sentence:"+s.id;
      if(!g.cards.has(key)){
        const item=displayCardSegment(data,s),highlighted=(g.meta.highlightSegmentIds||[]).includes(s.id);
        let summary=extractive(item.quote),summaryKind=item.quote?"extractive":"unavailable",summarySource=item.quote?"根据本段转写自动摘录":"暂无逐句转写";
        if(validDemoLine(data,s) && summaries[s.id]){summary=summaries[s.id];summaryKind="curated";summarySource="演示编写时按本句核对";}
        g.cards.set(key,{...item,id:key,recordingId:g.id,points:[],windows:[],summary,summaryKind,summarySource,
          matched:mode,highlighted,playable:!!item.audio,reason:item.audio?"":"这段已有文字，原声未提供。"});
      }
      const c=g.cards.get(key);
      const priority={exact:4,minute:3,range:2,unmatched:1};
      if(priority[mode]>priority[c.matched])c.matched=mode;
      push(c,m);
    }
    for(const m of eligible) {
      const pair=paired(m),hits=pair.rows.filter(row=>hasText(row.segment));
      if(!hits.length) {
        const fallback=pair.raw || pair.rows.find(r=>r.source)?.source;
        const el=unmatchedItem(m,fallback?"该时段有原声，缺少可对齐的转写。":"该时段缺少可配对的原声与转写。",[],pair.raw);
        if(!el.audio&&fallback&&pair.rows.length) {
          const s=pair.rows.find(r=>r.source).segment;
          const from=m.kind==="range"?Math.max(s.start,m.start):Math.max(s.start,m.t-2);
          el.audio=audioPiece(data,s,from,Math.min(s.end,from+12));el.playable=!!el.audio;
        }
        unmatched.push(el);continue;
      }
      if (m.kind!=="range" && !pair.coarse && hits.length>1) {
        const candidates=hits.map(r=>({...displayCardSegment(data,r.segment),recordingId:ref.key(r.segment)}));
        const why="这个时刻有多条转写同时覆盖，不能确认是哪一句。";
        const el=unmatchedItem(m,why,candidates,pair.raw);
        if(new Set(candidates.map(o=>o.recordingId)).size>1){unmatched.push(el);continue;}
        const g=group(hits[0].segment);
        g.cards.set("ambiguous:"+m.key,{...el,id:"ambiguous:"+m.key,start:m.t,end:m.t,
          segmentId:null,speaker:"",recordingId:g.id,highlighted:false,summarySource:"多句重叠",matched:"ambiguous"});
        continue;
      }
      for(const row of hits) addNormal(row.segment,m,m.kind==="range"?"range":pair.coarse?"minute":"exact");
    }
    const groups=[...sets.values()].map(g=>{
      const cards=[...g.cards.values()].sort((l,r)=>l.start-r.start);
      for(const c of cards){c.points.sort((x,y)=>x.t-y.t);c.windows.sort((x,y)=>x.start-y.start);}
      const identified=cards.filter(c=>c.matched!=="ambiguous"&&c.quote);
      const aPoints=new Map(cards.flatMap(c=>c.points.map(p=>[p.key,p])));
      const ranges=new Map(cards.flatMap(c=>c.windows.map(w=>[w.key,w])));
      const exact=[...aPoints.values()].filter(p=>p.kind==="peak"&&p.precisionSeconds<60);
      const highlighted=identified.filter(c=>c.highlighted);
      // Always include word-aligned peaks. Coarse intervals have no per-utterance
      // score; a reference selection, or a bounded set ranked by the excerpt's words,
      // supplies separate listening suggestions.
      const strongest=c=>c.points.filter(p=>p.kind==="peak"&&p.precisionSeconds<60)
        .sort((x,y)=>y.value-x.value||(y.relief||0)-(x.relief||0))[0];
      const precise=identified.map(card=>({card,peak:strongest(card)})).filter(o=>o.peak)
        .sort((x,y)=>y.peak.value-x.peak.value||(y.peak.relief||0)-(x.peak.relief||0)||x.card.start-y.card.start)
        .map(o=>o.card);
      const best=identified.slice().sort((x,y)=>evidenceWeight(y.quote)-evidenceWeight(x.quote)||x.start-y.start).slice(0,3);
      const selected=precise.length?precise:highlighted.length?highlighted:best;
      const primaryCards=selected.slice(0,3).sort((x,y)=>x.start-y.start);
      const summaryCards=primaryCards.filter(c=>c.summary);
      const across=summaryCards.slice(0,3);
      let summaryKind=across.length?(across.every(c=>c.summaryKind==="curated")?"curated":"extractive"):"unavailable";
      let summarySource=summaryKind==="curated"?"演示编写时按所示原话核对":across.length?"从同一录音的关联转写中自动摘录":"缺少可核对的原话";
      let summary=across.map(c=>c.summary.replace(/[。；\s]+$/u,"")+"。").join("");
      let summarySources=across.map(c=>c.segmentId);
      const references=g.meta.overviewSourceIds || [];
      if (typeof g.meta.overview==="string" && g.meta.overview.trim() && references.length &&
          references.every(id=>primaryCards.some(c=>c.segmentId===id))) {
        const curated=g.id===sampleId && data.synthetic && g.meta.overview===sample.recordings[0].overview && references.every(id=>{
          const seg=(data.segments||[]).find(s=>s.id===id);
          return seg && validDemoLine(data,seg);
        });
        if(curated) {
          summary=g.meta.overview.trim();summarySources=references.slice();
          summaryKind="curated";summarySource="演示编写时按三句原话核对";
        } else if(g.meta.overviewMethod==="本机选句，逐字匹配原转写") {
          const phrases=Array.from(g.meta.overview.matchAll(/[「“]([^」”]+)[」”]/gu),m=>m[1]);
          const evidence=identified.filter(c=>references.includes(c.segmentId));
          if(phrases.length && phrases.every(p=>evidence.some(c=>c.quote.includes(p)))){
            summary="录音中提到"+phrases.map(p=>"“"+p+"”").join("、")+"。";
            summarySources=evidence.filter(c=>phrases.some(p=>c.quote.includes(p))).map(c=>c.segmentId);
            summaryKind="extractive";summarySource="本机按同一录音的已关联原句摘录";
          }
        }
      }
      return {id:g.id,recordingId:g.id,title:g.title,start:g.start,end:g.end,
        quality:exact.length?(ranges.size?"mixed":"exact"):ranges.size?(aPoints.size?"mixed":"range"):"observation",
        cards,primaryCards,summary,summaryKind,summarySource,summarySources,pointCount:aPoints.size,exactPointCount:exact.length,
        rangeCount:ranges.size,sentenceCount:identified.length,ambiguousCount:cards.filter(c=>c.matched==="ambiguous").length};
    }).sort((x,y)=>x.start-y.start);
    const bestInGroup=g=>g.primaryCards.reduce((best,c)=>{
      for(const p of c.points)best=Math.max(best,p.value);
      for(const w of c.windows)best=Math.max(best,w.max);
      return best;
    },-Infinity);
    const preferred=groups.slice().sort((x,y)=>Number(y.exactPointCount>0)-Number(x.exactPointCount>0)
      || bestInGroup(y)-bestInGroup(x)||x.start-y.start)[0];
    return {groups,preferredGroupId:preferred?.id||null,unmatched,unit:a.unit,source:a.source,synthetic:!!a.synthetic,threshold:a.threshold,
      method:"同一录音内按时间对齐压力记录和字幕。逐点高点需有两侧采样支持；截图范围只表明原话处于同一时窗。相同发言的多个高点合并到一条。",
      stats:{peaks:a.peaks.length,uniqueQuotes:groups.reduce((sum,g)=>sum+g.sentenceCount,0),
        primaryQuotes:groups.reduce((sum,g)=>sum+g.primaryCards.length,0),groups:groups.length,rangeCount:a.ranges.length,
        eligibleRangeCount:eligible.filter(m=>m.kind==="range").length,observations:a.items.filter(i=>i.kind==="point").length,
        unmatched:unmatched.length,pointCount:a.points.length}};
  }
  return {sample,build,playWindow,extractive};
});
