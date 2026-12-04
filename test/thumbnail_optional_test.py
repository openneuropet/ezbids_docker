"""Run preprocessing with synthetic files and controlled external-tool failures."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class OptionalThumbnailTest(unittest.TestCase):
    def preprocess(self, thumbnail_status=0, core_status=0, update_status=0):
        with tempfile.TemporaryDirectory(
            prefix="ezbids-thumbnail-test-", dir="/tmp"
        ) as temporary:
            work = Path(temporary)
            session = work / "session"
            session.mkdir()
            (session / "image.nii.gz").write_bytes(
                b"synthetic fixture; imaging tools are stubbed"
            )
            commands = work / "bin"
            commands.mkdir()

            def stub(directory, name, body):
                script = directory / name
                script.write_text("#!/bin/bash\n" + body + "\n")
                script.chmod(0o755)

            stub(work, "expand.sh", "exit 0")
            stub(
                work,
                "find_img_data.py",
                """
touch "$1/dcm2niix.list" "$1/remove_from_dcm2niix_list.list"
""",
            )
            stub(commands, "detox", "exit 0")
            stub(
                commands,
                "bids-validator",
                'echo "[ERROR] synthetic input needs mapping"',
            )
            stub(commands, "dcm2niix", 'echo "synthetic dcm2niix"')
            stub(
                commands,
                "parallel",
                """
cat >/dev/null
if [[ "$*" == *createThumbnailsMovies.py* ]]; then
    echo thumbnail >> "$TEST_CAPTURE"
    if [[ "$THUMBNAIL_STATUS" != 0 ]]; then
        echo "synthetic thumbnail worker failure" >&2
    fi
    exit "$THUMBNAIL_STATUS"
fi
""",
            )
            stub(
                commands,
                "python3",
                """
case "$1" in
    */ezBIDS_core.py)
        echo core >> "$TEST_CAPTURE"
        exit "$CORE_STATUS"
        ;;
    */update_ezBIDS_core.py)
        echo update >> "$TEST_CAPTURE"
        exit "$UPDATE_STATUS"
        ;;
    *) exit 99 ;;
esac
""",
            )
            capture = work / "calls"
            result = subprocess.run(
                ["bash", str(ROOT / "handler/preprocess.sh"), str(session)],
                cwd=work,
                check=False,
                capture_output=True,
                text=True,
                env=dict(
                    os.environ,
                    PATH=str(commands) + ":" + os.environ["PATH"],
                    TEST_CAPTURE=str(capture),
                    THUMBNAIL_STATUS=str(thumbnail_status),
                    CORE_STATUS=str(core_status),
                    UPDATE_STATUS=str(update_status),
                ),
            )
            calls = capture.read_text().splitlines() if capture.exists() else []
            return result, calls

    def test_failed_thumbnail_workers_warn_and_metadata_update_still_runs(self):
        result, calls = self.preprocess(thumbnail_status=2)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, ["core", "thumbnail", "update"])
        self.assertIn("Warning: thumbnail generation failed (exit 2)", result.stderr)
        self.assertIn("synthetic thumbnail worker failure", result.stderr)
        self.assertIn("done preprocessing", result.stdout)

    def test_successful_thumbnail_workers_continue_normally(self):
        result, calls = self.preprocess()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, ["core", "thumbnail", "update"])
        self.assertNotIn("Warning: thumbnail generation failed", result.stderr)

    def test_core_analysis_failure_remains_fatal(self):
        result, calls = self.preprocess(core_status=7)
        self.assertEqual(result.returncode, 7, result.stderr)
        self.assertEqual(calls, ["core"])

    def test_metadata_update_failure_remains_fatal(self):
        result, calls = self.preprocess(thumbnail_status=1, update_status=8)
        self.assertEqual(result.returncode, 8, result.stderr)
        self.assertEqual(calls, ["core", "thumbnail", "update"])
        self.assertNotIn("done preprocessing", result.stdout)


if __name__ == "__main__":
    unittest.main()
