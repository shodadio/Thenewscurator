# Security

## Reporting a vulnerability

This repository is public, so a flaw belongs in a private report rather than an issue:
[Report a vulnerability](https://github.com/shodadio/Thenewscurator/security/advisories/new),
also under **Security → Report a vulnerability** in the repository's Security tab.

Say what the flaw is, how to reproduce it and what you expected instead. A short
reproduction, or the request that shows it, is worth more than a long report.

Do not paste a real key. The deployment's key stays on the server, and a reader's own
key stays in that reader's browser. If a report must show one, use a throwaway key.

## What happens next

This is a one-person project, so there is no fixed response time. A confirmed flaw is
fixed on a branch and lands through a pull request; the advisory closes when the fix
is merged.

## Scope

The app has no accounts and keeps each reader's data in their own browser. The server
holds no reader data. A flaw in a newsroom's site, or in a service a reader brings a
key for, belongs to that service.
