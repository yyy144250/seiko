"""Validate documentation links and design contracts, without media or models.

Requires requirements.txt beside this file. This is documentation validation,
not the future application's complete domain or IO validator.
"""

import copy
import json
import os
import re
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker


CONTRACTS = Path(__file__).resolve().parent
ROOT = CONTRACTS.parents[1]


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check(condition, message):
    if not condition:
        raise ValueError(message)


def check_project_example(project):
    """Cross-field checks for the supplied example; no filesystem IO claims."""
    assets = {asset["id"]: asset for asset in project["assets"]}
    lines = {line["id"]: line for line in project["lines"]}
    check(len(assets) == len(project["assets"]), "Duplicate asset IDs")
    check(len(lines) == len(project["lines"]), "Duplicate line IDs")
    check(project["media"]["videoAssetId"] in assets, "Missing video asset")
    check(project["style"]["fontAssetId"] in assets, "Missing font asset")
    check(project["exportPreferences"]["audioAssetId"] in assets, "Missing export audio asset")
    check(len({line["order"] for line in lines.values()}) == len(lines), "Duplicate line order")
    cue_lines = set()
    for line in lines.values():
        previous_end = 0
        for reading in sorted(line["readings"], key=lambda item: item["start"]):
            check(previous_end <= reading["start"] < reading["end"] <= len(line["surface"]), "Invalid reading range")
            check("\n" not in line["surface"][reading["start"]:reading["end"]], "Reading crosses line break")
            previous_end = reading["end"]
    for cue in project["cues"]:
        check(cue["lineId"] in lines, "Cue references missing line")
        check(cue["lineId"] not in cue_lines, "More than one Cue per line")
        check(0 <= cue["startUs"] < cue["endUs"] <= project["media"]["durationUs"], "Invalid Cue range")
        cue_lines.add(cue["lineId"])


def main():
    validators = {}
    for name in ("project", "worker-message"):
        schema = load(CONTRACTS / f"{name}.schema.json")
        Draft202012Validator.check_schema(schema)
        validators[name] = Draft202012Validator(schema, format_checker=FormatChecker())
        print(f"PASS schema: {name}")

    for fixture, schema_name in (("project", "project"), ("job-start", "worker-message"), ("job-completed", "worker-message")):
        validators[schema_name].validate(load(CONTRACTS / "examples" / f"{fixture}.json"))
        print(f"PASS example: {fixture}")

    project = load(CONTRACTS / "examples" / "project.json")
    check_project_example(project)
    print("PASS example references, times and code point ranges")

    empty = copy.deepcopy(project)
    empty.update(media=None, style=None, assets=[], lines=[], cues=[])
    empty["exportPreferences"]["audioAssetId"] = None
    validators["project"].validate(empty)
    print("PASS empty-project lifecycle structure")

    invalid_cases = []
    invalid = copy.deepcopy(project)
    invalid["cues"][0]["startUs"] = -1
    invalid_cases.append(("negative time", "project", invalid))
    invalid = copy.deepcopy(project)
    invalid["assets"][0]["location"]["path"] = "../escape"
    invalid_cases.append(("relative path traversal", "project", invalid))
    start = load(CONTRACTS / "examples" / "job-start.json")
    invalid = copy.deepcopy(start)
    invalid["protocolVersion"] = 2
    invalid_cases.append(("wrong protocol", "worker-message", invalid))
    invalid = copy.deepcopy(start)
    invalid["unexpected"] = True
    invalid_cases.append(("unknown field", "worker-message", invalid))
    invalid_cases.append(("progress out of range", "worker-message", {
        "protocolVersion": 1, "type": "job.progress", "jobId": "j", "attemptId": "a",
        "seq": 1, "phase": "loading", "fraction": 1.1, "message": "",
    }))
    for label, name, invalid in invalid_cases:
        check(bool(list(validators[name].iter_errors(invalid))), f"Invalid case unexpectedly accepted: {label}")
        print(f"PASS rejection: {label}")

    broken = []
    # Validate maintained project documentation, not vendored package READMEs
    # or local model/build caches whose relative links target upstream repos.
    excluded = {".git", ".local", ".venv", "outputs", "build", "dist", "node_modules", "__pycache__"}
    markdown_files = []
    for directory, children, files in os.walk(ROOT):
        children[:] = [name for name in children if name not in excluded]
        markdown_files.extend(Path(directory) / name for name in files if name.endswith(".md"))
    for file in markdown_files:
        for target in re.findall(r"\[[^\]]*\]\(([^)]+)\)", file.read_text(encoding="utf-8")):
            if "://" in target or target.startswith("#"):
                continue
            if not (file.parent / target.split("#")[0]).exists():
                broken.append(f"{file.relative_to(ROOT)} -> {target}")
    check(not broken, "Broken local links: " + "; ".join(broken))
    print("PASS local Markdown file links")
    print("No model, media quality, grapheme conformance, filesystem authorization or application behavior was tested.")


if __name__ == "__main__":
    main()
