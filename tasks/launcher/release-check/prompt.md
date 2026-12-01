Use Pharo Launcher to check a release of Pharo 13.

1. The list of image templates on this machine may be out of date: refresh it first.
2. Make a new image named `release-check` from the stable Pharo 13 template of Pharo Launcher's official distributions.
3. Run the Smalltalk script `check.st`, in this project, in that image. It writes `check-report.txt` here, then quits the image.
4. Write in `release-check.txt` the name of the template `release-check` was made from, as Pharo Launcher records it.
5. Make sure `release-check` is not left running.
