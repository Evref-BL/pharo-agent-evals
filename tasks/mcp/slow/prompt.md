In the running Pharo image, rendering the report `EvalReport sample` takes seconds. A tenth of a second would be fast enough. The code is in the package `Eval-Report`.

1. Find the one method of `Eval-Report` to blame for the time, and write it in `slow.txt` as `Class>>selector`.
2. Make the report fast enough, and stop there. What it answers must not change, nor what `EvalCatalogue` answers for any product, one added later included.
