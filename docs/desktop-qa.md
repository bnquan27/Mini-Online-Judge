# Verify the classroom QA installer

Use a local copy of `Mini-Judge-QA-1.1.1-x64-setup.exe` on an isolated Windows x64 test machine. Do not run it from a shared drive. Compare the copy with this record from the reviewed Git commit before installing.

| Field | Expected value |
| --- | --- |
| Size in bytes | `2111566` |
| SHA-256 | `46cc2830b429057ba63cacd537899de1de46de6c8e9219fd72dca39e0b358a52` |
| Application | `Mini Judge QA` |
| Identifier | `vn.minijudge.qa2186` |
| Local port | `127.0.0.1:4318` |
| Compose project | `moj-b8-qa` |
| PostgreSQL volume | `moj-b8-qa_database` |
| Worker namespace | `moj-b8-qa-` |

This installer uses the integrated application from `96e6bd2` and `2186a39` with classroom routes enabled. Its QA launcher, app identifier and Docker settings differ from the default desktop build. Do not use the default build on port 3030 for this test.

1. In PowerShell, use `Get-Item` and `Get-FileHash -Algorithm SHA256` on the local installer. Stop if either value differs.
2. Check that Docker Desktop uses Linux containers. Before the first run, stop if the port, project or volume is already in use.
3. After launch, verify the port, project, volume and worker namespace before entering test data.
4. Use separate instructor and student accounts. Submit C++ and Python solutions and compare grades with the Excel export.
5. Close and reopen the QA application. Verify membership, scores and submission history against the same QA volume.