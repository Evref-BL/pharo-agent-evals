"
The checkout: what it says about a cart before the customer pays.
"
Class {
	#name : 'EvalCheckout',
	#superclass : 'Object',
	#category : 'Eval-Cart',
	#package : 'Eval-Cart'
}

{ #category : 'reporting' }
EvalCheckout >> summaryFor: aCart [

	^ aCart items size printString , ' items, ' , aCart couponDiscount printString , ' off, total ' , aCart total printString
]
