import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import type { Candidate, ProfileInput, Workspace, GenerationOptions, Review, ReviewMedia } from './types';
import { unwrap } from './types';
import { MediaStep, ProcessingStep, WorkflowNav, workflowLabels } from './Workflow';
import type { WorkflowPage } from './Workflow';
import {ReviewStep, ExportStep} from './ReviewStep';
import './review.css';
import './style.css';
import './workflow.css';

const empty: Workspace = {version: 1, revision: 0, title: '', text: '', source: 'paste', video: null, profiles: [], candidates: []};
const freshProfile: ProfileInput = {name: '', baseUrl: '', model: '', kind: 'text', apiKey: ''};

function App() {
  const api = window.kana;
  const [workspace, setWorkspace] = useState<Workspace>(empty);
  const [page, setPage] = useState<WorkflowPage | 'settings'>('media');
  const [settingsReturn, setSettingsReturn] = useState<WorkflowPage>('media');
  const [tab, setTab] = useState<'paste' | 'model' | 'video'>('paste');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('paste');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choosingVideo, setChoosingVideo] = useState(false);
  const [generationOptions, setGenerationOptions] = useState<GenerationOptions>({align: true, audio: 'separate', model: 'mlx-community/whisper-large-v3-turbo'});
  const [progress, setProgress] = useState('');
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [candidateBase, setCandidateBase] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [textModel, setTextModel] = useState('');
  const [audioModel, setAudioModel] = useState('local');
  const [localModel, setLocalModel] = useState('mlx-community/whisper-large-v3-turbo');
  const [allowUpload, setAllowUpload] = useState(false);
  const [instructions, setInstructions] = useState('整理日语歌词，每句一行；保留重复段，无法确定的内容不要补写。');
  const [form, setForm] = useState<ProfileInput>({...freshProfile});
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState<Review|null>(null);
  const [reviewMedia, setReviewMedia] = useState<ReviewMedia|null>(null);
  const [ready, setReady] = useState(!api);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!api) return;
    unwrap(api.load()).then(data => {
      setWorkspace(data); setText(data.text); setTitle(data.title); setSource(data.source);
      setPage(data.generation ? 'processing' : data.video ? 'lyrics' : 'media');
      if (data.candidates.length) setCandidate(data.candidates[data.candidates.length-1]);
      setTextModel(data.profiles.find(p => p.kind === 'text')?.id || '');
      setReady(true);
    }).catch(e => setError(e.message));
    const offProgress = api.onProgress(setProgress);
    const offGeneration = api.onGeneration(generation => setWorkspace(current => ({...current, generation})));
    return () => { offProgress(); offGeneration(); };
  }, []);
  const reviewDirty = !!review && JSON.stringify(review)!==JSON.stringify(workspace.review);
  const dirty = workspace.text !== text || workspace.title !== title || workspace.source !== source;
  const savedProfile = workspace.profiles.find(p => p.id === form.id);
  const profileDirty = Boolean(form.apiKey || form.clearKey || (savedProfile
    ? form.name !== savedProfile.name || form.baseUrl !== savedProfile.baseUrl || form.model !== savedProfile.model || form.kind !== savedProfile.kind
    : form.name || form.baseUrl || form.model));
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty || reviewDirty || profileDirty || busy || choosingVideo) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, reviewDirty, profileDirty, busy, choosingVideo]);
  const lines = text.split('\n').filter(x => x.trim());
  const profiles = workspace.profiles;
  const selectedTextModel = profiles.find(p => p.id === textModel);
  const selectedAudioModel = profiles.find(p => p.id === audioModel);
  function navigate(next: WorkflowPage | 'settings') {
    if (next === 'settings' && page !== 'settings') setSettingsReturn(page);
    if(next==='review'||next==='export') { void enterReview(next); return; }
    setPage(next);
  }
  async function enterReview(target:'review'|'export'='review') {
    if(!api||!workspace.generation||busy)return;
    if(dirty){setError('请先保存歌词；如果正文已变化，需要重新生成后校对');return;}
    await action(async()=>{
      const data=await unwrap(api.openReview({generationId:workspace.generation!.id}));
      if(review?.generationId!==data.generationId) {
        const media=await unwrap(api.reviewMedia({generationId:data.generationId}));
        setWorkspace(current=>({...current,review:data}));setReview(data);setReviewMedia(media);
      }
      setPage(target);
    });
  }
  async function saveReview(continueToExport=false) {
    if(!api||!review||busy)return;
    setSaving(true);
    await action(async()=>{
      const updated=await unwrap(api.saveReview(review));
      setWorkspace(current=>({...current,review:updated}));setReview(updated);
      setNotice('校对已保存，不需要重新运行生成任务');
      if(continueToExport)setPage('export');
    });
    setSaving(false);
  }
  async function exportReview(allowUnreviewed:boolean) {
    if(!api||!review||reviewDirty||busy)return;
    setBusy(true);setProgress('正在准备导出…');
    await action(async()=>{
      const record=await unwrap(api.exportReview({generationId:review.generationId,revision:review.revision,allowUnreviewed}));
      if(record){setWorkspace(current=>({...current,exportRecord:record}));setNotice('视频已导出');}
    });
    setBusy(false);
  }
  async function chooseVideo() {
    if (!api) return;
    setChoosingVideo(true);
    await action(async () => {
      const video = await unwrap(api.chooseVideo());
      if (!video) return;
      setWorkspace(current => ({...current, video}));
      setAllowUpload(false); setReplace(false);
      setNotice(text.trim() ? 'MV 已导入，已有歌词已保留，请确认歌曲和版本一致' : 'MV 已导入，下一步准备歌词');
    });
    setChoosingVideo(false);
  }
  async function inspectVideo() {
    if (!api) return;
    setChoosingVideo(true);
    await action(async () => {
      const video = await unwrap(api.inspectVideo());
      setWorkspace(current => ({...current, video}));
      setAllowUpload(false); setReplace(false);
      setNotice('素材检测完成');
    });
    setChoosingVideo(false);
  }
  async function startGeneration() {
    if (!api || !workspace.video || dirty || busy) return;
    if(reviewDirty){setError('校对页有未保存修改，请先保存校对再重新生成');return;}
    setBusy(true); setProgress('正在确认生成素材…');
    await action(async () => {
      const generation = await unwrap(api.startGeneration({videoId: workspace.video!.id, revision: workspace.revision, text, options: generationOptions}));
      setWorkspace(current => ({...current, generation}));
      setNotice(generation.status === 'needs-review' ? '生成结果已保存，请检查读音与时间候选' : '本次任务已结束，详情见各阶段状态');
    });
    setBusy(false);
  }
  function fail(e: unknown) { setError(e instanceof Error ? e.message : '操作失败'); }
  async function action(fn: () => Promise<void>) { setError(''); setNotice(''); try { await fn(); } catch(e) { fail(e); } }
  async function save() {
    let success = false;
    setSaving(true);
    await action(async () => {
      if (!api) { setWorkspace({...workspace, text, title, source}); setNotice('已保存到当前预览会话；关闭页面后不会保留'); success = true; return; }
      const updated = await unwrap(api.saveDraft({revision: workspace.revision, text, title, source}));
      setWorkspace(current => ({...current, revision: updated.revision, text: updated.text, title: updated.title, source: updated.source}));
      setText(current => current === text ? updated.text : current);
      setTitle(current => current === title ? updated.title : current);
      setNotice('歌词草稿已保存到本机工作区');
      success = true;
    });
    setSaving(false);
    return success;
  }
  async function continueToProcessing() {
    if (!workspace.video || !text.trim() || busy || saving) return;
    if (dirty && !await save()) return;
    setPage('processing');
  }
  async function importText() {
    if (!api) { file.current?.click(); return; }
    await action(async () => { const value = await unwrap(api.importText()); if (value !== null) {setText(value); setSource('paste');} });
  }
  async function saveProfile() {
    setSaving(true);
    await action(async () => {
      if (!api) throw new Error('模型配置需在桌面应用中保存；浏览器预览不接收或保存密钥');
      const list = await unwrap(api.saveProfile(form));
      setWorkspace(current => ({...current, profiles: list})); setForm({...freshProfile});
      if (!textModel) setTextModel(list.find(p => p.kind === 'text')?.id || '');
      setNotice('模型配置已保存；如填写了密钥，已使用系统钥匙串加密保护');
    });
    setSaving(false);
  }
  async function generate(mode: 'text' | 'audio') {
    const capturedText = text;
    setBusy(true); setReplace(false); setProgress('');
    await action(async () => {
      if (!api) throw new Error('请从桌面应用调用模型或处理视频');
      const result = mode === 'text' ? await unwrap(api.generate({profileId: textModel, title, instructions, text: capturedText}))
        : await unwrap(api.transcribe({videoId: workspace.video!.id, profileId: audioModel, localModel, text: capturedText, allowAudioUpload: allowUpload}));
      setCandidate(result); setCandidateBase(capturedText);
      setNotice('候选已生成并单独保存，请检查后再应用到歌词');
    });
    setBusy(false);
  }
  const wrongVideoCandidate = candidate?.source === 'asr' && candidate.details.videoId !== workspace.video?.id;
  const canApply = candidate && (!text.trim() || replace) && !busy && !wrongVideoCandidate;
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">せ</span><div>seiko<small>日语注音字幕工作室</small></div></div>
      <WorkflowNav page={page} hasVideo={Boolean(workspace.video)} canReview={Boolean(workspace.generation?.lines.length)&&workspace.generation?.status!=='running'&&!busy} onNavigate={navigate}/>
      <div className="sidebar-note"><span className="dot"/> 本地工作区<p>从一支 MV，<br/>到能读懂的每一句。</p></div>
      <div className="build-label">开发预览 0.0.1<br/>生成 → 校对 → 导出</div>
    </aside>
    <main>
      <header><div className="breadcrumb">工作室 <span>/</span> {page === 'settings' ? '模型设置' : workflowLabels[page]}</div><div className="status">{api ? 'macOS 桌面模式' : '浏览器界面预览'}</div></header>
      {!api && <div className="preview-note">此页面用于预览交互。桌面应用支持本机保存、密钥保护和实际模型调用。</div>}
      {error && <div role="alert" className="notice error">{error}<button aria-label="关闭错误" onClick={() => setError('')}>×</button></div>}
      {notice && <div role="status" className="notice">{notice}<button aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
      {choosingVideo && <div role="status" className="notice">正在检测素材，请稍候…<button onClick={()=>action(async()=>{await unwrap(api!.cancel());})}>取消检测</button></div>}
      {busy && page !== 'processing' && page !== 'lyrics' && <div role="status" className="notice">{progress || '任务处理中…'}<button onClick={()=>action(async()=>{await unwrap(api!.cancel());})}>取消任务</button></div>}
      {page === 'media' ? <MediaStep video={workspace.video} ready={ready} busy={busy || choosingVideo} desktop={Boolean(api)} onChoose={chooseVideo} onInspect={inspectVideo} onContinue={()=>setPage('lyrics')}/>
      : page === 'processing' ? <ProcessingStep video={workspace.video} text={text} lineCount={lines.length} dirty={dirty} busy={busy || choosingVideo} desktop={Boolean(api)} options={generationOptions} onOptions={setGenerationOptions} generation={workspace.generation} onStart={startGeneration} onCancel={()=>action(async()=>{await unwrap(api!.cancel());})} onReveal={()=>action(async()=>{await unwrap(api!.revealGeneration({id:workspace.generation!.id}));})} onSave={save} onInspect={inspectVideo} onLyrics={()=>setPage('lyrics')} onMedia={()=>setPage('media')} onReview={()=>enterReview()}/>
      : page === 'review' && review ? <ReviewStep review={review} media={reviewMedia} duration={workspace.video!.metadata!.durationUs} busy={busy||saving} dirty={reviewDirty} onChange={setReview} onSave={()=>saveReview()} onContinue={()=>saveReview(true)}/>
      : page === 'export' && review ? <ExportStep review={review} duration={workspace.video!.metadata!.durationUs} busy={busy||saving} dirty={reviewDirty} progress={progress} lastExport={workspace.exportRecord} hasInstrumental={Boolean(reviewMedia?.instrumental)} onChange={setReview} onSave={()=>saveReview()} onExport={exportReview} onReveal={()=>action(async()=>{await unwrap(api!.revealExport());})} onBack={()=>setPage('review')}/>
      : page === 'lyrics' ? <>
        <section className="page-heading"><div><p className="eyebrow">STEP 02 · LYRICS</p><h1>准备这支 MV 的歌词</h1><p>先确定唱的内容，下一步再生成字幕时间、平假名和伴奏。</p></div><button disabled={!ready || saving || !dirty} onClick={save}>{saving ? '保存中…' : dirty ? '保存草稿' : '草稿已保存'}</button></section>
        <div className="project-context"><div><span>当前 MV</span><strong>{workspace.video?.name}</strong></div><button className="text-button" onClick={()=>setPage('media')}>返回素材步骤</button></div>
        <div className="workspace-grid">
          <section className="editor-panel">
            <label className="label" htmlFor="song-title">歌曲信息 <span>选填</span></label>
            <input id="song-title" placeholder="歌名 / 歌手 / 版本" maxLength={300} value={title} onChange={e => setTitle(e.target.value)}/>
            <div className="tabs" role="tablist" aria-label="歌词来源">
              {([['paste','粘贴歌词'],['model','模型辅助'],['video','从音轨听写']] as const).map(([id,label]) => <button role="tab" aria-selected={tab===id} className={tab===id?'selected':''} key={id} onClick={() => setTab(id)}>{label}</button>)}
            </div>
            {tab === 'paste' && <div className="source-info"><p>每句一行，空行保留为段落。重复副歌会保留。</p><button className="text-button" onClick={importText}>导入 TXT</button><input ref={file} hidden type="file" accept=".txt" onChange={e => action(async () => { const f=e.target.files?.[0]; if(f) {if(f.size>400000) throw new Error('文件过大');setText(await f.text());setSource('paste');} })}/></div>}
            {tab === 'model' && <div className="source-box">
              <div className="field-row"><label className="label" htmlFor="text-model">文本模型</label><button className="text-button" onClick={() => navigate('settings')}>配置模型 ↗</button></div>
              <select id="text-model" value={textModel} onChange={e => setTextModel(e.target.value)}><option value="">选择已配置的文本模型</option>{profiles.filter(p=>p.kind==='text').map(p=><option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}</select>
              <label className="label" htmlFor="instructions">希望模型做什么</label><textarea id="instructions" className="instructions" maxLength={4000} value={instructions} onChange={e=>setInstructions(e.target.value)}/>
              <p className="help">{selectedTextModel ? `将向 ${new URL(selectedTextModel.baseUrl).host} 发送歌曲信息、要求及下方歌词，不发送视频。` : '文字模型可整理、纠错或提出草稿；识别演唱请使用音频模型。'} 只提供歌名时，返回内容需核实。</p>
              <button className="primary" disabled={busy || !api || !textModel || (!title.trim()&&!text.trim())} onClick={()=>generate('text')}>生成歌词候选</button>
            </div>}
            {tab === 'video' && <div className="source-box">
              <p className="help">从当前 MV 的音轨识别歌词，不需要画面字幕。有现成歌词时，可直接粘贴后进入下一步。</p>
              <label className="label" htmlFor="audio-model">识别方式</label><select id="audio-model" value={audioModel} onChange={e=>{setAudioModel(e.target.value);setAllowUpload(false);}}><option value="local">本地识别 · 不上传音频</option>{profiles.filter(p=>p.kind==='audio').map(p=><option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}</select>
              {audioModel==='local' ? <><select aria-label="本地识别模型" value={localModel} onChange={e=>setLocalModel(e.target.value)}><option value="mlx-community/whisper-large-v3-turbo">Whisper large-v3-turbo</option><option value="mlx-community/whisper-large-v3-mlx">Whisper large-v3</option></select><p className="help">使用已安装的本地模型。识别结果会作为待校对候选，不自动替换歌词。</p></> : <label className="checkbox"><input type="checkbox" checked={allowUpload} onChange={e=>setAllowUpload(e.target.checked)}/>本次将提取的音频发送至 {selectedAudioModel ? new URL(selectedAudioModel.baseUrl).host : '所选服务'} 进行识别</label>}
              <button className="primary" disabled={busy || !api || !workspace.video || (audioModel!=='local'&&!allowUpload)} onClick={()=>generate('audio')}>听写歌词候选</button>
            </div>}
            <div className="field-row editor-label"><label className="label" htmlFor="lyrics">歌词正文</label><span>{lines.length} 行 · {source==='asr'?'音频识别':source==='model'?'模型候选':'手动编辑'}</span></div>
            <textarea id="lyrics" className="lyrics-input" lang="ja" spellCheck={false} maxLength={100000} placeholder={'在这里粘贴日语歌词\n\n没有歌词也没关系，可使用模型辅助或从音轨听写。'} value={text} onChange={e=>{setText(e.target.value);setSource('paste');}}/>
            <div className="editor-footer"><span>{dirty ? '有未保存的修改' : '当前草稿已保存'} · {text.length} 字符</span><button disabled={!text.trim() || !api} onClick={()=>action(async()=>{if(await unwrap(api!.exportText({text})))setNotice('歌词已导出');})}>导出 TXT</button></div>
          </section>
          <aside className="review-panel">
            <div className="review-heading"><span className="mini-label">候选与校对</span><h2>{candidate ? '检查模型结果' : '每种来源，都可以修改'}</h2></div>
            {busy && <div className="job-state"><span className="spinner"/><p>{progress || '正在处理…'}</p><button onClick={()=>action(async()=>{await unwrap(api!.cancel());})}>取消任务</button></div>}
            {candidate ? <>
              <div className="candidate-meta"><span className="badge">未校对</span><span>{candidate.source==='asr'?'音频识别':'文本模型'}</span></div>
              {candidate.details.evidence==='title-only-unverified' && <p className="warning">这份结果仅依据歌曲信息生成，尚无音频或可靠歌词来源佐证。</p>}
              {wrongVideoCandidate && <p className="warning">这份听写未关联到当前 MV。请重新听写，或核对后手动粘贴所需内容。</p>}
              {candidateBase !== null && candidateBase !== text && <p className="warning">正文在任务开始后已变化，应用前请比较当前内容。</p>}
              <pre className="candidate-text" lang="ja">{candidate.text}</pre>
              {text.trim() && <label className="checkbox"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>我已检查，使用候选替换当前正文</label>}
              <button className="primary full" disabled={!canApply} onClick={()=>{setText(candidate.text);setSource(candidate.source);setReplace(false);setNotice('候选已应用到编辑区，请检查并保存草稿');}}>应用到歌词正文</button>
              <button className="text-button full" onClick={()=>setCandidate(null)}>暂不使用</button>
            </> : <><div className="empty-symbol">あ<span>歌</span></div><p className="review-copy">手动粘贴的歌词可直接编辑。模型生成的内容会先出现在这里，由你决定是否应用。</p><div className="next-step"><strong>这一步只需准备歌词正文</strong><p>不用手动填写时间或平假名。下一步会对齐演唱、生成读音并准备伴奏，再进入校对预览。</p></div></>}
          </aside>
        </div>
        <div className="step-footer"><button onClick={()=>setPage('media')}>← 上一步：导入 MV</button><div><button className="primary" disabled={!ready || !workspace.video || !lines.length || busy || saving} onClick={continueToProcessing}>{saving ? '保存中…' : '保存并继续 →'}</button><p className="help">下一步：确认字幕与伴奏的生成素材{!lines.length && ' · 请先准备歌词'}</p></div></div>
      </> : <>
        <section className="page-heading"><div><p className="eyebrow">MODEL PREFERENCES</p><h1>使用你自己的模型</h1><p>为文字整理和音频识别配置不同服务，随时切换。</p></div><button onClick={()=>setPage(settingsReturn)}>返回{workflowLabels[settingsReturn]}</button></section>
        <div className="settings-grid"><section className="editor-panel">
          <h2>{form.id ? '编辑模型配置' : '添加模型配置'}</h2><p className="help">支持兼容 Chat Completions 或 Audio Transcriptions 的服务。服务能力取决于对应接口和模型。</p>
          <label className="label" htmlFor="profile-name">配置名称</label><input id="profile-name" placeholder="例如：我的日语助手" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
          <label className="label" htmlFor="profile-kind">用途</label><select id="profile-kind" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as 'text'|'audio'})}><option value="text">文本模型 · 歌词草稿、整理与纠错</option><option value="audio">音频模型 · 识别视频中的演唱</option></select>
          <label className="label" htmlFor="base-url">API Base URL</label><input id="base-url" placeholder="https://your-service.example/v1" value={form.baseUrl} onChange={e=>setForm({...form,baseUrl:e.target.value})}/>
          <label className="label" htmlFor="model-name">模型名称</label><input id="model-name" placeholder="填写服务商提供的模型 ID" value={form.model} onChange={e=>setForm({...form,model:e.target.value})}/>
          <label className="label" htmlFor="api-key">API Key <span>本机无鉴权服务可留空</span></label><input id="api-key" type="password" autoComplete="off" disabled={!api} placeholder={form.id?'留空保留原密钥；更换地址会清除旧密钥':'密钥通过 macOS 钥匙串加密保存'} value={form.apiKey} onChange={e=>setForm({...form,apiKey:e.target.value})}/>
          {form.id && <label className="checkbox"><input type="checkbox" checked={form.clearKey || false} onChange={e=>setForm({...form,clearKey:e.target.checked})}/>清除已保存密钥</label>}
          <div className="form-actions"><button className="primary" disabled={saving || !api || !form.name || !form.baseUrl || !form.model} onClick={saveProfile}>保存模型配置</button>{form.id && <button onClick={()=>setForm({...freshProfile})}>取消编辑</button>}</div>
          <p className="help">保存配置不会发送歌词或视频。调用前会显示发送内容与目标服务。模型接口的真实可用性在实际请求时检查。</p>
        </section><aside className="review-panel"><span className="mini-label">可用模型</span><h2>本地与自定义服务</h2><div className="model-item"><span className="badge">本地</span><h3>Whisper</h3><p>从视频音轨识别日语<br/>支持已安装的 large-v3 / turbo</p></div>{profiles.map(p=><div className="model-item" key={p.id}><span className="badge">{p.kind==='text'?'文本':'音频'}</span><h3>{p.name}</h3><p>{p.model}<br/>{new URL(p.baseUrl).host}<br/>{p.hasKey?'已保存密钥':'未设置密钥'}</p><button onClick={()=>setForm({id:p.id,name:p.name,baseUrl:p.baseUrl,model:p.model,kind:p.kind,apiKey:''})}>编辑配置</button></div>)}<div className="next-step"><strong>歌词、读音和时间各有来源</strong><p>文字模型的结果会标为待核实；音频模型的时间也需校对。配置一个模型不会改变已经保存的歌词。</p></div></aside></div>
      </>}
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
