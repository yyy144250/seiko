import test from 'node:test';
import assert from 'node:assert/strict';
import {splitLine,mergeLine,deleteLine} from '../shared/review-edit.mjs';
import {openReview,validateReview,requireExportable} from '../electron/review.mjs';
import {textDigest} from '../electron/domain.mjs';
function fixture(){
  const state={text:'𠮷野へ行く',video:{id:'v',metadata:{durationUs:5000000}},generation:{id:'g',videoId:'v',textDigest:textDigest('𠮷野へ行く'),status:'needs-review',artifacts:[],lines:[{id:'l1',surface:'𠮷野へ行く',readings:[{start:0,end:2,reading:'よしの'},{start:3,end:4,reading:'い'}],timing:{startUs:0,endUs:4000000}}]}};
  state.review=openReview(state,'g');return state;
}
test('split/merge keep Unicode ruby offsets, provenance and editable times through save/export',()=>{
  const state=fixture(), original=structuredClone(state.generation);
  const split=splitLine(state.review,0,3,2000000,'new-id');
  assert.equal(split.lines[1].surface,'行く');assert.equal(split.lines[1].readings[0].start,0);
  state.review=validateReview(state,split);
  assert.equal(requireExportable(state,{generationId:'g',revision:1,allowUnreviewed:true}).lines.length,2);
  const merged=mergeLine(state.review,0);assert.equal(merged.lines[0].readings[1].start,4);
  state.review=validateReview(state,merged);assert.equal(state.review.lines.length,1);
  assert.deepEqual(state.generation,original);
});
test('deleting all rows saves a draft but cannot export; duplicate IDs and false provenance fail',()=>{
  const state=fixture();
  assert.throws(()=>validateReview(state,{...state.review,lines:[state.review.lines[0],state.review.lines[0]]}));
  assert.throws(()=>validateReview(state,{...state.review,lines:[{...state.review.lines[0],sourceIds:['missing']}]}));
  state.review=validateReview(state,deleteLine(state.review,0));
  assert.throws(()=>requireExportable(state,{generationId:'g',revision:1,allowUnreviewed:true}));
});
test('splits reject partial ruby, non-grapheme positions and out-of-range times',()=>{
  const {review}=fixture();
  assert.throws(()=>splitLine(review,0,1,2000000,'new'));
  assert.throws(()=>splitLine(review,0,3,4000000,'new'));
  const emoji={...review,lines:[{...review.lines[0],surface:'👨‍👩‍👧家族',readings:[]}]};
  assert.throws(()=>splitLine(emoji,0,1,2000000,'new'));
});
