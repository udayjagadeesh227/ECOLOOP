# Known security issues

## GHSA-7589-6fvf-x4pw: Effect `Schema.TemplateLiteral` ReDoS

- **Previously affected resolution:** `effect@3.20.0`.
- **Affected versions:** Effect versions `<=3.22.0`.
- **Patched version:** `3.22.1`.
- **Upstream dependency pin:** `prisma@7.10.1` → `@prisma/config@7.10.1` → `effect@3.20.0`.
- **Advisory:** [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw).

The advisory describes regular-expression denial of service when certain Effect `Schema.TemplateLiteral` schemas decode attacker-controlled, non-matching input. The project’s npm audit reports the same high-severity advisory through `effect`, `@prisma/config`, and `prisma`; these are dependency-chain findings for one advisory.

## Remediation status

Phase 6B overrides the exact upstream Effect pin with `3.22.1`. The registry-generated tarball resolution and integrity are recorded in the lockfile. A clean workspace install reproduced the fixed version. Both npm audits report zero high findings, and Prisma validation, Client generation and the application regressions passed with the patch. npm ls may flag the patched resolution against the upstream pin. Revisit the override once Prisma ships the patch and an upgrade is approved.

## Remaining risks

React Router 7.18.7 resolves the two previously reported moderate advisories. Full and production npm audits now report zero findings. Keep the Effect override until Prisma supports a fixed upstream dependency, and review the [Phase 6B readiness checklist](PHASE6B.md) before production.
