# Data freshness notes

Readers need to know how current a dataset is before they rely on it for analysis or reporting.

## Record for each update

- The source name and the date the source was retrieved.
- The period the data covers, including the time zone where relevant.
- Known delays, missing regions, or partial records.
- The schema or dataset version used for the export.
- A short note on what changed since the previous release.

## Flag stale data

Mark a dataset as stale when its expected update window has passed. Keep the previous version available, but make the status visible wherever the data is listed or downloaded.

## Communicate corrections

When a value is corrected, record the reason and the affected period. Avoid silent replacements that make earlier analysis impossible to reproduce.
