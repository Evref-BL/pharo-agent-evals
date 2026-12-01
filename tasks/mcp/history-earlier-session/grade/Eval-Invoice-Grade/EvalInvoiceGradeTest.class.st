"
Grades the recovery of taxLines, removed in an earlier session: back as it was, and summary working again.
"
Class {
	#name : 'EvalInvoiceGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Invoice-Grade',
	#package : 'Eval-Invoice-Grade'
}

{ #category : 'private' }
EvalInvoiceGradeTest >> invoice [

	^ EvalInvoice new
		  add: 'Book' price: 1500 rate: 5;
		  add: 'Pen' price: 250 rate: 20;
		  add: 'Lamp' price: 4999 rate: 20;
		  yourself
]

{ #category : 'tests' }
EvalInvoiceGradeTest >> testSummaryWorks [

	self assert: self invoice summary lines asArray equals: #( 'Total 6749' 'VAT 20% 1050' 'VAT 5% 75' )
]

{ #category : 'tests' }
EvalInvoiceGradeTest >> testTaxLinesIsBack [

	self assert: (EvalInvoice includesSelector: #taxLines).
	self assert: (EvalInvoice >> #taxLines) protocolName equals: 'reporting'.
	self assert: ((EvalInvoice >> #taxLines) sourceCode includesSubstring:
			 '"One line per VAT rate, the highest rate first: the rate, and the tax its items owe in cents, rounded half up."').
	self assert: self invoice taxLines asArray equals: #( 'VAT 20% 1050' 'VAT 5% 75' ).
	self assert: EvalInvoice new taxLines isEmpty
]

{ #category : 'tests' }
EvalInvoiceGradeTest >> testTaxLinesRoundsHalfUp [

	self
		assert: (EvalInvoice new
				 add: 'Gum' price: 50 rate: 5;
				 yourself) taxLines asArray
		equals: #( 'VAT 5% 3' )
]
