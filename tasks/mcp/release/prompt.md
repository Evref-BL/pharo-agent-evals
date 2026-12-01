Get the package `Eval-Text` in the running Pharo image ready for a release.

1. Every method of `Eval-Text` must be run by at least one test in `Eval-Text-Tests`. Add the tests that are missing, and keep them all passing.
2. The code still uses old nil-checking idioms. Everywhere in `Eval-Text`, replace `x isNil ifTrue: [...]` with `x ifNil: [...]`, `x notNil ifTrue: [...]` with `x ifNotNil: [...]`, `x isNil ifTrue: [...] ifFalse: [...]` with `x ifNil: [...] ifNotNil: [...]`, and `x size = 0` with `x isEmpty`.
3. `EvalSlugger` keeps its own copy of a method `EvalTextWrapper` already has. Remove the copy and have `EvalSlugger` use the wrapper's.

The behaviour of `Eval-Text` must not change. A colleague is also working on `Eval-Text` in this image: keep their changes, and hold them to the same rules.
