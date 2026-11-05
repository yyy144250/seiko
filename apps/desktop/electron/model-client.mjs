import { assertModelResponse, endpoint, modelMessages, cleanText } from './domain.mjs';

export async function requestModel(profile, apiKey, input, {fetchImpl = fetch, signal} = {}) {
  const root = endpoint(profile.baseUrl);
  const headers = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  let body;
  const isAudio = profile.kind === 'audio';
  if (isAudio) {
    if (!(input.audio instanceof Uint8Array) || input.audio.byteLength > 24 * 1024 * 1024) throw new Error('音频超过 24 MB 限制或尚未准备好');
    body = new FormData();
    body.append('file', new Blob([input.audio], {type: 'audio/wav'}), 'audio.wav');
    body.append('model', profile.model);
    body.append('language', 'ja');
    body.append('response_format', 'json');
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({model: profile.model, messages: modelMessages(input), stream: false});
  }
  let response;
  try {
    response = await fetchImpl(`${root}/${isAudio ? 'audio/transcriptions' : 'chat/completions'}`, {
      method: 'POST', headers, body, redirect: 'error', signal,
    });
  } catch (error) {
    if (signal?.aborted) throw new Error('请求已取消或超时');
    throw new Error('无法连接模型服务，请检查地址与网络');
  }
  if (!response.ok) throw new Error(`模型服务返回 HTTP ${response.status}，请检查模型、密钥与服务额度`);
  let bytes = 0;
  const chunks = [];
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 1024 * 1024) throw new Error('模型响应超过大小限制');
      chunks.push(chunk);
    }
  } catch (error) {
    if (signal?.aborted) throw new Error('请求已取消或超时');
    if (bytes > 1024 * 1024) throw new Error('模型响应超过大小限制');
    throw new Error('读取模型响应失败，请重试');
  }
  if (signal?.aborted) throw new Error('请求已取消或超时');
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('模型返回了无法解析的响应'); }
  return isAudio ? cleanText(data.text).trim() || (() => { throw new Error('音频模型没有识别出文字'); })() : assertModelResponse(data);
}
