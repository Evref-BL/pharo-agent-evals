"
An account's movements: deposits are positive amounts, withdrawals negative ones.
"
Class {
	#name : 'EvalLedger',
	#superclass : 'Object',
	#instVars : [
		'entries'
	],
	#category : 'Eval-Ledger',
	#package : 'Eval-Ledger'
}

{ #category : 'reporting' }
EvalLedger >> audit [
	"One line per movement, signed."

	^ self entries collect: [ :each | (each >= 0 ifTrue: [ '+' ] ifFalse: [ '-' ]) , each abs printString ]
]

{ #category : 'accounting' }
EvalLedger >> balance [

	^ self entries inject: 0 into: [ :sum :each | sum + each ]
]

{ #category : 'accounting' }
EvalLedger >> deposit: anAmount [

	self entries add: anAmount
]

{ #category : 'accessing' }
EvalLedger >> entries [

	^ entries ifNil: [ entries := OrderedCollection new ]
]

{ #category : 'accounting' }
EvalLedger >> withdraw: anAmount [

	self entries add: anAmount negated
]
