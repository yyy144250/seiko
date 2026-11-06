"""Inspect a local MV using the engine's validated timeline rules."""
import argparse
import json
from pathlib import Path

from kana_engine.media import inspect_video
from kana_engine.project import digest


def inspect(path):
    path = Path(path)
    timeline, info = inspect_video(path)
    video = next(s for s in info['streams'] if s['index'] == timeline['videoStreamIndex'])
    audio = next((s for s in info['streams'] if s['index'] == timeline['audioStreamIndex']), None)
    return {
        'durationUs': timeline['durationUs'], 'width': timeline['displayWidth'],
        'height': timeline['displayHeight'], 'videoCodec': video['codec_name'],
        'audioCodec': audio['codec_name'] if audio else None,
        'channels': audio.get('channels') if audio else None,
        'sampleRate': int(audio['sample_rate']) if audio else None,
        'frameRate': timeline['nominalFrameRate'], 'variableFrameRate': timeline['variableFrameRate'],
        'byteSize': path.stat().st_size, 'sha256': digest(path),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path)
    args = parser.parse_args()
    print(json.dumps(inspect(args.video)))


if __name__ == "__main__":main()
