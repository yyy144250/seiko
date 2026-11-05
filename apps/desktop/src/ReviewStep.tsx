import {useEffect,useRef,useState} from 'react';
import type {Review,ReviewLine,ReviewMedia} from './types';
import {displayRanges,leadInMs} from '../shared/timing.mjs';

function LeadInControl({review,disabled,onChange}:{review:Review;disabled:boolean;onChange:(review:Review)=>void}) {
  return <div className="lead-in-control"><label className="label" htmlFor="subtitle-lead-in">字幕提前出现</label>
    <select id="subtitle-lead-in" disabled={disabled} value={leadInMs(review.leadInMs)} onChange={e=>onChange({...review,leadInMs:Number(e.target.value)})}>
      {[0,100,200,300,400,500,800,1000,1500].map(ms=><option key={ms} value={ms}>{ms===0?'不提前':`提前 ${(ms/1000).toFixed(1)} 秒`}{ms===300?'（默认）':''}</option>)}
    </select><p className="help">只提前出现，结束时间不变。遇到紧邻的上一句，会缩短提前量以避免重叠；预览和导出使用同一设置。</p></div>;
}
function seconds(us:number|null) {return us===null?'未设置':`${(us/1e6).toFixed(2)} 秒`;}

export function timeIssues(review:Review,duration:number) {
  let last=0,assLast=0;
  return review.lines.map(l=>{
    if(l.startUs===null||l.endUs===null||l.startUs<0||l.startUs>=l.endUs||l.endUs>duration)return '缺少时间或时间超出范围';
    const a=Math.floor((l.startUs+5000)/10000),b=Math.max(a+1,Math.floor((l.endUs+5000)/10000));
    const issue=l.startUs<last||a<assLast?'与前一句时间重叠':'';
    last=Math.max(last,l.endUs);assLast=Math.max(assLast,b);return issue;
  });
}
export function LyricRuby({line,mode}:{line:ReviewLine;mode:Review['mode']}) {
  const chars=Array.from(line.surface),parts=[];let cursor=0;
  for(const r of line.readings){
    parts.push(chars.slice(cursor,r.start).join(''));
    const base=chars.slice(r.start,r.end).join('');
    parts.push(mode==='ruby'?<ruby key={r.start}>{base}<rp>(</rp><rt>{r.reading}</rt><rp>)</rp></ruby>:`${base}（${r.reading}）`);
    cursor=r.end;
  }
  parts.push(chars.slice(cursor).join(''));return <span lang="ja">{parts}</span>;
}
export function ReviewStep({review,media,duration,busy,dirty,onChange,onSave,onContinue}: {
  review:Review;media:ReviewMedia|null;duration:number;busy:boolean;dirty:boolean;
  onChange:(review:Review)=>void;onSave:()=>void;onContinue:()=>void;
}) {
  const [selected,setSelected]=useState(0),[position,setPosition]=useState(0),[loop,setLoop]=useState(false);
  const [listen,setListen]=useState<'original'|'instrumental'|'vocals'>('original');
  const [playError,setPlayError]=useState('');
  const [span,setSpan]=useState<{start:number;end:number}|null>(null),[reading,setReading]=useState('');
  const [onlyIssues,setOnlyIssues]=useState(false);
  const video=useRef<HTMLVideoElement>(null),audio=useRef<HTMLAudioElement>(null),textArea=useRef<HTMLTextAreaElement>(null);
  const line=review.lines[selected],issues=timeIssues(review,duration);
  const audible=listen==='original'?undefined:media?.[listen];
  const ranges=displayRanges(review.lines,review.leadInMs);
  const activeIndex=ranges.findIndex(l=>l.startUs!==null&&l.endUs!==null&&position*1e6>=l.startUs&&position*1e6<l.endUs);
  const activeLine=activeIndex<0?undefined:review.lines[activeIndex];
  function updateLine(patch:Partial<ReviewLine>){onChange({...review,lines:review.lines.map((l,i)=>i===selected?{...l,...patch,confirmed:patch.confirmed??false}:l)});}
  function seek(seconds:number){if(video.current)video.current.currentTime=Math.max(0,Math.min(seconds,duration/1e6));if(audio.current)audio.current.currentTime=Math.max(0,seconds);}
  function select(index:number){setSelected(index);setSpan(null);setReading('');setLoop(false);const start=ranges[index].startUs;if(start!==null&&start>=0)seek(start/1e6);}
  function sync(){const v=video.current,a=audio.current;if(!v||!a||!audible)return;if(Math.abs(a.currentTime-v.currentTime)>.15)a.currentTime=v.currentTime;}
  async function play(){if(!video.current)return;try{await video.current.play();}catch{setPlayError('无法播放该视频，请检查文件是否仍存在或编码是否受支持');}}
  useEffect(()=>{if(audio.current)audio.current.pause();if(video.current){video.current.pause();} },[listen]);
  useEffect(()=>()=>{audio.current?.pause();},[]);
  const [undo,setUndo]=useState<Review[]>([]);
  function edit(patch:Partial<ReviewLine>){setUndo(current=>[...current.slice(-29),structuredClone(review)]);updateLine(patch);}
  return <>
    <section className="page-heading"><div><p className="eyebrow">STEP 04 · REVIEW</p><h1>逐句校对</h1><p>播放 MV，检查歌词、时间和平假名。修改会单独保存，保留原始生成结果。</p></div><button disabled={busy||!dirty} onClick={onSave}>{dirty?'保存校对':'校对已保存'}</button></section>
    <div className="review-workspace">
      <section className="editor-panel playback-panel">
        <div className="video-stage"><video ref={video} controls preload="metadata" src={media?.video} muted={listen!=='original'}
          onError={()=>setPlayError('视频加载失败，请检查素材是否仍存在或编码是否受支持')}
          onPlay={()=>{if(audible&&audio.current){sync();audio.current.play().catch(()=>setPlayError('音轨播放失败，请重新选择音轨'));}}}
          onPause={()=>audio.current?.pause()} onSeeking={sync} onRateChange={()=>{if(audio.current&&video.current)audio.current.playbackRate=video.current.playbackRate;}}
          onTimeUpdate={()=>{const v=video.current;if(!v)return;setPosition(v.currentTime);sync();if(loop&&ranges[selected].startUs!==null&&line.endUs!==null&&v.currentTime>=line.endUs/1e6)seek(ranges[selected].startUs!/1e6);}}/>
          {activeLine&&<div className="subtitle-overlay"><LyricRuby line={activeLine} mode={review.mode}/></div>}
        </div>
        <audio ref={audio} src={audible} preload="metadata" onError={()=>setPlayError('生成音轨读取失败，请检查产物是否仍存在')}/>
        {playError&&<p role="alert" className="warning">{playError}</p>}
        <p className="help">此处为编辑预览；最终字体和排版由视频导出引擎渲染。</p>
        <label className="label" htmlFor="listen-track">试听音轨</label><select id="listen-track" value={listen} onChange={e=>{setListen(e.target.value as typeof listen);setPlayError('');}}><option value="original">原声</option>{media?.instrumental&&<option value="instrumental">伴奏</option>}{media?.vocals&&<option value="vocals">人声</option>}</select>
        <div className="review-controls"><button onClick={()=>{if(ranges[selected].startUs!==null)seek(ranges[selected].startUs!/1e6);play();}}>播放本句</button><label className="checkbox"><input type="checkbox" checked={loop} disabled={!!issues[selected]} onChange={e=>setLoop(e.target.checked)}/>循环本句</label><button disabled={!undo.length||busy} onClick={()=>{onChange(undo[undo.length-1]);setUndo(undo.slice(0,-1));}}>撤销修改</button></div>
        <LeadInControl review={review} disabled={busy} onChange={onChange}/>
        <div className="field-row"><strong>歌词列表 · {review.lines.filter(l=>l.confirmed).length}/{review.lines.length} 已确认</strong><label className="checkbox"><input type="checkbox" checked={onlyIssues} onChange={e=>setOnlyIssues(e.target.checked)}/>仅待处理</label></div>
        <div className="review-line-list">{review.lines.map((l,i)=>(!onlyIssues||!l.confirmed||issues[i])&&<button className={i===selected?'selected':''} key={l.id} onClick={()=>select(i)}><span>{i+1}</span><div>{l.surface}<small>{issues[i]||(!l.confirmed?'待确认':'已确认')}</small></div></button>)}</div>
      </section>
      <section className="editor-panel line-inspector">
        <div className="field-row"><h2>第 {selected+1} 句</h2><div><button disabled={!selected} onClick={()=>select(selected-1)}>上一句</button><button disabled={selected===review.lines.length-1} onClick={()=>select(selected+1)}>下一句</button></div></div>
        <fieldset disabled={busy}>
          <label className="label" htmlFor="review-surface">歌词正文</label><textarea id="review-surface" ref={textArea} lang="ja" rows={3} value={line.surface} onSelect={()=>{
            const field=textArea.current;if(!field)return;
            setSpan(field.selectionStart===field.selectionEnd?null:{start:Array.from(field.value.slice(0,field.selectionStart)).length,end:Array.from(field.value.slice(0,field.selectionEnd)).length});
          }} onChange={e=>{edit({surface:e.target.value,readings:[]});setSpan(null);}}/>
          <p className="help">修改正文会清除本句旧注音。可在上方选中汉字，再添加新的平假名。</p>
          <div className="timing-fields"><label>演唱开始（秒）<input type="number" min="0" step="0.01" value={line.startUs===null?'':line.startUs/1e6} onChange={e=>edit({startUs:e.target.value===''?null:Math.round(Number(e.target.value)*1e6)})}/><button onClick={()=>edit({startUs:Math.round(position*1e6)})}>用当前播放位置</button></label><label>结束（秒）<input type="number" min="0" step="0.01" value={line.endUs===null?'':line.endUs/1e6} onChange={e=>edit({endUs:e.target.value===''?null:Math.round(Number(e.target.value)*1e6)})}/><button onClick={()=>edit({endUs:Math.round(position*1e6)})}>用当前播放位置</button></label></div>
          <p className="help">本句字幕：{seconds(ranges[selected].startUs)}出现 → {seconds(line.endUs)}结束。{ranges[selected].limited?'为保留上一句的结束时间，本句提前量已缩短。':''}</p>
          {issues[selected]&&<p className="warning">{issues[selected]}</p>}
          <h3>汉字读音</h3>{line.readings.map((r,i)=><div className="reading-row" key={i}><span>{Array.from(line.surface).slice(r.start,r.end).join('')}</span><input aria-label={`读音 ${i+1}`} value={r.reading} onChange={e=>edit({readings:line.readings.map((x,j)=>j===i?{...x,reading:e.target.value}:x)})}/><button onClick={()=>edit({readings:line.readings.filter((_,j)=>j!==i)})}>移除</button></div>)}
          <div className="reading-row"><span>{span?Array.from(line.surface).slice(span.start,span.end).join(''):'先选中文字'}</span><input aria-label="新增平假名" placeholder="平假名" value={reading} onChange={e=>setReading(e.target.value)}/><button disabled={!span||!reading.trim()} onClick={()=>{if(!span)return;edit({readings:[...line.readings.filter(r=>r.end<=span.start||r.start>=span.end),{...span,reading:reading.trim()}].sort((a,b)=>a.start-b.start)});setReading('');}}>添加/替换</button></div>
          <div className="ruby-preview"><LyricRuby line={line} mode={review.mode}/></div>
          <label className="checkbox"><input type="checkbox" checked={line.confirmed} disabled={!!issues[selected]} onChange={e=>edit({confirmed:e.target.checked})}/>这句歌词、读音与时间已校对</label>
        </fieldset>
        <p className="help">当前还有 {issues.filter(Boolean).length} 句时间问题。可先保存中间修改，导出前必须修正无效时间。</p>
      </section>
    </div>
    <div className="step-footer"><button disabled={busy||!dirty} onClick={onSave}>保存校对</button><button className="primary" disabled={busy||issues.some(Boolean)} onClick={onContinue}>保存并进入导出 →</button></div>
  </>;
}

