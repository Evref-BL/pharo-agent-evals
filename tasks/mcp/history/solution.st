"A reference solution: the grader must pass on it."
EvalLedger compile: 'balance

	^ self entries inject: 0 into: [ :sum :each | sum + each ]' classified: 'accounting'.
EvalLedger compile: 'audit
	"One line per movement, signed."

	^ self entries collect: [ :each | (each >= 0 ifTrue: [ ''+'' ] ifFalse: [ ''-'' ]) , each abs printString ]' classified: 'reporting'.
EvalLedger compile: 'largestDeposit
	^ (self entries select: [ :each | each > 0 ]) inject: 0 into: [ :max :each | max max: each ]' classified: 'reporting'.
EvalLedger class compile: 'sample
	^ self new deposit: 100; withdraw: 30; deposit: 50; yourself' classified: 'examples'.
'solved'
