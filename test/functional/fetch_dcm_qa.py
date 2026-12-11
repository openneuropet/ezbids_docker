"""Check out only the original DICOM series from a pinned dcm_qa revision."""

import os
import subprocess


def fetch_dcm_qa(source, destination):
    repository = source["repository"]
    env = {
        **os.environ,
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_SSH_COMMAND": "ssh -o BatchMode=yes -o ConnectTimeout=5",
    }
    for url in (
        f"git@github.com:{repository}.git",
        f"https://github.com/{repository}.git",
    ):
        clone = subprocess.run(
            ["git", "clone", "--filter=blob:none", "--no-checkout", url, destination],
            env=env,
            check=False,
        )
        if clone.returncode == 0:
            break
    else:
        clone.check_returncode()
    subprocess.run(
        [
            "git",
            "sparse-checkout",
            "set",
            "--no-cone",
            f'/{source["directory"]}/{source["pattern"]}',
        ],
        cwd=destination,
        env=env,
        check=True,
    )
    subprocess.run(
        ["git", "checkout", "--detach", source["revision"]],
        cwd=destination,
        env=env,
        check=True,
    )
    directory = destination / source["directory"]
    files = list(directory.iterdir())
    if len(files) != source["files"] or not all(
        path.is_file() and path.match(source["pattern"]) for path in files
    ):
        raise ValueError(f"Unexpected DICOM series contents: {directory}")
    return directory
