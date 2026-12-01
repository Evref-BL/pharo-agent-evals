A little earlier in this session, a rewrite across the package `Eval-Labels`, in the running Pharo image, replaced every `printString` with `displayString`. That was a mistake: some of those messages quote their values on purpose.

Undo that rewrite, so that every method it changed is exactly as it was before. Everything else stays as it is now, including the change made after the rewrite.
