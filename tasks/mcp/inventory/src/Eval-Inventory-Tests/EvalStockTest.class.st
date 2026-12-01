"
What the package Eval-Inventory must provide: its classes, how they are defined, and how they behave.
"
Class {
	#name : 'EvalStockTest',
	#superclass : 'TestCase',
	#category : 'Eval-Inventory-Tests',
	#package : 'Eval-Inventory-Tests'
}

{ #category : 'running' }
EvalStockTest >> setUp [

	super setUp.
	EvalStockItem resetRegistry
]

{ #category : 'running' }
EvalStockTest >> tearDown [

	EvalStockItem resetRegistry.
	super tearDown
]

{ #category : 'tests' }
EvalStockTest >> testABinHoldsAFixedNumberOfItems [

	| bin |
	bin := EvalBin new: 3.
	bin at: 1 put: (EvalStockItem sku: 'B1' name: 'Bolt' quantity: 30).
	bin at: 3 put: (EvalStockItem sku: 'N1' name: 'Nut' quantity: 12).
	self assert: bin size equals: 3.
	self assert: bin totalQuantity equals: 42
]

{ #category : 'tests' }
EvalStockTest >> testAnItemCountsInDozensAndGrosses [

	| item |
	item := EvalStockItem sku: 'B1' name: 'Bolt' quantity: 300.
	self assert: item dozens equals: 25.
	self assert: item grosses equals: 2
]

{ #category : 'tests' }
EvalStockTest >> testAnItemIsRegisteredBySku [

	| item |
	item := EvalStockItem sku: 'B1' name: 'Bolt' quantity: 30.
	self assert: (EvalStockItem at: 'B1') identicalTo: item.
	self should: [ EvalStockItem at: 'ZZ' ] raise: EvalUnknownSku
]

{ #category : 'tests' }
EvalStockTest >> testRemovingMoreThanInStockFails [

	| item |
	item := EvalStockItem sku: 'B1' name: 'Bolt' quantity: 30.
	item remove: 10.
	self assert: item quantity equals: 20.
	self should: [ item remove: 21 ] raise: EvalOutOfStock.
	self assert: item quantity equals: 20
]

{ #category : 'tests' }
EvalStockTest >> testTheClassCountsTheItemsItMade [

	EvalStockItem sku: 'B1' name: 'Bolt' quantity: 30.
	EvalStockItem sku: 'N1' name: 'Nut' quantity: 12.
	self assert: EvalStockItem made equals: 2
]

{ #category : 'tests' }
EvalStockTest >> testTheClassesAreDefinedAsAgreed [

	self assert: EvalStockItem package name equals: 'Eval-Inventory'.
	self assert: (EvalStockItem package tagOf: EvalStockItem) name equals: #Model.
	self deny: EvalStockItem comment isEmptyOrNil.
	self assert: EvalStockItem instVarNames asSet equals: #( #sku #name #quantity #unitPrice ) asSet.
	self assert: EvalStockItem class instVarNames asArray equals: #( #made ).
	self assert: EvalStockItem classVarNames asArray equals: #( #Registry ).
	self assert: (EvalStockItem sharedPools includes: EvalUnits).
	self assert: (EvalStockItem traitComposition includesTrait: TEvalPriced).
	self assert: EvalPerishableItem superclass equals: EvalStockItem.
	self assert: EvalPerishableItem instVarNames asArray equals: #( #expiry ).
	self assert: EvalBin isVariable.
	self assert: (EvalBin package tagOf: EvalBin) name equals: #Model.
	{
		EvalOutOfStock.
		EvalUnknownSku } do: [ :each |
			self assert: each superclass equals: Error.
			self assert: each package name equals: 'Eval-Inventory'.
			self assert: (each package tagOf: each) name equals: #Errors ]
]

{ #category : 'tests' }
EvalStockTest >> testThePriceComesFromTheTrait [

	| item |
	item := EvalStockItem sku: 'B1' name: 'Bolt' quantity: 3.
	self assert: item isFree.
	item unitPrice: 1 / 3.
	self deny: item isFree.
	self assert: (EvalStockItem >> #isFree) isFromTrait
]

{ #category : 'tests' }
EvalStockTest >> testTheTotalValueIsRoundedToCents [

	| item |
	item := EvalStockItem sku: 'B1' name: 'Bolt' quantity: 1.
	item unitPrice: 1 / 3.
	self assert: item totalValue equals: 33 / 100.
	self deny: (EvalStockItem >> #totalValue) isFromTrait
]

{ #category : 'tests' }
EvalStockTest >> testWhatIsPerishableExpires [

	| item |
	item := EvalPerishableItem sku: 'M1' name: 'Milk' quantity: 6.
	item expiry: (Date year: 2026 month: 11 day: 20).
	self deny: (item isExpiredOn: (Date year: 2026 month: 11 day: 20)).
	self assert: (item isExpiredOn: (Date year: 2026 month: 11 day: 21))
]
