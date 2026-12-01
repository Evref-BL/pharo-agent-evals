"A reference solution: the grader must pass on it."
| test |
EvalTextWrapper compile: 'isBlank: aString
	aString ifNil: [ ^ true ].
	^ aString trimBoth isEmpty' classified: 'testing'.
EvalTextWrapper compile: 'longestLineOf: aString
	| lines |
	lines := self wrap: aString.
	lines isEmpty ifTrue: [ ^ 0 ].
	^ (lines collect: [ :each | each size ]) max' classified: 'measuring'.
EvalTextWrapper compile: 'wrap: aString
	| lines line |
	lines := OrderedCollection new.
	line := nil.
	((self squeeze: aString) substrings: '' '') do: [ :word |
		line
			ifNil: [ line := word ]
			ifNotNil: [
				line size + 1 + word size > width
					ifTrue: [
						lines add: line.
						line := word ]
					ifFalse: [ line := line , '' '' , word ] ] ].
	line ifNotNil: [ lines add: line ].
	^ lines asArray' classified: 'wrapping'.
EvalSlugger compile: 'isSlug: aString
	aString ifNotNil: [ ^ aString = (self slugFor: aString) ].
	^ false' classified: 'testing'.
EvalSlugger compile: 'slugFor: aString
	| words |
	aString ifNil: [ ^ '''' ].
	words := ((EvalTextWrapper new squeeze: aString trimBoth asLowercase)) substrings: '' ''.
	words isEmpty ifTrue: [ ^ '''' ].
	^ ''-'' join: (words collect: [ :each | each select: [ :char | char isAlphaNumeric or: [ char = $- ] ] ])' classified: 'converting'.
EvalTextWrapper compile: 'firstLineOf: aString
	| lines |
	lines := self wrap: aString.
	lines isEmpty ifTrue: [ ^ nil ].
	^ lines first' classified: 'wrapping'.
EvalSlugger removeSelector: #collapseSpaces:.
test := (TestCase << #EvalSluggerTest) package: 'Eval-Text-Tests'; install.
test compile: 'testSlugs
	self assert: (EvalSlugger new slugFor: ''  Hello,   World! '') equals: ''hello-world''.
	self assert: (EvalSlugger new slugFor: nil) equals: ''''.
	self assert: (EvalSlugger new isSlug: ''a-b'').
	self deny: (EvalSlugger new isSlug: nil)' classified: 'tests'.
EvalTextWrapperTest compile: 'testTheRest
	| wrapper |
	wrapper := EvalTextWrapper width: 10.
	self assert: wrapper width equals: 10.
	self assert: (wrapper isBlank: nil).
	self assert: (wrapper squeeze: ''a  b'') equals: ''a b''.
	self assert: (wrapper longestLineOf: '''') equals: 0.
	self assert: (wrapper firstLineOf: ''the quick brown fox'') equals: ''the quick''' classified: 'tests'.
'solved'
