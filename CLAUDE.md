# Instructions for every AI agent working on this repo

Read `Group_trip_app_prompt_final.md` (the team's spec, the source of truth) and `PROGRESS.md` (state and decisions) before changing anything.

To run the app on a phone (backend, Postgres, adb, Metro, our EAS build, the demo CLI), follow **"Quick start" in `PROGRESS.md` §5 "How to run"** step by step: it is the tested sequence, with the known gotchas. The jury demo itself is scripted in `DEMO.md`.

Everything in the repo is in English (UI texts, code, comments, docs, tests); unknown values are never shown in the app. See the brief, rule 4.

## Git: work only on `main`

- **All work happens on the `main` branch.** Do not create branches (`feature/*`, `wip/*`, `t2/*`, ...), worktrees or forks of the repo, and don't leave work parked on one.
- Before starting: `git pull` on `main`. Commit small, finished steps straight to `main` and push them soon, so teammates' agents build on the latest code.
- If you run out of time or usage mid-task, leave the work uncommitted in the working tree or commit it to `main` only when the tests pass; never push a separate WIP branch.
- Several people's agents work on this repo: never force-push, never rewrite `main`'s history (`reset --hard` on pushed commits, `rebase` of pushed commits, `push --force`).
- A teammate's own instructions may forbid their agent from running git at all; then the agent leaves the changes in the working tree and the teammate commits to `main` by hand.
