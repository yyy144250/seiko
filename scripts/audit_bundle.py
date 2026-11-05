"""Audit native linkage of a local PyInstaller macOS engine bundle."""
import argparse
import json
import subprocess
from pathlib import Path


def audit(root):
    dependencies, search_paths, invalid_signatures, binaries = [], [], [], []
    for path in root.rglob("*"):
        if not path.is_file() or path.is_symlink():
            continue
        with path.open("rb") as stream:
            magic = stream.read(4)
        if magic not in (b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xca\xfe\xba\xbe"):
            continue
        relative = str(path.relative_to(root))
        binaries.append(relative)
        listing = subprocess.check_output(["otool", "-L", str(path)], text=True)
        for line in listing.splitlines()[1:]:
            name = line.strip().split(" (")[0]
            if name.startswith(("/opt/", "/Users/", "/usr/local/")):
                dependencies.append({"binary": relative, "dependency": name})
        commands = subprocess.check_output(["otool", "-l", str(path)], text=True)
        lines = commands.splitlines()
        for i, line in enumerate(lines):
            if line.strip() == "cmd LC_RPATH":
                entry = lines[i+2].strip()
                if any(prefix in entry for prefix in ("/opt/", "/Users/", "/usr/local/")):
                    search_paths.append({"binary": relative, "rpath": entry})
        result = subprocess.run(["codesign", "--verify", str(path)], capture_output=True)
        if result.returncode:
            invalid_signatures.append(relative)
    return {
        "machOBinaries": len(binaries), "externalBuildMachineDependencies": dependencies,
        "externalBuildMachineSearchPaths": search_paths, "invalidCodeSignatures": invalid_signatures,
        "bundleBytes": sum(p.stat().st_size for p in root.rglob("*") if p.is_file() and not p.is_symlink()),
        "limitations": ["Static linkage/signature audit on the build host", "Ad-hoc signature is not Developer ID signing or notarization", "Not a clean macOS installation test"],
    }


def main():
    parser = argparse.ArgumentParser(); parser.add_argument("bundle", type=Path)
    args = parser.parse_args()
    result = audit(args.bundle.resolve())
    print(json.dumps(result, indent=2))
    if not result["machOBinaries"] or result["externalBuildMachineDependencies"] or result["externalBuildMachineSearchPaths"] or result["invalidCodeSignatures"]:
        raise SystemExit(1)


if __name__ == "__main__": main()
