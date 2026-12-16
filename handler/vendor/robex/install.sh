#!/usr/bin/env bash
set -euo pipefail

archive="$(dirname -- "$0")/ROBEXv12.linux64.tar.gz"
if [[ ! -f "$archive" ]]; then
    download_dir=$(mktemp -d)
    trap 'rm -rf -- "$download_dir"' EXIT
    archive="$download_dir/ROBEXv12.linux64.tar.gz"
    curl --fail --silent --show-error --location --retry 2 --connect-timeout 10 --max-time 120 \
        --output "$archive" \
        'https://raw.githubusercontent.com/neuroneural/nshor_docker/741d66e68d5420523bb8c71a1b91cdf22577a53e/ROBEXv12.linux64.tar.gz'
fi

printf '%s  %s\n' '879e84182fa532d4fd03589d87dad35f625ddcbb2f5eea68f5ec801103306769' "$archive" | sha256sum --check
tar --extract --gzip --file "$archive" --directory / --no-same-owner --no-same-permissions
test -x /ROBEX/runROBEX.sh
