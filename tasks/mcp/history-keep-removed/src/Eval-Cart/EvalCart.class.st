"
A shopping cart: items, each a name and a price in cents, and the coupon the customer gave, if any.
"
Class {
	#name : 'EvalCart',
	#superclass : 'Object',
	#instVars : [
		'items',
		'coupon'
	],
	#category : 'Eval-Cart',
	#package : 'Eval-Cart'
}

{ #category : 'adding' }
EvalCart >> add: aName price: aPrice [

	self items add: aName -> aPrice
]

{ #category : 'accessing' }
EvalCart >> coupon: aString [

	coupon := aString
]

{ #category : 'accounting' }
EvalCart >> couponDiscount [
	"SPRING10 takes a tenth off; any other coupon, or none, nothing."

	coupon = 'SPRING10' ifTrue: [ ^ self subtotal // 10 ].
	^ 0
]

{ #category : 'accessing' }
EvalCart >> items [

	^ items ifNil: [ items := OrderedCollection new ]
]

{ #category : 'printing' }
EvalCart >> receiptLines [
	"One line per item, then the discount and the total."

	^ (self items collect: [ :each | each key , ' ' , each value printString ]) asArray , {
		  ('Discount ' , self couponDiscount printString).
		  ('Total ' , self total printString) }
]

{ #category : 'accounting' }
EvalCart >> subtotal [

	^ self items inject: 0 into: [ :sum :each | sum + each value ]
]

{ #category : 'accounting' }
EvalCart >> total [

	^ self subtotal - self couponDiscount
]
