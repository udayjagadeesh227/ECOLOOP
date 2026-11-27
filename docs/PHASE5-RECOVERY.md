# Phase 5 application database recovery

The pre-migration archive is `%LOCALAPPDATA%\EcoLoop\Recovery\phase5-20261126T184548Z\ecoloop-public.dump`. It was written on 26 November 2026 at 18:46:13 UTC. The archive is 75,935 bytes. Its SHA-256 is `37083dd5091b725197d20f85a092a85575e32c37e134cf643a0bdf868fef305b`.

## Coverage

PostgreSQL 17.12 `pg_dump --format=custom --schema=public` captured all 25 application tables and `_prisma_migrations`. This includes household and collector profiles, wallet and ledger rows, custom types, constraints, indexes, RLS settings, policies present at backup time, object ownership and applicable grants. The dump and the live comparison used the same exported, repeatable-read snapshot. The backup directory is outside Git and restricts filesystem access to the current Windows account. The archive itself contains private application data in recoverable form. Keep the folder private.

Supabase Auth users, identity-provider records, credentials, managed schema definitions, global roles and role memberships, platform configuration, and Storage object files are outside this archive. Restoring application profiles does not recreate their Auth accounts. Schema grants reference role names. The accompanying SQL creates inert role names for a disposable local restore. A hosted recovery needs the appropriate Supabase-managed roles, Auth project and identities. This archive represents one point in time and resides on this computer.

## Rehearsal result

The first rehearsal encountered the bootstrap schema name conflict. On 27 November 2026 the retry verified the original archive checksum, the loopback server address and port, PostgreSQL version and disposable data directory. The bootstrap schema contained no relations or blocking dependencies. Renaming it allowed the entire archive to restore in a single transaction with exit-on-error enabled.

| Comparison against the backup snapshot | Result |
| --- | --- |
| Row counts and complete row fingerprints across 25 application tables and Prisma migration history | Matched, including both migration records, every wallet balance and the reward ledger |
| Columns, constraints and indexes | Matched all 130 columns, 66 constraints and 58 indexes |
| Relation ownership, RLS enablement and forced-RLS settings | Matched across 26 tables; all 25 application tables retained RLS |
| RLS policies and relation and column grants | Matched, including zero explicit RLS policies, 320 relation privilege entries and zero column grants |
| Schema permissions | The original isolated restore lacked one of seven entries. Granting schema USAGE to PUBLIC without grant option in the disposable cluster reproduced the recorded fingerprint. |
| Default privileges and enum definitions | All 72 default privilege entries and 21 enum values matched. |

The original backup passed full recovery verification. A subsequent read-only live comparison detected changed household data. A fresh archive was captured at the location above. The explicit schema grant is a local restoration step. Supabase permissions are preserved during integration. Local role placeholders are NOLOGIN and do not reproduce hosted authentication, global role attributes or inherited memberships.

## Rehearse recovery

**Integration result, 27 November 2026 (IST).** The refreshed archive restored successfully on isolated PostgreSQL 17.12 with all data and catalog fingerprints matching, including all seven schema grants. A final read-only comparison matched the live database to this refreshed archive immediately before deployment. Together with the local schema grant below, the archive provides a rehearsed recovery path for the application schema.

Prisma deployed only `20261126000000_gamification` and reported up-to-date status. All pre-existing application rows and values, four Auth users and four identities were preserved. Both wallets retained zero balances. The unmatched household profile was preserved. All 25 application tables retained RLS and browser roles had zero direct application table grants. Demo setup added one target, six achievement definitions and three products. No bonus or achievement awards were generated; a second execution reproduced every row fingerprint. Prisma 7.10.1 validation and generation, workspace typechecking, production build, all 11 isolated tests and local frontend, API and proxied health checks passed.

Use a fresh, empty PostgreSQL 17 cluster bound to loopback. These commands use the portable binaries under the current user's LocalAppData. Run them in PowerShell. Choose an unused local port. Keep the restore directory inside the protected backup folder. The password prompts are for a new **local** test account.

```powershell
$tools = Join-Path $env:LOCALAPPDATA 'EcoLoop\Tools\postgresql-17.12-2\pgsql\bin'
$backup = Join-Path $env:LOCALAPPDATA 'EcoLoop\Recovery\phase5-20261126T184548Z'
$dump = Join-Path $backup 'ecoloop-public.dump'
$cluster = Join-Path $backup ('rehearsal-' + [Guid]::NewGuid().ToString('N'))
$port = 55432
$expected = ((Get-Content -LiteralPath (Join-Path $backup 'SHA256SUMS')) -split '\s+')[0]
if ((Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash -ne $expected) { throw 'Archive checksum differs.' }
& "$tools\initdb.exe" -D $cluster -U postgres -A scram-sha-256 -W --encoding=UTF8 --locale=C
if ($LASTEXITCODE) { throw 'Local cluster initialization failed.' }
& "$tools\pg_ctl.exe" -D $cluster -l "$cluster\recovery.log" -o "-h 127.0.0.1 -p $port" -w start
if ($LASTEXITCODE) { throw 'Local server startup failed.' }
try {
  & "$tools\psql.exe" -X -h 127.0.0.1 -p $port -U postgres -d postgres -W -v ON_ERROR_STOP=1 -f "$backup\isolated-roles.sql"
  if ($LASTEXITCODE) { throw 'Local role preparation failed.' }
  $prepare = @'
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_depend WHERE refclassid = 'pg_namespace'::regclass AND refobjid = 'public'::regnamespace AND deptype <> 'p') THEN
    RAISE EXCEPTION 'Bootstrap schema contains objects';
  END IF;
  ALTER SCHEMA public RENAME TO restore_bootstrap_empty;
END
$$;
'@
  & "$tools\psql.exe" -X -h 127.0.0.1 -p $port -U postgres -W -d postgres -v ON_ERROR_STOP=1 -c $prepare
  if ($LASTEXITCODE) { throw 'Local bootstrap schema preparation failed.' }
  & "$tools\pg_restore.exe" --exit-on-error --single-transaction -h 127.0.0.1 -p $port -U postgres -W -d postgres $dump
  if ($LASTEXITCODE) { throw 'Local restore failed.' }
  & "$tools\psql.exe" -X -h 127.0.0.1 -p $port -U postgres -W -d postgres -v ON_ERROR_STOP=1 -c "GRANT USAGE ON SCHEMA public TO PUBLIC"
  if ($LASTEXITCODE) { throw 'Local schema grant restoration failed.' }
  # Check table counts, migration history, wallets, ledger, constraints, indexes,
  # policies and grants locally before ending the rehearsal.
} finally {
  & "$tools\pg_ctl.exe" -D $cluster -m fast -w stop
}
```

`verification.json` alongside the archive holds the pre-migration counts and comparison fingerprints. `SHA256SUMS` records the archive digest. A successful automated rehearsal adds `restore-verified.txt`. Keep diagnostics, manifests and restored clusters in the restricted directory. For an actual recovery, rehearse into a separate database, reconcile changes since the snapshot and obtain separate approval before any live cutover.
