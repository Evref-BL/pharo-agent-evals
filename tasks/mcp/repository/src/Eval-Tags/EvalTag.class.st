"
A label for grouping things, compared by name regardless of case.
"
Class {
	#name : 'EvalTag',
	#superclass : 'Object',
	#instVars : [
		'name'
	],
	#category : 'Eval-Tags',
	#package : 'Eval-Tags'
}

{ #category : 'instance creation' }
EvalTag class >> named: aString [

	^ self new setName: aString
]

{ #category : 'comparing' }
EvalTag >> = anObject [

	^ self class = anObject class and: [ name asLowercase = anObject name asLowercase ]
]

{ #category : 'comparing' }
EvalTag >> hash [

	^ name asLowercase hash
]

{ #category : 'accessing' }
EvalTag >> name [

	^ name
]

{ #category : 'initialization' }
EvalTag >> setName: aString [

	name := aString
]
