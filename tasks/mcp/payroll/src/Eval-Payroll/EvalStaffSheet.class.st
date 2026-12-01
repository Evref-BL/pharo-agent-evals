"
Shows a payroll: one line per employee with their pay, and the total.
"
Class {
	#name : 'EvalStaffSheet',
	#superclass : 'SpPresenterWithModel',
	#instVars : [
		'list',
		'total'
	],
	#category : 'Eval-Payroll',
	#package : 'Eval-Payroll'
}

{ #category : 'accessing' }
EvalStaffSheet >> displayedLines [

	^ list items asArray
]

{ #category : 'accessing' }
EvalStaffSheet >> displayedTotal [

	^ total label
]

{ #category : 'initialization' }
EvalStaffSheet >> initializePresenters [

	list := self newList.
	total := self newLabel.
	self layout: (SpBoxLayout newTopToBottom
			 add: list;
			 add: total expand: false;
			 yourself)
]

{ #category : 'initialization' }
EvalStaffSheet >> initializeWindow: aWindowPresenter [

	aWindowPresenter title: 'Payroll'
]

{ #category : 'initialization' }
EvalStaffSheet >> modelChanged [

	list items: self model lines.
	total label: 'Total: ' , self model total printString
]
