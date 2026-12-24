# Governance

Panorama has one maintainer today, who reviews and merges pull requests, publishes releases, and decides on data, licensing and security. Anyone who opens an issue or a pull request is a contributor, and is welcome ([CONTRIBUTING.md](CONTRIBUTING.md)).

## How decisions are made

Ideas and dataset proposals are discussed in public, in issues and [Discussions](https://github.com/getpanorama/panorama/discussions). The maintainer decides, guided by the principles in the [roadmap](https://github.com/getpanorama/panorama/blob/main/ROADMAP.md): a source gets in only after its terms are confirmed at the official source. Changes to this document, `.github/` or the check scripts start with a discussion issue.

## How the repository is protected

Every change, including the maintainer's, arrives by pull request and is squash-merged onto a linear `main`. The rulesets in `.github/rulesets/` require the checks `Node 22.12.0`, `Node 22.x`, `Node 24.x`, `dco`, `leak-scan`, `secrets`, `package-content`, `export-integrity`, `protected-paths` and `dependency-review`; nobody, not even the administrator, can bypass them, force-push, or move or delete a release (`v*`) or export (`export-*`) tag. The scan scripts run from the base commit, so a pull request cannot weaken the checks that judge it, and `protected-paths`, which always runs from `main`, asks for another person's approval when a pull request changes the checks, `.github/`, the licenses, `package.json` or a dataset manifest. Pull requests from maintainers (organization members, or `admin`/`maintain` roles) pass it with a warning, so the organization is kept to maintainers. Because a pull request could add a job named like a required check, every change to `.github/` is read by a person before merging, and workflows from outside contributors run only after approval. A Dependabot pull request is exempt from the DCO by the account that opened it, never by the commit author.

While there is a single maintainer, the second-approval ruleset (`.github/rulesets/main-review.json`) is kept in the repository but not enabled, and the `@getpanorama/maintainers` team that CODEOWNERS names is created when a second maintainer joins; both take effect then. CI, DCO and the scans are never skipped. Until then, the maintainer merges their own pull requests, and never someone else's without reading it, nor a change to `LICENSE`, `NOTICE`, `LICENSES/`, `DATA-LICENSES.md` or `datasets/` without an issue. GitHub Actions accepts only actions pinned to a full commit SHA, from GitHub or the two setup actions the CI uses.

## Releases and security

A release is a tagged commit on `main`, published to npm by the `publish.yml` workflow after every check: manual trigger, an `npm-publish` environment with a required approver, and trusted publishing with provenance, with no stored token. Versions with problems are deprecated with `npm deprecate`, never removed. Vulnerabilities follow [SECURITY.md](SECURITY.md); secrets never enter the repository.
