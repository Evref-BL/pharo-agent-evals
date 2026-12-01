"
The amounts an invoice bills, and their total.
"
Class {
	#name : 'EvalInvoice',
	#superclass : 'Object',
	#instVars : [
		'lines'
	],
	#category : 'Eval-Billing',
	#package : 'Eval-Billing'
}

{ #category : 'adding' }
EvalInvoice >> addLine: anAmount [

	lines add: anAmount
]

{ #category : 'initialization' }
EvalInvoice >> initialize [

	super initialize.
	lines := OrderedCollection new
]

{ #category : 'accessing' }
EvalInvoice >> total [

	^ lines inject: 0 into: [ :sum :each | sum + each ]
]
