# Troubleshooting

Panorama provides offline, typed and sourced data for countries, cities, time zones and exchange rates in JavaScript and TypeScript. This guide lists first checks when imports, types or data look wrong.

## Before you report a problem

Check the README and `docs/` for the current entry points, then search existing issues. Include the package version, Node version, bundler or runtime, import path, exact error text and a minimal code sample.

## FAQ

### Does Panorama need network access at runtime?

No. The datasets are bundled for offline use. Network access is only needed to install the package or update it.

### Why are types missing for a dataset?

Confirm you imported from a typed entry point, that TypeScript can resolve the package exports, and that your `moduleResolution` setting matches the README guidance.

### A country, city or time zone looks wrong

Include the identifier you queried, the value Panorama returned, the value you expected and a source for the expected value. Data corrections are easier to review with a primary source.

### An exchange rate looks stale

Note the currency pair, rate date and package version. Exchange rates change often, so check the dataset date in the release you installed before reporting a bug.

## Support

For usage questions, include a minimal reproduction. For data corrections, include the source. For security problems, follow `SECURITY.md` instead of posting details in a public issue.

## Common problems

### Module not found

Confirm the package is installed, check the import path against the README, and clear stale bundler or TypeScript caches after upgrading.

### Bundle size is larger than expected

Import only the datasets you need where the package offers separate entry points, and check whether your bundler is tree shaking the JSON data as expected.

### Time zone offsets differ between environments

Compare the Node and ICU versions in each environment. Offset calculations can depend on the runtime time zone database.

### Tests fail after a data update

Run the failing dataset test on its own, check whether a source changed the underlying value, and include the dataset name and first assertion failure in your report.
