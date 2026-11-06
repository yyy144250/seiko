import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {writeWorkspace,loadWorkspace,temporaryCache} from '../electron/workspace-files.mjs';
test('atomic saves retain last good backup and recover corrupted JSON',async()=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'seiko-workspace-'));
  await writeWorkspace(folder,{revision:1});await writeWorkspace(folder,{revision:2});
  await writeFile(path.join(folder,'workspace.json'),'truncated');
  const restored=await loadWorkspace(folder);assert.equal(restored.state.revision,1);assert.equal(restored.recovered,true);
  await writeWorkspace(folder,restored.state);assert.equal((await loadWorkspace(folder)).recovered,false);
});
test('temporary cleanup preserves generation and model files',async()=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'seiko-cache-'));
  for(const name of ['jobs','generations','models']){await mkdir(path.join(folder,name));await writeFile(path.join(folder,name,'data'),'keep');}
  assert.equal((await temporaryCache(folder)).bytes,4);await temporaryCache(folder,true);
  assert.equal(await readFile(path.join(folder,'generations/data'),'utf8'),'keep');assert.equal(await readFile(path.join(folder,'models/data'),'utf8'),'keep');
});
