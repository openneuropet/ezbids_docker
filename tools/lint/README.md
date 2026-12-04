# Shared lint checks

Use Node.js 22, uv, and Docker Compose v2 to run the same checks as GitHub Actions.
The tool dependencies are locked separately from the app.

JavaScript formatting follows [brainlife/ezbids](https://github.com/brainlife/ezbids).
The shared Prettier version and options mirror its npm lockfile and Prettier
configuration.

```bash
npm ci --prefix tools/lint --ignore-scripts
bash tools/lint/check.sh
```

By default, the script checks formatting on JavaScript changed since `HEAD`,
including staged and unstaged edits to tracked files. Pass the target branch
to include committed changes since the merge base.

```bash
LINT_BASE=origin/master bash tools/lint/check.sh
```

To apply upstream Prettier formatting to those same changed JavaScript files
before running the checks, add `--fix`.

```bash
LINT_BASE=origin/master bash tools/lint/check.sh --fix
```

Changed JavaScript formatting, shell and Python syntax, and root Compose
configuration are blocking checks. The full Prettier, ESLint, and Ruff reports
are advisory while the baseline is being cleaned up. The default mode and CI
leave source files untouched. Both modes validate Compose without starting
containers.

The shared files live in `tools/lint/` and `.github/workflows/lint.yml`. The
workflow checks pull requests and pushes to the repository's default branch.
