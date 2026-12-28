#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  }).trim();
}

function parseArgs(argv) {
  const opts = {
    type: "",
    title: "",
    summary: "",
    changes: [],
    branch: "",
    base: "master",
    assignee: "@me",
    issue: "",
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--type") {
      opts.type = argv[++i] ?? "";
    } else if (arg === "--title") {
      opts.title = argv[++i] ?? "";
    } else if (arg === "--summary") {
      opts.summary = argv[++i] ?? "";
    } else if (arg === "--changes" || arg === "--change") {
      const val = argv[++i] ?? "";
      if (val) opts.changes.push(val);
    } else if (arg === "--branch") {
      opts.branch = argv[++i] ?? "";
    } else if (arg === "--base") {
      opts.base = argv[++i] ?? "master";
    } else if (arg === "--assignee") {
      opts.assignee = argv[++i] ?? "@me";
    } else if (arg === "--issue") {
      opts.issue = argv[++i] ?? "";
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

function printHelp() {
  console.log(`Usage: npm run ship -- [options]

Commits ONLY currently staged files, creates & assigns a GitHub issue,
pushes the branch, and opens & assigns a pull request matching .github/ templates.

Options:
  --type <type>        Change type (e.g. feat, fix, chore, docs, refactor)
  --title <text>       Short description for commit, issue, and PR titles
  --summary <text>     1-2 sentence summary for ## Summary
  --changes <item>     Bullet item for ## Changes (repeatable)
  --branch <name>      Branch name (defaults to <type>/<slug>)
  --base <branch>      PR base branch (default: master)
  --assignee <user>    GitHub assignee for issue and PR (default: @me)
  --issue <number>     Link an existing issue instead of creating a new one
  --dry-run            Print planned actions without making changes
  -h, --help           Show this help message
`);
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function buildIssueBody(summary, changes) {
  const bullets = changes.map((c) => `- ${c}`).join("\n");
  return `## Summary\n\n${summary}\n\n## Changes\n\n${bullets}\n`;
}

function buildPrBody(issueNumber, summary, changes) {
  const bullets = changes.map((c) => `- ${c}`).join("\n");
  return `Closes #${issueNumber}\n\n## Summary\n\n${summary}\n\n## Changes\n\n${bullets}\n`;
}

async function promptMissing(opts, stagedFiles) {
  if (!input.isTTY) return opts;
  const rl = readline.createInterface({ input, output });
  try {
    if (!opts.type) {
      opts.type = (await rl.question("Type (feat/fix/chore/docs/refactor) [chore]: ")).trim() || "chore";
    }
    if (!opts.title) {
      opts.title = (await rl.question("Short description: ")).trim();
    }
    if (!opts.summary) {
      opts.summary = (await rl.question("Summary: ")).trim() || opts.title;
    }
    if (opts.changes.length === 0) {
      const raw = (await rl.question("Changes (semicolon-separated, leave blank to list staged files): ")).trim();
      opts.changes = raw
        ? raw.split(";").map((s) => s.trim()).filter(Boolean)
        : stagedFiles.map((f) => `Update \`${f}\``);
    }
  } finally {
    rl.close();
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const stagedRaw = run("git", ["diff", "--cached", "--name-only"]);
  const stagedFiles = stagedRaw ? stagedRaw.split("\n").filter(Boolean) : [];
  if (stagedFiles.length === 0) {
    console.error("No staged files found. Stage the files you want to commit first (e.g., git add <files>).");
    process.exit(1);
  }

  await promptMissing(opts, stagedFiles);

  if (!opts.type) opts.type = "chore";
  if (!opts.title) {
    console.error("Missing required --title <short description>.");
    process.exit(1);
  }
  if (!opts.summary) opts.summary = opts.title;
  if (opts.changes.length === 0) {
    opts.changes = stagedFiles.map((f) => `Update \`${f}\``);
  }

  const currentBranch = run("git", ["branch", "--show-current"]);
  const targetBranch =
    opts.branch ||
    (currentBranch && currentBranch !== opts.base
      ? currentBranch
      : `${opts.type}/${slugify(opts.title) || "changes"}`);
  const needsCheckout = currentBranch !== targetBranch;

  const commitMessage = `${opts.type}: ${opts.title}`;
  const ghTitle = `[${opts.type}]: ${opts.title}`;
  const issueBody = buildIssueBody(opts.summary, opts.changes);

  if (opts.dryRun) {
    console.log("=== DRY RUN ===");
    console.log(`Staged files (${stagedFiles.length}):`);
    for (const f of stagedFiles) console.log(`  - ${f}`);
    console.log(`Current branch: ${currentBranch || "(detached)"}`);
    console.log(`Target branch:  ${targetBranch}${needsCheckout ? " (will create/switch)" : ""}`);
    console.log(`Base branch:    ${opts.base}`);
    console.log(`Assignee:       ${opts.assignee}`);
    console.log(`Commit message: ${commitMessage}`);
    console.log(`Issue/PR title: ${ghTitle}`);
    console.log(`Issue action:   ${opts.issue ? `Reuse #${opts.issue}` : "Create new issue"}`);
    console.log("\n--- Issue Body ---\n" + issueBody);
    console.log("--- PR Body ---\n" + buildPrBody(opts.issue || "<issue-number>", opts.summary, opts.changes));
    return;
  }

  // Verify GitHub CLI auth before mutating git state.
  run("gh", ["auth", "status"]);

  if (needsCheckout) {
    run("git", ["checkout", "-b", targetBranch]);
  }

  let issueNumber = opts.issue;
  let issueUrl = "";
  if (!issueNumber) {
    issueUrl = run("gh", [
      "issue",
      "create",
      "--title",
      ghTitle,
      "--body",
      issueBody,
      "--assignee",
      opts.assignee,
    ]);
    const match = issueUrl.match(/\/issues\/(\d+)\s*$/);
    if (!match) {
      throw new Error(`Could not parse issue number from gh output: ${issueUrl}`);
    }
    issueNumber = match[1];
  }

  run("git", ["commit", "-m", commitMessage]);
  run("git", ["push", "-u", "origin", targetBranch]);

  const prBody = buildPrBody(issueNumber, opts.summary, opts.changes);
  const prUrl = run("gh", [
    "pr",
    "create",
    "--base",
    opts.base,
    "--head",
    targetBranch,
    "--title",
    ghTitle,
    "--body",
    prBody,
    "--assignee",
    opts.assignee,
  ]);

  if (issueUrl) console.log(`Issue:  ${issueUrl}`);
  else console.log(`Issue:  #${issueNumber}`);
  console.log(`Branch: ${targetBranch}`);
  console.log(`PR:     ${prUrl}`);
}

main().catch((err) => {
  const msg = err?.stderr ? String(err.stderr).trim() : err?.message || String(err);
  console.error(`Error: ${msg}`);
  process.exit(1);
});
