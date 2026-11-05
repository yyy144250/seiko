import argparse
import json
import sys
from pathlib import Path

from .errors import EngineError
from .layout import build_layout
from .media import export_video, inspect_video
from .runtime import executable, libass_path


def main():
    parser = argparse.ArgumentParser(description="Kana Studio S0 local engine")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("doctor")
    readings = commands.add_parser("readings"); readings.add_argument("text")
    inspect = commands.add_parser("inspect"); inspect.add_argument("video")
    layout = commands.add_parser("layout"); layout.add_argument("project"); layout.add_argument("output")
    export = commands.add_parser("export"); export.add_argument("project"); export.add_argument("output")
    export.add_argument("--encoder", choices=["libx264", "h264_videotoolbox"], default="libx264")
    args = parser.parse_args()
    try:
        if args.command == "doctor":
            result = {"ffmpeg": executable("ffmpeg"), "ffprobe": executable("ffprobe"), "libass": libass_path(), "frozen": bool(getattr(sys, "frozen", False))}
        elif args.command == "readings":
            from .readings import propose
            result = {"surface": args.text, "candidates": propose(args.text)}
        elif args.command == "inspect": result = inspect_video(args.video)[0]
        elif args.command == "layout":
            data, script, _ = build_layout(args.project)
            output = Path(args.output); output.mkdir(parents=True, exist_ok=False)
            (output/"layout.json").write_text(json.dumps(data, ensure_ascii=False, indent=2))
            (output/"subtitles.ass").write_text(script)
            result = {"output": str(output)}
        else: result = export_video(args.project, args.output, encoder=args.encoder)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (EngineError, OSError, ValueError) as exc:
        print(json.dumps({"error": getattr(exc, "code", "IO_ERROR"), "message": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
