Two things are open in the running Pharo image: a debugger, stopped on an error someone hit in the payroll code, and a window titled `Payroll` showing the sample payroll.

1. Fix the cause of that error. A payroll in which nobody worked any hours has an average of 0 hours.
2. The window lists the employees in the order they were hired. It should list them by name, alphabetically.
3. Hours past 40 are paid one and a half times the rate. Bob worked 45 hours at 20 an hour, so he should get 950, but the window shows more, and the others are wrong too. Fix the pay.

Leave the debugger and the window open: the person who opened them will come back to them.
