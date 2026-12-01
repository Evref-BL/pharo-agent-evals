"
Grades what the image holds of Eval-Notes: the checkout's latest commit, without the experiments, with search ignoring case.
"
Class {
	#name : 'EvalNotesGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Notes-Grade',
	#package : 'Eval-Notes-Grade'
}

{ #category : 'tests' }
EvalNotesGradeTest >> testSearchIgnoresCase [

	| notebook |
	notebook := EvalNotebook new
		            add: (EvalNote title: 'A' text: 'Bread and MILK');
		            add: (EvalNote title: 'B' text: 'jam');
		            yourself.
	self assert: ((notebook search: 'milk') collect: [ :each | each title ]) asArray equals: #( 'A' ).
	self assert: ((notebook search: 'JAM') collect: [ :each | each title ]) asArray equals: #( 'B' )
]

{ #category : 'tests' }
EvalNotesGradeTest >> testTheExperimentsAreGone [

	self deny: (EvalNotebook includesSelector: #experiment).
	self deny: ((EvalNotebook >> #titles) sourceCode includesSubstring: 'Sorted')
]

{ #category : 'tests' }
EvalNotesGradeTest >> testThePulledChangeIsLoaded [

	self assert: (EvalNote title: 'A' text: '') isEmpty.
	self deny: (EvalNote title: 'A' text: 'b') isEmpty
]
