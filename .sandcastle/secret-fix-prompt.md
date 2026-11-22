# TASK

The secret scan (`node scripts/ci/secret-scan.mjs`, gitleaks over the whole git history) found something on the current branch.

Scan output:

{{FAILURES}}

The scan reads history, so editing the line does not clear a finding. If the value is a made-up test fixture, add its fingerprint (as printed in the output) to `.gitleaksignore` with a one-line reason comment above it, as the existing entries do. If it is a real secret, do not allowlist it: remove it from the code, say so in the commit message, and note that it must be rotated. Run `node scripts/ci/secret-scan.mjs`, then make one commit starting with `RALPH:`. Do not push.
