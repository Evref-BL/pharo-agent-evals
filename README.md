# pharo-agent-evals

Measures how a coding agent does Pharo work with the tools and guidance of
[pharo-agent](https://github.com/Evref-BL/pharo-agent-plugin), on a local
model, so a change to a tool, a description or the guidance can be compared
with a number instead of an impression.

A suite runs every task under every variant, several times. A run is an
OpenCode session, headless, against a model served by Ollama, in a project
`pharo-agent init` set up, with an image of its own. When the agent stops,
the task's original tests are reinstalled and run; that is the result. The
OpenCode event stream gives the rest: steps, tokens, time, and every tool
call with the surface it went through.

## Requirements

- macOS with [fuse-t](https://www.fuse-t.org/) for the variants with a source
  projection, and Pharo Launcher, as for pharo-agent itself.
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
npm run tasks                    # fetch the Exercism tasks at the pinned commit
npm run suite -- --suite pifs-1 --title "With and without PIFS"
npm run report -- results/pifs-1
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
  variant's project and image; `src/grade.js` decides a run's result.
- `src/trace.js` reads an OpenCode event stream into numbers.
- `src/report.js` renders a suite as one HTML page.
- `src/variants.js` defines what each variant changes.
- `tasks/` holds the tasks; `src/fetchExercism.js` writes the Exercism ones.
