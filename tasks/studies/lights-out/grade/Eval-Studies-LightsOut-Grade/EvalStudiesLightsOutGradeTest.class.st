"
Grades the Lights Out task by what the player sees: in a new game, every light has its yellow and switches on when it is toggled, the lights are laid out, and a click toggles a light and its neighbours. The study counted a fix wherever it was made, so these tests do not say where it must be.
"
Class {
	#name : #EvalStudiesLightsOutGradeTest,
	#superclass : #TestCase,
	#category : #'Eval-Studies-LightsOut-Grade'
}

{ #category : #private }
EvalStudiesLightsOutGradeTest >> cellsOf: aPane [

	^ (aPane instVarNamed: #cells) asArray
]

{ #category : #private }
EvalStudiesLightsOutGradeTest >> litIn: aPane [

	"How many lights of a game are on."

	^ (self cellsOf: aPane) count: [ :each | each color = self onColor ]
]

{ #category : #private }
EvalStudiesLightsOutGradeTest >> onColor [

	"The yellow of a light that is on, as a new cell gets it."

	^ Color r: 1.0 g: 215 / 255 b: 0.0
]

{ #category : #tests }
EvalStudiesLightsOutGradeTest >> testClickingALightTogglesItAndItsNeighbours [

	| pane |
	pane := LOPane new.
	pane toggleCellAt: 2 @ 2.
	self assert: (self litIn: pane) equals: 5.
	pane toggleCellAt: 2 @ 2.
	self assert: (self litIn: pane) equals: 0
]

{ #category : #tests }
EvalStudiesLightsOutGradeTest >> testEveryLightOfANewGameSwitchesOn [

	"Every new game had one light that stayed off, at a corner drawn at random. Its on colour was its off colour."

	3 timesRepeat: [ 
		| pane |
		pane := LOPane new.
		(self cellsOf: pane) do: [ :each | 
			self assert: (each instVarNamed: #onColor) equals: self onColor.
			each turnOff.
			pane toggleCell: each.
			self assert: each color equals: self onColor ] ]
]

{ #category : #tests }
EvalStudiesLightsOutGradeTest >> testTheLightsAreLaidOutInAGrid [

	3 timesRepeat: [ 
		| cells |
		cells := self cellsOf: LOPane new.
		self
			assert: (cells collect: [ :each | each position ] as: Set) size
			equals: cells size ]
]
