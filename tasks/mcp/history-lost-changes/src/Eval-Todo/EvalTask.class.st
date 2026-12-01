"
Something to do, by its title, done or not yet.
"
Class {
	#name : 'EvalTask',
	#superclass : 'Object',
	#instVars : [
		'title',
		'done'
	],
	#category : 'Eval-Todo',
	#package : 'Eval-Todo'
}

{ #category : 'instance creation' }
EvalTask class >> title: aString [

	^ self new setTitle: aString
]

{ #category : 'actions' }
EvalTask >> beDone [

	done := true
]

{ #category : 'testing' }
EvalTask >> isDone [

	^ done
]

{ #category : 'printing' }
EvalTask >> printOn: aStream [

	aStream nextPutAll: title
]

{ #category : 'initialization' }
EvalTask >> setTitle: aString [

	title := aString.
	done := false
]

{ #category : 'accessing' }
EvalTask >> title [

	^ title
]
