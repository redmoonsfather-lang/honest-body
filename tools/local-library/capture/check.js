/* Measurement checks, independent of the speaker's identity and transcript.
   Wall time anchors the recording; all in-session intervals use monotonic time. */
(function (root, factory) {
  const api=factory();
  if(typeof module!=="undefined" && module.exports) module.exports=api;
  root.CaptureCheck=api;
})(globalThis,function(){
  "use strict";
  const round=t=>Math.round(t*1000)/1000;
  const frequencies=[1450,950,1450];
  function coverage(times,limit) {
    const t=[...new Set(times.filter(v=>Number.isFinite(v)&&v>=0&&v<=limit))].sort((a,b)=>a-b);
    const all=[0,...t,limit], gaps=all.slice(1).map((end,i)=>({start:all[i],end,seconds:round(end-all[i])}));
    let longest=0;
    for(const gap of gaps) longest=Math.max(longest,gap.seconds);
    return {count:t.length,first:t[0]??null,last:t.at(-1)??null,longestGap:longest,
      gapsOver45:gaps.filter(g=>g.seconds>45),continuous:t.length>=2 && longest<=45};
  }
  function report(d) {
    const base=Date.parse(d.start);
    const times=d.samples.map(([stamp,value])=>Number.isFinite(value)&&value>0&&value<=300?(Date.parse(stamp)-base)/1000:NaN);
    const whole=coverage(times,d.duration);
    const firstTen=coverage(times,Math.min(d.duration,600));
    const marks=(d.marks||[]).filter(m=>m>=0&&m<d.duration);
    const start=marks.find(t=>t<=60),end=marks.findLast(t=>t>=d.duration-60 && t>start);
    return {duration:round(d.duration),expectedSeconds:1200,fullLength:d.duration>=1200,
      firstTenMinutesCovered:d.duration>=600 && firstTen.continuous,firstTen,whole,
      interruptions:d.interruptions||[],markSeconds:marks,bookends:start!=null&&end!=null,
      wallMinusElapsedMs:d.wallMinusElapsedMs??null,decoded:d.decoded||null};
  }
  // Three short tones separated by silence. Match the ordering and energy of
  // each tone (not a generic loud sound). No inference about BLE latency.
  function detect(pcm,rate,at) {
    const length=Math.round(rate*.045), step=Math.max(1,Math.round(rate*.005));
    const bases=frequencies.map(f=>Array.from({length},(_,i)=>{
      const phase=2*Math.PI*f*i/rate;
      return [Math.sin(phase),Math.cos(phase)];
    }));
    const quality=(pos,j)=>{
      let x=0,y=0,power=0;
      for(let i=0;i<length;i++){
        const v=pcm[pos+i]; x+=v*bases[j][i][0]; y+=v*bases[j][i][1]; power+=v*v;
      }
      return power/length<1e-7 ? 0 : 2*(x*x+y*y)/(length*power);
    };
    let best=0,first=null;
    const max=Math.min(pcm.length-Math.ceil(rate*.28),Math.ceil((at+1.5)*rate));
    for(let pos=Math.max(0,Math.floor((at-.75)*rate));pos<=max;pos+=step){
      const score=Math.min(...frequencies.map((f,j)=>quality(pos+Math.round((j*.1+.01)*rate),j)));
      if(score>best+.003){best=score;first=pos;}
    }
    return {pressedAt:round(at),audioAt:best>=.26?round(first/rate):null,
      offsetMs:best>=.26?Math.round((first/rate-at)*1000):null,match:round(best)};
  }
  function auditAudio(pcm,rate,marks) {
    const detected=marks.map(t=>detect(pcm,rate,t));
    const first=detected[0]?.offsetMs,last=detected.at(-1)?.offsetMs;
    return {seconds:round(pcm.length/rate),marks:detected,
      changeMs:detected.length>1 && first!=null && last!=null?last-first:null};
  }
  return {frequencies,coverage,report,detect,auditAudio};
});
