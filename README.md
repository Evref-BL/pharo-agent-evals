# pharo-agent-evals

Measures how a coding agent does Pharo work with the tools and guidance of
[pharo-agent](https://github.com/Evref-BL/pharo-agent-plugin), on a local
model or on a subscription to a model's maker, so that a change to a tool, a description or the guidance can be
compared with a number instead of an impression.

- **A task** is a small job in a Pharo image, with a hidden grader.
- **A set** is the tasks of one component: `mcp` or `plexus`.
  Together, its tasks are meant to bring out the component's tools and their
  options. Where it applies, something also happens to the agent while it
  works: an image closes, or a colleague changes a method.
  The `studies` set is different: it holds tasks that programmers did in
  published studies of debugging tools, on the code they had, so that agents
  can be set beside them.
- **A variant** is what the agent gets: one component alone, or the plugin.
  The plugin has no set of its own, since it adds skills and no tool. Every
  set runs under it, which shows what the skills bring.
- **A run** is one headless session of an agent host on one task:
  [OpenCode](https://opencode.ai/), with a model served by
  [Ollama](https://ollama.com/) or by a provider OpenCode signs in to, or
  Claude Code.
- **A suite** runs the tasks of one set several times, under one or more
  variants, and writes a report.

When the agent stops, the hidden tests are installed and run, and the task's
checks look at what the agent left behind. The host's events give the rest:
steps, tokens, time, and every tool call with its options. The report compares
those calls with the tools that the image and the servers listed when the
suite started.

## Requirements

- Node.js 22.15 or later, Git, and what
  [PLexus](https://github.com/Evref-BL/PLexus) needs to run Pharo.
- For a local model: Ollama, and a model that can call tools. The default
  one needs a Mac with Apple silicon and 36 GB of free memory:

  ```sh
  ollama pull inkling-2-mini:26b-a5b-nvfp4
  ```

- For a model of a subscription: the plan, and for Claude, Claude Code.
  Sign in once, in the work directory:

  ```sh
  npm run login -- --host opencode   # pick OpenAI, then ChatGPT
  npm run login -- --host claude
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

`suite` takes `--variants`, `--tasks`, `--repeats`, `--host`, `--model`,
`--effort`, `--context` and `--timeout`; the head of `src/suite.js` gives
their defaults. `--template` names the Pharo the images are made from, for
`suite` and `verify`; by default it is the set's, which `src/sets.js` gives.
Results and the report are in `results/<suite>/`.

`--host` is `opencode` or `claude`. In OpenCode, `--model` takes any model
that `ollama list` names, and the suite makes a variant of it in Ollama with
the context an agent needs, named `<model>-ctx65536`; or a provider's model,
such as `openai/gpt-6.2-sol`. An Ollama name that has a slash takes the
prefix `ollama/`. In Claude Code, it takes a Claude model's full
name, such as `claude-opus-5-5`. `--effort` sets the model's reasoning
effort; without it, the host's default applies.

A suite stops when the model no longer answers, a usage limit is reached, or
another model answered, since such a run says nothing of the agent. The same
command continues it, and refuses to when a version, the model, the tasks or a
setting changed. To compare two suites, keep the host, the model and their
versions the same. Each suite records them. Two hosts give a model different
prompts and tools: across hosts, a comparison is of a host and a model
together.

### Components not released yet

To measure a component before its release, build it from its checkout beside
this repository:

```sh
npm run unreleased -- plugin plexus mcp   # at origin/main, or --ref <commit>
npm run unreleased -- --released          # back to the pinned versions
```

## Where it works

Everything a run needs is in the work directory: `$PHARO_EVALS_WORK`, or
`pharo-agent-evals` in the system's temporary directory. PLexus, MCP,
OpenCode and Claude Code read their settings there and never the user's, so
a run reports nothing to a telemetry study the user joined, and the user's
plugins, instructions and memory never reach it. A host keeps only its
sign-in between runs.
`npm run clean` deletes the projects and images in it. The `studies` set
clones the studies' projects from GitHub once, into `studies/` there.

Every run starts from a new project and a new image.

## What a run may do

**An agent runs shell commands on this machine without asking.**
`config/opencode.json` gives it OpenCode's file and shell tools, the plugin's
skills and the Pharo tools, and no other. It denies `rm`, `sudo`, `git push`,
and the file tools outside the project. These rules prevent mistakes, and are
no sandbox: a shell command can still read and change files elsewhere, reach
the network and see every process.

Claude Code gets the same (`src/hosts/claude.js`): the same tools, rules and
skills, with its tool search off, and without its own skills, its memory, or
the skills, plugins and connectors of the account signed in. A run that is
offered anything else is not counted. In both hosts, the agent's shell is
zsh where the machine has it, and reads none of the user's shell files.

Every variant but `mcp-codemode` turns OpenCode's code mode off; see
`hostConfig` in `src/variants.js`. `mcp-codemode` runs only in OpenCode. The commands `pharo-agent`, `plexus` and
`pharo-mcp` answer "command not found", even when they are installed on the
machine.

## Layout

- `src/suite.js` runs a suite, and `src/record.js` says what it may resume;
  `src/verify.js` checks the tasks.
- `src/project.js` makes the project and the image of a run, and
  `src/disruption.js` disrupts it while the agent works, as a task says.
- `src/hosts/` holds the agent hosts, and `src/login.js` their sign-in.
- `src/sets.js` and `src/variants.js` define the sets and the variants.
- `src/grade.js` decides a run's result.
- `src/trace.js` reads OpenCode's events, `src/claudeTrace.js` Claude
  Code's; `src/inventory.js` reads the tools
  within reach, and `src/coverage.js` compares the two.
- `src/report.js` writes the report as one HTML page.
- `tasks/<set>/` holds the tasks; `src/tasks.js` says what a task's directory
  holds.
