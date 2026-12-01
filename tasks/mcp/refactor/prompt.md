Clean up the package `Eval-Shapes` in the running Pharo image. Its tests are in `Eval-Shapes-Tests`, and the package `Eval-Shapes-Client` uses it.

1. Rename the class `EvalRect` to `EvalRectangle`.
2. `EvalCircle` and `EvalRect` each declare an instance variable `colour`. Make it a single instance variable of their superclass `EvalShape`, named `color`.
3. Rename the method `calcArea` to `area`, in every class that defines it and everywhere it is sent.
4. `EvalCanvas>>draw:at:` takes its arguments in an awkward order. Make it `at:draw:`, the point first, and update every sender.
5. Every method that only answers or sets an instance variable belongs in the protocol `accessing`; some are unclassified.
6. Move `EvalCanvas` to the package tag `Rendering` of `Eval-Shapes`.
7. `EvalLegacyShape` and `EvalShape class>>legacyFrom:` are dead code: remove both.

The behaviour must not change: the tests must still pass.
