Earlier in this session, two mistakes were made to the class `EvalLedger` in the running Pharo image: its method `balance` was changed, and its method `audit` was deleted. Put both back exactly as they were before.

Then: a colleague's change history from yesterday is in the `history` directory of this project. Of the changes it records, bring `EvalLedger>>largestDeposit` and `EvalLedger class>>sample` into the image, and nothing else from it.
