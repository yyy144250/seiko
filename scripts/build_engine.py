"""Local development bundle. Not a signed/notarized public distribution."""
import os
import subprocess
import sys
from pathlib import Path

from kana_engine.runtime import executable, libass_path, resource_root


def main():
    root = resource_root()
    env = os.environ.copy()
    env["PYINSTALLER_CONFIG_DIR"] = str(root/".local/pyinstaller")
    args = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--onedir", "--name", "kana-engine",
        "--distpath", str(root/"dist"), "--workpath", str(root/"build/pyinstaller"), "--specpath", str(root/"build"),
        "--paths", str(root/"engine"), "--add-data", f"{root/'docs/contracts/project.schema.json'}:docs/contracts",
        "--add-data", f"{root/'resources/fonts'}:resources/fonts",
        "--collect-all", "fugashi", "--collect-all", "unidic_lite",
        "--add-binary", f"{executable('ffmpeg')}:native", "--add-binary", f"{executable('ffprobe')}:native",
        "--add-binary", f"{libass_path()}:native", str(root/"scripts/engine_entry.py")]
    subprocess.run(args, cwd=root, env=env, check=True)


if __name__ == "__main__": main()
