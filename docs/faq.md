# Frequently asked questions

## Does Panorama need network access at runtime?

No. The datasets ship with the package, so country, city, time zone and
currency lookups work offline. Exchange rates are the exception in one
respect: they come from bundled snapshots, so they reflect the snapshot
date rather than a live feed. Check the exchange rate metadata when the
freshness of a rate matters.

## Which JavaScript runtimes are supported?

Node.js 18.20 or later is supported for ESM `import`. CommonJS `require`
needs Node.js 20.19 or later, or 22.12 or later, because it relies on
Node's require of ES modules. Bun and Deno are covered by the test suite.
Browsers are supported through a bundler such as Vite, webpack or esbuild.
There is no CDN build or browser global. The package includes TypeScript
declarations. See [public-api.md](./public-api.md) for the full runtime
notes.

## How do I keep my bundle small?

Import from the narrow entry point you need instead of the package root.
For example, import country helpers from `@getpanorama/panorama/countries`
and currency helpers from `@getpanorama/panorama/currencies`. Each entry
point is tree-shakeable, so bundlers can drop the datasets you do not use.

## Why did a lookup return `undefined`?

Lookups return `undefined` when the code or identifier is not recognised.
Check that you passed the code in the format the function expects, for
example an ISO alpha-2 code for `getCountry` or an IANA name such as
`Europe/London` for time zone helpers. Codes are case sensitive in some
helpers, so prefer the documented casing.

## How current is the data, and where does it come from?

Each dataset records its sources and provenance. See
[data-trust.md](./data-trust.md) for how sources are chosen and checked,
and [VERSIONING.md](./VERSIONING.md) for how data updates are released.

## How do I report incorrect data?

Open an issue with the record you expected, the value Panorama returned,
the package version, and a source that supports the correction. A source
link makes data fixes much easier to verify and merge.

## Troubleshooting

Before reporting a problem, check the README and `docs/` for the current
entry points, then search existing issues. Include the package version,
runtime version, bundler if any, import path, exact error text and a
minimal code sample.

If types are missing, confirm you imported from a typed entry point, that
TypeScript can resolve the package exports, and that your
`moduleResolution` setting matches the README guidance.

If a module is not found, confirm the package is installed, check the
import path against the README, and clear stale bundler caches.

If time zone offsets differ between environments, compare the Node and
ICU versions in each environment, as offset calculations can depend on
the runtime data.

## Support

For usage questions, open an issue with a minimal reproduction. For data
corrections, include the identifier queried, the value returned, the
value expected and a source. For security issues, follow the process in
the repository security policy rather than opening a public issue.
