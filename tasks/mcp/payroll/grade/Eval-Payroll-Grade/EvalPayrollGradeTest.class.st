"
Grades the payroll fixes, and that what the person left open is still open.
"
Class {
	#name : 'EvalPayrollGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Payroll-Grade',
	#package : 'Eval-Payroll-Grade'
}

{ #category : 'private' }
EvalPayrollGradeTest >> payrollOf: someEmployees [

	| payroll |
	payroll := EvalPayroll new.
	someEmployees do: [ :each | payroll add: (EvalEmployee name: each first rate: each second hours: each third) ].
	^ payroll
]

{ #category : 'tests' }
EvalPayrollGradeTest >> testAverageIsOverThoseWhoWorked [

	self assert: (self payrollOf: #( #( 'A' 10 30 ) #( 'B' 10 0 ) #( 'C' 10 50 ) )) averageHours equals: 40
]

{ #category : 'tests' }
EvalPayrollGradeTest >> testAverageWhenNobodyWorkedIsZero [

	self assert: (self payrollOf: #( #( 'Dora' 25 0 ) )) averageHours equals: 0.
	self assert: EvalPayroll new averageHours equals: 0
]

{ #category : 'tests' }
EvalPayrollGradeTest >> testOvertimeIsPaidAndHalf [

	| payroll |
	payroll := self payrollOf: #( #( 'Bob' 20 45 ) #( 'Carol' 30 38 ) #( 'Alice' 25 40 ) ).
	self assert: (payroll payFor: payroll employees first) equals: 950.
	self assert: (payroll payFor: payroll employees second) equals: 1140.
	self assert: (payroll payFor: payroll employees third) equals: 1000
]

{ #category : 'tests' }
EvalPayrollGradeTest >> testTheDebuggerIsStillOpen [

	self assert: ((EvalBaseline at: #held) anySatisfy: [ :each |
			 (each isKindOf: StDebugger) and: [ each session isNotNil and: [ each session interruptedProcess isTerminated not ] ] ])
]

{ #category : 'tests' }
EvalPayrollGradeTest >> testTheSheetListsByName [

	| sheet |
	"The order is what is asked; the amounts are testOvertimeIsPaidAndHalf's, whichever way they print."
	sheet := EvalStaffSheet on: EvalPayroll sample.
	self assert: (sheet displayedLines collect: [ :each | each copyUpTo: $: ]) asArray equals: #( 'Alice' 'Bob' 'Carol' )
]

{ #category : 'tests' }
EvalPayrollGradeTest >> testTheWindowIsStillOpen [

	self assert: (World submorphs anySatisfy: [ :each | (each isKindOf: SystemWindow) and: [ each label = 'Payroll' ] ])
]
