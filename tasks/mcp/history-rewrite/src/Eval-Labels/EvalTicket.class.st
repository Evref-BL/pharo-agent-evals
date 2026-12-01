"
A ticket for a seat, by its code, such as A12: the row letter, then the number.
"
Class {
	#name : 'EvalTicket',
	#superclass : 'Object',
	#instVars : [
		'seat'
	],
	#category : 'Eval-Labels',
	#package : 'Eval-Labels'
}

{ #category : 'instance creation' }
EvalTicket class >> seat: aString [

	^ self new setSeat: aString
]

{ #category : 'printing' }
EvalTicket >> errorFor: aCode [

	^ 'Unknown seat code ' , aCode printString
]

{ #category : 'printing' }
EvalTicket >> label [

	^ 'Seat ' , seat displayString
]

{ #category : 'initialization' }
EvalTicket >> setSeat: aString [

	seat := aString
]
