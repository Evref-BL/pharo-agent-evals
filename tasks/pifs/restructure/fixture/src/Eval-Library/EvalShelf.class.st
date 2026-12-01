"
The books of one shelf, in the order they were put there.
"
Class {
	#name : 'EvalShelf',
	#superclass : 'Object',
	#instVars : [
		'books'
	],
	#category : 'Eval-Library',
	#package : 'Eval-Library'
}

{ #category : 'adding' }
EvalShelf >> add: aBook [

	^ books add: aBook
]

{ #category : 'accessing' }
EvalShelf >> books [

	^ books asArray
]

{ #category : 'initialization' }
EvalShelf >> initialize [

	super initialize.
	books := OrderedCollection new
]

{ #category : 'adding' }
EvalShelf >> newBookTitled: aString [

	^ self add: (EvalBok title: aString isbn: '')
]
