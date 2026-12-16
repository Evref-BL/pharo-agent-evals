"
The products a shop sells, each a code and a name. Codes are compared whatever their case.
"
Class {
	#name : 'EvalCatalogue',
	#superclass : 'Object',
	#instVars : [
		'products'
	],
	#category : 'Eval-Report',
	#package : 'Eval-Report'
}

{ #category : 'adding' }
EvalCatalogue >> add: aCode name: aName [

	products add: aCode -> aName
]

{ #category : 'initialization' }
EvalCatalogue >> initialize [

	super initialize.
	products := OrderedCollection new
]

{ #category : 'accessing' }
EvalCatalogue >> nameOf: aCode [
	"The name of the product, the first added when several have the code."

	^ (products
		   detect: [ :each | each key asLowercase = aCode asLowercase ]
		   ifNone: [ ^ 'unknown' ]) value
]
