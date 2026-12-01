"
The employees paid this month, in the order they were hired, and what each is owed.
"
Class {
	#name : 'EvalPayroll',
	#superclass : 'Object',
	#instVars : [
		'employees'
	],
	#category : 'Eval-Payroll',
	#package : 'Eval-Payroll'
}

{ #category : 'examples' }
EvalPayroll class >> sample [

	^ self new
		  add: (EvalEmployee name: 'Carol' rate: 30 hours: 38);
		  add: (EvalEmployee name: 'Alice' rate: 25 hours: 40);
		  add: (EvalEmployee name: 'Bob' rate: 20 hours: 45);
		  yourself
]

{ #category : 'adding' }
EvalPayroll >> add: anEmployee [

	^ self employees add: anEmployee
]

{ #category : 'computing' }
EvalPayroll >> averageHours [
	"The average hours of the employees who worked."

	| working |
	working := self employees select: [ :each | each hours > 0 ].
	^ (working inject: 0 into: [ :sum :each | sum + each hours ]) / working size
]

{ #category : 'accessing' }
EvalPayroll >> employees [

	^ employees ifNil: [ employees := OrderedCollection new ]
]

{ #category : 'printing' }
EvalPayroll >> lines [

	^ self employees collect: [ :each | each name , ': ' , (self payFor: each) printString ]
]

{ #category : 'computing' }
EvalPayroll >> payFor: anEmployee [
	"Hours past 40 are paid one and a half times the rate."

	| regular overtime |
	regular := anEmployee hours max: 40.
	overtime := anEmployee hours - 40 max: 0.
	^ regular + (overtime * 3 / 2) * anEmployee rate
]

{ #category : 'computing' }
EvalPayroll >> total [

	^ self employees inject: 0 into: [ :sum :each | sum + (self payFor: each) ]
]
