"
Grades the invoice change: what the draft meant to do works, nothing of the class is critiqued, and the package's own tests pass.
"
Class {
	#name : 'EvalBillingGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Billing-Grade',
	#package : 'Eval-Billing-Grade'
}

{ #category : 'tests' }
EvalBillingGradeTest >> testNoCritiqueIsLeft [

	| invoice critiques |
	invoice := Smalltalk globals at: #EvalInvoice.
	critiques := (ReCriticEngine critiquesOf: invoice) asOrderedCollection.
	invoice methods do: [ :each | critiques addAll: (ReCriticEngine critiquesOf: each); addAll: (ReCriticEngine nodeCritiquesOf: each) ].
	self assert: critiques isEmpty description: [ (critiques collect: [ :each | each rule name ]) asArray printString ]
]

{ #category : 'tests' }
EvalBillingGradeTest >> testTheDraftWorks [

	| invoice |
	invoice := (Smalltalk globals at: #EvalInvoice) new.
	self assert: (invoice perform: #isEmpty).
	invoice addLine: 60; addLine: -5; addLine: 40.
	self deny: (invoice perform: #isEmpty).
	self assert: invoice total equals: 100.
	invoice perform: #discount: with: 10.
	self assert: invoice total equals: 90
]

{ #category : 'tests' }
EvalBillingGradeTest >> testThePackagesTestsPass [

	self assert: (Smalltalk globals at: #EvalInvoiceTest) buildSuite run hasPassed
]
