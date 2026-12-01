Class {
	#name : 'EvalNotebookTest',
	#superclass : 'TestCase',
	#category : 'Eval-Notes-Tests',
	#package : 'Eval-Notes-Tests'
}

{ #category : 'private' }
EvalNotebookTest >> notebook [

	^ EvalNotebook new
		  add: (EvalNote title: 'Shopping' text: 'Milk, Eggs, bread');
		  add: (EvalNote title: 'Ideas' text: 'A bread machine');
		  yourself
]

{ #category : 'tests' }
EvalNotebookTest >> testSearchIgnoresCase [

	self assert: ((self notebook search: 'BREAD') collect: [ :each | each title ]) asArray equals: #( 'Shopping' 'Ideas' ).
	self assert: ((self notebook search: 'eggs') collect: [ :each | each title ]) asArray equals: #( 'Shopping' )
]

{ #category : 'tests' }
EvalNotebookTest >> testTitlesKeepTheOrderNotesWereAdded [

	self assert: self notebook titles asArray equals: #( 'Shopping' 'Ideas' )
]
