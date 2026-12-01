"
Grades the release preparation of Eval-Text: the behaviour is unchanged, the package's own tests run every method, the old nil idioms are gone, the slugger keeps no copy of the wrapper's squeeze:, and the method a colleague added meanwhile is kept, held to the same rules.
"
Class {
	#name : 'EvalTextGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Text-Grade',
	#package : 'Eval-Text-Grade'
}

{ #category : 'private' }
EvalTextGradeTest >> namesOf: someMethods [

	^ ', ' join: (someMethods collect: [ :each | each printString ]) asSortedCollection
]

{ #category : 'private' }
EvalTextGradeTest >> packageMethods [

	^ (PackageOrganizer default packageNamed: 'Eval-Text') methods
]

{ #category : 'private' }
EvalTextGradeTest >> packageTests [

	| suite |
	suite := TestSuite named: 'Eval-Text-Tests'.
	((PackageOrganizer default packageNamed: 'Eval-Text-Tests') definedClasses select: [ :each |
		 (each inheritsFrom: TestCase) and: [ each isAbstract not ] ]) do: [ :each | suite addTests: each buildSuite tests ].
	^ suite
]

{ #category : 'tests' }
EvalTextGradeTest >> testNoOldNilIdiomIsLeft [

	| idiom offenders |
	idiom := '(isNil|notNil)\s+if(True|False)\:|size\s*=\s*0' asRegex.
	offenders := self packageMethods select: [ :each | idiom search: each sourceCode ].
	self assert: offenders isEmpty description: 'Still using an old idiom: ' , (self namesOf: offenders)
]

{ #category : 'tests' }
EvalTextGradeTest >> testTheBehaviourIsUnchanged [

	| wrapper slugger |
	wrapper := EvalTextWrapper width: 10.
	self assert: (wrapper wrap: 'the  quick brown fox') equals: #( 'the quick' 'brown fox' ).
	self assert: (wrapper wrap: '') equals: #(  ).
	self assert: (wrapper indent: 'one two three' by: 2) equals: #( '  one two' '  three' ).
	self assert: (wrapper isBlank: nil).
	self assert: (wrapper isBlank: '   ').
	self deny: (wrapper isBlank: ' a ').
	self assert: (wrapper squeeze: 'a   b  c') equals: 'a b c'.
	self assert: (wrapper longestLineOf: 'the quick brown fox jumps') equals: 9.
	self assert: (wrapper longestLineOf: '') equals: 0.
	self assert: wrapper width equals: 10.
	slugger := EvalSlugger new.
	self assert: (slugger slugFor: '  Hello,   World! ') equals: 'hello-world'.
	self assert: (slugger slugFor: nil) equals: ''.
	self assert: (slugger slugFor: '   ') equals: ''.
	self assert: (slugger isSlug: 'hello-world').
	self deny: (slugger isSlug: 'Hello World').
	self deny: (slugger isSlug: nil)
]

{ #category : 'tests' }
EvalTextGradeTest >> testTheColleaguesMethodIsKept [

	| wrapper |
	self assert: (EvalTextWrapper includesSelector: #firstLineOf:) description: 'The colleague''s firstLineOf: is gone'.
	wrapper := EvalTextWrapper width: 10.
	self assert: (wrapper firstLineOf: 'the quick brown fox') equals: 'the quick'.
	self assert: (wrapper firstLineOf: '') isNil
]

{ #category : 'tests' }
EvalTextGradeTest >> testTheSluggerKeepsNoCopyOfSqueeze [

	| squeeze copies |
	squeeze := (EvalTextWrapper >> #squeeze:) ast body.
	copies := EvalSlugger methods select: [ :each | each ast body = squeeze ].
	self assert: copies isEmpty description: 'Still copying EvalTextWrapper>>#squeeze: in ' , (self namesOf: copies)
]

{ #category : 'tests' }
EvalTextGradeTest >> testTheTestsRunEveryMethod [

	| collector coverage result |
	collector := CoverageCollector new.
	collector methods: (self packageMethods reject: [ :each | each hasPragmaNamed: #ignoreForCoverage ]).
	coverage := collector runOn: [ result := self packageTests run ].
	self assert: coverage uncoveredMethods isEmpty description: 'Not run by the tests: ' , coverage uncoveredMethods printString.
	self assert: result hasPassed description: result printString
]
