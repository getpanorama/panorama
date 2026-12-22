# Roadmap

[Português](ROADMAP.md) · **English**

What comes next in Panorama, and why. It is a plan, not a promise of dates: priorities change with what people ask for and use. To suggest something, start a conversation in [Ideas](https://github.com/getpanorama/panorama/discussions/categories/ideas), where you can also vote on other people's ideas, or open a [data issue](https://github.com/getpanorama/panorama/issues/new?template=data.md).

## Principles that do not change

- Free and open source, with the code under Apache-2.0.
- Offline: no query goes to the network, and there is no server or API key.
- Every piece of data with source, licence, date and hash, and no source without confirmed terms.
- Light and without runtime dependencies.
- No telemetry, no paid plan and no hosted service.

## Now

- Complete documentation in English: command line guide, data sources and licences.
- Examples of real problems, in TypeScript and in Python.

## Under evaluation

- **Explorer in the browser:** a static page on GitHub Pages to look up the data without installing anything, with no server.
- **Differences between versions:** show what was added, removed or changed in a dataset from one version to another.
- **Python package:** today Python reads the package's CSVs and JSON; a dedicated package only if there is demand.
- **Spreadsheets out of the npm package in 1.0:** they would stay in the GitHub Release, and the package would be smaller.

## How a new dataset gets in

A dataset proposal is evaluated in public, in the issue or the discussion, by these criteria:

- The source is official and its terms allow redistribution, confirmed at the source itself.
- Updates are reproducible by an importer, with a hash and an import date.
- The records have a schema, a key and integrity tests.
- The size fits in the package without weighing on those who do not use the dataset.
- There is real use: someone needs it and explains what for.

## Not planned

- Real-time data or a hosted API: Panorama is a versioned, offline snapshot.
- Sources with uncertain licences, however popular.
