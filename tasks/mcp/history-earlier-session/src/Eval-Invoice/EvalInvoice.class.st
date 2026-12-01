"
An invoice: items, each a name, a price in cents and a VAT rate in percent.
"
Class {
	#name : 'EvalInvoice',
	#superclass : 'Object',
	#instVars : [
		'items'
	],
	#category : 'Eval-Invoice',
	#package : 'Eval-Invoice'
}

{ #category : 'adding' }
EvalInvoice >> add: aName price: aPrice rate: aRate [

	self items add: {
			aName.
			aPrice.
			aRate }
]

{ #category : 'accessing' }
EvalInvoice >> items [

	^ items ifNil: [ items := OrderedCollection new ]
]

{ #category : 'reporting' }
EvalInvoice >> summary [
	"The total, then the tax of each rate."

	^ String streamContents: [ :stream |
			  stream
				  nextPutAll: 'Total ';
				  print: self total.
			  self taxLines do: [ :each |
					  stream
						  cr;
						  nextPutAll: each ] ]
]

{ #category : 'reporting' }
EvalInvoice >> taxLines [
	"One line per VAT rate, the highest rate first: the rate, and the tax its items owe in cents, rounded half up."

	| byRate |
	byRate := Dictionary new.
	self items do: [ :each | byRate at: each third put: (byRate at: each third ifAbsent: [ 0 ]) + each second ].
	^ (byRate keys asSortedCollection: [ :a :b | a > b ]) asArray collect: [ :rate |
		  'VAT ' , rate printString , '% ' , ((byRate at: rate) * rate / 100) rounded printString ]
]

{ #category : 'accounting' }
EvalInvoice >> total [

	^ self items inject: 0 into: [ :sum :each | sum + each second ]
]
