"""Publish verified local artifacts as a GitHub prerelease; never replace a release."""
import argparse
import json
import re
import subprocess
from pathlib import Path

from build_metadata import ROOT, require_clean, source_commit, sha256
from version import synchronize


def gh(*args, capture=False):
    return subprocess.run(['gh', *args], cwd=ROOT, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None).stdout


def select_draft(releases, tag):
    matches=[release for release in releases if release['tag_name']==tag and release['draft']]
    if len(matches)!=1:raise ValueError('Expected one matching draft release')
    return matches[0]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--repo',required=True)
    parser.add_argument('--notes',type=Path,required=True)
    args=parser.parse_args()
    if not re.fullmatch(r'[\w.-]+/[\w.-]+',args.repo):raise ValueError('Expected owner/repository')
    require_clean();version=synchronize(check=True);tag='v'+version
    directory=args.directory.resolve();manifest=json.loads((directory/'release.json').read_text())
    commit=source_commit()
    if manifest['sourceCommit']!=commit or manifest['version']!=version or manifest['tag']!=tag:
        raise ValueError('Release manifest must match the current committed version')
    expected={f'seiko-{version}-macos-arm64.zip',f'seiko-{version}-macos-arm64.dmg'}
    if {asset['name'] for asset in manifest['assets']}!=expected:raise ValueError('Unexpected release assets')
    files=[]
    for asset in manifest['assets']:
        file=directory/asset['name']
        if file.stat().st_size!=asset['bytes'] or sha256(file)!=asset['sha256']:
            raise ValueError(f'Artifact verification failed: {file.name}')
        files.append(file)
    files.append(directory/'release.json')
    expected_checksums=''.join(f'{sha256(file)}  {file.name}\n' for file in files)
    if (directory/'SHA256SUMS.txt').read_text()!=expected_checksums:raise ValueError('Checksum list differs')
    files.append(directory/'SHA256SUMS.txt')
    local_tag=subprocess.check_output(['git','rev-parse',tag+'^{commit}'],cwd=ROOT,text=True).strip()
    remote=json.loads(gh('api',f'repos/{args.repo}/commits/{tag}',capture=True))['sha']
    if local_tag!=commit or remote!=commit:raise ValueError('Push the version tag to the matching source commit first')
    notes=args.notes.resolve()
    if not notes.is_file():raise ValueError('Release notes file missing')
    # Creation fails if the tag already has a release. Interrupted uploads leave
    # a draft to inspect, not an incomplete public download or replaced build.
    gh('release','create',tag,'--repo',args.repo,'--verify-tag','--draft','--prerelease',
       '--title',f'seiko {tag} · macOS Apple Silicon 开发版','--notes-file',str(notes))
    gh('release','upload',tag,*map(str,files),'--repo',args.repo)
    # GitHub's tag endpoint can return 404 for an existing draft; resolve the
    # newly created draft through the authenticated release list instead.
    pages=json.loads(gh('api',f'repos/{args.repo}/releases?per_page=100','--paginate','--slurp',capture=True))
    draft=select_draft([release for page in pages for release in page],tag)
    release=json.loads(gh('api',f'repos/{args.repo}/releases/{draft["id"]}',capture=True))
    uploaded={asset['name']:asset for asset in release['assets']}
    if set(uploaded)!={file.name for file in files}:raise ValueError('Unexpected remote asset list; draft retained')
    for file in files:
        asset=uploaded[file.name]
        if asset['state']!='uploaded' or asset['size']!=file.stat().st_size or asset.get('digest')!='sha256:'+sha256(file):
            raise ValueError(f'Remote checksum/size mismatch: {file.name}; draft retained')
    gh('release','edit',tag,'--repo',args.repo,'--draft=false','--prerelease','--latest=false')
    print(f'https://github.com/{args.repo}/releases/tag/{tag}')


if __name__=='__main__':main()
