"
A drawing: shapes laid out left to right.
"
Class {
	#name : 'EvalDrawing',
	#superclass : 'Object',
	#instVars : [
		'shapes'
	],
	#category : 'Eval-Shapes-Client',
	#package : 'Eval-Shapes-Client'
}

{ #category : 'instance creation' }
EvalDrawing class >> withAll: aCollection [

	^ self new setShapes: aCollection
]

{ #category : 'drawing' }
EvalDrawing >> renderOn: aCanvas [

	shapes doWithIndex: [ :each :index | aCanvas draw: each at: index * 10 @ 0 ]
]

{ #category : 'initialization' }
EvalDrawing >> setShapes: aCollection [

	shapes := aCollection asOrderedCollection
]

{ #category : 'computing' }
EvalDrawing >> totalArea [

	^ shapes inject: 0 into: [ :sum :each | sum + each calcArea ]
]
