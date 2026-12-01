"
A book of the library, known by its title and ISBN.
"
Class {
	#name : 'EvalBok',
	#superclass : 'Object',
	#instVars : [
		'title',
		'isbn'
	],
	#category : 'Eval-Library',
	#package : 'Eval-Library'
}

{ #category : 'instance creation' }
EvalBok class >> title: aString isbn: anIsbn [

	^ self new setTitle: aString isbn: anIsbn
]

{ #category : 'accessing' }
EvalBok >> isbn [

	^ isbn
]

{ #category : 'initialization' }
EvalBok >> setTitle: aString isbn: anIsbn [

	title := aString.
	isbn := anIsbn
]

{ #category : 'accessing' }
EvalBok >> title [

	^ title
]
