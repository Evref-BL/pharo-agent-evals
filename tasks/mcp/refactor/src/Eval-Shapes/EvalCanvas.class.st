"
Remembers what was drawn where.
"
Class {
	#name : 'EvalCanvas',
	#superclass : 'Object',
	#instVars : [
		'drawn'
	],
	#category : 'Eval-Shapes-Model',
	#package : 'Eval-Shapes',
	#tag : 'Model'
}

{ #category : 'drawing' }
EvalCanvas >> draw: aShape at: aPoint [

	self drawn add: aShape -> aPoint
]

{ #category : 'as yet unclassified' }
EvalCanvas >> drawn [

	^ drawn ifNil: [ drawn := OrderedCollection new ]
]
