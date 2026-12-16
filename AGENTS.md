# Agent guide for pharo-agent-evals

Read `README.md` first: what a set, a variant and a run are, and what a run
may do on this machine.

## Validation

```sh
npm test
npm run verify -- --set <set>   # makes Pharo images; each grader against right and wrong answers
```

The `pifs` set mounts a file system. CI runs it; on macOS, run it only when
asked.

A suite needs Ollama and runs for hours: start one only when asked. Look at
its first run before leaving it: a run that says nothing of the agent stops
the suite.

## Issues and pull requests

Read `CONTRIBUTING.md` before opening either. `gh issue create --body` and
`gh pr create --body` skip the forms in `.github/`: write their headings
yourself.
