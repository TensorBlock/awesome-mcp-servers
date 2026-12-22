# Changelog

Version headings below are documentation milestones. No git tag or GitHub release has been cut for any of them yet.

## [2.15.0] - 2026-12-22

Ported from the sister list's 0.6.0 ([awesome-skills#103](https://github.com/Sagargupta16/awesome-skills/pull/103)) and fitted to MCP servers. Most visitors here came to submit, not to look: 283 visitors and 20 arrivals from Google in the 14 days before, against more than 750 merged pull requests since 2026-11-14.

### Added

- `skills/find-mcp-server`: an installable skill that lets an agent search this list. `scripts/find.py` (standard library only) reads the published `servers.json`, filters by hosted or local, language and category, and ranks entries that match every word first. The skill has the agent show options, say what a server can reach, and wait for a yes before setting anything up.
- A landing page per category (`/security-mcp-servers/`) and per language with 10 or more servers (`/python-mcp-servers/`, `/remote-mcp-servers/`), each with its own title and description, plus `sitemap.xml`, canonical links and a social preview image (`site/social.png`).
- "Just added" as a site sort and an `added` date in `servers.json`, read from README.md's git history, so `pages.yml` now checks out the full history.
- A banner and two live images at the top of README.md, most starred and just added. The site build redraws both, so they need no commits here.

### Fixed

- On phones the site was 60px wider than a 375px screen, so every page scrolled sideways: one long repository name set the width of the whole card column, and the hero glow stretched the page. Cards now shrink to the screen, buttons are 44px tall, and the header fits a 360px screen.

### Not ported

- The sister list's "Copy install" button. Every skill installs with one command; an MCP server's setup differs per server and client, and the list does not store it, so a generated command would often be wrong.

## [2.14.0] - 2026-12-22

### Added

- The thank-you comment after a merge ends with one optional line: follow the maintainer on GitHub or LinkedIn. The website footer has the same two links and a link to GitHub Sponsors. Following is never a condition for a merge, and the comment does not ask for money.

## [2.13.4] - 2026-12-22

### Removed

