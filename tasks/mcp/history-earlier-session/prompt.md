Before the running Pharo image was last restarted, I removed the method `EvalInvoice>>taxLines`, which I took for dead code, and saved the image. It was not dead: `EvalInvoice>>summary` sends it, and now fails.

Put `taxLines` back exactly as it was.
