'use strict';

// Cues describe the literal wording and make no claim about the speaker.
function meetingCues(text) {
  const rules = [
    ['复问措辞', /再确认(?:一下)?|再问(?:一次|一下)|重复一下|just to (?:clarify|confirm)/iu],
    ['承诺措辞', /我负责|我会(?:在|把|发|给|提交|完成|确认)|我来(?:发|做|整理|提交|确认)|\bI(?:['’]ll| will)\s+\w+/iu],
    ['数量或期限', /(?:\d+(?:\.\d+)?|[零一二两三四五六七八九十百千]+)\s*(?:个|份|项|天|周|月|小时|分钟|次|点|%|％)|\b\d+(?:\.\d+)?\s*(?:%|days?\b|weeks?\b|hours?\b|items?\b)/iu],
  ];
  const cues = [];
  for (const [label, rule] of rules) {
    const match = rule.exec(text);
    if (match) cues.push(label + ' · ' + match[0]);
  }
  return cues;
}

if (typeof module !== 'undefined') module.exports = {meetingCues};
