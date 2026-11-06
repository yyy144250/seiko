"""List or explicitly install the allowlisted local processing models."""
import argparse
import json
import os
from pathlib import Path

ASR=['mlx-community/whisper-large-v3-turbo','mlx-community/whisper-large-v3-mlx']
SEPARATOR='UVR-MDX-NET-Inst_HQ_3.onnx'

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['list','install'])
    parser.add_argument('--model')
    args=parser.parse_args()
    root=Path(os.environ.get('KANA_MODEL_DIR','.local/models')).resolve()
    from huggingface_hub import snapshot_download
    def get_asr(model,download=False):
        return snapshot_download(model,cache_dir=str(root/'asr'),allow_patterns=['config.json','weights.safetensors','weights.npz'],local_files_only=not download)
    if args.action=='install':
        if args.model in ASR:get_asr(args.model,True)
        elif args.model==SEPARATOR:
            from audio_separator.separator import Separator
            root.joinpath('separator').mkdir(parents=True,exist_ok=True)
            Separator(model_file_dir=str(root/'separator')).load_model(SEPARATOR)
        else:raise ValueError('未知模型')
    models=[]
    for model in ASR:
        try:
            folder=Path(get_asr(model));installed=(folder/'config.json').is_file() and any((folder/name).is_file() for name in ('weights.safetensors','weights.npz'))
        except Exception:installed=False
        models.append({'id':model,'name':'Whisper large-v3-turbo' if model.endswith('turbo') else 'Whisper large-v3','installed':installed,'kind':'asr'})
    models.append({'id':SEPARATOR,'name':'本地人声分离','installed':all((root/'separator'/name).is_file() for name in (SEPARATOR,'mdx_model_data.json','vr_model_data.json','download_checks.json')),'kind':'separator'})
    print(json.dumps({'models':models,'bytes':sum(p.stat().st_size for p in root.rglob('*') if p.is_file() and not p.is_symlink())}))

if __name__=='__main__':main()
