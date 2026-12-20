# Agent guide for pharo-agent-evals

Read `README.md` first: what a set, a variant and a run are, and what a run
may do on this machine.

## Validation

```sh
npm test
npm run verify -- --set <set>   # makes Pharo images; each grader against right and wrong answers
```

A suite runs for hours, on Ollama or on the user's subscription: start one
only when asked. Signing in is the user's (`npm run login`). Look at its
first run before leaving it: a run that says nothing of the agent stops the
suite.

## Issues and pull requests

Read `CONTRIBUTING.md` before opening either. `gh issue create --body` and
`gh pr create --body` skip the forms in `.github/`: write their headings
yourself.
