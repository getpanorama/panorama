## What changes and why

Related issue:

## Checklist

- [ ] Every commit has a `Signed-off-by` line (`git commit -s`; see CONTRIBUTING.md)
- [ ] `npm test`, `npm run data:validate`, `node scripts/check-spdx.mjs` and `git diff --check` pass (docs only: `node --test tests/documentation.test.mjs` after `npm run build`)
- [ ] I did not edit snapshots, hashes or generated files by hand
- [ ] New data: source, terms, attribution, redistribution rights and date checked are described (leave unchecked if no data changed)
- [ ] I updated the documentation and `CHANGELOG.md` (and `docs/VERSIONING.md` if the API or a schema changed)
- [ ] No secrets, personal data or local paths
