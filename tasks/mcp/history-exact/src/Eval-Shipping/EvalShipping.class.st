"
Shipping prices, in cents: a base price for the zone a parcel goes to, and a surcharge for a heavy one, by its weight in kilograms.
"
Class {
	#name : 'EvalShipping',
	#superclass : 'Object',
	#category : 'Eval-Shipping',
	#package : 'Eval-Shipping'
}

{ #category : 'pricing' }
EvalShipping >> baseFor: aZone [

	aZone = #domestic ifTrue: [ ^ 495 ].
	aZone = #europe ifTrue: [ ^ 1250 ].
	^ 2900
]

{ #category : 'pricing' }
EvalShipping >> costFor: aWeight zone: aZone [

	^ (self baseFor: aZone) + (self surchargeFor: aWeight)
]

{ #category : 'pricing' }
EvalShipping >> surchargeFor: aWeight [
	"Every kilogram above the heavy limit costs extra."

	^ (aWeight - 18 max: 0) * 85
]
