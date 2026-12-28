---
name: verify-build-and-test
description: Fast way to build, lint and test this repo (back-end .NET + front-end Vite/Vitest) with quiet output and scoped filters. Use whenever you need to run `dotnet build/test`, `npm run lint/build/test`, check the Definition of Done, or verify a change, instead of running raw commands.
---

# Verify build and tests

Use `scripts/verify.ps1` (repo root) instead of running raw `dotnet`/`npm` commands. It prints one PASS/FAIL line per step with timings and, for a failing step, the names of the failed tests followed by its last 80 lines. It works in Windows PowerShell 5.1.

## Inner loop (while coding): scope everything

```powershell
# BE: only the tests you touched (about 5 s instead of about 70 s for the full unit suite)
.\scripts\verify.ps1 -Target be -Filter "FullyQualifiedName~ResetPassword"
# BE: tests only, right after a successful build
.\scripts\verify.ps1 -Target be -NoBuild -Filter "FullyQualifiedName~ResetPassword"
# FE: tsc + eslint + unit tests limited to a path or name pattern (path must exist for eslint)
.\scripts\verify.ps1 -Target fe -FeFilter "src/features/SignIn"
# Both in parallel, scoped
.\scripts\verify.ps1 -Target all -Quick -Filter "FullyQualifiedName~Password" -FeFilter "src/features/SignIn"
```

- `-Filter` is a `dotnet test --filter` expression (BE unit tests only). With a filter the architecture tests are skipped.
- `-FeFilter` is a file/dir path passed to eslint and a pattern passed to vitest. With it, the production build is skipped.
- `-Quick` skips `npm run build` (slowest FE step).
- `-FeBrowser` also runs the FE **browser tests** (components, scenes, hooks with MSW in headless Chromium, several minutes). **Only when the user asks for it.** By default only the FE **unit tests** run (`*.unit.test.ts`, plain Node, about 15 s).

## Full run: only when the user asks

Don't run it on your own, not even before reporting a task as done: the user asks for it at their checkpoints. Finish a task with scoped runs that cover what it touched (`-Filter` for its back-end tests, `-FeFilter` for its front-end folders). Never run Playwright (`-FeBrowser`, `npm run test:browser`, `npm run verify:csp`) unless the user asks for it at that point.

```powershell
.\scripts\verify.ps1          # BE build + unit + architecture tests, FE tsc + lint + unit tests + production build, in parallel
```

Reference timings on this machine: BE build about 45 s, BE unit tests about 65 s, architecture tests about 25 s, FE tsc about 10-40 s, FE unit tests about 15 s, FE build about 30 s; a full run takes about 2-3 minutes. The FE browser tests (`-FeBrowser`, only on request) take 3-4 minutes more and can fail on timing when the machine is busy.

## Tips

- Run long runs with the powershell tool in sync mode with `initial_wait` of 300-600.
- After a failure fix, re-run only the failing scope (`-Filter` / `-FeFilter`), then one full run at the end.
- The FE production build also runs `scripts/check-build.mjs`; `npm run verify:csp` (Playwright: only when the user asks) (in `VanaCosmin.Family.FE`) additionally checks the production CSP when a change touches CSP, workers or build output.
- EF migrations: `dotnet ef migrations add <Name> -p VanaCosmin.Family.Persistence -s VanaCosmin.Family.Api` from `VanaCosmin.Family/` (see `.github/instructions/data-access.instructions.md`).
