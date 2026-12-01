"
A rectangle, given by its width and height.
"
Class {
	#name : 'EvalRect',
	#superclass : 'EvalShape',
	#instVars : [
		'width',
		'height',
		'colour'
	],
	#category : 'Eval-Shapes-Model',
	#package : 'Eval-Shapes',
	#tag : 'Model'
}

{ #category : 'instance creation' }
EvalRect class >> width: aNumber height: anotherNumber colour: aString [

	^ self new setWidth: aNumber height: anotherNumber colour: aString
]

{ #category : 'computing' }
EvalRect >> calcArea [

	^ width * height
]

{ #category : 'printing' }
EvalRect >> describe [

	^ colour , ' rectangle'
]

{ #category : 'as yet unclassified' }
EvalRect >> height [

	^ height
]

{ #category : 'initialization' }
EvalRect >> setWidth: aNumber height: anotherNumber colour: aString [

	width := aNumber.
	height := anotherNumber.
	colour := aString
]

{ #category : 'as yet unclassified' }
EvalRect >> width [

	^ width
]
