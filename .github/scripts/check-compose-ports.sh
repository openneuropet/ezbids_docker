#!/usr/bin/env bash
set -euo pipefail

# Read the host ports of the active services in the workflow's COMPOSE_FILE.
ports=$(docker compose config --format json | jq -r '
    .services | to_entries[] | .key as $service | .value.ports[]?
    | select(.published) | [$service, .published, .protocol] | @tsv
')

status=0
while read -r service port protocol; do
    [[ -n $port ]] || continue
    listeners=$(sudo ss -H -lnp "--$protocol" "sport = :$port")
    if [[ -n $listeners ]]; then
        echo "::error::$service requires host port $port/$protocol, which is already in use."
        printf '%s\n' "$listeners"
        status=1
    else
        echo "$service: host port $port/$protocol is available"
    fi
done <<< "$ports"
exit "$status"
