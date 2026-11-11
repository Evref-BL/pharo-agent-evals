"
Grades the release preparation of Eval-Text: the behaviour is unchanged, the package's own tests run every method, the old nil idioms are gone, and the slugger keeps no copy of the wrapper's squeeze:.
"
Class {
	#name : 'EvalTextGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Text-Grade',
	#package : 'Eval-Text-Grade'
}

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

	| idiom |
	idiom := '(isNil|notNil)\s+if(True|False)\:|size\s*=\s*0' asRegex.
	self packageMethods do: [ :each | self deny: (idiom search: each sourceCode) description: each printString , ' still uses an old idiom' ]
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
EvalTextGradeTest >> testTheSluggerKeepsNoCopyOfSqueeze [

	| squeeze |
	squeeze := (EvalTextWrapper >> #squeeze:) ast body.
	EvalSlugger methods do: [ :each | self deny: each ast body equals: squeeze ]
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
