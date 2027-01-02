# Frequently asked questions

## Does Panorama work offline?

Yes, for data lookups. The published package contains the data files, so once the package is installed, lookups run locally and do not call a Panorama API or any other network service. Network access is only needed to install or update the package. The datasets themselves are generated from external sources, and the refresh step that rebuilds them does fetch those sources, but that is maintainer tooling and not something an installed package does at runtime.

## Which JavaScript runtimes are supported?

The package is ESM only, with no CommonJS build. Node 18.20 or later is supported for ESM `import`, and `require` works on Node 20.19 or later and 22.12 or later through Node's require of ES modules. Bun, Deno and browsers work through a bundler such as Vite, webpack or esbuild; Cloudflare Workers has a size note. There is no CDN build or browser global. See [public-api.md](./public-api.md) for the full runtime notes.

## How do I keep my bundle small?

Import from the narrow subpath you need. The root `@getpanorama/data` export only exports the catalog (`listDatasets`, `getDataset` and `getSchemaCatalog`) and loads no data, while `@getpanorama/data/all` re-exports every dataset, so a bundler cannot tree-shake it. For example, use `@getpanorama/data/global/countries` for countries and `@getpanorama/data/economics/ptax` for PTAX rates. There is no currencies subpath, as currencies are on the country records in the `currencies` field. The full subpath list is in [public-api.md](./public-api.md).

## How do I look up a country?

Use `getCountry("BR")` from `@getpanorama/data/global/countries`. It also takes alpha-3 and numeric codes. The country records include a `timeZones` field with IANA time zone names. There are no separate time zone helper functions and no offset calculation.

## How current is the data, and where does it come from?

Each dataset records its sources and provenance. See [data-trust.md](./data-trust.md) for how sources are chosen and checked, and [VERSIONING.md](./VERSIONING.md) for how data updates are released and what counts as a breaking data change.

## How do I report incorrect data?

Open an issue with the record you expected, the value Panorama returned, the package version, and a source that supports the correction. A source link makes data fixes much easier to verify and merge.

## Troubleshooting

Before reporting a problem, check the README and `docs/` for the current entry points, then search existing issues. Include the package version, runtime version, bundler if any, import path, exact error text and a minimal code sample.

If a module is not found, confirm the package is installed and check the import path against the subpaths in [public-api.md](./public-api.md).

## Support

For usage questions, open an issue with a minimal reproduction. For data corrections, include the identifier queried, the value returned, the value expected and a source. For security issues, follow the process in the repository security policy rather than opening a public issue.
