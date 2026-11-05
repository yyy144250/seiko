"""Compare the actual libass bounding masks with FFmpeg's exported pixels."""
import argparse
import json
import tempfile
from pathlib import Path

import numpy as np

from kana_engine.ass import AssRenderer
from kana_engine.runtime import executable, resource_root, run


def main():
    parser=argparse.ArgumentParser();parser.add_argument("ass");parser.add_argument("layout")
    args=parser.parse_args()
    script=Path(args.ass).read_text();layout=json.loads(Path(args.layout).read_text())
    width,height=layout["width"],layout["height"]
    font=resource_root()/"resources/fonts/NotoSansCJKjp-Regular.otf"
    reports=[]
    with AssRenderer(font) as renderer, tempfile.TemporaryDirectory() as temp:
        temp=Path(temp);(temp/"subtitles.ass").write_text(script)
        (temp/"fonts").mkdir();(temp/"fonts"/font.name).write_bytes(font.read_bytes())
        for cue in layout["cues"]:
            ms=(cue["startUs"]+cue["endUs"])//2000
            canvas=np.zeros((height,width,3),dtype=np.float64)
            for x,y,bitmap,rgba in renderer.images(script,width,height,ms):
                h,w=bitmap.shape
                alpha=(bitmap.astype(float)/255)*(1-(rgba&255)/255)
                tint=np.array([(rgba>>24)&255,(rgba>>16)&255,(rgba>>8)&255])
                canvas[y:y+h,x:x+w]=canvas[y:y+h,x:x+w]*(1-alpha[:,:,None])+tint*alpha[:,:,None]
            raw=run([executable("ffmpeg"),"-v","error","-f","lavfi","-i",f"color=black:s={width}x{height}:r=1:d=1", "-vf",f"setpts=PTS+{ms/1000}/TB,ass=subtitles.ass:fontsdir=fonts,format=rgb24","-frames:v","1","-f","rawvideo","-"],cwd=temp)
            exported=np.frombuffer(raw,dtype=np.uint8).reshape(height,width,3)
            a=np.max(canvas,axis=2)>100;b=np.max(exported,axis=2)>100
            union=int(np.count_nonzero(a|b));inter=int(np.count_nonzero(a&b))
            iou=inter/union if union else 1
            if iou<.98:raise AssertionError(f"Renderer mask mismatch: {cue['id']} {iou}")
            def bounds(mask):
                yy,xx=np.where(mask);return [int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1)]
            reports.append({"cue":cue["id"],"timeMs":ms,"textMaskIoU":iou,"directBounds":bounds(a),"ffmpegBounds":bounds(b)})
    print(json.dumps(reports,indent=2))


if __name__=="__main__":main()
