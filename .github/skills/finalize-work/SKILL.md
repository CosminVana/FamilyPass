---
name: finalize-work
description: Code formatting and auto-fixes for back-end .NET and front-end TypeScript (`scripts/finalize.ps1`). Run ONLY when the user explicitly asks for it, usually before a commit. Never run it on your own at the end of a task.
---

# Finalize work

Run `scripts/finalize.ps1` (repo root) **only when the user explicitly asks for it at that point**, usually before a commit. It takes minutes and adds no functional value, so it isn't part of finishing a task.

```powershell
.\scripts\finalize.ps1              # line endings + BE + FE
.\scripts\finalize.ps1 -Target be   # line endings + .NET (dotnet format whitespace + style, honours .editorconfig)
.\scripts\finalize.ps1 -Target fe   # line endings + front-end (prettier --write, then eslint --fix)
.\scripts\finalize.ps1 -Check       # change nothing, fail if something is unformatted
```

## Order

- **Every task:** finish the code, tests and docs, then run `.\scripts\verify.ps1`, scoped (`-Filter`, `-FeFilter`, `-Quick`). Report that formatting wasn't run.
- **When the user asks for formatting:** run `.\scripts\finalize.ps1` once, after the last edit, then a scoped `verify.ps1`, because it rewrites files. The full run only when the user asks for it.

## Notes

- It only touches formatting, line endings (the repo is CRLF; files created with LF are converted) and auto-fixable lint, never behaviour. EF migrations are skipped by their own `.editorconfig` and by the line-ending step.
- It does not replace lint/build/test; those are `verify.ps1`.
- To add a clean-up step (generator, snapshot refresh, ...), add it to `Invoke-Backend` or `Invoke-Frontend` in the script, so every later run includes it.
- Use the powershell tool in sync mode with `initial_wait` of 180 or more.
