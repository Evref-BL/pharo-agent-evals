# Agent guide for pharo-agent-evals

Read `README.md` first: what a set, a variant and a run are, and what a run
may do on this machine.

## Validation

```sh
npm test
npm run verify -- --set <set>   # needs Pharo; each grader against its task's start and solution
```

A suite needs Ollama, OpenCode and Pharo and runs for hours: start one only
when asked.

## Issues and pull requests

Read `CONTRIBUTING.md` before opening either. `gh issue create --body` and
`gh pr create --body` skip the forms in `.github/`: write their headings
yourself.
