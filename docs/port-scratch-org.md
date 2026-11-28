# Rebuilding Port from git in a scratch org

Proves `port/` can rebuild Port from nothing.

## Run it

Set `PORT_CLIENT_ID` and `PORT_CLIENT_SECRET` for the scratch org, and `PORT_SCRATCH_ORG` to that org's id or name, then:

    node node_modules/@johndowen/software-factory/factory/scripts/port/teardown.mjs --rebuild

It tears down, applies `port/`, runs the drift check, and prints `PASS` or `FAIL` (exit code 0 or 1).

`node node_modules/@johndowen/software-factory/factory/scripts/port/teardown.mjs` alone only tears down.

## Safety

Teardown refuses to run when `PORT_SCRATCH_ORG` is missing, or when the connected org is not the one it names. It removes only the blueprints, pages and scorecards that `port/` defines. Nothing else in the org is touched.

## Manual steps

- Install the GitHub integration (Ocean) in the scratch org and give it its GitHub token. Teardown does not remove it, and apply only updates its mapping. The token is a secret that must never be in git, and installing the integration needs a GitHub authorisation a person grants in the browser.
- Run these before the first rebuild; apply stops with "Integration ... not found" otherwise.
