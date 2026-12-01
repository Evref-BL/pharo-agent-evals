"
Someone on the payroll: paid rate an hour for the hours they worked this month.
"
Class {
	#name : 'EvalEmployee',
	#superclass : 'Object',
	#instVars : [
		'name',
		'rate',
		'hours'
	],
	#category : 'Eval-Payroll',
	#package : 'Eval-Payroll'
}

{ #category : 'instance creation' }
EvalEmployee class >> name: aString rate: aNumber hours: anInteger [

	^ self new setName: aString rate: aNumber hours: anInteger
]

{ #category : 'accessing' }
EvalEmployee >> hours [

	^ hours
]

{ #category : 'accessing' }
EvalEmployee >> name [

	^ name
]

{ #category : 'accessing' }
EvalEmployee >> rate [

	^ rate
]

{ #category : 'initialization' }
EvalEmployee >> setName: aString rate: aNumber hours: anInteger [

	name := aString.
	rate := aNumber.
	hours := anInteger
]
