"""Synchronize release versions from VERSION; --check makes drift a build error."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def release_version(root=ROOT):
    version = (root / 'VERSION').read_text().strip()
    if not re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)', version):
        raise ValueError('VERSION must contain a numeric MAJOR.MINOR.PATCH version')
    return version


def synchronize(root=ROOT, check=False):
    version = release_version(root)
    changes = {}
    for name in ('apps/desktop/package.json', 'apps/desktop/package-lock.json'):
        file = root / name
        text = file.read_text()
        # Change only this project's root versions, never dependency versions.
        data = json.loads(text)
        if data['version'] != version:
            text = text.replace(f'"version": "{data["version"]}"', f'"version": "{version}"', 1)
        if 'packages' in data and data['packages']['']['version'] != version:
            section = text.index('"packages"')
            text = text[:section] + text[section:].replace(f'"version": "{data["packages"][""]["version"]}"', f'"version": "{version}"', 1)
        changes[file] = text
    file = root / 'pyproject.toml'
    changes[file] = re.sub(r'^version = "[^"]+"$', f'version = "{version}"', file.read_text(), count=1, flags=re.M)
    file = root / 'engine/kana_engine/__init__.py'
    changes[file] = re.sub(r'^__version__ = "[^"]+"$', f'__version__ = "{version}"', file.read_text(), count=1, flags=re.M)
    mismatched = [p for p, text in changes.items() if p.read_text() != text]
    if check and mismatched:
        raise ValueError('Version drift: ' + ', '.join(str(p.relative_to(root)) for p in mismatched) + '; run scripts/version.py')
    for file in mismatched:
        file.write_text(changes[file])
    return version


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    print(synchronize(check=args.check))
