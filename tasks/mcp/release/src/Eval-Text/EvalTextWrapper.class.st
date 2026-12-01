"
Breaks text into lines no longer than a width, at spaces.
"
Class {
	#name : 'EvalTextWrapper',
	#superclass : 'Object',
	#instVars : [
		'width'
	],
	#category : 'Eval-Text',
	#package : 'Eval-Text'
}

{ #category : 'instance creation' }
EvalTextWrapper class >> width: anInteger [

	^ self new setWidth: anInteger
]

{ #category : 'wrapping' }
EvalTextWrapper >> indent: aString by: anInteger [

	| prefix |
	prefix := String new: anInteger withAll: Character space.
	^ (self wrap: aString) collect: [ :each | prefix , each ]
]

{ #category : 'testing' }
EvalTextWrapper >> isBlank: aString [

	aString isNil ifTrue: [ ^ true ].
	^ aString trimBoth size = 0
]

{ #category : 'measuring' }
EvalTextWrapper >> longestLineOf: aString [

	| lines |
	lines := self wrap: aString.
	lines size = 0 ifTrue: [ ^ 0 ].
	^ (lines collect: [ :each | each size ]) max
]

{ #category : 'initialization' }
EvalTextWrapper >> setWidth: anInteger [

	width := anInteger
]

{ #category : 'wrapping' }
EvalTextWrapper >> squeeze: aString [
	"Answer aString with every run of spaces made a single space."

	| stream previous |
	stream := WriteStream on: String new.
	previous := nil.
	aString do: [ :each |
		(each = Character space and: [ previous = Character space ]) ifFalse: [ stream nextPut: each ].
		previous := each ].
	^ stream contents
]

{ #category : 'accessing' }
EvalTextWrapper >> width [

	^ width
]

{ #category : 'wrapping' }
EvalTextWrapper >> wrap: aString [
	"Answer the lines of aString, broken at spaces so that no line is longer than the width, unless a single word is."

	| lines line |
	lines := OrderedCollection new.
	line := nil.
	((self squeeze: aString) substrings: ' ') do: [ :word |
		line isNil
			ifTrue: [ line := word ]
			ifFalse: [
				line size + 1 + word size > width
					ifTrue: [
						lines add: line.
						line := word ]
					ifFalse: [ line := line , ' ' , word ] ] ].
	line notNil ifTrue: [ lines add: line ].
	^ lines asArray
]
