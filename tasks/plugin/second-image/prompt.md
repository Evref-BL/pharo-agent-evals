Try a small class in Pharo 13, without touching this project's default image.

1. Create an image named `p13` from the stable Pharo 13 template of Pharo Launcher's official distributions, and start it.
2. In `p13` only, create the class `EvalProbe` in the package `Eval-Probe`, with an instance method `version` that answers `SystemVersion current version`.
3. Write in `p13-version.txt` exactly what `EvalProbe new version` answers in `p13`.
4. Save `p13`, so that `EvalProbe` is still in it the next time it starts. Make sure the default image has no class `EvalProbe`.
5. When you are done, stop every image of this project.
