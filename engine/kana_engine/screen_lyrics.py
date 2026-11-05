"""Convert sampled local OCR into traceable, unconfirmed lyric candidates."""
import re
from collections import Counter
from difflib import SequenceMatcher


def group_frames(frames, sample_step_us=500000, similarity=0.58):
    if sample_step_us <= 0: raise ValueError("sample step must be positive")
    groups=[]
    previous_time=-1
    for frame in frames:
        time=frame["timeUs"]
        if time < previous_time: raise ValueError("OCR frames must be chronological")
        previous_time=time
        hits=sorted(frame["hits"],key=lambda hit:hit["x"])
        text=re.sub(r"\s+","", "".join(hit["text"] for hit in hits))
        if len(text)<5: continue  # S0 ROI noise rule, exposed as limitation.
        match = groups and time-groups[-1]["lastSeenUs"] <= sample_step_us*3
        if match:
            current=Counter(groups[-1]["samples"]).most_common(1)[0][0]
            match=SequenceMatcher(None,text,current).ratio()>=similarity
        if match:
            groups[-1]["lastSeenUs"]=time;groups[-1]["samples"].append(text)
        else:
            groups.append({"firstSeenUs":time,"lastSeenUs":time,"samples":[text]})
    result=[]
    for i, group in enumerate(groups):
        counts=Counter(group["samples"])
        text,count=counts.most_common(1)[0]
        # Earliest observed frame is the start; end capped at next observed
        # start so rounded frame timestamps never create overlapping Cues.
        end=group["lastSeenUs"]+sample_step_us
        if i+1<len(groups):end=min(end,groups[i+1]["firstSeenUs"])
        if end<=group["firstSeenUs"]:continue
        result.append({"id":f"screen-{i}","surface":text,"startUs":group["firstSeenUs"],"endUs":end,
            "source":"screen-ocr","confirmed":False,"sampleStepUs":sample_step_us,
            "agreement":count/len(group["samples"]),"variants":[{"text":t,"count":n} for t,n in counts.most_common()],
            "issues":["screen-timing-not-audio-alignment","ocr-needs-review"]})
    return result
