"
The sales of a shop, as text: one line per product, the best sold first.
"
Class {
	#name : 'EvalReport',
	#superclass : 'Object',
	#instVars : [
		'catalogue',
		'sales'
	],
	#category : 'Eval-Report',
	#package : 'Eval-Report'
}

{ #category : 'instance creation' }
EvalReport class >> sample [
	"A report on 8000 sales of 4000 products."

	| report |
	report := self new.
	1 to: 4000 do: [ :index | report catalogue add: 'SKU-' , index printString name: 'Product ' , index printString ].
	1 to: 8000 do: [ :index | report sell: 'sku-' , (index * 7 \\ 4000 + 1) printString quantity: index \\ 11 + 1 ].
	^ report
]

{ #category : 'accessing' }
EvalReport >> catalogue [

	^ catalogue
]

{ #category : 'initialization' }
EvalReport >> initialize [

	super initialize.
	catalogue := EvalCatalogue new.
	sales := OrderedCollection new
]

{ #category : 'printing' }
EvalReport >> render [
	"The twenty products best sold, a line each."

	| text |
	text := ''.
	((self sorted: self totals) first: 20) do: [ :each |
		text := text , each key , ': ' , each value printString , String cr ].
	^ text
]

{ #category : 'adding' }
EvalReport >> sell: aCode quantity: anInteger [

	sales add: aCode -> anInteger
]

{ #category : 'private' }
EvalReport >> sorted: totals [
	"The most sold first, then by name."

	^ totals associations sort: [ :a :b |
		  a value = b value
			  ifTrue: [ a key asUppercase <= b key asUppercase ]
			  ifFalse: [ a value > b value ] ]
]

{ #category : 'private' }
EvalReport >> totals [

	| totals |
	totals := Dictionary new.
	sales do: [ :each |
		| name |
		name := catalogue nameOf: each key.
		totals at: name put: (totals at: name ifAbsent: [ 0 ]) + each value ].
	^ totals
]
