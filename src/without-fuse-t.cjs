// Preloaded into every pharo-agent the harness or an agent runs, unless
// PHARO_EVALS_PROJECTION=1: the plugin then sees a Mac without fuse-t and
// starts images with no source projection, so a run mounts nothing. A
// projection stopped after the plugin mounted it is not the same: an image
// that exits under a live fuse-t mount leaves the NFS client hanging.
const fs = require("node:fs");

const fuseLibrary = "/usr/local/lib/libfuse-t.dylib";
const existsSync = fs.existsSync;
fs.existsSync = (target) => (String(target) === fuseLibrary ? false : existsSync(target));
