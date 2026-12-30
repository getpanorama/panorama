# Contributing

Thanks for helping. You don't need to write much code: most useful contributions are a wrong value spotted, a dataset someone needs, or a recipe that saves the next person time. Write in English or Portuguese, and ask anything in [Discussions](https://github.com/getpanorama/panorama/discussions).

## Three ways to help

- **Report a wrong record:** open a [wrong record](https://github.com/getpanorama/panorama/issues/new?template=wrong-record.yml) issue with the dataset, the record ID, the current and the correct value, and an official source.
- **Request a dataset:** open a [dataset request](https://github.com/getpanorama/panorama/issues/new?template=dataset-request.yml) saying what you need it for and where the data comes from. A source only gets in after its terms are confirmed to allow redistribution (see the [roadmap](https://github.com/getpanorama/panorama/blob/main/ROADMAP.md)).
- **Add a recipe:** a short, runnable example in [docs/recipes.md](docs/recipes.md) for a problem you solved. A test runs every recipe.

Issues labeled [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue) are small and well described.

## Fix it upstream

Panorama never edits records from a source by hand: importers read them, any correction is code listed in the manifest's `transformations`, and each snapshot has a hash. The one exception is small and documented: `br-biomes`, the biomes of each Brazilian state, is a short list compiled by hand from the official biome map (see [DATA-LICENSES.md](DATA-LICENSES.md)); report a mistake in it as an issue. Most wrong records come from the sources themselves, so the lasting fix is there:

- **Places and country details:** [GeoNames](https://www.geonames.org/) is edited by its users; sign in and correct the place.
- **Country outlines:** [Natural Earth issues](https://github.com/nvkelso/natural-earth-vector/issues).
- **Portuguese country names:** [Unicode CLDR change requests](https://cldr.unicode.org/requesting_changes).
- **European population:** [Eurostat user support](https://ec.europa.eu/eurostat/help/support).

Tell us in an issue: the next snapshot picks up the fix, and we credit you in the release notes.

## Pull requests

1. For anything large, open an issue first. Security issues go through [SECURITY.md](SECURITY.md), never a public issue.
2. Fork, branch from `main`, and set up with Node.js 22.12 or later: `npm ci` (the build and tests need it; the published package runs on Node.js 18.20 or later).
3. Sign off every commit with `git commit -s`. This is the [Developer Certificate of Origin](https://developercertificate.org/): you confirm you wrote the change or have the right to submit it. There is no CLA. Forgot? `git commit --amend -s`, or `git rebase --signoff <base>` for several commits.
4. Before pushing, run the same checks as CI: `npm test`, `npm run data:validate`, `node scripts/check-spdx.mjs` and `git diff --check`. For a change to `docs/recipes.md` or other docs only, `npm run build && node --test tests/documentation.test.mjs` (a few seconds) is enough; CI runs the rest. New JavaScript and TypeScript files start with `// SPDX-License-Identifier: Apache-2.0`; the Python examples need no header.
5. Update the docs and `CHANGELOG.md` (and `docs/VERSIONING.md` for API or schema changes), then open the pull request against `main` with a `type(scope): description` title. Keep it small, with one purpose.

By contributing, you license your work under Apache-2.0 (section 5 of the license). Data keeps the license of its source ([DATA-LICENSES.md](DATA-LICENSES.md)).

## What happens next

CI runs the tests on four Node.js versions (22.12.0, 22, 24 and 26), the DCO, leak and secret scans, the package content check and the dependency review. A maintainer reviews the change; requests for changes are normal. Once approved, the pull request is squash-merged with you as the author and your `Signed-off-by` kept. The maintainer then brings it into the next release through an audited export, and you are thanked by name in the release notes and the changelog (say so in the pull request if you'd rather not be named). On your first pull request, the CI jobs wait until a maintainer approves them (a GitHub rule for new contributors), so pending checks are normal. There is no guaranteed response time, but reviews usually come within a few days. How decisions are made is in [GOVERNANCE.md](GOVERNANCE.md).

## Rules that keep the data trustworthy

- Queries never reach the network. Importers in `sources/` are the only code that does; they write `datasets/<domain>/<id>/` (records plus a `manifest.json` with source, license, period, import date and hash), validate, and then promote the result, and their tests use mocked responses. Query modules live in `src/<domain>/`.
- Don't edit snapshots, hashes or generated files by hand (`package.json`, `package-lock.json`, `.gitignore`, `.gitattributes`, `.panorama-export.json`, `metadata/sources/catalog.json`, `schemas/`, `downloads/*.csv`, `docs/data-trust.md`). Describe the change; the maintainers regenerate them.
- Missing data is not zero: nothing is imputed, and variants from different sources are never mixed. Relate records by ID, never by name.
- No runtime dependencies. Development dependencies need a reason and a permissive license (Apache-2.0, MIT, BSD or ISC).
- No secrets or personal data in code, tests, examples or commit messages.
