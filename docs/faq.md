# Frequently asked questions

## Does Panorama need network access at runtime?

No. The datasets ship with the package, so country, city, time zone and
currency lookups work offline. Exchange rates are the exception in one
respect: they come from bundled snapshots, so they reflect the snapshot
date rather than a live feed. Check the exchange rate metadata when the
freshness of a rate matters.

## Which JavaScript runtimes are supported?

Panorama targets Node.js 20 and later, and it also works in browsers,
Bun, Deno and edge runtimes. The package ships both ESM and CommonJS
builds and includes TypeScript declarations.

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
