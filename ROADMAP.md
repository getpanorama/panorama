# Roadmap

What comes next for Panorama, and why. This is a plan, not a promise of dates: priorities change with what people ask for and use. To suggest something, start a conversation in [Ideas](https://github.com/getpanorama/panorama/discussions/categories/ideas), where you can also vote on other people's ideas, or open a [dataset request](https://github.com/getpanorama/panorama/issues/new?template=dataset-request.yml).

## What Panorama is

The stable facts about the world that software needs, offline, versioned and verifiable: countries, their divisions and places, names, flags, codes and time zones. Brazil is the first region covered in depth, linked to that core. Panorama grows deeper in this core before it grows wider.

The datasets sit in three layers:

- **Core, the world:** `global/*`. Every other dataset links to it.
- **Regions:** Brazil (`brazil/area-codes`, and the PTAX rates at `economics/ptax`) and, in time, other regions when someone asks for one. Each record points to a core country or division.
- **Extras:** the European regional population and the weekly trends. They predate this rule and stay, but nothing like them is added.

## Principles that don't change

- Free and open source, with the code under Apache-2.0.
- Offline: no query goes to the network, and there is no server or API key.
- Every value has a source, license, date and hash, and no source gets in without confirmed terms.
- Lightweight, with no runtime dependencies.
- No telemetry, no paid plan and no hosted service.

## Now

- Reliability first: fixing what people and audits find in the package, the command line and the MCP server, and checks that catch whole kinds of mistakes in each data update.
- Examples that solve real problems, in TypeScript, Python and R, many of them written with the community ([good first issues](https://github.com/getpanorama/panorama/labels/good%20first%20issue)).
- The documentation site, generated from each release.

## Under consideration

- **Browser explorer:** a static page on GitHub Pages to look up the data without installing anything, and without a server.
- **Changes between versions:** show what was added, removed or changed in a dataset from one version to the next.
- **Python package:** today Python reads the spreadsheets attached to each release; a dedicated package only if there is demand.

## How a new dataset gets in

A dataset proposal is reviewed in public, in the issue or the discussion, against these criteria:

- The source is official and its terms allow redistribution, confirmed at the source itself.
- Updates are reproducible by an importer, with a hash and an import date.
- The records have a schema, a key and integrity tests.
- Its size fits in the package without weighing on people who don't use it.
- There is real use: someone needs it and explains what for.
- It links to the core by key: each record points to a Panorama country, division or place.
- It changes slowly enough for a versioned snapshot: at most monthly, or its past values are official and never change, like a past exchange rate.
- It fits in a layer: the world core or a region. If it fits in neither, it does not get in, however good the source.

## Not planned

- Real-time data or a hosted API: Panorama is a versioned, offline snapshot.
- Sources with unclear licenses, however popular.
- Standalone statistics (indicators, rankings, surveys) that do not link to the core.
- More weekly signals like trends: a snapshot is old the day it ships.
