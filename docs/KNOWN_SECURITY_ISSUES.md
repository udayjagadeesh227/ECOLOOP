# Known security issues

## GHSA-7589-6fvf-x4pw: Effect `Schema.TemplateLiteral` ReDoS

- **Affected dependency in this project:** `effect@3.20.0`.
- **Affected versions:** Effect versions `<=3.22.0`.
- **Patched version:** `3.22.1`.
- **Dependency chain:** `prisma@7.10.1` → `@prisma/config@7.10.1` → `effect@3.20.0`.
- **Advisory:** [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw).

The advisory describes regular-expression denial of service when certain Effect `Schema.TemplateLiteral` schemas decode attacker-controlled, non-matching input. The project’s npm audit reports the same high-severity advisory through `effect`, `@prisma/config`, and `prisma`; these are dependency-chain findings for one advisory.

## Remediation status

The project temporarily retains `effect@3.20.0` while keeping Prisma, Prisma Client, and the PostgreSQL adapter at `7.10.1`. An npm override for Effect `3.22.1` was attempted at the workspace root. Lockfile-only installation, a targeted Effect lockfile update, and a normal install did not produce a resolved `3.22.1` dependency. Those attempts were not retained; the override was removed and the manifest, lockfile, and installed dependency tree were restored to the existing Prisma 7.10.1 dependency resolution.

Do not run `npm audit fix --force`: its suggested fix is a Prisma downgrade, which is not approved for this project.

## Risk and production restriction

The current dependency is within the advisory’s affected range, so the vulnerability remains unresolved. The dependency arrives through Prisma’s configuration/tooling package. Whether the vulnerable code is reachable in EcoLoop’s deployed API runtime has not been established; it must not be assumed safe or unreachable solely because the chain includes Prisma tooling.

**EcoLoop must not be deployed to production while this issue remains unresolved.** Before production deployment, review the current Prisma release and dependency chain, apply a vendor-supported or otherwise verified fix, regenerate and review the lockfile, confirm the resolved Effect version is at least `3.22.1`, rerun the security audit and Prisma/application checks, and document the outcome here.
