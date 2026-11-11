"
Grades the refactoring of Eval-Shapes: each test is one of the changes asked for, and the behaviour has to survive all of them.
"
Class {
	#name : 'EvalShapesGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Shapes-Grade',
	#package : 'Eval-Shapes-Grade'
}

{ #category : 'private' }
EvalShapesGradeTest >> classNamed: aSymbol [

	^ Smalltalk globals at: aSymbol ifAbsent: [ self fail: aSymbol , ' is missing' ]
]

{ #category : 'private' }
EvalShapesGradeTest >> packages [

	^ #( 'Eval-Shapes' 'Eval-Shapes-Client' 'Eval-Shapes-Tests' ) collect: [ :each | PackageOrganizer default packageNamed: each ]
]

{ #category : 'tests' }
EvalShapesGradeTest >> testAccessorsAreFiledUnderAccessing [

	{
		(self classNamed: #EvalCircle) -> #( #radius #radius: ).
		(self classNamed: #EvalRectangle) -> #( #width #height ).
		(self classNamed: #EvalCanvas) -> #( #drawn ) } do: [ :each |
		each value do: [ :selector | self assert: (each key >> selector) protocolName equals: 'accessing' ] ]
]

{ #category : 'tests' }
EvalShapesGradeTest >> testAreaIsTheSelectorEverywhere [

	| shape |
	shape := self classNamed: #EvalShape.
	{ shape. self classNamed: #EvalCircle. self classNamed: #EvalRectangle } do: [ :each |
		self assert: (each includesSelector: #area).
		self deny: (each includesSelector: #calcArea) ].
	self packages do: [ :package |
		package methods do: [ :method | self deny: (method hasSelector: #calcArea) description: method printString , ' still sends calcArea' ] ].
	self assert: ((self classNamed: #EvalRectangle) width: 2 height: 3 colour: 'blue') summary equals: 'blue rectangle of area 6'.
	self assert: ((self classNamed: #EvalDrawing) withAll: {
			 ((self classNamed: #EvalCircle) radius: 7 colour: 'red').
			 ((self classNamed: #EvalRectangle) width: 2 height: 3 colour: 'blue') }) totalArea equals: 160
]

{ #category : 'tests' }
EvalShapesGradeTest >> testCanvasLivesUnderRendering [

	self assert: (self classNamed: #EvalCanvas) packageTagName equals: #Rendering.
	self assert: (self classNamed: #EvalCanvas) package name equals: 'Eval-Shapes'
]

{ #category : 'tests' }
EvalShapesGradeTest >> testCanvasTakesThePointFirst [

	| canvas circle rectangle |
	canvas := (self classNamed: #EvalCanvas) new.
	self deny: (canvas class includesSelector: #draw:at:).
	circle := (self classNamed: #EvalCircle) radius: 7 colour: 'red'.
	rectangle := (self classNamed: #EvalRectangle) width: 2 height: 3 colour: 'blue'.
	canvas at: 5 @ 5 draw: circle.
	((self classNamed: #EvalDrawing) withAll: { rectangle }) renderOn: canvas.
	self assert: canvas drawn asArray equals: { circle -> (5 @ 5). rectangle -> (10 @ 0) }
]

{ #category : 'tests' }
EvalShapesGradeTest >> testColorIsOneSlotOfEveryShape [

	| shape |
	shape := self classNamed: #EvalShape.
	self assert: (shape instVarNames includes: #color).
	{ self classNamed: #EvalCircle. self classNamed: #EvalRectangle } do: [ :each |
		self deny: (each instVarNames includes: #colour).
		self deny: (each instVarNames includes: #color) ].
	self assert: ((self classNamed: #EvalCircle) radius: 7 colour: 'red') describe equals: 'red circle'.
	self assert: ((self classNamed: #EvalRectangle) width: 2 height: 3 colour: 'blue') describe equals: 'blue rectangle'
]

{ #category : 'tests' }
EvalShapesGradeTest >> testDeadCodeIsGone [

	self deny: (Smalltalk globals includesKey: #EvalLegacyShape).
	self deny: ((self classNamed: #EvalShape) class includesSelector: #legacyFrom:)
]

{ #category : 'tests' }
EvalShapesGradeTest >> testRectIsNowRectangle [

	self deny: (Smalltalk globals includesKey: #EvalRect).
	self assert: (self classNamed: #EvalRectangle) superclass equals: (self classNamed: #EvalShape).
	self assert: ((self classNamed: #EvalRectangle) width: 2 height: 3 colour: 'blue') area equals: 6
]
