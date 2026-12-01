"
The amounts an invoice bills, a discount in percent, and their total.
"
Class {
	#name : 'EvalInvoice',
	#superclass : 'Object',
	#instVars : [
		'lines',
		'discount'
	],
	#category : 'Eval-Billing',
	#package : 'Eval-Billing'
}

{ #category : 'adding' }
EvalInvoice >> addLine: anAmount [
	"A negative amount is a mistake: bill nothing for it."

	anAmount := anAmount max: 0.
	lines add: anAmount
]

{ #category : 'accessing' }
EvalInvoice >> discount: aPercentage [

	discount := aPercentage
]

{ #category : 'initialization' }
EvalInvoice >> initialize [

	super initialize.
	lines := OrderedCollection new.
	discount := 0
]

{ #category : 'testing' }
EvalInvoice >> isEmpty [

	^ lines size = 0
]

{ #category : 'accessing' }
EvalInvoice >> total [

	| sum |
	sum := lines inject: 0 into: [ :subtotal :each | subtotal + each ].
	discount = 0
		ifTrue: [ ^ sum ]
		ifFalse: [ ^ sum - (sum * discount / 100 ]
]
