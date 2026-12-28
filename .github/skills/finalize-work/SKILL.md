---
name: finalize-work
description: Mandatory end-of-work clean-up (code formatting and auto-fixes for back-end .NET and front-end TypeScript). Run `scripts/finalize.ps1` after the last code change and BEFORE any build, lint or test run (verify-build-and-test) and before reporting a task as done.
---

# Finalize work

Always run `scripts/finalize.ps1` (repo root) once you have made your last code change, **before** `scripts/verify.ps1` or any other build/test command. Formatting afterwards would change the files that were just tested.

```powershell
.\scripts\finalize.ps1              # line endings + BE + FE
.\scripts\finalize.ps1 -Target be   # line endings + .NET (dotnet format whitespace + style, honours .editorconfig)
.\scripts\finalize.ps1 -Target fe   # line endings + front-end (prettier --write, then eslint --fix)
.\scripts\finalize.ps1 -Check       # change nothing, fail if something is unformatted
```

## Order of the end of every task

1. Finish the code, tests, docs.
2. `.\scripts\finalize.ps1` (rewrites files, so run it once, after the last edit).
3. `.\scripts\verify.ps1`, scoped (`-Filter`, `-FeFilter`, `-Quick`). The full run only when the user asks for it.
4. If verify makes you edit code, run finalize again, then re-run the failing scope.

## Notes

- It only touches formatting, line endings (the repo is CRLF; files created with LF are converted) and auto-fixable lint, never behaviour. EF migrations are skipped by their own `.editorconfig` and by the line-ending step.
- It does not replace lint/build/test; those are `verify.ps1`.
- To add a clean-up step (generator, snapshot refresh, ...), add it to `Invoke-Backend` or `Invoke-Frontend` in the script, so every future task gets it automatically.
- Use the powershell tool in sync mode with `initial_wait` of 180 or more.
