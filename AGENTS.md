# AGENTS.md

Instructions for AI coding agents working in this repository.

## Repository Layout
- `client/` — frontend application
- `server/` — Node/Express/Mongoose backend (`"type": "module"`)
- `.github/` — standardized Issue and Pull Request templates
  - `.github/ISSUE_TEMPLATE/task.md`
  - `.github/PULL_REQUEST_TEMPLATE.md`
- `scripts/ship.mjs` — automated commit, issue creation/assignment, push, and PR workflow

## Git, Issue & PR Workflow
- **Never commit directly to `master`.** Always work on a feature/chore branch and open a PR.
- **Stage only the intended files** before committing (`git add <files>`). Do not stage unrelated untracked files (such as `.agents/`, `docs/`, or unrequested lockfiles) without explicit user confirmation.
- **Use `npm run ship`** from the repository root to handle creating & assigning the tracking issue, committing staged changes, pushing the branch, and opening & assigning the PR following the `.github/` templates.

### Usage
```bash
# Preview actions without changing git or GitHub
git add <files>
npm run ship -- --dry-run \
  --type chore \
  --title "short description" \
  --summary "Brief 1-2 sentence summary." \
  --changes "First change" \
  --changes "Second change"

# Create & assign issue (@me), commit staged files, push branch, and open & assign PR
npm run ship -- \
  --type chore \
  --title "short description" \
  --summary "Brief 1-2 sentence summary." \
  --changes "First change" \
  --changes "Second change"
```

Optional flags: `--branch <name>`, `--base <branch>` (default `master`), `--assignee <user>` (default `@me`), `--issue <number>` (reuse an existing issue instead of creating a new one).
