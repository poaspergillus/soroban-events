# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security vulnerability.

Report it privately through
[GitHub private vulnerability reporting](https://github.com/poaspergillus/soroban-events/security/advisories/new)
for this repository. Include a description of the issue, steps to
reproduce it, and the affected version.

You can expect an initial response within a few days. Please give the
maintainer a reasonable window to fix the issue before disclosing it
publicly.

## Supported versions

Security fixes are applied to the latest published 3.x release on npm.
Older major versions are not maintained.

## Scope notes

`soroban-events` is a client library: it talks to a Soroban RPC endpoint
you configure and processes the events it returns. Treat RPC responses as
untrusted input, keep RPC credentials and private keys out of issues,
fixtures and logs, and pin the library version in production deployments.
