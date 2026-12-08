(function (root, factory) {
  const sample = factory();
  root.MemorySample = sample;
  if (typeof module !== "undefined" && module.exports) module.exports = sample;
})(globalThis, function () {
  "use strict";
  const script = [
    [50,"先把今天试讲的顺序过一遍，投影开好以后，我从第一张开始。"],
    [260,"第一页是昨天画的草图，这里可以放大一点，让后排也能看清。"],
    [435,"我负责把三份样品带到现场，明天九点以前，交给前台签收。"],
    [685,"等一下，如果评委问起样本是怎么选的，我得把那段过程重新讲一遍。"],
    [810,"真正让我停下来想的，是那位试用者没有找到返回键，最后退出了页面。"],
    [1035,"我会在周五补一次演练，把讨论结论和负责人写进同一张表。"],
    [1190,"我站起来走到门口拿杯水，等我回来，我们就接着往下讲。"],
    [1470,"第二页的图例已经调过了，屏幕偏暗的时候，标签还是可以看清。"],
    [1985,"有人把草图翻到了背面，那一页只有半句话，我一直想把它补完。"],
    [2045,"我来确认一下，第二轮要测哪三个任务，每个任务留多少时间？"],
    [2175,"这段我先停一下。可以把测试记录整理成一封短邮件，晚上发出去。"],
    [2380,"我记下了，结束后由我收齐五份反馈，逐条核对时间和原话。"],
    [2920,"听到最后那个回答，我才想起小时候也会用这样的办法，反复试一遍。"],
    [3080,"接下来翻到附录，前面没讲完的细节都收在这里，到时候可以回来查。"],
    [3190,"今天先到这里，后面那段留一点空白，等下一次试讲再补。"]
  ];
  const segments = script.map(([start,text],index)=>{
    const id = "s" + String(index+1).padStart(2,"0");
    return {id, start, end:start+9, text, speaker:"试讲者", self:true, audioUrl:"assets/"+id+".mp3",clipDuration:12};
  });
  const heart = [];
  for (let t=-600; t<=3300; t+=15) {
    if (t>=2150 && t<2270) continue;
    let bpm = 73 + [0,1,0,-1,2,0,-1][((t+600)/15)%7];
    if(t>=660 && t<=825) bpm+=18;
    if(t>=1140 && t<=1275) bpm+=26; // Labelled walk.
    if(t>=1950 && t<=2115) bpm+=21;
    if(t>=2865 && t<=3015) bpm+=16;
    heart.push({t,bpm});
  }
  // These teaching signals are independent of heart rate. Only four short
  // windows have synthetic observations. The first clip contains three peaks.
  const pressurePoints = [];
  function addWindow(origin, pulses) {
    for (let quarter=-4;quarter<=36;quarter++) {
      const rel=quarter/4;
      const wave=pulses.reduce((level,[center,height,width])=>level+height*Math.exp(-((rel-center)**2)/(2*width**2)),0.62);
      pressurePoints.push({t:origin+rel,value:Number(Math.min(3,wave).toFixed(2))});
    }
  }
  addWindow(685,[[1.5,1.87,.42],[4.0,2.12,.45],[6.25,1.7,.36]]);
  addWindow(2045,[[2.25,1.81,.48],[5.0,2.19,.52]]);
  addWindow(2920,[[3,1.77,.5]]);
  addWindow(3000,[[3,2.05,.44]]);
  const pressure={scaleMin:0,scaleMax:3,unit:"分",source:"独立合成压力序列",synthetic:true,maxGapSeconds:.65,points:pressurePoints,ranges:[]};
  return {id:"studio-rehearsal-v1", title:"方案试讲", date:"2026-12-05",
    synthetic:true, startMs:Date.parse("2026-12-05T14:00:00+08:00"),utcOffsetMinutes:480, audioUrl:"",
    duration:3300, segments, heart, pressure, intervals:[{type:"sleep",start:-3900,end:-900},{type:"walking",start:1125,end:1300}]};
});
