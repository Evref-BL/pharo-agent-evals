"
A shop's loyalty scheme: the discount its members get, and the points their purchases earn.
"
Class {
	#name : 'EvalLoyalty',
	#superclass : 'Object',
	#category : 'Eval-Loyalty',
	#package : 'Eval-Loyalty'
}

{ #category : 'points' }
EvalLoyalty >> pointsFor: aPrice [
	"The points a purchase of aPrice cents earns."

	^ aPrice // 100
]

{ #category : 'pricing' }
EvalLoyalty >> rateFor: aYears [
	"The discount a member of aYears years gets, as a fraction of the price."

	aYears >= 2 ifTrue: [ ^ 5 / 100 ].
	^ 0
]
