import { access, readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cleanText, lyricLines, textDigest } from './domain.mjs';

export const ALIGNMENT_MODELS = ['mlx-community/whisper-large-v3-turbo', 'mlx-community/whisper-large-v3-mlx'];
const separatorModel = 'UVR-MDX-NET-Inst_HQ_3.onnx';
export function generationOptions(value) {
  if (!value || typeof value.align !== 'boolean' || !['separate', 'original'].includes(value.audio)
      || !ALIGNMENT_MODELS.includes(value.model)) throw new Error('请选择有效的生成方式');
  return {align: value.align, audio: value.audio, model: value.model};
}
export function sameGenerationInput(result, video, text) {
  return Boolean(result && video && result.videoId === video.id && result.textDigest === textDigest(cleanText(text)));
}
async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// Orchestration owns status and never edits the user's accepted lyric draft.
// Persist after each phase so completed work remains visible on partial failure.
export async function generateArtifacts({root, storage, video, text, options, signal, runPython, publish}) {
  options = generationOptions(options);
  text = cleanText(text);
  const lines = lyricLines(text);
  if (!video?.metadata?.sha256 || !video.metadata.audioCodec) throw new Error('请先完成有音轨的 MV 素材检测');
  if (!lines.length) throw new Error('请先准备歌词');
  if (lines.length > 2000) throw new Error('单次生成最多支持 2000 行歌词');
  const id = randomUUID(), directory = path.join(storage, 'generations', id);
  await mkdir(directory, {recursive: true});
  const result = {id, videoId: video.id, videoName: video.name, videoSha256: video.metadata.sha256,
    textDigest: textDigest(text), options, status: 'running', createdAt: new Date().toISOString(),
    directory, lines, phases: [
      {id: 'media', label: '检查素材', status: 'pending'},
      {id: 'readings', label: '生成平假名', status: 'pending'},
      {id: 'separation', label: '准备音轨', status: options.audio === 'original' && !options.align ? 'skipped' : 'pending'},
      {id: 'alignment', label: '对齐演唱时间', status: options.align ? 'pending' : 'skipped'},
    ], artifacts: []};
  const commit = async () => {
    const temp = path.join(directory, 'result.tmp');
    await writeFile(temp, JSON.stringify(result, null, 2), {mode: 0o600});
    await rename(temp, path.join(directory, 'result.json'));
    await publish(structuredClone(result));
  };
  const phase = async (index, fn) => {
    if (result.phases[index].status === 'skipped') return;
    signal.throwIfAborted();
    result.phases[index].status = 'running'; await commit();
    try {
      await fn(); signal.throwIfAborted();
      if (result.phases[index].status === 'running') result.phases[index].status = 'succeeded';
    } catch (error) {
      result.phases[index].status = signal.aborted ? 'cancelled' : 'failed';
      result.phases[index].message = signal.aborted ? '任务已取消' : error.message;
      if (signal.aborted || index === 0) throw error;
      // Independent phases (readings, separation, alignment) retain partial results.
    }
    await commit();
  };
  try {
    await commit();
    await phase(0, async () => {
      if (await hashFile(video.path) !== video.metadata.sha256) throw new Error('视频文件已变化，请返回素材步骤重新检测');
      await writeFile(path.join(directory, 'lyrics.json'), JSON.stringify(lines, null, 2));
    });
    await phase(1, async () => {
      await runPython('generate_readings.py', [path.join(directory, 'lyrics.json'), path.join(directory, 'readings.json')], signal);
      const readings = JSON.parse(await readFile(path.join(directory, 'readings.json'), 'utf8'));
      if (readings.length !== lines.length || readings.some((line, i) => line.id !== lines[i].id || line.surface !== lines[i].surface)) throw new Error('读音结果与歌词不一致');
      result.lines = readings;
    });
    const prepared = path.join(directory, 'prepared');
    let analysisAudio;
    await phase(2, async () => {
      await runPython('prepare_audio.py', [video.path, prepared], signal);
      analysisAudio = path.join(prepared, 'audio.wav');
      if (options.audio === 'original') { result.phases[2].message = '保留原声，已准备对齐音轨'; return; }
      try { await access(path.join(root, '.local/models/separator', separatorModel)); }
      catch { throw new Error('本地伴奏分离模型尚未安装，请安装模型或选择保留原声'); }
      const stems = path.join(directory, 'stems');
      await runPython('separate_local.py', [path.join(prepared, 'normalized.wav'), stems, '--local-only'], signal);
      const report = JSON.parse(await readFile(path.join(stems, 'report.json'), 'utf8'));
      for (const file of ['instrumental.wav', 'vocals.wav']) {
        const asset = report.artifacts.find(a => a.file === file);
        if (!asset || Math.abs(asset.samples / asset.sampleRate * 1e6 - video.metadata.durationUs) > 50000
            || !asset.channels || !(await stat(path.join(stems, file))).size
            || await hashFile(path.join(stems, file)) !== asset.sha256) throw new Error('分离音轨缺失、校验失败或时长不匹配');
      }
      result.artifacts = ['instrumental.wav', 'vocals.wav'].map(file => ({name: file, relativePath: `stems/${file}`}));
      analysisAudio = path.join(stems, 'vocals.wav');
    });
    await phase(3, async () => {
      if (!analysisAudio) throw new Error('缺少分析音轨，请重新生成');
      const aligned = path.join(directory, 'alignment');
      await runPython('align_local.py', [analysisAudio, path.join(directory, 'lyrics.json'), aligned, '--model', options.model], signal);
      const report = JSON.parse(await readFile(path.join(aligned, 'report.json'), 'utf8'));
      result.alignmentReport = {status: report.status, issueCounts: report.issueCounts || {}};
      let candidates;
      try { candidates = JSON.parse(await readFile(path.join(aligned, 'candidates.json'), 'utf8')); }
      catch { throw new Error('对齐未保留全部歌词，请检查歌词版本后重试'); }
      if (candidates.length !== lines.length || candidates.some((c, i) => c.id !== lines[i].id || c.surface !== lines[i].surface)) throw new Error('对齐结果与歌词不一致');
      let previousEnd = 0, invalid = false;
      result.lines = result.lines.map((line, i) => {
        const cue = candidates[i];
        const valid = Number.isSafeInteger(cue.startUs) && Number.isSafeInteger(cue.endUs)
          && cue.startUs >= previousEnd && cue.startUs >= 0 && cue.startUs < cue.endUs && cue.endUs <= video.metadata.durationUs;
        if (Number.isSafeInteger(cue.endUs)) previousEnd = Math.max(previousEnd, cue.endUs);
        invalid ||= !valid;
        return {...line, timing: {startUs: cue.startUs, endUs: cue.endUs, valid, issues: cue.issues || []}};
      });
      if (invalid || report.status === 'failed-validation') throw new Error('部分歌词时间无效，已保留结果与问题，不能直接用于成片');
      result.phases[3].status = 'needs-review';
      result.phases[3].message = '已生成时间候选，歌唱对齐仍需逐句校对';
    });
    signal.throwIfAborted();
    if (await hashFile(video.path) !== video.metadata.sha256) throw new Error('视频在处理期间已变化，请重新检测素材');
    result.status = result.phases.some(p => p.status === 'failed') ? 'partial' : 'needs-review';
  } catch (error) {
    result.status = signal.aborted ? 'cancelled' : 'failed';
    result.error = signal.aborted ? '任务已取消，已完成的阶段已保留' : error.message;
  }
  for (const phase of result.phases) if (phase.status === 'pending' || phase.status === 'running') phase.status = signal.aborted ? 'cancelled' : 'skipped';
  result.finishedAt = new Date().toISOString();
  await commit();
  return result;
}

export function publicGeneration(result) {
  if (!result) return null;
  const {directory, ...view} = result;
  return view;
}
