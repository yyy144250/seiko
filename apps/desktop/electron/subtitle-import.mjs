import {cleanText} from './domain.mjs';
function stamp(text) {
  const match=/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/.exec(text.trim());
  if(!match||Number(match[2])>59||Number(match[3])>59)throw new Error('字幕时间格式不正确');
  return ((Number(match[1]||0)*3600+Number(match[2])*60+Number(match[3]))*1000+Number(match[4].padEnd(3,'0')))*1000;
}
export function parseSubtitles(content,extension,durationUs) {
  const text=cleanText(content,400000);let cues=[];
  if(extension==='.srt') {
    for(const block of text.trim().split(/\n\s*\n/)) {
      const rows=block.split('\n');if(/^\d+$/.test(rows[0].trim()))rows.shift();
      const time=/^(\S+)\s+-->\s+(\S+)\s*$/.exec(rows.shift()||'');
      if(!time)throw new Error('SRT 中存在无法识别的时间轴');
      if(rows.some(row=>/<[^>]+>|\{[^}]+\}/.test(row)))throw new Error('当前只支持纯文本 SRT，请先移除样式标签');
      cues.push({startUs:stamp(time[1]),endUs:stamp(time[2]),surface:rows.join(' ').trim()});
    }
  } else if(extension==='.lrc') {
    let offset=0;
    for(const row of text.split('\n')) {
      if(!row.trim())continue;
      const offsetMatch=/^\[offset:([+-]?\d+)\]$/i.exec(row.trim());if(offsetMatch){offset=Number(offsetMatch[1])*1000;continue;}
      if(/^\[(ar|ti|al|by|re|ve):.*\]$/i.test(row.trim()))continue;
      const stamps=[...row.matchAll(/\[(\d+:\d{2}(?:\.\d{1,3})?)\]/g)];
      if(!stamps.length || !row.startsWith('['))throw new Error('LRC 中存在无法识别的歌词行');
      const surface=row.replace(/\[\d+:\d{2}(?:\.\d{1,3})?\]/g,'').trim();
      if(!surface)continue;
      for(const item of stamps)cues.push({startUs:stamp(item[1].includes('.')?item[1]:item[1]+'.0'),surface});
    }
    cues.sort((a,b)=>a.startUs-b.startUs);
    cues=cues.map((cue,i)=>({...cue,startUs:cue.startUs+offset,endUs:(cues[i+1]?.startUs??(durationUs-offset))+offset}));
  } else if(extension==='.ass') {
    let section='',format=[];
    for(const row of text.split('\n')) {
      if(row.startsWith('[')){section=row.trim().toLowerCase();continue;}
      if(section!=='[events]')continue;
      if(/^Format:/i.test(row)){format=row.slice(row.indexOf(':')+1).split(',').map(s=>s.trim().toLowerCase());continue;}
      if(!/^Dialogue:/i.test(row))continue;
      if(!format.includes('start')||!format.includes('end')||format.at(-1)!=='text')throw new Error('ASS Events 格式不支持');
      const values=row.slice(row.indexOf(':')+1).trim().split(',');
      const surface=values.slice(format.length-1).join(',');
      if(/\{[^}]*\}|\\(?![Nnh])/.test(surface))throw new Error('当前 ASS 导入仅支持纯文本事件，不支持绘图、卡拉 OK 或覆盖标签');
      cues.push({startUs:stamp(values[format.indexOf('start')]),endUs:stamp(values[format.indexOf('end')]),surface:surface.replace(/\\[Nn]/g,' ').replace(/\\h/g,' ').trim()});
    }
  } else throw new Error('请选择 SRT、LRC 或纯文本 ASS');
  if(!cues.length||cues.length>2000)throw new Error('字幕需要包含 1–2000 句');
  let previous=0;
  for(const cue of cues) {
    if(!cue.surface || !Number.isSafeInteger(cue.startUs)||!Number.isSafeInteger(cue.endUs)||cue.startUs<previous||cue.startUs>=cue.endUs||cue.endUs>durationUs)throw new Error('字幕含有空行、重叠或超出视频范围的时间，请检查文件');
    previous=cue.endUs;
  }
  return {text:cues.map(c=>c.surface).join('\n'),cues,format:extension.slice(1),warning:extension==='.lrc'?'LRC 没有结束时间，已用下一句开始或视频结尾暂定，需校对。':'已保留文件时间轴；多行显示合为一句，需检查排版。'};
}
