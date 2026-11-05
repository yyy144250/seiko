"""Fetch a source candidate or record why online lookup needs a fallback."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

from kana_engine.errors import EngineError
from kana_engine.lyrics import fetch_page, parse_detail, parse_search, search_url


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--title")
    group.add_argument("--url")
    parser.add_argument("--artist")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    url = args.url or search_url(args.title, args.artist)
    result = {"requestedUrl": url, "fetchedAt": datetime.now(timezone.utc).isoformat(),
              "selectedAutomatically": False}
    try:
        html, final_url = fetch_page(url)
        (args.output/"source.html").write_text(html)
        if args.url:
            result.update(status="candidate", candidate=parse_detail(html, final_url))
        else:
            candidates = parse_search(html)
            result.update(status="needs-selection" if candidates else "no-match", candidates=candidates)
    except EngineError as exc:
        result.update(status="source-unavailable", error={"code": exc.code, "message": str(exc)})
    (args.output/"result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n")
    print(json.dumps({k: v for k, v in result.items() if k not in ("candidate", "candidates")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
