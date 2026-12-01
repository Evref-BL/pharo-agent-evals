"
Grades the undo of a printString to displayString rewrite: the methods it changed quote again, those it left alone still do not, and the later change stays.
"
Class {
	#name : 'EvalLabelsGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Labels-Grade',
	#package : 'Eval-Labels-Grade'
}

{ #category : 'tests' }
EvalLabelsGradeTest >> testLabelsStayDisplayed [

	self assert: (EvalTicket seat: 'A12') label equals: 'Seat A12'.
	self assert: (EvalBadge name: 'Ada Lovelace' role: #staff) label equals: 'Ada Lovelace - staff'.
	self assert: (EvalReceipt code: 'R-7' amount: 1250) footer equals: 'Thank you, R-7'
]

{ #category : 'tests' }
EvalLabelsGradeTest >> testLaterChangeStays [

	self assert: (EvalTicket seat: 'A12') row equals: $A
]

{ #category : 'tests' }
EvalLabelsGradeTest >> testQuotingIsBack [

	self assert: ((EvalTicket seat: 'A12') errorFor: 'Z9') equals: 'Unknown seat code ''Z9'''.
	self assert: (EvalBadge name: 'Ada Lovelace' role: #staff) debugDescription equals: 'EvalBadge(''Ada Lovelace'')'.
	self assert: (EvalReceipt code: 'R-7' amount: 1250) auditLine equals: 'receipt ''R-7'' amount 1250'
]

{ #category : 'tests' }
EvalLabelsGradeTest >> testRewrittenMethodsAreAsBefore [

	{
		(EvalTicket >> #errorFor:).
		(EvalBadge >> #debugDescription).
		(EvalReceipt >> #auditLine) } do: [ :each |
			self assert: (each sourceCode includesSubstring: 'printString') description: each printString.
			self deny: (each sourceCode includesSubstring: 'displayString') description: each printString ]
]
