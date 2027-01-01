# Versioning policy

## Code and data have separate versions

- The package version follows Semantic Versioning (`MAJOR.MINOR.PATCH`). Since `1.0.0` the API is stable: a breaking change only comes in a new MAJOR version, with a migration note in the changelog. (Before `1.0.0`, breaking changes bumped the MINOR version.)
- Each dataset has its own `datasetVersion`, `contentSha256`, reference period and import date. Updating data does not mean changing the code.
- Record both versions. The hash identifies the normalized content; it does not certify the source or the permission to use it.

## What changes each part

- **MAJOR:** removal of, or a breaking change to, functions, types, subpaths, return formats, stable identifiers, units, schemas or field meaning.
- **MINOR:** backward-compatible additions to the API, a new subpath or dataset, an optional field, or a compatible tool.
- **PATCH:** a fix with no contract change. A data fix without a schema change bumps the dataset's patch version and changes its hash.
- A change to a dataset's schema, meaning, identifiers, units or compatibility rules bumps its minor or major version, depending on the impact, with a documented migration.
- Published snapshots are immutable. Fixes produce a new version.

In 1.x, a country that functions such as `loadCities` or `getAdministrativeDivisions` cannot resolve gives `[]`; 2.0 will throw a `RangeError` instead, so that a swapped or misspelled argument is not read as "no results".

## Compatibility

Supported runtimes: Node.js 18.20 or later with `import`, and `require()` from Node.js 20.19 on the 20.x line or 22.12 and later (through each subpath's `default` condition, which points at the same ES modules); Bun, Deno and browsers through a bundler. CI runs the installed package on the oldest of those versions. Raising the minimum is announced in the changelog.

Release candidates use pre-release suffixes (`-alpha.N`, `-rc.N`). Removed IDs go through deprecation and a migration table, unless the law or a license requires removal. Since `1.0.0`, deprecated functions and fields keep working until the next major version; see the [changelog](../CHANGELOG.md).

## Withdrawing a dataset over unresolved rights

If a dataset's redistribution terms cannot be confirmed at the official source, it is withdrawn from the distribution in the next version, even if that removes a subpath (`@getpanorama/data/labor`, in the case of ILOSTAT). It is announced in the changelog and, because a license requires it, does not wait for a new MAJOR version. Versions already published stay available; marking them with `npm deprecate` is a separate decision, made after an impact analysis.
