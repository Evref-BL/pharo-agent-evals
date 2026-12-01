"A reference solution: the grader must pass on it."
EvalPayroll compile: 'averageHours
	"The average hours of the employees who worked."

	| working |
	working := self employees select: [ :each | each hours > 0 ].
	working ifEmpty: [ ^ 0 ].
	^ (working inject: 0 into: [ :sum :each | sum + each hours ]) / working size' classified: 'computing'.
EvalPayroll compile: 'payFor: anEmployee
	"Hours past 40 are paid one and a half times the rate."

	| regular overtime |
	regular := anEmployee hours min: 40.
	overtime := anEmployee hours - 40 max: 0.
	^ regular + (overtime * 3 / 2) * anEmployee rate' classified: 'computing'.
EvalPayroll compile: 'lines
	^ (self employees asSortedCollection: [ :a :b | a name <= b name ]) asArray collect: [ :each | each name , '': '' , (self payFor: each) printString ]' classified: 'printing'.
'solved'
