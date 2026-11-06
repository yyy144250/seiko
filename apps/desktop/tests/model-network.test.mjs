import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {requestModel} from '../electron/model-client.mjs';
test('real local HTTP transport sends text and multipart audio to separate endpoints',async()=>{
  const requests=[];
  const server=createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk.toString();
    requests.push({url:req.url,type:req.headers['content-type'],body});
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(req.url.endsWith('transcriptions')?{text:'テスト'}:{choices:[{message:{content:'OK'},finish_reason:'stop'}]}));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const profile={baseUrl:`http://127.0.0.1:${server.address().port}/v1`,model:'fixture',kind:'text'};
  try {
    assert.equal(await requestModel(profile,'',{title:'test',instructions:'Reply OK',text:'OK'}),'OK');
    assert.equal(await requestModel({...profile,kind:'audio'},'',{audio:new Uint8Array(44)}),'テスト');
    assert.deepEqual(requests.map(r=>r.url),['/v1/chat/completions','/v1/audio/transcriptions']);
    assert.match(requests[1].type,/multipart\/form-data; boundary=/);assert.match(requests[1].body,/filename="audio.wav"/);
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
