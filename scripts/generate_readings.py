"""Generate dictionary readings for an immutable list of lyric occurrences."""
import argparse
import json
from pathlib import Path

from kana_engine.readings import propose


def generate(lines):
    return [{**line, 'readings': propose(line['surface']), 'confirmed': False} for line in lines]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    result = generate(json.loads(args.input.read_text()))
    with args.output.open('x', encoding='utf-8') as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2)


if __name__ == "__main__":main()
