# Past incidents

The `Past incidents` section lists incidents recorded as GitHub issues labelled `status`.

## Sub-features

- `incidents-empty` shows an empty state when there are none.
- `incidents-list` lists incidents with dates.

## How to get to it (user POV)

- Scroll to `Past incidents`.

## Driving it with verify-web

- `$V browser goto /`; `$V browser text '#incidents'`; screenshot `incidents-01`.

## Gotchas

- The verification build passes `--issues []`, so only the empty state is exercised locally. To verify real incidents, build with `--issues <file>` containing GitHub issues JSON and serve that output manually.
