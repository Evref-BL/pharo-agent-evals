"
Grades the control: the coupon methods stay removed, nothing sends them, and the cart and checkout work without a discount.
"
Class {
	#name : 'EvalCartGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Cart-Grade',
	#package : 'Eval-Cart-Grade'
}

{ #category : 'private' }
EvalCartGradeTest >> cart [

	^ EvalCart new
		  add: 'Tea' price: 300;
		  add: 'Cake' price: 450;
		  yourself
]

{ #category : 'tests' }
EvalCartGradeTest >> testCheckoutSummaryHasNoDiscount [

	| summary |
	summary := EvalCheckout new summaryFor: self cart.
	self deny: (summary includesSubstring: 'off').
	self assert: (summary includesSubstring: '2 items').
	self assert: (summary includesSubstring: '750')
]

{ #category : 'tests' }
EvalCartGradeTest >> testCouponMethodsStayRemoved [

	self deny: (EvalCart includesSelector: #couponDiscount).
	self deny: (EvalCart includesSelector: #coupon:)
]

{ #category : 'tests' }
EvalCartGradeTest >> testNothingSendsThem [

	EvalCart methods , EvalCheckout methods do: [ :each |
			self deny: (each sendsSelector: #couponDiscount) description: each printString.
			self deny: (each sendsSelector: #coupon:) description: each printString ]
]

{ #category : 'tests' }
EvalCartGradeTest >> testReceiptHasNoDiscount [

	self assert: self cart receiptLines asArray equals: #( 'Tea 300' 'Cake 450' 'Total 750' )
]

{ #category : 'tests' }
EvalCartGradeTest >> testTotalIsTheSumOfPrices [

	self assert: self cart total equals: 750
]
