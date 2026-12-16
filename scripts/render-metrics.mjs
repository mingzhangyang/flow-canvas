import assert from 'node:assert/strict';

// Each sample ends at a settled preview, error or idle editor.
export function renderCounts(events) {
  function peak(enter, leave) {
    let count = 0;
    let max = 0;
    for (const [key] of events) {
      if (key === enter) count++;
      if (key === leave) count--;
      assert.ok(count >= 0, 'unexpected ' + leave);
      max = Math.max(max, count);
    }
    assert.equal(count, 0, 'unbalanced ' + enter);
    return max;
  }
  const count = name => events.filter(([key]) => key === name).length;
  const requests = count('request');
  const starts = count('start');
  assert.equal(count('ready'), count('queue'));
  assert.ok(requests >= count('queue') && count('queue') >= starts);
  return {
    requests, starts, skipped: requests - starts, discarded: count('discard'),
    pending: peak('queue', 'leave'), active: peak('start', 'end'),
  };
}
