"""Prepare mono analysis audio with the project's existing time-origin rules."""
import argparse
import json
from pathlib import Path
from kana_engine.media import inspect_video, normalized_audio
from kana_engine.runtime import executable, run

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('video', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    timeline, _ = inspect_video(args.video)
    if timeline['audioStreamIndex'] is None:
        raise ValueError('Video has no audio track')
    normalized_audio(args.video, args.output/'normalized.wav', timeline, timeline['audioStreamIndex'])
    run([executable('ffmpeg'), '-v', 'error', '-nostdin', '-n', '-i', str(args.output/'normalized.wav'),
         '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', str(args.output/'audio.wav')])
    (args.output/'timeline.json').write_text(json.dumps(timeline, indent=2)+'\n')
    print(json.dumps({'durationUs': timeline['durationUs'], 'audio': str(args.output/'audio.wav')}))

if __name__ == "__main__":main()
