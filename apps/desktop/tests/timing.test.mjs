import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {displayRanges,leadInMs} from '../shared/timing.mjs';

const cases=JSON.parse(await readFile(new URL('../../../tests/fixtures/subtitle-timing.json',import.meta.url),'utf8'));
for(const sample of cases) test(sample.name,()=>{
  const before=structuredClone(sample.lines);
  assert.deepEqual(displayRanges(sample.lines,sample.leadInMs),sample.expected);
  assert.deepEqual(sample.lines,before);
});
test('lead-in defaults to 300ms and rejects out of bounds settings',()=>{
  assert.equal(leadInMs(),300);
  for(const value of [-1,1501,.5,true,'300'])assert.throws(()=>leadInMs(value));
});
