"""Local source-separation spike. Downloads only model metadata/weights."""
import argparse
import json
import os
import time
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("audio")
    parser.add_argument("output")
    parser.add_argument("--models", default=str(Path(os.environ.get('KANA_MODEL_DIR','.local/models'))/'separator'))
    parser.add_argument("--model", default="UVR-MDX-NET-Inst_HQ_3.onnx")
    parser.add_argument("--local-only", action="store_true", help="Require installed model and metadata; forbid network access")
    args = parser.parse_args()
    if args.local_only:
        for name in (args.model, 'mdx_model_data.json', 'vr_model_data.json', 'download_checks.json'):
            if not (Path(args.models)/name).is_file():
                raise ValueError(f'Local separation model resource missing: {name}')
        # audio-separator may fetch metadata even with weights present. A desktop
        # task must fail rather than implicitly downloading anything.
        import socket
        def no_network(*_args, **_kwargs):
            raise RuntimeError('Local-only separation: network access is disabled')
        socket.socket.connect = no_network
        socket.create_connection = no_network
    output = Path(args.output).resolve(); output.mkdir(parents=True, exist_ok=False)
    os.environ.setdefault("MPLCONFIGDIR", str(Path(".local/matplotlib").resolve()))
    os.environ.setdefault("NUMBA_CACHE_DIR", str(Path(".local/numba").resolve()))
    from audio_separator.separator import Separator
    from kana_engine.project import digest
    import soundfile as sf
    import numpy as np
    import torch
    started=time.monotonic()
    separator = Separator(model_file_dir=str(Path(args.models).resolve()), output_dir=str(output), output_format="WAV", normalization_threshold=1.0, amplification_threshold=0.0, use_soundfile=True)
    separator.load_model(args.model)
    loaded=time.monotonic()
    files=separator.separate(str(Path(args.audio).resolve()), custom_output_names={"Vocals":"vocals", "Instrumental":"instrumental"})
    artifacts=[]
    for filename in files:
        path=Path(filename)
        if not path.is_absolute(): path=output/path
        data,sr=sf.read(path,always_2d=True)
        if not np.isfinite(data).all(): raise ValueError("Non-finite stem")
        artifacts.append({"file":path.name,"sampleRate":sr,"samples":len(data),"channels":data.shape[1],"peak":float(np.max(abs(data))),"sha256":digest(path)})
    models={p.name:digest(p) for p in Path(args.models).glob('*') if p.is_file()}
    report={"model":args.model,"torch":torch.__version__,"loadSeconds":loaded-started,"separationSeconds":time.monotonic()-loaded,"artifacts":artifacts,"modelFiles":models,"inputSha256":digest(args.audio)}
    (output/"report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))


if __name__=="__main__":main()
