"
I give a priced thing its value. A user of mine answers unitPrice and quantity.
"
Trait {
	#name : 'TEvalPriced',
	#category : 'Eval-Inventory-Support',
	#package : 'Eval-Inventory-Support'
}

{ #category : 'testing' }
TEvalPriced >> isFree [

	^ self unitPrice = 0
]

{ #category : 'accessing' }
TEvalPriced >> totalValue [

	^ self unitPrice * self quantity
]
