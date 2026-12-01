# pharo-agent-evals

Measures how a coding agent does Pharo work with the tools and guidance of
[pharo-agent](https://github.com/Evref-BL/pharo-agent-plugin), on a local
model, so a change to a tool, a description or the guidance can be compared
with a number instead of an impression.

The tasks come in one set per component: `mcp`, `pifs`, `launcher`
(pharo-launcher-mcp), `plexus` and `plugin` (its MCP server). A set runs with
its component alone, as its own users reach it, and counts coverage against
that component's own tools: see `notes/an-eval-set-per-component.md` in the
workspace. Each set is a handful of small jobs chosen so that, together, they
bring out every tool of the component and as many of each tool's options as
one job can ask for, and where it applies, something moving out of the
agent's control while it works: an image closing, a colleague's change, an
image someone else deletes.

A suite runs every task of one set, under the set's variant or others it
accepts, several times. A run is an OpenCode session, headless, against a
model served by Ollama. When the agent stops, the task's hidden grading tests
are installed and run, and its checks look at what it was asked to leave
behind; that is the result. The OpenCode event stream gives the rest: steps,
tokens, time, and every tool call with the surface it went through and the
options it chose. Coverage is counted against what the running image, the
server the host talks to or the mount say they offer, read when a suite
starts, never against a list kept here.

## Requirements

- Pharo Launcher, as for pharo-agent itself. Every `pharo-agent` the harness
  or an agent starts runs with `PHARO_AGENT_PROJECTION=off`: the plugin
  mounts nothing. The `pifs` set mounts its own projection, and runs only
  with `PHARO_EVALS_PROJECTION=1`. It loads PIFS at the release the plugin
  pins, or, to measure a change before it is released, from a checkout
  (`PHARO_EVALS_PIFS_CHECKOUT`) with a daemon built from another
  (`PHARO_EVALS_PIFS_DAEMON`); a suite records which.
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
npm run verify -- --set launcher   # each grader fails the starting state and passes the reference solution
npm run suite -- --set launcher --suite launcher-1 --repeats 1
npm run report -- results/launcher-1
```

`--set` picks the set (`mcp` by default); `--variants`, `--tasks`,
`--repeats`, `--model` and `--timeout` narrow or widen a suite; the head of
`src/suite.js` gives their defaults. A suite resumes: a
run that has a result is not run again, so an interrupted suite continues
where it stopped. Results and the report land in `results/<suite>/`.

To measure components before they are released, build them from their
checkouts beside this repository:

```sh
npm run unreleased -- plugin plexus launcher mcp   # at origin/main, or --ref <commit>
npm run clean                                      # images made before load another MCP
npm run unreleased -- --released                   # back to the pins
```

The plugin, PLexus (its `packages/plexus`) and pharo-launcher-mcp are packed
from the commit and installed in place of the pinned ones. PLexus and
pharo-launcher-mcp also replace the versions pinned by what depends on them,
the plugin for PLexus and PLexus for the launcher, so every set runs the same
build. MCP is loaded from the commit by the images the harness creates, while
images an agent creates still load the release PLexus pins. A suite records
the commits, and refuses an image whose MCP is not the one asked for.

The harness reads the plugin's image commands through `--json` where the
plugin takes it, and works in the `launcher` set's profiles through
pharo-launcher-mcp's library and on disk, so it runs on the released
components as on these builds. The `launcher` set's reference solutions call
the tools as an agent does, and need a pharo-launcher-mcp that answers text
and deletes and creates images without `force` or `noLaunch`.

Projects, images and OpenCode's own state live in the work directory,
`$PHARO_EVALS_WORK` or `pharo-agent-evals` under the system temporary
directory: outside any workspace whose plugin configuration or agent guidance
could leak into a run. PLexus has its home there too (`PLEXUS_HOME` is
`plexus/` in the work directory), so the evals' images, VMs, templates and
bases are their own: a base built for an unreleased MCP would otherwise
delete the user's. Each project's images live in that store under the
project's scope, its directory name. OpenCode reads none of the user's configuration.

Before every run the variant's image is stopped and started again from its
files as the project's first prepare found them (`src/pristine.js`), so
nothing a run changed in the image, kept in memory or saved, reaches the
next run. The copies sit in the image's own directory and are deleted with
it. Variants with a projection skip this, since their mount would lose its
VM: between their runs the image only loses the classes, packages, windows
and repositories a run added.

## What a run may do

OpenCode auto-approves the agent's actions. Every variant but
`mcp-codemode` turns OpenCode's code mode off: its `execute` tool, the tools
of OpenCode's own that it holds, and `question` are denied (see `hostConfig`
in `src/variants.js`). `config/opencode.json` denies
`rm`, `sudo`, `git push`, web fetches and directories outside the project;
the `pifs` set allows `rm` inside the mount's `tonel/`, where deleting a file
deletes a class, and the checkouts its `repositories/` link to. Only the
plugin's variant finds `pharo-agent`, `plexus` or `pharo-launcher-mcp` on its
PATH, at the versions pinned here; for every other variant they are stubs
that answer "command not found", whatever this machine has linked globally. The agent
still runs shell commands on this machine, where it sees every process.
pharo-launcher-mcp lists and kills only the processes running its profile's
images from 0.5.0, and every Pharo process on the machine before; either way
the `launcher` set's grader checks that every Pharo process outside its
profile survives a run.

The `launcher` set works in Launcher profiles of the work directory's own. The
`plexus` set's `image_display` call opens a Pharo window: PLexus starts a
stopped image there (see the note).

## Layout

- `src/suite.js` runs a suite; `src/project.js` sets up and resets a
  variant's project and image; `src/grade.js` decides a run's result;
  `src/verify.js` holds each grader against its task's reference solution.
- `src/trace.js` reads an OpenCode event stream into numbers.
- `src/inventory.js` reads what a variant puts within reach;
  `src/coverage.js` sets a run's calls against it.
- `src/report.js` renders a suite as one HTML page.
- `src/sets.js` names each set's component and variant; `src/variants.js`
  defines what each variant changes.
- `tasks/<set>/` holds a set's tasks; `src/tasks.js` says what a task
  directory holds. A task's `disruption` is something that happens to the
  agent mid-run, after its first call of a kind.
