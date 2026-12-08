'use strict';

// Bluetooth SIG Heart Rate Measurement, 0x2A37. Optional fields must fit
// the notification even though this timeline only stores BPM.
function heartRateBpm(view) {
  if (!view || view.byteLength < 2) return null;
  const flags = view.getUint8(0);
  const wide = Boolean(flags & 1);
  const rr = Boolean(flags & 16);
  const fixedLength = 1 + (wide ? 2 : 1) + (flags & 8 ? 2 : 0);
  const remaining = view.byteLength - fixedLength;
  if ((flags & 0xe0) || ((flags & 4) && !(flags & 2))) return null;
  if (rr ? remaining < 2 || remaining % 2 : remaining !== 0) return null;
  const bpm = wide ? view.getUint16(1, true) : view.getUint8(1);
  return bpm || null;
}

function receiptTimestamp(receipt, recording) {
  return new Date(recording.wall + (receipt - recording.mono)).toISOString();
}

if (typeof module !== 'undefined') module.exports = {heartRateBpm, receiptTimestamp};
