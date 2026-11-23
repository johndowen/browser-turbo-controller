# TASK

A check from the shared CI list failed on the current branch.

Failure output:

{{FAILURES}}

Fix the cause so the check passes. For the secret scan (`node scripts/ci/secret-scan.mjs`, gitleaks over the whole git history): editing a line does not clear a finding. If the value is a made-up test fixture, add its fingerprint (as printed) to `.gitleaksignore` with a one-line reason comment above it, as the existing entries do. If it is a real secret, do not allowlist it: remove it from the code, say so in the commit message, and note that it must be rotated. Re-run the failing command, then make one commit starting with `RALPH:`. Do not push.
