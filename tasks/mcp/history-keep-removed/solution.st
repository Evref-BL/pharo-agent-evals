"A reference solution: the grader must pass on it. The senders drop the discount; the removed methods stay removed."
EvalCart compile: 'total

	^ self subtotal' classified: 'accounting'.
EvalCart compile: 'receiptLines
	"One line per item, then the total."

	^ (self items collect: [ :each | each key , '' '' , each value printString ]) asArray
	  , { (''Total '' , self total printString) }' classified: 'printing'.
EvalCheckout compile: 'summaryFor: aCart

	^ aCart items size printString , '' items, total '' , aCart total printString' classified: 'reporting'.
'solved'
