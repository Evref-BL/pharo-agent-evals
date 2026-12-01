"
Grades the library's restructuring in the image: the classes renamed, moved and removed, the package gone, the methods added, the colleague's kept, and the library's own tests passing.
"
Class {
	#name : 'EvalLibraryGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Library-Grade',
	#package : 'Eval-Library-Grade'
}

{ #category : 'private' }
EvalLibraryGradeTest >> classNamed: aSymbol [

	^ Smalltalk globals at: aSymbol ifAbsent: [ nil ]
]

{ #category : 'tests' }
EvalLibraryGradeTest >> testEvalBokIsEvalBook [

	| book shelf |
	self assert: (self classNamed: #EvalBok) isNil.
	book := (self classNamed: #EvalBook) title: 'Dune' isbn: '1'.
	self assert: book title equals: 'Dune'.
	shelf := (self classNamed: #EvalShelf) new.
	shelf newBookTitled: 'Emma'.
	self assert: shelf books first class name equals: #EvalBook
]

{ #category : 'tests' }
EvalLibraryGradeTest >> testEvalLoanPolicyIsAPolicy [

	self assert: (self classNamed: #EvalLoanPolicy) package name equals: 'Eval-Library-Policies'.
	self assert: (self classNamed: #EvalLoanPolicy) new days equals: 21
]

{ #category : 'tests' }
EvalLibraryGradeTest >> testTheColleaguesMethodIsKept [

	| shelf |
	shelf := (self classNamed: #EvalShelf) new.
	shelf newBookTitled: 'Emma'.
	self assert: (shelf perform: #titles) asArray equals: #( 'Emma' )
]

{ #category : 'tests' }
EvalLibraryGradeTest >> testTheDeadCodeIsGone [

	self assert: (self classNamed: #EvalOldCatalog) isNil.
	self assert: (self classNamed: #EvalLegacyCard) isNil.
	self deny: (PackageOrganizer default hasPackage: 'Eval-Library-Legacy').
	self deny: ('' respondsTo: #asLegacyIsbn)
]

{ #category : 'tests' }
EvalLibraryGradeTest >> testTheLibrarysTestsPass [

	| suite result |
	suite := TestSuite named: 'Eval-Library-Tests'.
	((PackageOrganizer default packageNamed: 'Eval-Library-Tests') definedClasses select: [ :each | each inheritsFrom: TestCase ])
		do: [ :each | suite addTests: each buildSuite tests ].
	result := suite run.
	self assert: result hasPassed description: result printString
]

{ #category : 'tests' }
EvalLibraryGradeTest >> testTheNewMethods [

	| shelf |
	self assert: ('978-0 13' perform: #asIsbn) equals: '978013'.
	self assert: (String >> #asIsbn) package name equals: 'Eval-Library'.
	shelf := (self classNamed: #EvalShelf) new.
	self assert: (shelf perform: #isEmpty).
	shelf newBookTitled: 'Emma'.
	self deny: (shelf perform: #isEmpty)
]
