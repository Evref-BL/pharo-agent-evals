"A reference solution: the grader must pass on it."
EvalShipping compile: 'surchargeFor: aWeight
	"Every kilogram above the heavy limit costs extra."

	^ (aWeight - 18 max: 0) * 85' classified: 'pricing'.
'solved'
