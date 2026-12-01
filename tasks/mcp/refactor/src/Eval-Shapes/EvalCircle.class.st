"
A circle, given by its radius.
"
Class {
	#name : 'EvalCircle',
	#superclass : 'EvalShape',
	#instVars : [
		'radius',
		'colour'
	],
	#category : 'Eval-Shapes-Model',
	#package : 'Eval-Shapes',
	#tag : 'Model'
}

{ #category : 'instance creation' }
EvalCircle class >> radius: aNumber colour: aString [

	^ self new setRadius: aNumber colour: aString
]

{ #category : 'computing' }
EvalCircle >> calcArea [

	^ radius * radius * 22 / 7
]

{ #category : 'printing' }
EvalCircle >> describe [

	^ colour , ' circle'
]

{ #category : 'as yet unclassified' }
EvalCircle >> radius [

	^ radius
]

{ #category : 'as yet unclassified' }
EvalCircle >> radius: aNumber [

	radius := aNumber
]

{ #category : 'initialization' }
EvalCircle >> setRadius: aNumber colour: aString [

	radius := aNumber.
	colour := aString
]
