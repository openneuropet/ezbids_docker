#!/usr/bin/env bash
set -euo pipefail

mode=${1:---check}
if (( $# > 1 )) || [[ $mode != --check && $mode != --fix ]]; then
    printf 'Usage: %s [--check|--fix]\n' "$0" >&2
    exit 2
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
tools=tools/lint
base=${LINT_BASE:-HEAD}
if [[ $base =~ ^0+$ ]]; then base=HEAD; fi
base_commit=$(git rev-parse --verify --end-of-options "$base^{commit}")
base_commit=$(git merge-base "$base_commit" HEAD)

javascript_paths=(
    '*.js' '*.cjs' '*.mjs' '*.jsx'
    ':!handler/convert.js' ':!handler/handler.js'
    ':!ui/test/cypress/integration/examples/**' ':!ui/test/events/*.js'
)

javascript=()
while IFS= read -r -d '' path; do
    [[ -f $path && ! -L $path ]] && javascript+=("$path")
done < <(git ls-files -z -- "${javascript_paths[@]}")

changed_javascript=()
while IFS= read -r -d '' path; do
    [[ -f $path && ! -L $path ]] && changed_javascript+=("$path")
done < <(git diff --name-only -z --diff-filter=ACMRT "$base_commit" -- "${javascript_paths[@]}")

python=()
while IFS= read -r -d '' path; do
    [[ -f $path && ! -L $path ]] && python+=("$path")
done < <(git ls-files -z -- '*.py' '*.pyi')

compose=()
while IFS= read -r -d '' path; do
    [[ -f $path && ! -L $path ]] && compose+=("$path")
done < <(git ls-files -z -- ':(top,glob)compose*.yml' ':(top,glob)compose*.yaml' \
    ':(top,glob)docker-compose*.yml' ':(top,glob)docker-compose*.yaml')

prettier=("$tools/node_modules/.bin/prettier" --config "$tools/prettier.json" \
    --no-editorconfig --ignore-path /dev/null)
eslint=("$tools/node_modules/.bin/eslint" --no-eslintrc --no-ignore --config "$tools/eslint.json")
ruff=(uvx --from ruff==0.17.6 ruff)

report_findings() {
    local name=$1 status=0
    shift
    "$@" || status=$?
    case $status in
        0) ;;
        1) printf '%s reported advisory findings.\n' "$name" ;;
        *) return "$status" ;;
    esac
}

if ((${#changed_javascript[@]})); then
    if [[ $mode == --fix ]]; then
        printf 'Formatting changed JavaScript\n'
        "${prettier[@]}" --write -- "${changed_javascript[@]}"
    fi
    printf 'Checking changed JavaScript formatting\n'
    "${prettier[@]}" --check -- "${changed_javascript[@]}"
fi

printf 'Checking shell syntax\n'
while IFS= read -r -d '' path; do
    if [[ -f $path && ! -L $path ]]; then
        bash -n -- "$path"
    fi
done < <(git ls-files -z -- '*.sh' .husky/pre-commit test/gettestdata test/cleantestdata test/createmixedfolder)

if ((${#compose[@]})); then
    printf 'Checking Compose configuration\n'
    env_file=/dev/null
    if [[ -f example.env ]]; then env_file=example.env; fi
    for path in "${compose[@]}"; do
        docker compose --env-file "$env_file" -f "$path" config --quiet
    done
fi

if ((${#python[@]})); then
    printf 'Checking Python syntax\n'
    "${ruff[@]}" check --isolated --no-cache --no-fix --select E9 -- "${python[@]}"
    report_findings 'Ruff lint' "${ruff[@]}" check --isolated --no-cache --no-fix --output-format concise -- "${python[@]}"
    report_findings 'Ruff format' "${ruff[@]}" format --isolated --no-cache --check --output-format concise -- "${python[@]}"
fi

if ((${#javascript[@]})); then
    report_findings 'Prettier baseline' "${prettier[@]}" --list-different -- "${javascript[@]}"
    report_findings ESLint "${eslint[@]}" -- "${javascript[@]}"
fi
