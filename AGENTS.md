# Homebrew tap

Read the [adopted common review and integration rules](https://github.com/squid-quarters/.github/blob/9efdabfe3ffe356c9bd82f7f8ef0a71ef0531b7b/REVIEW.md) before working on changes. Apply the local rules below.

Repository work uses the common tier. Casks for released applications use the
public installed-tool delivery gates.

## Cask-specific release rules

Target `main`. Follow the [cask version, checksum and install/upgrade
procedure](README.md) and the [tap verification workflow](.github/workflows/verify.yml).
Verify installation from the registered tap, upgrade with data preservation,
removal and recovery. Keep each architecture's checksum tied to the published
release. Obtain owner approval before merging a change to what users install.
