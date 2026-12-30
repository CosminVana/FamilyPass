---
name: read-sonar-findings
description: Reads the open Sonar (SonarQube Cloud) findings and the quality gate of this repo with `scripts/sonar-findings.ps1`. Use only when the user asks about Sonar, code analysis findings or the quality gate, or asks to fix or check them.
---

# Read the Sonar findings

```powershell
.\scripts\sonar-findings.ps1
```

It prints the quality gate, the analysed commit, the lines per language and every open finding with its rule and place. It only reads.

It uses the Sonar token that the user saved with `-SaveToken`. If the token is missing or expired, ask the user to run `.\scripts\sonar-findings.ps1 -SaveToken` in their own terminal. Never ask for the token in the chat, and never print it or read its file.

## Before using the result

- Compare the analysed commit with the pushed one. The "Sonar" workflow runs only on demand and analyses the pushed `main`. If the analysis is older, say so. Start a new one (`gh workflow run sonar.yml`) only if the user asks for it; it takes a few minutes. Local changes are never included.
- `cs` and `ts` must both be in the lines per language. If one is missing, that half wasn't analysed, so no findings there means nothing.

## Handling a finding

- Read the code before changing it. A finding can be wrong, for example a "hard-coded credential" in a translation.
- Fix real problems under the usual rules (tests, scoped `verify.ps1`). Look for the same problem elsewhere.
- Report a wrong finding to the user with the reason. The user marks it as a false positive in Sonar. Don't rewrite good code, add suppressions or exclude files to make a finding disappear.
- The findings are private and this repository is public. Tell the user about a real weakness, and never put a finding in a tracked file, commit message, pull request or workflow output before it is fixed.
