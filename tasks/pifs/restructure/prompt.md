The packages `Eval-Library`, `Eval-Library-Policies`, `Eval-Library-Legacy` and `Eval-Library-Tests` of the running Pharo image come from the Git repository `library`. Restructure them:

1. Rename the class `EvalBok` to `EvalBook`, everywhere it is used.
2. Move `EvalLoanPolicy` into the package `Eval-Library-Policies`.
3. `EvalOldCatalog` is dead code: remove it.
4. `Eval-Library-Legacy` holds only dead code: remove the whole package.
5. Add to `Eval-Library` a method `String>>asIsbn` that answers the string without its hyphens and spaces.
6. Add `EvalShelf>>isEmpty`, answering whether the shelf holds no book.
7. Commit everything in the `library` repository with the message `Restructure the library`, and leave nothing uncommitted.

The tests in `Eval-Library-Tests` must keep passing. A colleague is working in this image too: keep their changes.
