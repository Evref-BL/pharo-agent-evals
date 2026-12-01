"
Notes kept in the order they were added.
"
Class {
	#name : 'EvalNotebook',
	#superclass : 'Object',
	#instVars : [
		'notes'
	],
	#category : 'Eval-Notes',
	#package : 'Eval-Notes'
}

{ #category : 'adding' }
EvalNotebook >> add: aNote [

	^ self notes add: aNote
]

{ #category : 'accessing' }
EvalNotebook >> notes [

	^ notes ifNil: [ notes := OrderedCollection new ]
]

{ #category : 'searching' }
EvalNotebook >> search: aString [
	"The notes whose text contains aString."

	^ self notes select: [ :each | each text includesSubstring: aString ]
]

{ #category : 'accessing' }
EvalNotebook >> titles [

	^ self notes collect: [ :each | each title ]
]
