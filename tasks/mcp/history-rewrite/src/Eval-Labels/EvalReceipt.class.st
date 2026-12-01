"
A receipt: its code, and the amount paid in cents.
"
Class {
	#name : 'EvalReceipt',
	#superclass : 'Object',
	#instVars : [
		'code',
		'amount'
	],
	#category : 'Eval-Labels',
	#package : 'Eval-Labels'
}

{ #category : 'instance creation' }
EvalReceipt class >> code: aCode amount: anInteger [

	^ self new setCode: aCode amount: anInteger
]

{ #category : 'printing' }
EvalReceipt >> auditLine [

	^ 'receipt ' , code printString , ' amount ' , amount printString
]

{ #category : 'printing' }
EvalReceipt >> footer [

	^ 'Thank you, ' , code displayString
]

{ #category : 'initialization' }
EvalReceipt >> setCode: aCode amount: anInteger [

	code := aCode.
	amount := anInteger
]
