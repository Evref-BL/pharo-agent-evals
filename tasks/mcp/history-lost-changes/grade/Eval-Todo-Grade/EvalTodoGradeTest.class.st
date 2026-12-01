"
Grades the recovery of work an unsaved stop lost: a class, a method added, one changed and one removed, all as they were left.
"
Class {
	#name : 'EvalTodoGradeTest',
	#superclass : 'TestCase',
	#category : 'Eval-Todo-Grade',
	#package : 'Eval-Todo-Grade'
}

{ #category : 'private' }
EvalTodoGradeTest >> tagClass [

	^ self class environment at: #EvalTodoTag ifAbsent: [ nil ]
]

{ #category : 'tests' }
EvalTodoGradeTest >> testLegacyCountIsGoneAgain [

	self deny: (EvalTodoList includesSelector: #legacyCount)
]

{ #category : 'tests' }
EvalTodoGradeTest >> testPendingIsBack [

	| list |
	list := EvalTodoList new.
	list add: 'Buy milk'.
	(list add: 'Call Ada') beDone.
	self assert: (list pending collect: [ :each | each title ]) asArray equals: #( 'Buy milk' )
]

{ #category : 'tests' }
EvalTodoGradeTest >> testTagClassIsBack [

	| tag |
	self assert: self tagClass notNil.
	self assert: self tagClass package name asString equals: 'Eval-Todo'.
	self assert: self tagClass superclass equals: Object.
	self assert: (self tagClass instVarNames collect: [ :each | each asString ]) asArray equals: #( 'name' ).
	tag := self tagClass new.
	tag name: 'home'.
	self assert: tag name equals: 'home'
]

{ #category : 'tests' }
EvalTodoGradeTest >> testTasksPrintTheirState [

	| task |
	task := EvalTask title: 'Buy milk'.
	self assert: task printString equals: '[ ] Buy milk'.
	task beDone.
	self assert: task printString equals: '[x] Buy milk'
]
