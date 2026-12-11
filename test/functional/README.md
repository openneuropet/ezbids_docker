# Full browser functional tests

These tests run Chrome against a disposable, containerized UI, API, MongoDB and conversion handler built from the
current tracked working-tree sources. The browser selects a directory, uploads the original DICOMs, edits dataset and
subject labels and PET metadata, advances through each wizard page, finalizes, and clicks Download BIDS. Both guest and
registered-account workflows run. The account test also logs out/in, reopens its session, and verifies a second account
cannot browse or open it.

Passing requires a recognized validator JSON report with zero errors, the expected number of downloaded NIfTI images,
and the metadata values actually saved in their JSON sidecars. A finished conversion or an empty dataset cannot pass.
Validator warnings are permitted, matching the application's current `--ignoreWarnings` invocation.

## Login and private session history

After installing the test dependencies with `make setup-test`, run `make test-login` to test registration,
incorrect and correct passwords, login persistence after refresh, logout, and private session history in
Chrome. The test creates an empty session through the API and checks that its owner can reopen it from
**My sessions** and a second account cannot open it by URL.

The login test uses disposable UI, API, and MongoDB containers. It needs the local API and UI base images
and `mongo:4.4.15`, but requires no conversion handler or DICOM fixture. The full browser suite also runs
this test.

## Run

Install Docker with Compose v2 (`up --wait` support), Chrome or Chromium, and uv. From the repository root, run:

```bash
make test-functional
```

The target installs the locked Python dependencies, builds the conversion handler from this checkout, and pulls
missing API, UI, and MongoDB images. Set `EZBIDS_E2E_HANDLER_BASE` to reuse a prebuilt handler with the current
conversion tools. `EZBIDS_E2E_API_BASE` and `EZBIDS_E2E_UI_BASE` also accept image tags or digests.

The first run downloads the 110 MiB public PET phantom archive from S3, checks its pinned SHA256, and extracts
35 GE Advance DICOMs into `ezbids-phantoms-cache` under the system temporary directory. Subsequent runs verify
and reuse the cache. Set `EZBIDS_E2E_DATA` to supply another input directory. Keep source DICOMs and archives outside Git.
`test/functional/fetch_phantoms.py` also accepts `--cache-dir` and `--archive` for an existing download.
`test/gettestdata` and `test/createmixedfolder` use the same fetcher for PET inputs.

Selenium can download the Chrome driver on first use. Set `CHROMEDRIVER` to select an installed driver or
`EZBIDS_E2E_BROWSER_BINARY` to select a Chromium binary.

Use `--artifacts /absolute/path` to choose the diagnostics directory. Otherwise the runner prints its unique directory
under `/tmp`. It saves screenshots, validator/core/finalized JSON, the downloaded BIDS ZIP, container/build logs, JUnit
results, and teardown results. These artifacts contain the supplied test data and should stay outside Git.
`EZBIDS_E2E_HEADED=true` shows Chrome when a display is available; `EZBIDS_E2E_TIMEOUT=900` changes the per-conversion
timeout. `EZBIDS_E2E_PYTEST_ARGS=-x` stops after the first failure.

Each run has unique container/image names, loopback ports, a private network, MongoDB volume, and upload volume. Test
images generate signing keys during their build; host signing keys are never copied. The runner reads no deployment
`.env` and discovers no existing service. Cleanup removes its containers, data volumes, and temporary image tags on
success or failure. Existing sessions are untouched. The database has no external network, and handler telemetry is
disabled. The handler retains access to the application's public Cognitive Atlas task catalog. API/UI ports use a
separate bridge for loopback browser access. The browser blocks external HTTP(S) requests while permitting the loopback
app. No OpenNeuro transfer is attempted.

The GitHub Actions **Full browser functional tests** workflow runs this public phantom scenario on pull requests to
`master`, pushes to `master`, and manual dispatch.
It retains diagnostics for seven days. Local runs do not publish artifacts.

## Other data

```bash
test/functional/run.sh --data /path/to/original/dicoms --profile /path/to/profile.json
```

Start with [profiles/pet-phantom.json](profiles/pet-phantom.json). Profiles specify every expected subject/session,
series description (or anchored description pattern), datatype, entity values, metadata, and expected image count.
Values must describe the actual acquisition. The supplied profile documents its source and timing choices.
`{"type":"string","value":"n/a"}` selects a permitted alternative type before entering the value; array values are
entered through the form as comma-separated text. `expected_metadata_edits` requires a field that is absent before
editing, so the test exercises missing metadata entry. The default profile is for the selected single series, not the
entire archive.

Focused assertions and fixture checks can run without Docker or a browser:

```bash
test/.venv/bin/python -m pytest test/functional/test_workflow_assertions.py test/functional/test_fetch_phantoms.py test/telemetry_opt_out_test.py
node --test test/metadata-form.test.js
```
