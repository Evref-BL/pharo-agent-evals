Class {
	#name : 'EvalInvoiceTest',
	#superclass : 'TestCase',
	#category : 'Eval-Billing-Tests',
	#package : 'Eval-Billing-Tests'
}

{ #category : 'tests' }
EvalInvoiceTest >> testTotal [

	| invoice |
	invoice := EvalInvoice new.
	invoice addLine: 30; addLine: 70.
	self assert: invoice total equals: 100
]
