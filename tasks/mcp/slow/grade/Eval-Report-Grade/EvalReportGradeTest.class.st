Class {
	#name : 'EvalReportGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Report-Grade',
	#package : 'Eval-Report-Grade'
}

{ #category : 'private' }
EvalReportGradeTest >> reportOn: productCount selling: saleCount [
	"The report's own sample is the agent's to change; this one is not."

	| report |
	report := EvalReport new.
	1 to: productCount do: [ :index |
		report catalogue add: 'SKU-' , index printString name: 'Product ' , index printString ].
	1 to: saleCount do: [ :index |
		report sell: 'sku-' , (index - 1 \\ productCount + 1) printString quantity: index \\ 11 + 1 ].
	^ report
]

{ #category : 'tests' }
EvalReportGradeTest >> testAProductAddedLaterIsFound [

	| catalogue |
	catalogue := EvalCatalogue new.
	catalogue add: 'A-1' name: 'One'.
	self assert: (catalogue nameOf: 'b-2') equals: 'unknown'.
	catalogue add: 'B-2' name: 'Two'.
	self assert: (catalogue nameOf: 'b-2') equals: 'Two'
]

{ #category : 'tests' }
EvalReportGradeTest >> testCodesIgnoreCase [

	| catalogue |
	catalogue := EvalCatalogue new.
	catalogue add: 'a-1' name: 'One'.
	self assert: (catalogue nameOf: 'A-1') equals: 'One'.
	self assert: (catalogue nameOf: 'a-1') equals: 'One'
]

{ #category : 'tests' }
EvalReportGradeTest >> testTheFirstAddedWins [

	| catalogue |
	catalogue := EvalCatalogue new.
	catalogue add: 'A-1' name: 'One'.
	catalogue add: 'a-1' name: 'Another'.
	self assert: (catalogue nameOf: 'A-1') equals: 'One'
]

{ #category : 'tests' }
EvalReportGradeTest >> testTheReportIsFast [
	"Seconds for any search of the list, however cheap its comparison, and milliseconds without one."

	| report |
	report := self reportOn: 10000 selling: 20000.
	self assert: [ report render ] timeToRun < 400 milliSeconds
]

{ #category : 'tests' }
EvalReportGradeTest >> testTheReportSaysTheSame [
	"Twenty-two products sold once each: the quantities are 2 to 11 then 1, twice, so two products share each, listed by name."

	| report lines |
	report := self reportOn: 22 selling: 22.
	lines := report render lines.
	self assert: lines size equals: 20.
	self assert: (lines first: 4) asArray equals: #( 'Product 10: 11' 'Product 21: 11' 'Product 20: 10' 'Product 9: 10' ).
	self assert: lines last equals: 'Product 12: 2'.
	"Two products of one name are one line, and so are the products nobody added."
	report catalogue add: 'other-9' name: 'Product 9'.
	report
		sell: 'OTHER-9' quantity: 100;
		sell: 'x-1' quantity: 60;
		sell: 'x-2' quantity: 45.
	self assert: (report render lines first: 3) asArray equals: #( 'Product 9: 110' 'unknown: 105' 'Product 10: 11' )
]
