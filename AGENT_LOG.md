# Agent Log
Baseline master 9bf0d06, 452 tests pass.
Backlog:
1. Abort listener leak in streamer requestWithRetry - evidence src/streamer.js Promise.race listener never removed. Done: remove listener, test.
2. Checkpoint lock stale 30s may steal live lock - src/checkpoint-file.js. Done: pid file check.
3. Mongo list missing payload crash - src/extras.js. Done: skip/throw clear.
4. Webhook SSRF private IP - src/extras.js. Done: block metadata IP option.
5. CJS packed consumer test - tests/packed-consumer.test.js. Done: require check.
6. TS consumer compile - tests/types-contract.test.js text only. Done: fixture.
7. Issue reconciliation - open issues partly done. Done: comment list.
8. Proof bundle reproducibility - docs/proof-bundle.md. Done: script.
9. Format extras/postgres - compressed. Done: no cosmetic, skip.
10. Export freeze docs - 80 exports. Done: experimental list.
11. Mongo live CI - no workflow. Done: workflow file via browser.
12. Dependabot config missing. Done: .github/dependabot.yml via browser.
Done 1 abort listener cleanup, 452 pass.
