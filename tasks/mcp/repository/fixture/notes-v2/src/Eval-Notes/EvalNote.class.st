"
A note: a title and some text.
"
Class {
	#name : 'EvalNote',
	#superclass : 'Object',
	#instVars : [
		'title',
		'text'
	],
	#category : 'Eval-Notes',
	#package : 'Eval-Notes'
}

{ #category : 'instance creation' }
EvalNote class >> title: aString text: anotherString [

	^ self new setTitle: aString text: anotherString
]

{ #category : 'initialization' }
EvalNote >> setTitle: aString text: anotherString [

	title := aString.
	text := anotherString
]

{ #category : 'accessing' }
EvalNote >> text [

	^ text
]

{ #category : 'accessing' }
EvalNote >> title [

	^ title
]

{ #category : 'testing' }
EvalNote >> isEmpty [

	^ text isEmptyOrNil
]
