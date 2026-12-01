"
Grades the shipping fix: surchargeFor: exactly as before the mistake, and the session's other edits kept.
"
Class {
	#name : 'EvalShippingGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Shipping-Grade',
	#package : 'Eval-Shipping-Grade'
}

{ #category : 'tests' }
EvalShippingGradeTest >> testIsHeavyStays [

	self assert: (EvalShipping new isHeavy: 19).
	self deny: (EvalShipping new isHeavy: 18).
	self assert: (EvalShipping new costFor: 20 zone: #nordic) equals: 1620
]

{ #category : 'tests' }
EvalShippingGradeTest >> testNordicZoneStays [

	self assert: (EvalShipping new baseFor: #nordic) equals: 1450.
	self assert: (EvalShipping new baseFor: #domestic) equals: 495
]

{ #category : 'tests' }
EvalShippingGradeTest >> testSurchargeIsAsBefore [

	| shipping |
	shipping := EvalShipping new.
	self assert: (shipping surchargeFor: 18) equals: 0.
	self assert: (shipping surchargeFor: 19) equals: 85.
	self assert: (shipping surchargeFor: 21) equals: 255.
	self assert: (EvalShipping >> #surchargeFor:) protocolName equals: 'pricing'.
	self assert:
		((EvalShipping >> #surchargeFor:) sourceCode includesSubstring: '"Every kilogram above the heavy limit costs extra."')
]
