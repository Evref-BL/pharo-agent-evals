# pharo-agent-evals

Measures how a coding agent does Pharo work with the tools and guidance of
[pharo-agent](https://github.com/Evref-BL/pharo-agent-plugin), on a local
model, so a change to a tool, a description or the guidance can be compared
with a number instead of an impression.

A suite runs every task under every variant, several times. A run is an
OpenCode session, headless, against a model served by Ollama, in a project
`pharo-agent init` set up, with an image of its own. When the agent stops,
the task's hidden grading tests are installed and run, and its checks look at
the files it was asked to write; that is the result. The OpenCode event
stream gives the rest: steps, tokens, time, and every tool call with the
surface it went through and the options it chose.

The tasks are a handful of small Pharo jobs chosen so that, together, they
bring out every tool the agent can reach and as many of each tool's options
as one job can ask for: see `notes/a-small-eval-suite.md` in the workspace.
Coverage is counted against what the running image and the plugin's server
say they offer, read when a suite starts, never against a list kept here.

## Requirements

- Pharo Launcher, as for pharo-agent itself. The harness mounts no source
  projection: every `pharo-agent` it or an agent starts sees a Mac without
  fuse-t (`src/without-fuse-t.cjs`). `PHARO_EVALS_PROJECTION=1` lifts that for
  the variants that need a projection, which also need fuse-t.
- [Ollama](https://ollama.com/) and [OpenCode](https://opencode.ai/):
  `brew install ollama opencode`, then `brew services start ollama`.
- A model with tool calling, and a context large enough for an agent:

  ```sh
  ollama pull qwen3-coder:30b
  ollama create qwen3-coder-64k -f config/Modelfile
  ```

## Running

```sh
npm install
npm run verify                   # each grader fails the starting state and passes the reference solution
npm run suite -- --suite small-1 --variants mcp --repeats 1 --title "MCP alone"
npm run report -- results/small-1
```

`--variants`, `--tasks`, `--repeats`, `--model` and `--timeout` narrow or
widen a suite; the head of `src/suite.js` gives their defaults. A suite resumes: a
run that has a result is not run again, so an interrupted suite continues
where it stopped. Results and the report land in `results/<suite>/`.

Projects, images and OpenCode's own state live in the work directory,
`$PHARO_EVALS_WORK` or `pharo-agent-evals` under the system temporary
directory: outside any workspace whose `plexus.json` or agent guidance could
leak into a run. OpenCode reads none of the user's configuration.

## What a run may do

OpenCode auto-approves the agent's actions. `config/opencode.json` denies
`rm`, `sudo`, `git push`, web fetches and directories outside the project.
The agent still runs shell commands on this machine.

## Layout

- `src/suite.js` runs a suite; `src/project.js` sets up and resets a
  variant's project and image; `src/grade.js` decides a run's result;
  `src/verify.js` holds each grader against its task's reference solution.
- `src/trace.js` reads an OpenCode event stream into numbers.
- `src/inventory.js` reads what a variant puts within reach;
  `src/coverage.js` sets a run's calls against it.
- `src/report.js` renders a suite as one HTML page.
- `src/variants.js` defines what each variant changes.
- `tasks/scenarios/` holds the tasks; `src/tasks.js` says what a task
  directory holds.