export function ExportStep({review,duration,busy,dirty,progress,lastExport,hasInstrumental,onChange,onSave,onExport,onReveal,onBack}: {
  review:Review;duration:number;busy:boolean;dirty:boolean;progress:string;lastExport?:{name:string;generationId:string;revision:number}|null;
  hasInstrumental:boolean;
  onChange:(review:Review)=>void;onSave:()=>void;onExport:(allow:boolean)=>void;onReveal:()=>void;onBack:()=>void;
}) {
  const [allow,setAllow]=useState(false);
  useEffect(()=>setAllow(false),[review]);
  const missing=review.lines.filter(l=>!l.confirmed).length,invalid=timeIssues(review,duration).filter(Boolean).length;
  return <><section className="page-heading"><div><p className="eyebrow">STEP 05 · EXPORT</p><h1>导出字幕视频</h1><p>确认注音样式与音轨，选择新的文件名保存成片。</p></div><button onClick={onBack}>← 返回校对</button></section>
    <section className="editor-panel"><fieldset disabled={busy}>
      <label className="label" htmlFor="export-style">注音样式</label><select id="export-style" value={review.mode} onChange={e=>onChange({...review,mode:e.target.value as Review['mode']})}><option value="ruby">汉字上方显示平假名</option><option value="parentheses">汉字后括号显示平假名</option></select>
      <div className="ruby-preview"><LyricRuby line={review.lines[0]} mode={review.mode}/></div>
      <LeadInControl review={review} disabled={busy} onChange={onChange}/>
      <label className="label" htmlFor="export-audio">输出音轨</label><select id="export-audio" value={review.audio} onChange={e=>onChange({...review,audio:e.target.value as Review['audio']})}><option value="original">原声（包含人声）</option>{hasInstrumental&&<option value="instrumental">生成的伴奏（去除人声）</option>}</select>
      <p className="help">保留原视频尺寸与全长，输出 H.264 / AAC MP4。使用同一份校对快照生成 ASS 和布局记录。</p>
      <p>{review.lines.length} 句 · {missing} 句尚未确认 · {invalid} 句时间问题</p>
      {missing>0&&<label className="checkbox"><input type="checkbox" checked={allow} onChange={e=>setAllow(e.target.checked)}/>我已了解仍有未确认内容，本次使用这些候选导出</label>}
      {dirty&&<button onClick={onSave}>保存样式与校对</button>}
      <button className="primary" disabled={dirty||invalid>0||(missing>0&&!allow)} onClick={()=>onExport(allow)}>选择保存位置并导出 MP4</button>
    </fieldset>{busy&&<p role="status">{progress||'正在导出视频…'}</p>}
    {lastExport&&<div className="notice"><span>已导出：{lastExport.name}{lastExport.revision!==review.revision||lastExport.generationId!==review.generationId?'（历史版本）':''}</span><button onClick={onReveal}>在 Finder 中查看</button></div>}</section></>;
}
