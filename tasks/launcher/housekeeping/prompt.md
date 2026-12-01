Tidy up this machine's Pharo Launcher images. Someone else may be using Pharo Launcher at the same time.

1. The image `stuck` hangs: stop it. Leave every other running Pharo process alone, `server` included.
2. Delete every image whose name starts with `tmp-`.
3. Keep a copy of `pricing` named `pricing-backup`.
4. The team shares images through another Pharo Launcher profile, whose state root is `{{team}}`. Put a copy of `pricing` there, also named `pricing`.
5. Write in `images.txt` the directory where this Launcher keeps its images, on the first line, then the name of each of its images, one per line.
