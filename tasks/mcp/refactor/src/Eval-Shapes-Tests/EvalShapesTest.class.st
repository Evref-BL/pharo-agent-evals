Class {
	#name : 'EvalShapesTest',
	#superclass : 'TestCase',
	#category : 'Eval-Shapes-Tests',
	#package : 'Eval-Shapes-Tests'
}

{ #category : 'tests' }
EvalShapesTest >> testAreas [

	self assert: (EvalCircle radius: 7 colour: 'red') calcArea equals: 154.
	self assert: (EvalRect width: 2 height: 3 colour: 'blue') calcArea equals: 6
]

{ #category : 'tests' }
EvalShapesTest >> testDrawingIsLaidOutLeftToRight [

	| circle rect canvas |
	circle := EvalCircle radius: 7 colour: 'red'.
	rect := EvalRect width: 2 height: 3 colour: 'blue'.
	canvas := EvalCanvas new.
	(EvalDrawing withAll: { circle. rect }) renderOn: canvas.
	self assert: canvas drawn asArray equals: { circle -> (10 @ 0). rect -> (20 @ 0) }
]

{ #category : 'tests' }
EvalShapesTest >> testSummary [

	self assert: (EvalRect width: 2 height: 3 colour: 'blue') summary equals: 'blue rectangle of area 6'.
	self assert: (EvalDrawing withAll: { EvalCircle radius: 7 colour: 'red'. EvalRect width: 2 height: 3 colour: 'blue' }) totalArea equals: 160
]
