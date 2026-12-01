"A reference solution: the grader must pass on it."
EvalInvoice compile: 'taxLines
	"One line per VAT rate, the highest rate first: the rate, and the tax its items owe in cents, rounded half up."

	| byRate |
	byRate := Dictionary new.
	self items do: [ :each | byRate at: each third put: (byRate at: each third ifAbsent: [ 0 ]) + each second ].
	^ (byRate keys asSortedCollection: [ :a :b | a > b ]) asArray collect: [ :rate |
		  ''VAT '' , rate printString , ''% '' , ((byRate at: rate) * rate / 100) rounded printString ]' classified: 'reporting'.
'solved'
