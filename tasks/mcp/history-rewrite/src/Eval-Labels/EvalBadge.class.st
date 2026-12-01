"
A badge worn at an event: a person's name and role.
"
Class {
	#name : 'EvalBadge',
	#superclass : 'Object',
	#instVars : [
		'name',
		'role'
	],
	#category : 'Eval-Labels',
	#package : 'Eval-Labels'
}

{ #category : 'instance creation' }
EvalBadge class >> name: aName role: aRole [

	^ self new setName: aName role: aRole
]

{ #category : 'printing' }
EvalBadge >> debugDescription [

	^ 'EvalBadge(' , name printString , ')'
]

{ #category : 'printing' }
EvalBadge >> label [

	^ name displayString , ' - ' , role displayString
]

{ #category : 'initialization' }
EvalBadge >> setName: aName role: aRole [

	name := aName.
	role := aRole
]
