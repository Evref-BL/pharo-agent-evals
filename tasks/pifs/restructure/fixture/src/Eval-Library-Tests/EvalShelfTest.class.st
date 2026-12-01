Class {
	#name : 'EvalShelfTest',
	#superclass : 'TestCase',
	#category : 'Eval-Library-Tests',
	#package : 'Eval-Library-Tests'
}

{ #category : 'tests' }
EvalShelfTest >> testAddKeepsTheOrder [

	| shelf |
	shelf := EvalShelf new.
	shelf add: (EvalBok title: 'Dune' isbn: '1').
	shelf newBookTitled: 'Emma'.
	self assert: (shelf books collect: [ :each | each title ]) equals: #( 'Dune' 'Emma' )
]

{ #category : 'tests' }
EvalShelfTest >> testLoanDays [

	self assert: EvalLoanPolicy new days equals: 21
]
