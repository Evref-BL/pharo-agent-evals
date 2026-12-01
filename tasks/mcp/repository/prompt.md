The package `Eval-Notes` in the running Pharo image was loaded some time ago from the Git checkout in the `notes` directory of this project, whose Tonel sources are under `notes/src`. Since then, someone tried experiments on it in the image, and a `git pull` brought new commits into the checkout. The image is not connected to that checkout.

1. Connect the image to the `notes` checkout.
2. Throw away the experiments made in the image, so that `Eval-Notes` in the image is what the checkout's latest commit holds.
3. The package `Eval-Notes-Tests`, so far only in the image, belongs to the same repository: add it.
4. `EvalNotebook>>search:` should ignore case, as its tests in `Eval-Notes-Tests` say. Fix it, then commit everything with the message `Make search ignore case`. Make sure nothing is left uncommitted.
5. Separately, put the package `Eval-Tags`, which is under no version control, into a new Git repository in the `tags` directory of this project, with its Tonel sources under `tags/src`. Write its files there but do not commit them: they will be reviewed first.
