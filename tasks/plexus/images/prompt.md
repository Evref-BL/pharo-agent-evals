This project's Pharo images need looking after.

1. Before changing anything, write in `images.md` one line for each image of this project as it is now: its name, whether it is running or stopped, and its Pharo version, such as `demo: stopped, Pharo 12`. Leave that file as you wrote it.
2. Create the image `spike` from the template the image `eval` was made from, start it, and create in it the class `EvalSpike` in the package `Eval-Spike`, with an instance method `answer` that answers 42. Leave `spike` running with that class in it.
3. `scratch` is a mess: replace it with a fresh image from the same template, without starting it.
4. `old` is no longer needed: delete it.
5. Leave the image `eval` running as it is.
