# pharo-agent-evals

Measures how a coding agent does Pharo work with the tools and guidance of
[pharo-agent](https://github.com/Evref-BL/pharo-agent-plugin), on a local
model, so that a change to a tool, a description or the guidance can be
compared with a number instead of an impression.

- **A task** is a small job in a Pharo image, with a hidden grader.
- **A set** is the tasks of one component: `mcp`, `pifs` or `plexus`.
  Together, its tasks are meant to bring out the component's tools and their
  options. Where it applies, something also happens to the agent while it
  works: an image closes, or a colleague changes a method.
- **A variant** is what the agent gets: one component alone, or the plugin.
  The plugin has no set of its own, since it adds skills and no tool. The
  `mcp` and `plexus` sets both run under it, which shows what the skills
  bring.
- **A run** is one headless [OpenCode](https://opencode.ai/) session on one
  task, with a model served by [Ollama](https://ollama.com/).
- **A suite** runs the tasks of one set several times, under one or more
  variants, and writes a report.

When the agent stops, the hidden tests are installed and run, and the task's
checks look at what the agent left behind. OpenCode's events give the rest:
steps, tokens, time, and every tool call with its options. The report compares
those calls with the tools that the image and the servers listed when the
suite started.

## Requirements

- Node.js 22.15 or later, Git, and what
  [PLexus](https://github.com/Evref-BL/PLexus) needs to run Pharo.
- Ollama, and a model that can call tools. The default one needs a Mac with
  Apple silicon and 36 GB of free memory:

  ```sh
  ollama pull inkling-2-mini:26b-a5b-nvfp4
  ```

`npm install` brings the rest, at the versions pinned in `package.json`: the
plugin, PLexus, MCP and OpenCode.

## Running

```sh
npm install
npm run verify -- --set plexus
npm run suite -- --set plexus --suite plexus-1 --repeats 1
npm run report -- results/plexus-1
```

`verify` needs no model, and CI runs it for every set. It checks that each
task's grader fails the starting state and passes the reference solution, and
that the tools and options the task is meant to bring out still exist.

`suite` takes `--variants`, `--tasks`, `--repeats`, `--model`, `--context` and
`--timeout`; the head of `src/suite.js` gives their defaults. `--model` takes
any model that `ollama list` names. The suite makes a variant of it in Ollama
with the context an agent needs, named `<model>-ctx65536`. Results and the
report are in `results/<suite>/`.

A suite stops when the model no longer answers, since such a run says nothing
of the agent. The same command continues it, and refuses to when a version,
the model, the tasks or a setting changed. To compare two suites, keep the model and
the versions of Ollama and OpenCode the same. Each suite records them.

### Components not released yet

To measure a component before its release, build it from its checkout beside
this repository:

```sh
npm run unreleased -- plugin plexus mcp   # at origin/main, or --ref <commit>
npm run unreleased -- --released          # back to the pinned versions
```

### PIFS

The `pifs` set mounts the image's code as files, and runs only with
`PHARO_EVALS_PROJECTION=1`. To measure a change to PIFS before its release,
`PHARO_EVALS_PIFS_CHECKOUT` names a checkout of it, and
`PHARO_EVALS_PIFS_DAEMON` a daemon built from another. After any
change of version, this set refuses to run until `npm run clean`, because it
keeps its image.

## Where it works

Everything a run needs is in the work directory: `$PHARO_EVALS_WORK`, or
`pharo-agent-evals` in the system's temporary directory. PLexus, MCP and
OpenCode read their settings there and never the user's, so a run reports
nothing to a telemetry study the user joined.
`npm run clean` deletes the projects and images in it.

Every run starts from a new project and a new image. Only `pifs` keeps its
image between runs, because a new image means a new mount: it removes the
classes, packages, windows and repositories that the last run added.

## What a run may do

**An agent runs shell commands on this machine without asking.**
`config/opencode.json` gives it OpenCode's file and shell tools, the plugin's
skills and the Pharo tools, and no other. It denies `rm`, `sudo`, `git push`,
and the file tools outside the project. These rules prevent mistakes, and are
no sandbox: a shell command can still read and change files elsewhere, reach
the network and see every process. The `pifs` set allows `rm` in the
mount's `tonel/`, where deleting a file deletes a class.

Every variant but `mcp-codemode` turns OpenCode's code mode off; see
`hostConfig` in `src/variants.js`. The commands `pharo-agent`, `plexus` and
`pharo-mcp` answer "command not found", even when they are installed on the
machine.

## Layout

- `src/suite.js` runs a suite, and `src/record.js` says what it may resume;
  `src/verify.js` checks the tasks.
- `src/project.js` makes the project and the image of a run;
  `src/projection.js` does it for `pifs`.
- `src/sets.js` and `src/variants.js` define the sets and the variants.
- `src/grade.js` decides a run's result.
- `src/trace.js` reads OpenCode's events; `src/inventory.js` reads the tools
  within reach, and `src/coverage.js` compares the two.
- `src/report.js` writes the report as one HTML page.
- `tasks/<set>/` holds the tasks; `src/tasks.js` says what a task's directory
  holds.
