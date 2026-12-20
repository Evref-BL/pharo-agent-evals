"
Grades the Ammolite task by what the group lists show: every student's line is their name, then their marker when it is + or -, the last Adèle's too, and so is the line of any student read with a space after the marker. The study counted a fix wherever it was made, so these tests do not say where it must be.
"
Class {
	#name : #EvalStudiesAmmoliteGradeTest,
	#superclass : #TestCase,
	#category : #'Eval-Studies-Ammolite-Grade'
}

{ #category : #private }
EvalStudiesAmmoliteGradeTest >> expectedLineFor: aStudent [

	"A student's name, then their marker when it is + or -, with no space around it."

	| marker |
	marker := (aStudent marker ifNil: [ '' ]) asString trimBoth.
	^ (#( '+' '-' ) includes: marker)
		  ifTrue: [ aStudent name , ' ' , marker ]
		  ifFalse: [ aStudent name ]
]

{ #category : #private }
EvalStudiesAmmoliteGradeTest >> lineFor: aStudent [

	"The line a group list shows for a student. The student is alone in its group: a group prints no line break after a student equal to its last one, and two students are equal when their names and markers are."

	| group stream |
	group := AMGroup new.
	group id: 1.
	group addStudent: aStudent.
	stream := WriteStream on: Text new.
	group textPrintOn: stream.
	^ stream contents asString lines second
]

{ #category : #private }
EvalStudiesAmmoliteGradeTest >> students [

	"The students of the class the window opens on."

	^ AmmoliteMagenta promotion first students
]

{ #category : #tests }
EvalStudiesAmmoliteGradeTest >> testAMarkerReadWithASpaceAfterItIsPrinted [

	"Any student read from such a line, whatever their name."

	#( 'Zoé + ' 'Yann - ' )
		with: #( 'Zoé +' 'Yann -' )
		do: [ :data :line | 
			self
				assert: (self lineFor: (AMStudent readFromDataString: data))
				equals: line ]
]

{ #category : #tests }
EvalStudiesAmmoliteGradeTest >> testEveryAdeleIsPrintedWithHerMarker [

	self
		assert: ((self students select: [ :each | each name = 'Adèle' ])
				 collect: [ :each | self lineFor: each ]
				 as: Array)
		equals: #( 'Adèle +' 'Adèle +' 'Adèle +' )
]

{ #category : #tests }
EvalStudiesAmmoliteGradeTest >> testEveryStudentIsPrintedWithTheirMarker [

	self students do: [ :each | 
		self
			assert: (self lineFor: each)
			equals: (self expectedLineFor: each) ]
]