- Legia Spain Legal MCP (#1528) and PostalCodes.info MCP (#1524). Their owner's GitHub account, `PabloCirre`, was deleted within a day of the entries being listed, so both links return 404 and failed main's link check. A lookup of all 921 linked repositories found no others gone.

## [2.13.3] - 2026-12-22

### Fixed

- A star did nothing for an older pull request. `star_check.py` and `format_comment.py` listed open pull requests with one request, which returns at most 100, and 245 were open. The 6-hourly sweep never reached the other 145, and when one of their authors starred, the bot logged "no open pull request of theirs", left `missing-star` on and released nothing. Both now read every page. The sweep also stops re-adding a label a pull request already has, one request less for each of them.

## [2.13.2] - 2026-12-21

### Fixed

- The format comment blamed pull requests for problems they inherited. It judged a pull request's README against main alone, so a problem main fixed after the branch was cut looked new: once 2.13.1 removed two blank lines from main and made them an error, a dispatched sweep posted on 72 pull requests that each "added" them. A problem present where the pull request branched off main (its merge base, from the compare API) now counts as inherited. The lookup runs only for a pull request that shows problems main does not have. The 72 comments were corrected: deleted where nothing else was wrong, rewritten where something was.

## [2.13.1] - 2026-12-21

### Fixed

- Two tables ended early. A blank line sat between two rows of Developer Tools (before XRef) and of Web Browsing & Scraping (before Firecrawl MCP), and GitHub ends a table at a blank line, so every row after it showed as plain text with its pipes. Neither the validator nor awesome-lint noticed: the rows still parsed as entries, and awesome-lint read them as a paragraph. `validate.py` now reports a blank line between two table rows as an error, and `--fix` deletes it. Before, `--fix` sorted rows into fixed line positions and left the blank line in place, between whichever rows landed around it.

## [2.13.0] - 2026-12-21

### Changed

- `validate.py --fix` never narrows a column. An aligned separator row (`| --- |`) now counts toward the shared column width, so removing the widest row leaves every other line alone. The widest Server cell on main was a dead entry, and dropping it re-padded 1,300 rows, which would have put all 281 open pull requests in conflict. An unpadded separator (`|---|`) still says nothing about width.

### Fixed

- The pull request bots ran again. Since 2026-12-02 23:40 UTC GitHub blocks `pull_request_target` in public repositories by default, so every run of auto-merge, star-check (pull request events), format-comment and thanks (hand merges) failed at startup, and new pull requests got no star ask, no auto-merge and no format comment. A repository Actions policy (Settings, Actions, Policies; id 37533) now allows `pull_request_target`, `schedule`, `watch`, `workflow_dispatch` and `workflow_run` for those four workflows only. None of them checks out or runs pull request code.
- sne.space (#1016) was a server listed as a bold item under Tutorials & Articles, which awesome-lint rejects. It is now a `Remote` row under Communication, the category its pull request named.
- Make MCP pointed at `integromat/make-mcp-server`, which is gone. Make now runs the server itself (`https://mcp.make.com/v2`, documented at developers.make.com/mcp-server), so the row links the docs and is `Remote`.

### Removed

- 85 entries whose links return 404, which had failed main's daily link check since 2026-11-16. 58 were theluckystrike's (the account is deleted), one more was its `zovo-one` transfer, and 26 came from 23 other owners, including BuyWhere MCP and three hosted pages (depot.fitness, a specgate workers.dev page and a Codespaces URL). Three of them (two theluckystrike repositories and `sonnyman2014/solana-rent-rug-shield-mcp`) never showed in the link check, most likely because of its two-day cache; a GraphQL lookup of all 952 linked repositories found them.

## [2.12.1] - 2026-11-17

### Fixed

- The format comment was never posted. Its first live run (44042134942) logged "comment posted" on #375, but no comment appeared: the job had `pull-requests: read`, and GitHub refuses a comment on a pull request without pull request write access, while `format_comment.py` ignored the error. The job now has `pull-requests: write`, and a refused write fails the run with the status code instead of logging success.

## [2.12.0] - 2026-11-17

### Added

- A failed `Validate format` check now explains itself on the pull request. `format-comment.yml` (`scripts/format_comment.py`) posts one comment listing the problems the pull request adds to `README.md`, with the `--fix` hint, rewrites it when a push changes them, and turns it into a short "passes now" note once they are fixed. Before this, the findings sat only in the check log, so a submitter whose row broke a format rule was never told why the check was red. It runs from main on `pull_request_target` and reads the pull request's README as text; nothing from the pull request executes.

## [2.11.1] - 2026-11-14

### Fixed

- The link check accepts HTTP 401. A remote MCP endpoint answers a request without a token with 401, which CONTRIBUTING's hosted rule already counts as live, but the check failed HoneyVid's `/mcp` (#366) and the Kling plugin URL in main's Kling AI MCP description.

### Removed

- Three entries whose repositories are gone (404), which had failed main's daily link check since 2026-11-10: AgentReader (account `grokbot1233` deleted), MailVeri MCP (account `mailveri` deleted a day after it was listed) and UpRes MCP (`auroracapital/upres-cli` deleted).

## [2.11.0] - 2026-11-10

On 2026-11-10, 19 of the 31 open pull requests conflicted with `main`, and three starred ones sat unmerged for reasons that were not their authors' fault.

### Changed

- `validate.py --fix` pads every table to one shared width per column, the widest cell in the whole README (144, 80 and 17 characters today), instead of each table's own widest cell. A new row a little longer than its neighbours used to re-pad its whole table, and every open pull request adding to that table then conflicted. Now padding touches only new rows, unless one is wider than all 500-odd others. This one-time re-pad changes whitespace and separator dashes only; no entry changes.

### Fixed

- The star-check sweep now also runs every 6 hours, not only on dispatch. For a starrer's list-only pull request it arms auto-merge that a GitHub error left off (#312's run hit a 502) and re-runs, once, a check that failed on its first attempt (#341's link check hit a 504). A check that fails a second time is left for the author.
- An issue filed through the API arrives without the `addition` label, so the form bot never saw six of them. Adding the label now starts the bot, when someone other than the author adds it, so a form's own label still cannot run it twice.

## [2.10.4] - 2026-11-01

### Added

- Community links the sister list, [Awesome Agent Skills](https://github.com/Sagargupta16/awesome-skills), which lists Agent Skills under the same checks. It already links back here.

## [2.10.3] - 2026-11-01

### Fixed

- Removed the 6 Security entries that linked to the `doomsday-network` GitHub account, which no longer exists (every link, and the account itself, answers 404). The dead links had failed the main Link Checker since 2026-10-30, and every submission branch inherited that failure. Five of the six were also bullet lines inside the Security table, which split it.
- The link check accepts HTTP 405. A remote MCP endpoint refuses a plain GET, so BirkinBagStock's live `/mcp` (200 to an MCP `initialize` POST) failed the check as a dead link.

## [2.10.2] - 2026-10-25

### Fixed

- A star did not merge a pull request from an account new to GitHub. GitHub holds that author's `Lint` and `Submission check` runs for a maintainer's approval, and auto-merge waits on them, so #215 sat 7 hours 20 minutes after its author starred, until the runs were started by hand. `star_check.py` now approves those held runs when the author has starred and the pull request touches only README.md or CHANGELOG.md, the same rule auto-merge follows, so the runs execute main's own workflows against the entry. It approves only runs for the head commit whose files it checked, reading the head before and after, so a push in between leaves them held. star-check.yml gains `actions: write` and also runs on `synchronize`, so a fix-up push is not held again.

## [2.10.1] - 2026-10-24

### Fixed

- `validate.py` called a README with git's conflict markers in it valid. Merging main into #207's branch left `<<<<<<< HEAD`, `=======` and `>>>>>>> origin/main` between a table header and its rows, and a marker line parses as nothing, so every check read straight past it and the validator reported 406 valid entries, with or without `--baseline origin/main`. A marker line outside a fenced block is now an error.
- `validate.py --fix` over such a file re-padded the stranded header as a one-row table and sorted rows across the markers. It now refuses: it lists the markers, writes nothing and exits 1. CONTRIBUTING says to resolve the conflict before running it.

## [2.10.0] - 2026-10-24

The list now passes [awesome-lint](https://github.com/sindresorhus/awesome-lint), the linter sindresorhus/awesome runs on every list it accepts. It reported 1,191 errors and 6 warnings; it now reports none.

### Added

- `validate.py --fix` aligns every table: one space of padding in each cell and every column's pipes lined up, as awesome-lint requires. 1,181 of the 1,191 errors were alignment. Widths count UTF-16 code units, as the lint rule does, an escaped `\|` stays inside its cell, a column's separator colons set how it justifies, and fenced examples are left alone.
- `tidy.yml`. Contributors keep writing unpadded rows, so after a contributor's checks finish, and daily, it runs `--fix` on main and, if README.md changed, opens one pull request with auto-merge armed. GitHub holds the runs of a pull request a bot opens until a maintainer approves them, so approving those runs lands it. It leaves an open tidy pull request alone when it already carries the same result. A tidy that widens a table can put an open pull request adding to that table in conflict with main, which CONTRIBUTING now says how to clear.

### Changed

- The Awesome badge sits on the title line, and the CI and licence badges are gone. The line under the title now says what MCP is rather than what the list is, as sindresorhus/awesome asks. The table of contents is the first section. The usage guide moved to a Footnotes section at the end, and the License section is gone: sindresorhus/awesome asks that the readme not name the licence, since GitHub shows LICENSE at the top of the repo. The "other ways to help" list became a paragraph, since awesome-lint reads every list as entries.
- Postgres reads PostgreSQL in four descriptions, git reads Git, and HuggingFace MCP is Hugging Face MCP.

### Fixed

- `issue-to-pr.yml` found its pull request with `gh pr list --head`, which matches the branch name alone, so a fork's pull request from a branch named `submission/issue-N` would have been picked up and had auto-merge armed by the bot. It now asks for `Sagargupta16:submission/issue-N` only, and `tidy.yml` does the same.
- `issue-to-pr.yml` and CLAUDE.md said a pull request opened with `GITHUB_TOKEN` starts no `pull_request` runs. It does, as action_required, and auto-merge waits for a maintainer to approve them: #120 and #198 each merged minutes after that approval, not when their dispatched checks went green.

## [2.9.3] - 2026-10-23

### Changed

- The submission pipeline diagram is redrawn with orrery 0.12.0, which draws icons at 64 px instead of 48 px. Its `layout.aspect` goes from 1.2 to 1.0, so the bigger tiles keep the figure 1000 px wide, as before, instead of widening it to 1096 px and shrinking every label in the 880 px README column.

## [2.9.2] - 2026-10-21

### Added

- A diagram of the submission pipeline in the README's Contributing section: a fork pull request or the issue form, the required checks and the star gate, auto merge, then the website rebuild and the thank-you, with the monthly health audit beside them. It is drawn with [orrery](https://github.com/Sagargupta16/orrery) from `docs/diagrams/submission-pipeline.yaml`, whose nodes point at the workflow lines they come from, in light and dark versions.

## [2.9.1] - 2026-10-20

### Fixed

- The thank-you comment, the website rebuild and the form-issue closer waited on "hourly" schedules that GitHub ran only every 3 to 7 hours, so #196 got its thank-you 2 hours 12 minutes after it merged and reached the website 4 hours 22 minutes after. An auto-merge made with `GITHUB_TOKEN` fires no event of its own, so all three now also run when Lint, Submission check, Auto merge or Star check finishes, the runs that come just before a merge, after a 30-second wait for the merge to land. The website only rebuilds when `main` has moved past the commit it last published. The schedules stay as a fallback.

## [2.9.0] - 2026-10-19

### Changed

- A star is required before any pull request merges itself. `auto-merge.yml` and `issue-to-pr.yml` arm a pull request only when its author (for a form submission, the issue author) has starred the repository; every other one waits with `missing-star` until they star, which releases it, or a maintainer merges it by hand. A star still never gets an entry past a failing check.
- CONTRIBUTING, the README, the site, the issue form and the pull request template say so, and the template gains a "starred the repository" box. "No star requirement" lines now say "your project needs no minimum stars", which is what they always meant.

### Removed

- `check_submission.py --review` and `--head-ref`, and the merge-base fetch in `auto-merge.yml`. With the star deciding every merge they no longer changed anything. The submission check's maintainer notes still appear in its job summary.

## [2.8.1] - 2026-10-19

### Changed

- `missing-star` is the only label. An entry the submission check leaves to a maintainer no longer gets `needs-review`: auto-merge just stays off while its author has not starred, and a star releases it. A held pull request that already passes every check is merged directly on the star, since GitHub refuses to switch auto-merge on for one. Form submissions from someone who has not starred get `missing-star` instead.

### Removed

- The `needs-review` label.

## [2.8.0] - 2026-10-18

Since the post-merge thank-you went live on 2026-10-14 it had thanked 11 outside contributors 16 times, and none had starred. This asks when the pull request opens, the way Piebald-AI/awesome-gemini-cli-extensions does, and lets a star skip the maintainer review.

### Added

- `star-check.yml` and `scripts/star_check.py`. A pull request from someone who has not starred gets the `missing-star` label and one comment asking. When they star, the label comes off and the comment becomes a thank-you. Bots and the maintainer are never asked.

### Changed

- A starred author skips `needs-review`: `auto-merge.yml` and `issue-to-pr.yml` switch on auto-merge where they would have held the pull request for a maintainer, and starring later releases a held one, under the same file allowlist and stop labels as before. A star never gets an entry past a failing check, and an unstarred entry that passes still merges itself.
- CONTRIBUTING's hosted-server rule 4, the README, the site, the issue form, the submission check's note and the post-merge thank-you say what a star does now, instead of that it does nothing.

## [2.7.0] - 2026-10-14

Hosted MCP servers with no public source get a written bar. Six submissions had hit the gap and gone four different ways.

### Added

- A "Hosted servers" section in CONTRIBUTING.md for `Remote` entries: the link is the operator's own documentation, not a registry listing; that documentation names the endpoint, the authentication and what the tools do; the endpoint answers; and a maintainer reviews every one before it merges. The licence and 180-day rules do not apply to them, since there is no source.
- `check_submission.py` judges `Remote` rows on those terms. It reads the documentation page, or the README and `server.json` of the operator's repository, finds the endpoint and sends it an MCP `initialize`. A 401 from a server that wants a token counts as live; a 404, no answer, or a web page served at an `/mcp` path does not. Each request has one overall deadline, so a host with unreachable IPv6 addresses cannot hold the check for minutes.
- `--review` and `--head-ref` for `check_submission.py`. `auto-merge.yml` and `issue-to-pr.yml` use them to hold any pull request the gate leaves to a maintainer: every `Remote` entry, and any entry with a finding the gate cannot settle itself, such as a licence GitHub cannot classify or a link that is not a GitHub repository. Those get the new `needs-review` label instead of auto-merge. The check itself still passes.
- A hosted section in the monthly health report, which probes every `Remote` entry's endpoint with the gate's own code.
- Worklittle Jobs (#74), CareClinic (#97) and CosVoice (#123), re-judged under the new rule. All three name their endpoint, authentication and tools in their own documentation, and all three endpoints answered.

### Changed

- `Remote` entries with a repository no longer appear as unlicensed or stale in the health report.
- Scout Packs is listed as `Python`: its repository holds the server source under an MIT licence, so it was never a closed-source entry.
- TWZRD Agent Intel links the operator's repository instead of a Smithery listing. Dynatrace MCP, Honeycomb MCP and LogNorm link the page of their own documentation that names the endpoint.
- Statsnet (#98), Clera (#110) and Noveum (#111) meet the rule as written, so Statsnet no longer depends on a `maintainer-override`.
- A dropped connection to the GitHub API is reported as a network error instead of crashing the gate.

### Fixed

- 2.6.1 said the hosted rule covers Axe MCP. It does not: Axe is a closed-source container you run yourself, not a hosted server. It stays listed while that case is decided.

## [2.6.1] - 2026-10-14

Acting on the monthly health report, re-measured against the API on 2026-10-14 rather than the 2026-10-01 snapshot.

### Changed

- LangChain MCP Adapters was archived; it moved into LangChain itself, so the entry now points at `langchain.mcp`.
- Dynatrace MCP was archived and deprecated; the entry now points at Dynatrace's official hosted remote server.
- Square MCP's repository went past 180 days; the entry now points at Square's official hosted server, the one its README recommends.

### Removed

- 11 entries over the 180-day maintenance bar with no successor: a11y MCP, DeepWiki MCP, Bifrost MCP, MetaTrader MCP, Outlook MCP, Coda MCP, Bolt, Shopify MCP, Minecraft MCP Server, kubectl MCP and MCP Security Hub. Each comes back as soon as it is pushed to again.
- MCPDoc, archived with no successor.

### Kept

- All 26 entries the report listed without a recognised licence. Every one has a licence file GitHub cannot classify (`NOASSERTION`), which CONTRIBUTING.md accepts after a read by hand: the official `modelcontextprotocol` repositories, plus MIT, AGPL and Apache texts with custom headers. Axe MCP's file is a proprietary licence, which the hosted and closed-source rule now covers.

## [2.6.0] - 2026-10-14

Of 43 people whose entries merged since 2026-09-01, one had starred the repository. This asks after the merge rather than making a star a condition of it.

### Added

- `thanks.yml` and `scripts/thank_contributors.py`. Once a contributor's entry merges, one comment on their pull request links to the entry on the website, offers a "Listed in Awesome MCP Servers" badge for their README, and asks for a star while saying plainly that it is optional. Form submissions get the same text when their issue closes. Edits to an existing entry, bot pull requests and the maintainer's own get nothing.
- `site/badge.svg`, served at `https://sagargupta.online/awesome-mcp-servers/badge.svg` and linked to the repository.
- An "Already listed? Show it." block on the website with the badge and its snippet.

### Changed

- The website header's GitHub link is now a Star button, and it stays visible on phones. Below 640px it used to be hidden entirely, so mobile readers had no way to the repository.

## [2.5.1] - 2026-09-26

### Added

- A link to the website at the top of the README.

## [2.5.0] - 2026-09-26

### Added

- `issue-to-pr.yml` and `scripts/issue_to_pr.py`. A "Suggest a server" form for a server or a framework now becomes the same one-row pull request a contributor would open: the row is built with the validator's rules (description length, capitalisation, known language and category, no duplicate link), inserted into its table in order, and merged by auto-merge once the required checks pass. A form that breaks a rule gets a comment saying which, and editing the issue retries. Clients, links and guides are still added by a maintainer.
- `submission-check.yml` can be dispatched. A pull request opened with `GITHUB_TOKEN` starts no `pull_request` run, so the issue workflow dispatches `lint.yml` and `submission-check.yml` on the submission branch; their check runs land on the pull request's head commit and satisfy the required checks by name.
- Tests for the form parser, the row rules and the insert in `tests/test_issue_to_pr.py`.

### Changed

- The form and CONTRIBUTING.md say what now happens to a submission instead of "a maintainer can add the row".
- `issue-to-pr.yml` closes a form issue once its pull request has merged, from an hourly run. "Closes #N" never fires here: GitHub skips closing keywords for a merge made by auto-merge on `GITHUB_TOKEN`, which left #119 open after its entry merged in #120 (the first live end-to-end submission, merged with no maintainer involved).
- `issue-to-pr.yml` runs on `opened` and `edited` only. A form issue arrives with its label, so `labeled` fired alongside `opened` and the first live test (#117) got the same comment twice.

## [2.4.0] - 2026-09-26

### Added

- A website for the list, on GitHub Pages. `scripts/build_site.py` reads `README.md` with the validator's own parser, so the README stays the single source of truth, adds live stars and last-push dates from the GitHub API, and renders one static page into `_site/`: search across every entry, tabs for servers, frameworks, clients, official, learning and community, a chip per server category, a language filter, and sorting by stars, recent updates or name. Filters live in the URL, so a search can be shared. Cards are rendered in HTML, so the page works without JavaScript; `site/app.js` only filters and sorts them.
- `servers.json` next to the page: every entry with its tab, category, language or support tier, stars and last push, for anyone who wants the data.
- `pages.yml` builds and deploys the site on every change to `README.md` or the site sources, and every hour. The hourly run is what publishes an auto-merged entry, since a merge made with `GITHUB_TOKEN` starts no workflow run.
- Tests for the site builder in `tests/test_build_site.py`.

## [2.3.0] - 2026-09-17

### Added

- `auto-merge.yml`. A pull request that only touches `README.md` or `CHANGELOG.md` gets GitHub's native auto-merge switched on, so a community entry squash-merges itself the moment every required check passes. No approval, no waiting on a maintainer.
- A `no-auto-merge` label to stop it on a specific pull request.
- Required status checks on `main`, with no required reviews. The checks are now the only gate, which is what makes unattended merging safe.

### Changed

- `submission-check.yml` no longer filters on `paths`. A path-filtered required check never reports on a pull request that misses the filter, and auto-merge would then wait on it forever. The job exits in a few seconds when `README.md` is untouched.
- Auto-merge deliberately excludes any pull request reaching `.github/`, `scripts/`, `tests/` or tooling config. On a `pull_request` event the workflow definition comes from the pull request itself, so a fork can edit the checks that judge it, and merging that unattended would hand over the repository. Those changes stay with a human, as do pull requests carrying `maintainer-override`.

## [2.2.0] - 2026-09-06

The header promised three things the list did not deliver. Measured against the GitHub API on 2026-09-06 and corrected. This release only removes and repairs. It adds no entry, because CONTRIBUTING.md asks for one server per pull request and the gate enforces it.

### Removed

- **42 entries.** 37 had not been pushed in over 180 days, which `scripts/check_submission.py` hard-fails a new contributor for: worst were OpenAI MCP at 646 days, Twitch MCP at 593 and Discord MCP at 592. Kubernetes MCP (`strowk/mcp-k8s-go`, 257 days) was also a duplicate of the Kubernetes MCP Server already listed. The other five state no licence anywhere, neither a `LICENSE` file nor a package manifest: Loki MCP, Spotify MCP, and three whose repository holds no server either -- Weaviate MCP, whose root is one README saying the standalone server is deprecated in favour of the one built into the Weaviate binary, plus Figma Dev Guide and Readwise Skills, which hold a manifest pointing at a hosted endpoint and a `skills/` directory.
- `.maintenance`, `.dockerignore` and `.nvmrc`: leftovers from an old bulk-maintenance round, in a repository with no Dockerfile and no JavaScript.

Six products lost their only entry: Bitbucket, Discord, Linear, Todoist, Weaviate and Wikipedia. A replacement for any of them is a submission like any other -- one per pull request, through the same gate.

### Changed

- **Five Language cells corrected** against each repository's own `languages` breakdown rather than GitHub's primary-language guess: Slack MCP is Go (was TypeScript), Tavily MCP is JavaScript (was Python), STS2MCP is C# (was Python), prompt-to-asset is TypeScript (was JavaScript), and Unreal MCP is `Multiple` at a 54/46 TypeScript-to-C++ split (was C++).
- The licence rule now accepts a licence declared in a package manifest (`package.json`, `pyproject.toml`, `Cargo.toml`, `pom.xml`, `composer.json`, `deno.json`), not only a root `LICENSE` file. GitHub's licence API reads the root file only, so projects such as `vercel/mcp-handler` (Apache-2.0) and `modelcontextprotocol/inspector` (MIT) reported as unlicensed while shipping a real licence. The manifest is parsed rather than pattern-matched: a text search reads a nested `"license"` key as the package's own, and misses PEP 621's `license = {text = "..."}` table and composer's array form. A field that withholds open-source terms instead of granting them -- npm's `UNLICENSED`, `SEE LICENSE IN <file>`, `Proprietary` -- is still a hard failure.
- `staleness_report.py` reads the same manifests through the same two helpers, so an entry the gate accepts no longer lands in the monthly report as work for the maintainer to redo by hand. Its entry regex also required a bare `owner/repo` link, which left 11 of the repositories behind the list unchecked while the header claimed to have checked "all" of them. It now reports repositories that resolve only through a rename or transfer redirect, and skips this repository's own badge and issue links.
- The server-suggestion issue template no longer refers to a "notability bar" that 2.1.0 removed, and its licence checkbox matches the rule instead of asking authors to confirm something GitHub cannot see.
- `renovate.json` switches the pip manager off. `requirements-dev.txt` is a `--generate-hashes` lock installed with `--require-hashes`, and a bump that rewrites the pinned version without regenerating the hash block fails that install. Bump `requirements-dev.in` and recompile with the command in its header.

### Added

- A **"Using a server from this list"** section: the `mcpServers` config shape for a stdio server run straight from its published package, and for a remote one, where `type` is required and an entry with a `url` and no `type` is read as stdio and skipped.
- A **`python-checks` CI job** running `ruff check`, `ruff format --check` and `pytest` over `scripts/` and `tests/`. The submission gate was 1,075 lines of Python with no checks of its own.
- **`tests/`** -- 68 tests over all three scripts, including the reordering invariant that `added_rows()` depends on, the licence values the gate has to refuse, and a guard that CONTRIBUTING.md's category table matches `SERVER_CATEGORIES` exactly.
- `ruff.toml`, so a contributor's global ruff config cannot report rules CI never runs, and `requirements-dev.in` / `requirements-dev.txt`, a hash-locked pin of `ruff` and `pytest` installed with `--require-hashes` so nothing enters the job without a checksum and a formatter release cannot flip `ruff format --check` on an unrelated pull request.
- `SECURITY.md` and `CHANGELOG.md` to the link check, which only covered README and CONTRIBUTING.

### Fixed

- Six ruff findings in the gate scripts: five ambiguous `l` identifiers and an f-string with no placeholders.
- Every workflow now installs the interpreter named in `.python-version`. They pinned 3.12 while the file said 3.14, with nothing reconciling the two.

## [2.1.0] - 2026-09-06

### Changed

- **Removed the star and project-age bar.** Anyone can submit an MCP server, including a brand-new one with no traction. The checks now ask whether a thing is real -- working implementation, licence file, documentation, recent activity -- not whether it is popular. A 3-day-old server with 10 stars and clear setup instructions qualifies.
- `check_submission.py` no longer warns on low stars or a young repository. Both are still shown as context in the report, without a verdict attached.
- `CONTRIBUTING.md` leads with "anyone can contribute, including your own project", and the "what is not accepted" list is now only about spam and broken submissions. Declining a PR has to name a specific reason, and "too new" or "too few stars" is not available as one.
- Affiliation disclosure is framed as the one thing asked, rather than as a suspicion.

## [2.0.0] - 2026-09-06

Curation is now enforced by CI rather than promised in a document. The list goes
from 231 entries to 389: 181 added, 23 removed, every one of them checked against
the GitHub API rather than taken on trust.

### Added

- `scripts/validate.py` -- checks structure, table-of-contents anchors, row format, description length and casing, language values, duplicate URLs and names, alphabetical order, dashes and whitespace. `--fix` repairs the mechanical problems.
- `scripts/check_submission.py` -- looks up each entry a pull request adds and reports stars, licence, last push, archived state, repo age, and whether the repository holds an implementation or only a registry manifest.
- `scripts/staleness_report.py` and a monthly `health.yml` workflow that rewrites one tracking issue with everything that has rotted.
- `submission-check.yml` workflow gating new entries, with a `maintainer-override` label for judgement calls.
- `lychee.toml` so the link check can fail the build without being flaky.
- An issue template for reporting a dead, moved, or abandoned entry.
- 181 entries, each confirmed by a live API call: not archived, not a fork, licence detectable, pushed within 180 days, and either 150+ stars or the vendor's own official server. Among them the official Go, C#, Rust, PHP, Swift, Kotlin and Ruby SDKs, MCP Apps, MCP Bundles, the conformance suite, Langflow, OpenHands, OpenAI Agents SDK, Google ADK, Pydantic AI, mcp-go, mcp-use, Spring AI, Jenkins, HashiCorp Vault and Firebase.
- The Clients table grew from 8 rows to 23, and its `MCP Support` column now reports which protocol primitives each client actually implements, taken from that client's own documentation rather than assumed.

### Changed

- The link check now **fails** on a broken link. It previously ran with `fail: false`, so six 404s sat on `main` while CI stayed green.
- `CONTRIBUTING.md` documents all 21 categories (it listed 10), states what is not accepted, and requires affiliation disclosure.
- `SECURITY.md` covers the real risk for a list of MCP servers: a malicious entry is a supply-chain problem, since an MCP server runs with the user's files and credentials.
- The README header states the curation policy instead of implying it.

### Removed

- 23 entries: 6 dead links, 6 archived upstreams, 2 repositories containing only a README and registry manifests, 8 from a single-account batch submission, and duplicate rows for Playwright, Figma Context, Firecrawl, Vercel mcp-handler, Claude Mobile, MCP Registry and Graphiti.
- `.github/pull_request_template.md`. Both case variants were committed, so GitHub saw two templates.

### Fixed

- 81 alphabetical-order violations across all 21 tables.
- 7 over-length or uncapitalised descriptions, and a markdown link nested inside a description cell.
- The MCP GitHub Discussions link, which pointed at an org-level URL that 404s.

## [1.0.0] - 2026-03-16

- Add PR template for submitting new MCP servers

## [0.1.0] - 2026-03-04

- Initial awesome list with 50+ MCP servers across 10 categories
