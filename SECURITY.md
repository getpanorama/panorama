# Security

Panorama is a local library of snapshots and tools. It takes no credentials, offers no hosted service, and its query commands make no internet calls. The `data:update:*` scripts reach the sources declared in the manifests.

## Supported versions

The latest minor version published on npm receives security fixes.

## Reporting a vulnerability

Don't post exploitable details in a public issue. Use GitHub private reporting: [Security → Report a vulnerability](https://github.com/getpanorama/panorama/security/advisories/new). Don't include secrets, personal data or sample credentials in the report.

Include the version or commit, your environment, minimal steps to reproduce, the impact, and any known mitigation.

## In scope

- Code, importers, the CLI, and the build and check scripts.
- Data integrity: manifests, hashes and provenance.
- Wrong attribution or license for a dataset (this may require suspending the affected package). Name the dataset, the hash and the source.
- CI workflows that could leak secrets or publish without the intended review.

Out of scope: data that is out of date compared with the source, outages of third-party sources, and behavior of development dependencies with no impact on the published package.

## What to expect

These are targets, not contractual guarantees.

| Step | Target |
|---|---|
| Acknowledgement | 5 business days |
| Triage and classification | 14 days |
| Coordinated fix | up to 90 days, depending on severity |
| Public advisory | after a fixed version is available |

Disclosure is coordinated: the advisory is published as a GitHub Security Advisory, the affected version gets `npm deprecate`, and the fix is recorded in the [CHANGELOG.md](CHANGELOG.md). Reporters are credited if they wish.

## Good-faith research

Good-faith testing done in line with this policy will not be treated as a violation. Test only in your own environment, and don't access other people's data or degrade services.
