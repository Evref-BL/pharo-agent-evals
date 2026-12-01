"A reference solution: the grader must pass on it."
EvalLoyalty compile: 'rateFor: aYears
	"The discount a member of aYears years gets, as a fraction of the price."

	aYears >= 7 ifTrue: [ ^ 12 / 100 ].
	aYears >= 2 ifTrue: [ ^ 5 / 100 ].
	^ 0' classified: 'pricing'.
'solved'
