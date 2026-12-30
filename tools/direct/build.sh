#!/usr/bin/env bash
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
out=${1:-stellar}
work=$(mktemp -d "${TMPDIR:-/tmp}/stellar-build-XXXXXX")
trap 'rm -rf "$work"' EXIT
if [[ -n ${BLOOD_SOURCE_ARCHIVE:-} ]]; then
  tar xzf "$BLOOD_SOURCE_ARCHIVE" --strip-components=1 -C "$work"
else
  curl -fsSL --retry 3 https://codeload.github.com/anomalyco/blood/tar.gz/c3b7430d145ebedb7248e0b92a86780d14c8c211 -o "$work/source.tar.gz"
  tar xzf "$work/source.tar.gz" --strip-components=1 -C "$work"
fi
app="$work/apps/stellar"
mkdir -p "$app" "$work/compiler/direct"
cp tools/direct/main.blood "$work/compiler/direct/"
cp tools/direct/version.blood "$work/compiler/drive/stellar_version.blood"
for f in src/*.blood; do
  case "$f" in *_tests.blood|*/standalone.blood) continue;; esac
  cp "$f" "$app/"
done
cp tools/direct/embedded.blood "$app/"
# Local workspace dependencies retain native linking permission. Callback
# approvals are valid only on external dependencies.
sed -e '/toolchain:/d' -e 's/, source: \.Blood//g' -e 's/, allow_callbacks: \[[^]]*\]//g' -e '/deps: \[/a\
        Dep { name: "blood", caps: [.Net] }
' -e '/name: "stellar"/a\
    caps: [.Fs,.Net,.Process,.Env,.Stdio,.Tty,.Clock,.Random,.Db,.Scheduler]
' package.blood > "$app/package.blood"
compiler=${BLOOD_BIN:-blood}
if [[ -z ${BLOOD_BIN:-} && -x $HOME/.blood/toolchains/v0.0.28/blood ]]; then
  compiler=$HOME/.blood/toolchains/v0.0.28/blood
fi
if [[ $("$compiler" --version) != "blood 0.0.28 "* ]]; then
  echo 'Blood 0.0.28 is required' >&2
  exit 1
fi
if [[ ${STELLAR_LINT_ONLY:-0} == 1 ]]; then
  (cd "$work" && "$compiler" lint --db db apps/stellar/embedded.blood \
    compiler/direct/main.blood compiler/drive/stellar_version.blood)
  exit
fi
(cd "$work" && "$compiler" build stellar.main --db db --release --opt 3 --lto thin -o game)
if [[ -f $work/game.exe ]]; then mv "$work/game.exe" "$out"; else mv "$work/game" "$out"; fi
