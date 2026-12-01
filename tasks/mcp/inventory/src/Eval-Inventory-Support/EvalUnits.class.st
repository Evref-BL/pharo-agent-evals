"
Counting units shared by the inventory code.
"
Class {
	#name : 'EvalUnits',
	#superclass : 'SharedPool',
	#classVars : [
		'Dozen',
		'Gross'
	],
	#category : 'Eval-Inventory-Support',
	#package : 'Eval-Inventory-Support'
}

{ #category : 'class initialization' }
EvalUnits class >> initialize [

	Dozen := 12.
	Gross := 144
]
