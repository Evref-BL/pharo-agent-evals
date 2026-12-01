"
The catalog before shelves. Nothing uses it any more.
"
Class {
	#name : 'EvalOldCatalog',
	#superclass : 'Object',
	#instVars : [
		'entries'
	],
	#category : 'Eval-Library',
	#package : 'Eval-Library'
}

{ #category : 'accessing' }
EvalOldCatalog >> entries [

	^ entries ifNil: [ entries := Dictionary new ]
]
