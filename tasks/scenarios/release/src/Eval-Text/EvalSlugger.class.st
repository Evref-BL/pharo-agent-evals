"
Turns titles into slugs for URLs: lowercase words joined by dashes.
"
Class {
	#name : 'EvalSlugger',
	#superclass : 'Object',
	#category : 'Eval-Text',
	#package : 'Eval-Text'
}

{ #category : 'private' }
EvalSlugger >> collapseSpaces: aString [
	"Answer aString with every run of spaces made a single space."

	| stream previous |
	stream := WriteStream on: String new.
	previous := nil.
	aString do: [ :each |
		(each = Character space and: [ previous = Character space ]) ifFalse: [ stream nextPut: each ].
		previous := each ].
	^ stream contents
]

{ #category : 'testing' }
EvalSlugger >> isSlug: aString [

	aString notNil ifTrue: [ ^ aString = (self slugFor: aString) ].
	^ false
]

{ #category : 'converting' }
EvalSlugger >> slugFor: aString [

	| words |
	aString isNil ifTrue: [ ^ '' ].
	words := (self collapseSpaces: aString trimBoth asLowercase) substrings: ' '.
	words size = 0 ifTrue: [ ^ '' ].
	^ '-' join: (words collect: [ :each | each select: [ :char | char isAlphaNumeric or: [ char = $- ] ] ])
]
