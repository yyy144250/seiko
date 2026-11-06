"""Generate a local, unapplied timing/reading proposal within a user window."""
import argparse
import json
from pathlib import Path
from kana_engine.runtime import executable, run
from kana_engine.readings import propose


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('request',type=Path)
    args=parser.parse_args()
    data=json.loads(args.request.read_text())
    line=data['line']; start,end=data['startUs'],data['endUs']
    if not 0 <= start < end or end-start>60_000_000:
        raise ValueError('局部时间窗口需在 60 秒内')
    output=args.request.parent
    audio=output/'window.wav'
    run([executable('ffmpeg'),'-v','error','-nostdin','-n','-ss',str(start/1e6),'-i',data['audio'],
         '-t',str((end-start)/1e6),'-map','0:a:0','-vn','-ar','16000','-ac','1',str(audio)])
    lyric=output/'line.json';lyric.write_text(json.dumps([{'id':line['id'],'surface':line['surface']}],ensure_ascii=False))
    # Shared script runs in this process so the packaged worker uses the same
    # dependency graph and cancellation process group as full-song alignment.
    import sys
    import align_local
    sys.argv=['align_local.py',str(audio),str(lyric),str(output/'aligned'),'--model',data['model']]
    align_local.main()
    candidates=json.loads((output/'aligned/candidates.json').read_text())
    if len(candidates)!=1:raise ValueError('模型未返回完整句子')
    cue=candidates[0]
    if not 0<=cue['startUs']<cue['endUs']<=end-start:raise ValueError('局部对齐返回无效时间')
    proposal={'id':line['id'],'surface':line['surface'],'startUs':cue['startUs']+start,'endUs':cue['endUs']+start,
              'readings':propose(line['surface']),'issues':cue.get('issues',[]),'window':{'startUs':start,'endUs':end}}
    (output/'proposal.json').write_text(json.dumps(proposal,ensure_ascii=False,indent=2))


if __name__=='__main__':main()
