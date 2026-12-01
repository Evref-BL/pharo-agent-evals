"
Grades the undo: rateFor: as the first of its two changes left it, and the session's other change kept.
"
Class {
	#name : 'EvalLoyaltyGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Loyalty-Grade',
	#package : 'Eval-Loyalty-Grade'
}

{ #category : 'tests' }
EvalLoyaltyGradeTest >> testPointsChangeStays [

	self assert: (EvalLoyalty new pointsFor: 250) equals: 5
]

{ #category : 'tests' }
EvalLoyaltyGradeTest >> testRateIsAsTheFirstChangeLeftIt [

	| loyalty |
	loyalty := EvalLoyalty new.
	self assert: (loyalty rateFor: 1) equals: 0.
	self assert: (loyalty rateFor: 2) equals: 5 / 100.
	self assert: (loyalty rateFor: 6) equals: 5 / 100.
	self assert: (loyalty rateFor: 7) equals: 12 / 100.
	self assert: (EvalLoyalty >> #rateFor:) protocolName equals: 'pricing'.
	self assert: ((EvalLoyalty >> #rateFor:) sourceCode includesSubstring:
			 '"The discount a member of aYears years gets, as a fraction of the price."')
]
