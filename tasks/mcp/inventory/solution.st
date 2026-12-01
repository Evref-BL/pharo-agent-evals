"A reference solution: the grader must pass on it."
| item bin |
(Error << #EvalOutOfStock) tag: 'Errors'; package: 'Eval-Inventory'; install.
(Error << #EvalUnknownSku) tag: 'Errors'; package: 'Eval-Inventory'; install.
item := (Object << #EvalStockItem)
	slots: { #sku. #name. #quantity. #unitPrice };
	sharedVariables: { #Registry };
	sharedPools: { EvalUnits };
	traits: TEvalPriced;
	tag: 'Model';
	package: 'Eval-Inventory';
	install.
item comment: 'An item kept in stock, registered by its sku.'.
item class addInstVarNamed: 'made'.
(item << #EvalPerishableItem) slots: { #expiry }; tag: 'Model'; package: 'Eval-Inventory'; install.
bin := (Object << #EvalBin) layout: VariableLayout; tag: 'Model'; package: 'Eval-Inventory'; install.
item class compile: 'resetRegistry
	Registry := Dictionary new.
	made := 0' classified: 'registry'.
item class compile: 'at: aString
	^ Registry at: aString ifAbsent: [ EvalUnknownSku signal: aString ]' classified: 'registry'.
item class compile: 'made
	^ made ifNil: [ 0 ]' classified: 'accessing'.
item class compile: 'sku: aString name: aName quantity: anInteger
	| new |
	new := self new setSku: aString name: aName quantity: anInteger.
	Registry ifNil: [ Registry := Dictionary new ].
	Registry at: aString put: new.
	made := self made + 1.
	^ new' classified: 'instance creation'.
item compile: 'setSku: aString name: aName quantity: anInteger
	sku := aString.
	name := aName.
	quantity := anInteger.
	unitPrice := 0' classified: 'initialization'.
#( #sku #name #quantity #unitPrice ) do: [ :each |
	item compile: each , '
	^ ' , each classified: 'accessing' ].
item compile: 'unitPrice: aNumber
	unitPrice := aNumber' classified: 'accessing'.
item compile: 'dozens
	^ quantity // Dozen' classified: 'accessing'.
item compile: 'grosses
	^ quantity // Gross' classified: 'accessing'.
item compile: 'remove: anInteger
	anInteger > quantity ifTrue: [ ^ EvalOutOfStock signal ].
	quantity := quantity - anInteger' classified: 'stock'.
item compile: 'totalValue
	^ (unitPrice * quantity * 100) rounded / 100' classified: 'accessing'.
(Smalltalk at: #EvalPerishableItem) compile: 'expiry: aDate
	expiry := aDate' classified: 'accessing'.
(Smalltalk at: #EvalPerishableItem) compile: 'isExpiredOn: aDate
	^ aDate > expiry' classified: 'testing'.
bin compile: 'totalQuantity
	^ (1 to: self size) inject: 0 into: [ :sum :index | (self at: index) ifNil: [ sum ] ifNotNil: [ :each | sum + each quantity ] ]' classified: 'accessing'.
'solved'
