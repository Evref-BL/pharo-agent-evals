"
Grades the ledger's recovery: the two mistakes undone, and exactly the colleague's two methods brought in.
"
Class {
	#name : 'EvalLedgerGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Ledger-Grade',
	#package : 'Eval-Ledger-Grade'
}

{ #category : 'private' }
EvalLedgerGradeTest >> ledger [

	^ EvalLedger new
		  deposit: 100;
		  withdraw: 30;
		  deposit: 50;
		  yourself
]

{ #category : 'tests' }
EvalLedgerGradeTest >> testAuditIsBack [

	self assert: (EvalLedger includesSelector: #audit).
	self assert: (EvalLedger >> #audit) protocolName equals: 'reporting'.
	self assert: self ledger audit asArray equals: #( '+100' '-30' '+50' )
]

{ #category : 'tests' }
EvalLedgerGradeTest >> testBalanceIsAsBefore [

	self assert: self ledger balance equals: 120.
	self deny: ((EvalLedger >> #balance) sourceCode includesSubstring: 'abs')
]

{ #category : 'tests' }
EvalLedgerGradeTest >> testOnlyTheTwoMethodsWereBroughtIn [

	self deny: (EvalLedger includesSelector: #dump)
]

{ #category : 'tests' }
EvalLedgerGradeTest >> testTheColleaguesMethodsAreHere [

	self assert: (EvalLedger class includesSelector: #sample).
	self assert: EvalLedger sample balance equals: 120.
	self assert: self ledger largestDeposit equals: 100.
	self assert: EvalLedger new largestDeposit equals: 0
]
